// Builds inventory-style item icons from the models and textures inside an
// imported jar: flat sprites for items, small isometric cubes for blocks.
// Nothing is bundled with the site; icons only come from the user's own files.

const SIZE = 32;

// Parents that render as a full cube in the inventory.
const CUBE_PARENT = /(^|:)block\/(cube|cube_all|cube_column|cube_column_horizontal|cube_bottom_top|cube_top|cube_mirrored_all|cube_directional|orientable|orientable_with_bottom|orientable_vertical|leaves|template_glazed_terracotta|slab|slab_top|stairs|inner_stairs|outer_stairs|template_piston|template_farmland|carpet)$/;
const FLAT_PARENT = /(^|:)(item\/(generated|handheld|handheld_rod|handheld_mace)|builtin\/generated)$/;
const CROSS_PARENT = /(^|:)block\/(cross|tinted_cross|flower_pot_cross|crop|stem_growth\d)$/;

// Textures that the game tints with biome colours.
const TINT = [
  [/grass_block_top|(^|\/)grass$|short_grass|tall_grass|fern|vine|lily_pad|sugar_cane/, [124, 189, 107]],
  [/(oak|jungle|acacia|dark_oak|mangrove)_leaves/, [119, 171, 47]],
  [/spruce_leaves/, [97, 153, 97]],
  [/birch_leaves/, [128, 167, 85]],
];

const norm = (id) => (id.includes(':') ? id : `minecraft:${id}`);

/** Finds the first model id inside a 1.21.4+ item definition. */
function modelFromItemDef(json) {
  let found = null;
  const walk = (x) => {
    if (found || !x || typeof x !== 'object') return;
    if (typeof x.model === 'string') { found = x.model; return; }
    for (const k of ['model', 'fallback', 'on_true', 'on_false', 'cases', 'entries', 'models']) {
      if (x[k]) Array.isArray(x[k]) ? x[k].forEach(walk) : walk(x[k]);
    }
  };
  walk(json);
  return found;
}

/**
 * @param zip      result of openZip()
 * @param onProgress (done, total)
 * @returns {Promise<Record<string,string>>} item id → data URL
 */
export async function buildIcons(zip, onProgress = () => {}) {
  if (typeof document === 'undefined' || typeof createImageBitmap === 'undefined') return {};
  const dec = new TextDecoder();
  const models = new Map(); // "ns:item/x" → json
  const itemDefs = new Map(); // "ns:x" → model id
  const textures = new Map(); // "ns:block/x" → entry
  const jobs = [];

  for (const e of zip.entries) {
    let m;
    if ((m = e.name.match(/^assets\/([^/]+)\/models\/((?:item|block)\/.+)\.json$/))) jobs.push(['model', `${m[1]}:${m[2]}`, e]);
    else if ((m = e.name.match(/^assets\/([^/]+)\/items\/(.+)\.json$/))) jobs.push(['def', `${m[1]}:${m[2]}`, e]);
    else if ((m = e.name.match(/^assets\/([^/]+)\/textures\/(.+)\.png$/))) textures.set(`${m[1]}:${m[2]}`, e);
  }

  for (let i = 0; i < jobs.length; i += 64) {
    await Promise.all(jobs.slice(i, i + 64).map(async ([kind, id, e]) => {
      try {
        const json = JSON.parse(dec.decode(await zip.read(e)));
        if (kind === 'model') models.set(id, json);
        else {
          const mid = modelFromItemDef(json);
          if (mid) itemDefs.set(id, norm(mid));
        }
      } catch { /* ignore broken files */ }
    }));
  }

  // Which items exist: item definitions (1.21.4+) and item models.
  const items = new Map();
  for (const [id] of models) {
    const m = id.match(/^([^:]+):item\/([^/]+)$/);
    if (m) items.set(`${m[1]}:${m[2]}`, id);
  }
  for (const [id, mid] of itemDefs) items.set(id, mid);

  const plans = [];
  for (const [itemId, modelId] of items) {
    const plan = resolve(modelId, models);
    if (plan) plans.push([itemId, plan]);
  }

  const bitmaps = new Map();
  const getBitmap = async (tex) => {
    if (!tex) return null;
    const key = norm(tex);
    if (bitmaps.has(key)) return bitmaps.get(key);
    const entry = textures.get(key);
    let bmp = null;
    if (entry) {
      try { bmp = await createImageBitmap(new Blob([await zip.read(entry)], { type: 'image/png' })); } catch { bmp = null; }
      if (bmp) bmp = tinted(bmp, key);
    }
    bitmaps.set(key, bmp);
    return bmp;
  };

  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const out = {};

  for (let i = 0; i < plans.length; i++) {
    const [itemId, plan] = plans[i];
    try {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, SIZE, SIZE);
      ctx.imageSmoothingEnabled = false;
      let drawn = false;
      if (plan.kind === 'cube') {
        const [top, left, right] = await Promise.all([getBitmap(plan.top), getBitmap(plan.left), getBitmap(plan.right)]);
        if (top && left && right) {
          drawFace(ctx, top, [1, -0.5, 1, 0.5, 0, 8], 0);
          drawFace(ctx, left, [1, 0.5, 0, 1, 0, 8], 0.18);
          drawFace(ctx, right, [1, -0.5, 0, 1, 16, 16], 0.36);
          drawn = true;
        }
      } else {
        for (const layer of plan.layers) {
          const bmp = await getBitmap(layer);
          if (!bmp) continue;
          const s = bmp.width;
          ctx.drawImage(bmp, 0, 0, s, s, 0, 0, SIZE, SIZE);
          drawn = true;
        }
      }
      if (drawn) out[itemId] = canvas.toDataURL('image/png');
    } catch { /* skip this icon */ }
    if (i % 100 === 0) onProgress(i, plans.length);
  }
  bitmaps.forEach((b) => b?.close?.());
  return out;
}

/** Face of an isometric cube: texture (16×16 units) mapped by an affine transform. */
function drawFace(ctx, bmp, [a, b, c, d, e, f], shade) {
  const s = bmp.width; // animated textures are vertical strips: use the first frame
  const k = 16 / s;
  ctx.setTransform(a * k, b * k, c * k, d * k, e, f);
  ctx.drawImage(bmp, 0, 0, s, s, 0, 0, s, s);
  if (shade) {
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = `rgba(0,0,0,${shade})`;
    ctx.fillRect(0, 0, s, s);
    ctx.globalCompositeOperation = 'source-over';
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

/** Biome-tinted textures (grass, leaves) are grey in the jar: colour them. */
function tinted(bmp, texId) {
  const t = TINT.find(([re]) => re.test(texId));
  if (!t) return bmp;
  const c = document.createElement('canvas');
  c.width = bmp.width;
  c.height = bmp.height;
  const g = c.getContext('2d');
  g.drawImage(bmp, 0, 0);
  g.globalCompositeOperation = 'multiply';
  g.fillStyle = `rgb(${t[1].join(',')})`;
  g.fillRect(0, 0, c.width, c.height);
  g.globalCompositeOperation = 'destination-in';
  g.drawImage(bmp, 0, 0); // restore the original transparency
  return c;
}

/** Follows the parent chain of a model and decides how to draw it. */
export function resolve(modelId, models) {
  const textures = {};
  const chain = [];
  let id = norm(modelId);
  for (let depth = 0; id && depth < 24; depth++) {
    chain.push(id);
    const m = models.get(id);
    if (!m) break;
    for (const [k, v] of Object.entries(m.textures || {})) if (!(k in textures)) textures[k] = v;
    id = m.parent ? norm(m.parent) : null;
  }
  const tex = (...keys) => {
    for (const k of keys) {
      let v = textures[k];
      for (let i = 0; i < 8 && typeof v === 'string' && v.startsWith('#'); i++) v = textures[v.slice(1)];
      if (typeof v === 'string' && !v.startsWith('#')) return norm(v);
    }
    return null;
  };

  if (textures.layer0 || chain.some((c) => FLAT_PARENT.test(c))) {
    const layers = [];
    for (let i = 0; i < 5; i++) { const t = tex('layer' + i); if (t) layers.push(t); }
    if (!layers.length) { const p = tex('particle'); if (p) layers.push(p); }
    return layers.length ? { kind: 'flat', layers } : null;
  }
  if (chain.some((c) => CROSS_PARENT.test(c))) {
    const t = tex('cross', 'plant', 'crop', 'stem', 'particle');
    return t ? { kind: 'flat', layers: [t] } : null;
  }
  const has = (k) => typeof textures[k] === 'string';
  const isCube = chain.some((c) => CUBE_PARENT.test(c)) || ((has('top') || has('end') || has('up')) && (has('side') || has('north')));
  const top = tex('up', 'top', 'end', 'all', 'texture', 'side', 'particle');
  const left = tex('north', 'front', 'side', 'all', 'texture', 'particle');
  const right = tex('east', 'side', 'all', 'texture', 'particle');
  if (isCube && top && left && right) return { kind: 'cube', top, left, right };
  const flat = tex('particle', 'texture', 'all', 'side', 'top');
  return flat ? { kind: 'flat', layers: [flat] } : null;
}
