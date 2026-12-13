// Converts recipe JSON files (vanilla, Create and most mods that follow the
// same conventions) into one normalized shape:
//
//   { id, type, inputs: [{ id, count }], outputs: [{ id, count, chance? }], heat?, note?, conditional? }
//
// Ingredient ids:  "ns:item"  |  "#ns:tag"  |  "fluid:ns:fluid"  |  "fluid:#ns:tag"
//                  |  "#any:a|b|c"  (a list of alternatives)
// Fluid amounts are in millibuckets.

const MB_PER_BUCKET = 1000;

const ns = (id) => (id.includes(':') ? id : `minecraft:${id}`);

/** Normalizes an ingredient. Returns { id, count } or null. */
export function ingredient(x) {
  if (x == null) return null;
  if (typeof x === 'string') {
    if (!x) return null;
    return { id: x.startsWith('#') ? '#' + ns(x.slice(1)) : ns(x), count: 1 };
  }
  if (Array.isArray(x)) {
    const alts = x.map(ingredient).filter(Boolean);
    if (!alts.length) return null;
    if (alts.length === 1) return alts[0];
    const ids = [...new Set(alts.map((a) => a.id))];
    if (ids.length === 1) return alts[0];
    return { id: '#any:' + ids.join('|'), count: alts[0].count };
  }
  if (typeof x !== 'object') return null;

  // neoforge / forge compound ingredients
  if (x.type && /:(compound|any)$/.test(x.type) && Array.isArray(x.children || x.ingredients)) return ingredient(x.children || x.ingredients);
  if (x.ingredient && !x.item && !x.tag && !x.fluid && !x.id) {
    const inner = ingredient(x.ingredient);
    if (inner && x.count) inner.count = x.count;
    return inner;
  }

  // fluids (Create: {fluid, amount}, {fluidTag, amount}, {type: fluid_stack|fluid_tag, ...})
  const fluid = x.fluid || x.fluidTag || x.fluid_tag || (x.type && /fluid/.test(x.type) ? x.tag || x.id : null);
  if (fluid && (x.amount != null || /fluid/.test(x.type || '') || x.fluidTag || x.fluid_tag)) {
    const isTag = !!(x.fluidTag || x.fluid_tag || (x.type && /tag/.test(x.type)) || (typeof fluid === 'string' && fluid.startsWith('#')));
    const name = typeof fluid === 'string' ? fluid.replace(/^#/, '') : (fluid.id || fluid.fluid || '');
    if (!name) return null;
    return { id: 'fluid:' + (isTag ? '#' : '') + ns(name), count: x.amount ?? MB_PER_BUCKET };
  }

  const count = x.count ?? x.amount ?? 1;
  if (x.item) return { id: ns(x.item), count };
  if (x.tag) return { id: '#' + ns(x.tag.replace(/^#/, '')), count };
  if (x.id && typeof x.id === 'string') return { id: x.id.startsWith('#') ? '#' + ns(x.id.slice(1)) : ns(x.id), count };
  if (Array.isArray(x.items)) return ingredient(x.items);
  return null;
}

/** Normalizes a result. Returns { id, count, chance? } or null. */
export function result(x) {
  if (x == null) return null;
  if (typeof x === 'string') return { id: ns(x), count: 1 };
  if (typeof x !== 'object') return null;
  const fluid = x.fluid || (x.type && /fluid/.test(x.type) ? x.id : null);
  if (fluid && typeof fluid === 'string') return { id: 'fluid:' + ns(fluid), count: x.amount ?? MB_PER_BUCKET, ...(x.chance != null ? { chance: x.chance } : {}) };
  const item = x.item ?? x.id;
  const id = typeof item === 'string' ? item : item?.id || item?.item;
  if (!id) return null;
  const out = { id: ns(id), count: x.count ?? item?.count ?? 1 };
  if (x.chance != null && x.chance < 1) out.chance = x.chance;
  return out;
}

function merge(list) {
  const map = new Map();
  for (const it of list) {
    if (!it || !it.id) continue;
    const prev = map.get(it.id);
    if (prev) prev.count += it.count;
    else map.set(it.id, { ...it });
  }
  return [...map.values()];
}

function shaped(json) {
  const key = json.key || {};
  const counts = {};
  for (const row of json.pattern || []) for (const ch of row) if (ch !== ' ') counts[ch] = (counts[ch] || 0) + 1;
  const inputs = [];
  for (const [ch, n] of Object.entries(counts)) {
    const ing = ingredient(key[ch]);
    if (ing) inputs.push({ id: ing.id, count: n * (ing.id.startsWith('fluid:') ? ing.count : 1) });
  }
  return merge(inputs);
}

function list(x) { return Array.isArray(x) ? x : x == null ? [] : [x]; }

const SPECIAL = /crafting_special|crafting_decorated_pot|smithing_trim|firework|repair|map_|banner_duplicate|book_cloning|shield_decoration|tipped_arrow|suspicious_stew|armor_dye|shulker_box_coloring/;

/**
 * Parses one recipe file. `id` is "namespace:path".
 * @returns normalized recipe or null when the recipe has no fixed output.
 */
export function parseRecipe(id, json) {
  if (!json || typeof json !== 'object') return null;
  const type = typeof json.type === 'string' ? ns(json.type) : '';
  if (!type || SPECIAL.test(type)) return null;

  let inputs = [];
  let outputs = [];
  let note;

  switch (type) {
    case 'minecraft:crafting_shaped':
    case 'create:mechanical_crafting':
      inputs = shaped(json);
      outputs = [result(json.result)];
      break;
    case 'minecraft:crafting_shapeless':
      inputs = merge(list(json.ingredients).map(ingredient));
      outputs = [result(json.result)];
      break;
    case 'minecraft:crafting_transmute':
      inputs = merge([ingredient(json.input), ingredient(json.material)]);
      outputs = [result(json.result)];
      break;
    case 'minecraft:smelting':
    case 'minecraft:blasting':
    case 'minecraft:smoking':
    case 'minecraft:campfire_cooking':
      inputs = merge([ingredient(json.ingredient)]);
      outputs = [result(json.result)];
      break;
    case 'minecraft:stonecutting': {
      inputs = merge([ingredient(json.ingredient)]);
      const r = result(json.result);
      if (r && json.count) r.count = json.count;
      outputs = [r];
      break;
    }
    case 'minecraft:smithing_transform':
      inputs = merge([ingredient(json.template), ingredient(json.base), ingredient(json.addition)]);
      outputs = [result(json.result)];
      break;
    case 'create:sequenced_assembly':
      return sequenced(id, type, json);
    default: {
      // Generic: Create processing recipes and most modded machines.
      const ins = json.ingredients ?? json.ingredient ?? json.input ?? json.inputs;
      const outs = json.results ?? json.result ?? json.output ?? json.outputs;
      if (ins == null || outs == null) return null;
      let ingList = Array.isArray(ins) ? ins : [ins];
      // Deployer recipes can keep the held item (e.g. a tool): it is not consumed.
      if ((json.keepHeldItem || json.keep_held_item) && ingList.length > 1) {
        note = 'keepHeld';
        ingList = ingList.slice(0, -1);
      }
      inputs = merge(ingList.map(ingredient));
      outputs = list(outs).map(result);
    }
  }

  outputs = outputs.filter(Boolean);
  inputs = inputs.filter(Boolean);
  if (!outputs.length) return null;

  const r = { id, type, inputs, outputs };
  const heat = json.heatRequirement || json.heat_requirement;
  if (heat && heat !== 'none') r.heat = heat;
  if (note) r.note = note;
  if (json.conditions || json['neoforge:conditions'] || json['forge:conditions'] || json['fabric:load_conditions']) r.conditional = true;
  return r;
}

function sequenced(id, type, json) {
  const loops = Math.max(1, json.loops ?? 1);
  const transitional = ingredient(json.transitionalItem || json.transitional_item);
  const base = ingredient(json.ingredient);
  if (!base) return null;
  const extra = [];
  for (const step of list(json.sequence)) {
    const ings = list(step.ingredients ?? step.ingredient).slice(1); // [0] is the transitional item
    const kept = step.keepHeldItem || step.keep_held_item;
    for (const ing of kept ? [] : ings) {
      const n = ingredient(ing);
      if (n && (!transitional || n.id !== transitional.id)) extra.push({ id: n.id, count: n.count * loops });
    }
  }
  const results = list(json.results).map((r) => ({ r: result(r), weight: (r && r.chance) || 1 })).filter((x) => x.r);
  if (!results.length) return null;
  const total = results.reduce((s, x) => s + x.weight, 0);
  const outputs = results.map((x, i) => ({
    id: x.r.id,
    count: x.r.count,
    ...(results.length > 1 ? { chance: x.weight / total } : {}),
    ...(i > 0 ? { byproduct: true } : {}),
  }));
  return { id, type, inputs: merge([base, ...extra]), outputs, loops };
}

/** Station label key for a recipe type. */
export function stationKey(type) {
  return 'station.' + type.replace(':', '.');
}
