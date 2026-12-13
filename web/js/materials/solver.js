// Registry of all enabled packs + the material solver.
//
// Every item in the production tree gets a "choice":
//   'raw'      – treat it as a base resource (mine it, farm it, buy it...)
//   recipe id  – craft it with that recipe
//   member id  – for tags like #minecraft:planks, which concrete item to use
// The user can override any choice; everything else gets a sensible default.

const BASE = new Set([
  'cobblestone', 'cobbled_deepslate', 'deepslate', 'andesite', 'diorite', 'granite', 'tuff', 'calcite', 'dripstone_block',
  'dirt', 'sand', 'red_sand', 'gravel', 'clay_ball', 'clay', 'netherrack', 'soul_sand', 'soul_soil', 'basalt', 'blackstone',
  'end_stone', 'obsidian', 'ice', 'snowball', 'flint', 'coal', 'charcoal', 'diamond', 'emerald', 'redstone', 'lapis_lazuli',
  'quartz', 'amethyst_shard', 'glowstone_dust', 'raw_iron', 'raw_gold', 'raw_copper', 'ancient_debris', 'netherite_scrap',
  'string', 'leather', 'feather', 'bone', 'gunpowder', 'slime_ball', 'ender_pearl', 'blaze_rod', 'ink_sac', 'egg',
  'kelp', 'wheat', 'sugar_cane', 'bamboo', 'cactus', 'nether_wart', 'honeycomb', 'apple', 'carrot', 'potato', 'pumpkin',
  'melon_slice', 'cocoa_beans', 'white_wool', 'prismarine_shard', 'prismarine_crystals', 'shulker_shell', 'nether_star',
  'raw_zinc', 'cinder_flour', 'water_bucket', 'lava_bucket', 'milk_bucket', 'mud', 'moss_block', 'scoria', 'limestone',
]);

/** Is this a natural / gathered resource by default? */
export function isBaseByDefault(id) {
  if (id.startsWith('fluid:')) return true;
  const path = id.slice(id.indexOf(':') + 1);
  if (BASE.has(path)) return true;
  if (/_ore$|^raw_|_log$|_stem$|_sapling$|_seeds$|_leaves$/.test(path) && !path.startsWith('stripped_')) return true;
  return false;
}

export function humanize(id) {
  let s = id.replace(/^fluid:/, '').replace(/^#any:/, '').replace(/^#/, '');
  s = s.split('|').map((x) => x.slice(x.indexOf(':') + 1).split('/').pop()).join(' / ');
  return s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export function buildRegistry(packs) {
  const recipes = new Map();
  const tagsRaw = new Map();
  const names = { en: new Map(), uk: new Map() };
  const icons = new Map();

  for (const p of packs) {
    if (!p.enabled) continue;
    for (const r of p.recipes) recipes.set(r.id, r);
    for (const [t, vals] of Object.entries(p.tags || {})) {
      const set = tagsRaw.get(t) || new Set();
      vals.forEach((v) => set.add(v));
      tagsRaw.set(t, set);
    }
    for (const l of ['en', 'uk']) for (const [k, v] of Object.entries(p.names?.[l] || {})) names[l].set(k, v);
    for (const [k, v] of Object.entries(p.icons || {})) icons.set(k, v);
  }

  const byOutput = new Map();
  const known = new Set();
  for (const r of recipes.values()) {
    for (const o of r.outputs) {
      if (!byOutput.has(o.id)) byOutput.set(o.id, []);
      const arr = byOutput.get(o.id);
      if (!arr.includes(r)) arr.push(r);
      known.add(o.id);
    }
    for (const i of r.inputs) if (!i.id.startsWith('#')) known.add(i.id);
  }
  for (const l of ['en', 'uk']) for (const k of names[l].keys()) if (!k.startsWith('#') && !k.startsWith('fluid:')) known.add(k);

  const tagMemo = new Map();
  function tagMembers(tag) {
    if (tagMemo.has(tag)) return tagMemo.get(tag);
    let out;
    if (tag.startsWith('#any:')) {
      out = tag.slice(5).split('|');
    } else if (tag.startsWith('fluid:#')) {
      out = ['fluid:' + tag.slice(7)];
    } else {
      const seen = new Set();
      const res = new Set();
      const walk = (t) => {
        if (seen.has(t)) return;
        seen.add(t);
        for (const v of tagsRaw.get(t) || []) {
          if (v.startsWith('#')) walk(v.slice(1));
          else res.add(v);
        }
      };
      walk(tag.slice(1));
      out = [...res];
      // Common "c:" / "forge:" tags are defined by the mod loader, which is
      // usually not imported: guess their members from item names.
      if (!out.length) out = guessTagMembers(tag.slice(1));
    }
    // Prefer gathered resources, then vanilla items, then anything with a recipe.
    out.sort((a, b) => score(a) - score(b));
    tagMemo.set(tag, out);
    return out;
  }
  // Oak is the game's "default" wood, so prefer it among equal choices.
  const score = (id) => (isBaseByDefault(id) ? 0 : 4) + (id.startsWith('minecraft:') ? 0 : 2) - (byOutput.has(id) ? 1 : 0) - (/:(stripped_)?oak_/.test(id) ? 0.5 : 0);

  let pathIndex = null;
  function guessTagMembers(tag) {
    if (!pathIndex) {
      pathIndex = new Map();
      for (const id of known) {
        if (id.startsWith('fluid:')) continue;
        const p = id.slice(id.indexOf(':') + 1);
        if (!pathIndex.has(p)) pathIndex.set(p, []);
        pathIndex.get(p).push(id);
      }
    }
    const path = tag.slice(tag.indexOf(':') + 1);
    const sing = (w) => w.replace(/ies$/, 'y').replace(/(ch|sh|x)es$/, '$1').replace(/s$/, '');
    const found = [];
    const take = (p) => { for (const id of pathIndex.get(p) || []) if (!found.includes(id)) found.push(id); };
    const parts = path.split('/');
    if (parts.length === 2) {
      const [group, mat] = parts;
      if (group === 'storage_blocks') take(`${mat}_block`);
      if (group === 'raw_materials') take(`raw_${mat}`);
      if (group === 'raw_storage_blocks') take(`raw_${mat}_block`);
      if (group === 'gems' || group === 'dusts' && mat === 'redstone') take(mat);
      take(`${mat}_${sing(group)}`);
      if (mat === 'gold') take(`golden_${sing(group)}`);
      if (group === 'plates') { take(`${mat}_sheet`); if (mat === 'gold') take('golden_sheet'); }
    } else if (parts.length === 1) {
      const words = sing(path).split('_');
      for (const [p] of pathIndex) {
        const pw = p.split('_');
        if (words.every((w) => pw.includes(w)) && pw[pw.length - 1] === words[words.length - 1]) take(p);
        if (found.length >= 40) break;
      }
    }
    return found;
  }

  function name(id, lang) {
    const n = names[lang]?.get(id) ?? names.en.get(id);
    if (n) return n;
    // Fluids are usually named by their block ("block.minecraft.lava").
    if (id.startsWith('fluid:') && !id.startsWith('fluid:#')) return name(id.slice(6), lang);
    if (id.startsWith('#any:')) return id.slice(5).split('|').map((x) => name(x, lang)).join(' / ');
    return humanize(id);
  }

  return {
    recipes, byOutput, tagMembers, name, icons,
    icon: (id) => icons.get(id) || null,
    hasName: (id) => names.en.has(id) || names.uk.has(id),
    allItems: () => [...known],
    stats: { recipes: recipes.size, items: known.size, tags: tagsRaw.size },
  };
}

const TYPE_COST = {
  'minecraft:crafting_shaped': 1, 'minecraft:crafting_shapeless': 1, 'minecraft:crafting_transmute': 1,
  'minecraft:smelting': 1.5, 'minecraft:smithing_transform': 1.5, 'minecraft:stonecutting': 2,
  'minecraft:blasting': 2.2, 'minecraft:smoking': 2.5, 'minecraft:campfire_cooking': 3,
};
const typeCost = (t) => TYPE_COST[t] ?? (t.startsWith('create:') ? 2 : 3);
const INF = 1e6;
const CYCLE_RAW = 500;

/** Expected amount of `id` produced by one run of `recipe`. */
export function yieldOf(recipe, id) {
  return recipe.outputs.filter((o) => o.id === id).reduce((s, o) => s + o.count * (o.chance ?? 1), 0);
}

/**
 * Picks default choices. `overrides` is { [id]: 'raw' | recipeId | memberId }.
 *
 * Cost-based search over the recipe graph. Loops (ingot ↔ block, ingot ↔ nugget)
 * are detected with an explicit stack: a result that depends on an item still
 * being evaluated higher up (its `dep` level) is only cached until that item
 * is finished, so it never leaks into unrelated parts of the tree.
 */
export function createPlanner(reg, overrides = {}) {
  const memo = new Map(); // exact results
  const local = new Map(); // results that depend on an item still on the stack
  let buckets = []; // buckets[level] = ids in `local` depending on that level
  const level = new Map(); // id → stack level while being evaluated
  let budget = 0;
  const CLEAN = Infinity;

  function finish(id, lvl, res) {
    // Everything that depended on this item being "in progress" is now stale.
    for (const x of buckets[lvl] || []) local.delete(x);
    buckets[lvl] = [];
    level.delete(id);
    return store(id, res, lvl);
  }

  function store(id, res, lvl) {
    if (res.dep >= lvl) memo.set(id, { ...res, dep: CLEAN });
    else {
      local.set(id, res);
      (buckets[res.dep] ||= []).push(id);
    }
    return res;
  }

  function evalNode(id, lvl) {
    if (memo.has(id)) return memo.get(id);
    if (local.has(id)) return local.get(id);
    if (level.has(id)) return { cost: INF, choice: 'raw', dep: level.get(id) };
    const ov = overrides[id];
    const leaf = (cost) => store(id, { cost, choice: 'raw', dep: CLEAN }, lvl);
    if (ov === 'raw') return leaf(0);

    if (id.startsWith('#') || id.startsWith('fluid:#')) {
      const members = reg.tagMembers(id);
      if (!members.length) return leaf(6);
      const cands = ov && members.includes(ov) ? [ov] : members.slice(0, 8);
      level.set(id, lvl);
      let best = null;
      let dep = CLEAN;
      for (const m of cands) {
        const e = evalNode(m, lvl + 1);
        dep = Math.min(dep, e.dep);
        if (!best || e.cost < best.cost) best = { cost: e.cost, member: m };
      }
      return finish(id, lvl, { cost: best.cost, choice: best.member, dep });
    }

    const recipes = reg.byOutput.get(id) || [];
    // Items with no recipe and no name usually come from mods that are not loaded
    // (compat recipes), so make them a last resort.
    if (!ov && (!recipes.length || isBaseByDefault(id))) return leaf(recipes.length ? 0 : reg.hasName(id) ? 1 : 6);
    if (lvl > 40 || --budget < 0) return { cost: 50, choice: 'raw', dep: -1 };

    let cands = ov ? recipes.filter((r) => r.id === ov) : recipes;
    if (!cands.length) cands = recipes;
    if (cands.length > 16) cands = [...cands].sort((a, b) => typeCost(a.type) - typeCost(b.type)).slice(0, 16);

    level.set(id, lvl);
    let best = null;
    let dep = CLEAN;
    for (const r of cands) {
      const y = yieldOf(r, id);
      if (y <= 0) continue;
      // Small tie-breaker: fewer input items per output is better.
      const qty = r.inputs.reduce((s, i) => s + (i.id.startsWith('fluid:') ? i.count / 1000 : i.count), 0) / y;
      let c = typeCost(r.type) + (r.conditional ? 0.5 : 0) + (y < 1 ? 2 : 0) + (r.outputs[0].id !== id ? 3 : 0) + Math.min(1, qty * 0.02);
      for (const inp of r.inputs) {
        const e = evalNode(inp.id, lvl + 1);
        dep = Math.min(dep, e.dep);
        c += e.cost;
        if (c >= INF) break;
      }
      if (!best || c < best.cost) best = { cost: c, r };
    }
    // Every way to make it loops back to itself: treat it as gathered.
    if (!best || (best.cost >= CYCLE_RAW && !ov)) return finish(id, lvl, { cost: CYCLE_RAW, choice: 'raw', dep });
    return finish(id, lvl, { cost: Math.min(best.cost, INF), choice: best.r.id, dep });
  }

  const run = (id) => {
    budget = 20000;
    local.clear();
    buckets = [];
    return evalNode(id, 0);
  };

  return {
    choice(id) {
      if (overrides[id] != null) {
        const ov = overrides[id];
        if (ov === 'raw') return 'raw';
        if (id.startsWith('#') || id.startsWith('fluid:#')) {
          if (reg.tagMembers(id).includes(ov)) return ov;
        } else if (reg.recipes.has(ov)) return ov;
      }
      return run(id).choice;
    },
    /** Debug helper: { cost, choice } for an item. */
    explain: run,
  };
}

/**
 * @param reg registry
 * @param targets [{ id, count }]
 * @param overrides { [id]: choice }
 * @returns { raw: [{id, amount}], steps: [...], leftovers: [{id, amount}] (whole items),
 *            byproducts: [{id, expected, max}] (outputs that depend on chance), warnings: [] }
 */
export function solve(reg, targets, overrides = {}) {
  const planner = createPlanner(reg, overrides);
  const choiceOf = new Map();
  const state = new Map();
  const order = [];
  const cut = new Set();
  const warnings = [];

  const childrenOf = (id, ch) => {
    if (ch === 'raw') return [];
    if (id.startsWith('#') || id.startsWith('fluid:#')) return [ch];
    const r = reg.recipes.get(ch);
    return r ? r.inputs.map((i) => i.id) : [];
  };

  // Iterative DFS (deep mod trees can overflow the call stack).
  for (const t of targets) {
    if (state.has(t.id)) continue;
    const stack = [{ id: t.id, kids: null, i: 0 }];
    state.set(t.id, 1);
    while (stack.length) {
      const top = stack[stack.length - 1];
      if (!top.kids) {
        const ch = planner.choice(top.id);
        choiceOf.set(top.id, ch);
        top.kids = childrenOf(top.id, ch);
      }
      if (top.i < top.kids.length) {
        const k = top.kids[top.i++];
        const st = state.get(k);
        if (st === 1) {
          cut.add(top.id + '>' + k);
          warnings.push({ key: 'mat.warn.cycle', vars: { a: top.id, b: k } });
        } else if (!st) {
          state.set(k, 1);
          stack.push({ id: k, kids: null, i: 0 });
        }
      } else {
        state.set(top.id, 2);
        order.push(top.id);
        stack.pop();
      }
    }
  }

  const demand = new Map();
  const surplus = new Map();
  const raw = new Map();
  const maybe = new Map();
  const steps = [];
  const add = (m, k, v) => m.set(k, (m.get(k) || 0) + v);
  for (const t of targets) add(demand, t.id, t.count);

  const topo = [...order].reverse();
  for (const id of topo) {
    let d = demand.get(id) || 0;
    if (d <= 1e-9) continue;
    const s = surplus.get(id) || 0;
    const use = Math.min(s, d);
    if (use > 0) { surplus.set(id, s - use); d -= use; }
    if (d <= 1e-9) continue;
    const ch = choiceOf.get(id);

    if (!ch || ch === 'raw') { add(raw, id, d); continue; }
    if (id.startsWith('#') || id.startsWith('fluid:#')) {
      steps.push({ kind: 'tag', id, member: ch, amount: d });
      if (cut.has(id + '>' + ch)) add(raw, ch, d);
      else add(demand, ch, d);
      continue;
    }
    const r = reg.recipes.get(ch);
    const y = yieldOf(r, id);
    const crafts = Math.ceil(d / y - 1e-9);
    steps.push({ kind: 'recipe', id, recipe: r, crafts, amount: d });
    // Guaranteed outputs give whole items that later steps can use. Outputs with a
    // chance (crushing extras, sequenced assembly junk) only count as possible by-products.
    const outs = new Map();
    for (const o of r.outputs) {
      const e = outs.get(o.id) || { g: 0, exp: 0, max: 0 };
      if (o.chance == null || o.chance >= 1) e.g += crafts * o.count;
      else { e.exp += crafts * o.count * o.chance; e.max += crafts * o.count; }
      outs.set(o.id, e);
    }
    for (const [oid, e] of outs) {
      const need = oid === id ? d : 0;
      const sure = Math.max(0, e.g - need);
      if (sure > 0) add(surplus, oid, sure);
      const short = Math.max(0, need - e.g); // the part of the demand covered by luck
      const exp = Math.max(0, e.exp - short);
      const max = Math.max(0, e.max - short);
      if (max > 0) {
        const m = maybe.get(oid) || { expected: 0, max: 0 };
        m.expected += exp; m.max += max;
        maybe.set(oid, m);
      }
    }
    for (const inp of r.inputs) {
      const need = crafts * inp.count;
      if (cut.has(id + '>' + inp.id)) add(raw, inp.id, need);
      else add(demand, inp.id, need);
    }
  }

  // Build order: leaves first.
  const pos = new Map(order.map((id, i) => [id, i]));
  steps.sort((a, b) => pos.get(a.id) - pos.get(b.id));

  const toList = (m) => [...m.entries()].filter(([, v]) => v > 1e-6).map(([id, amount]) => ({ id, amount })).sort((a, b) => b.amount - a.amount);
  const byproducts = [...maybe.entries()].map(([id, m]) => ({ id, expected: m.expected, max: Math.floor(m.max + 1e-9) }))
    .filter((b) => b.max > 0).sort((a, b) => b.expected - a.expected);
  return { raw: toList(raw), steps, leftovers: toList(surplus), byproducts, warnings };
}
