// Turns a placed block state into the items needed to place it.
// Covers vanilla special cases and common Create blocks; everything else maps
// block id → item id with the same name.

const SKIP = new Set([
  'air', 'cave_air', 'void_air', 'water', 'lava', 'bubble_column', 'fire', 'soul_fire',
  'nether_portal', 'end_portal', 'end_gateway', 'moving_piston', 'piston_head', 'frosted_ice',
  'tall_seagrass', 'structure_void',
]);

const RENAME = {
  wall_torch: 'torch',
  redstone_wire: 'redstone',
  tripwire: 'string',
  cocoa: 'cocoa_beans',
  carrots: 'carrot',
  potatoes: 'potato',
  beetroots: 'beetroot_seeds',
  wheat: 'wheat_seeds',
  pumpkin_stem: 'pumpkin_seeds',
  attached_pumpkin_stem: 'pumpkin_seeds',
  melon_stem: 'melon_seeds',
  attached_melon_stem: 'melon_seeds',
  torchflower_crop: 'torchflower_seeds',
  pitcher_crop: 'pitcher_pod',
  sweet_berry_bush: 'sweet_berries',
  bamboo_sapling: 'bamboo',
  kelp_plant: 'kelp',
  cave_vines: 'glow_berries',
  cave_vines_plant: 'glow_berries',
  twisting_vines_plant: 'twisting_vines',
  weeping_vines_plant: 'weeping_vines',
  big_dripleaf_stem: 'big_dripleaf',
  farmland: 'dirt',
  dirt_path: 'dirt',
  water_cauldron: 'cauldron',
  lava_cauldron: 'cauldron',
  powder_snow_cauldron: 'cauldron',
  powder_snow: 'powder_snow_bucket',
};

const WALL_SUFFIXES = ['_wall_torch', '_wall_sign', '_wall_hanging_sign', '_wall_banner', '_wall_head', '_wall_skull', '_wall_fan'];

const COUNT_PROPS = { candles: 1, pickles: 1, eggs: 1, layers: 1, flower_amount: 1, segment_amount: 1 };

/** Parses "minecraft:oak_stairs[facing=north,half=bottom]" into { name, props }. */
export function parseBlockState(s) {
  const i = s.indexOf('[');
  if (i < 0) return { name: s, props: {} };
  const props = {};
  for (const kv of s.slice(i + 1, s.lastIndexOf(']')).split(',')) {
    const [k, v] = kv.split('=');
    if (k) props[k.trim()] = (v || '').trim();
  }
  return { name: s.slice(0, i), props };
}

/** @returns {{id: string, count: number}[]} items for ONE block of this state */
export function blockToItems(fullName, props = {}) {
  const [ns, path] = fullName.includes(':') ? fullName.split(':') : ['minecraft', fullName];
  if (SKIP.has(path) && ns === 'minecraft') return [];

  // Two-block structures: only count one half.
  if (props.half === 'upper') return [];
  if (props.part === 'head' && path.endsWith('_bed')) return [];

  // Create
  if (ns === 'create') {
    const enc = path.match(/^(andesite|brass)_encased_(shaft|cogwheel|large_cogwheel)$/);
    if (enc) return [{ id: `create:${enc[2]}`, count: 1 }, { id: `create:${enc[1]}_casing`, count: 1 }];
    if (path === 'belt') {
      const items = [];
      if (props.part && props.part !== 'middle') items.push({ id: 'create:shaft', count: 1 });
      if (props.part === 'start') items.push({ id: 'create:belt_connector', count: 1 });
      return items;
    }
    if (path === 'encased_fluid_pipe') return [{ id: 'create:fluid_pipe', count: 1 }, { id: 'create:copper_casing', count: 1 }];
    if (path === 'glass_fluid_pipe') return [{ id: 'create:fluid_pipe', count: 1 }];
    if (path === 'powered_shaft') return [{ id: 'create:shaft', count: 1 }];
    if (path === 'water_wheel_structure' || path === 'shaft_structure') return [];
  }

  let item = path;
  if (ns === 'minecraft' && RENAME[path]) item = RENAME[path];
  else {
    const suf = WALL_SUFFIXES.find((s) => path.endsWith(s));
    if (suf) item = path.slice(0, -suf.length) + suf.replace('_wall', '');
  }

  if (ns === 'minecraft' && path.startsWith('potted_')) {
    let plant = path.slice(7);
    if (plant === 'azalea_bush') plant = 'azalea';
    if (plant === 'flowering_azalea_bush') plant = 'flowering_azalea';
    return [{ id: 'minecraft:flower_pot', count: 1 }, { id: `minecraft:${plant}`, count: 1 }];
  }
  if (ns === 'minecraft' && path.endsWith('candle_cake')) {
    const candle = path === 'candle_cake' ? 'candle' : path.replace('_cake', '');
    return [{ id: 'minecraft:cake', count: 1 }, { id: `minecraft:${candle}`, count: 1 }];
  }

  let count = 1;
  if (props.type === 'double' && path.endsWith('_slab')) count = 2;
  for (const k of Object.keys(COUNT_PROPS)) {
    if (props[k] != null && /^\d+$/.test(props[k])) count = Math.max(1, parseInt(props[k], 10));
  }
  return [{ id: `${ns}:${item}`, count }];
}
