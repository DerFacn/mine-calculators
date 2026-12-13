// In-browser unit tests. Open /tests/ from a local server (not shipped in the Docker image).
import { parseNBT, openZip, LongArray } from '../js/materials/binary.js';
import { countPacked, readSchematic } from '../js/materials/schematic.js';
import { blockToItems, parseBlockState } from '../js/materials/blockmap.js';
import { parseRecipe, ingredient } from '../js/materials/recipes.js';
import { buildRegistry, solve } from '../js/materials/solver.js';
import { STARTER_PACK } from '../js/materials/starter.js';
import { analyze, generatorOutput, proportionalMax, gearSpeed, encodeSetup, decodeSetup } from '../js/stress/calc.js';
import { newGenerator } from '../js/stress/data.js';
import { resolve as resolveModel } from '../js/materials/icons.js';

const results = [];
async function test(name, fn) {
  try { await fn(); results.push([name, true]); } catch (e) { results.push([name, false, e.stack || String(e)]); }
}
function eq(a, b, msg = '') {
  const A = JSON.stringify(a); const B = JSON.stringify(b);
  if (A !== B) throw new Error(`${msg} expected ${B}, got ${A}`);
}
const near = (a, b, msg = '') => { if (Math.abs(a - b) > 1e-6) throw new Error(`${msg} expected ${b}, got ${a}`); };

/* ---- tiny NBT writer for fixtures ---- */
class W {
  constructor() { this.b = []; }
  u8(v) { this.b.push(v & 255); }
  i16(v) { this.u8(v >> 8); this.u8(v); }
  i32(v) { this.u8(v >>> 24); this.u8(v >>> 16); this.u8(v >>> 8); this.u8(v); }
  str(s) { const e = new TextEncoder().encode(s); this.i16(e.length); e.forEach((x) => this.u8(x)); }
  bytes() { return new Uint8Array(this.b); }
}
// value tags: {t:'int',v}, {t:'str',v}, {t:'list',of,v:[]}, {t:'comp',v:{}}, {t:'longs',v:Uint32Array words}, {t:'bytes',v:[]}
const TYPE = { byte: 1, short: 2, int: 3, str: 8, list: 9, comp: 10, bytes: 7, ints: 11, longs: 12 };
function writeVal(w, node) {
  switch (node.t) {
    case 'byte': w.u8(node.v); break;
    case 'short': w.i16(node.v); break;
    case 'int': w.i32(node.v); break;
    case 'str': w.str(node.v); break;
    case 'bytes': w.i32(node.v.length); node.v.forEach((x) => w.u8(x)); break;
    case 'list': w.u8(TYPE[node.of]); w.i32(node.v.length); node.v.forEach((x) => writeVal(w, x)); break;
    case 'comp': for (const [k, x] of Object.entries(node.v)) { w.u8(TYPE[x.t]); w.str(k); writeVal(w, x); } w.u8(0); break;
    case 'longs': w.i32(node.v.length / 2); for (let i = 0; i < node.v.length; i += 2) { w.i32(node.v[i + 1]); w.i32(node.v[i]); } break;
  }
}
function nbt(rootValue) { const w = new W(); w.u8(10); w.str(''); writeVal(w, { t: 'comp', v: rootValue }); return w.bytes(); }
const I = (v) => ({ t: 'int', v });
const Str = (v) => ({ t: 'str', v });
const C = (v) => ({ t: 'comp', v });
const L = (of, v) => ({ t: 'list', of, v });
async function gzip(bytes) { return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()); }
async function deflateRaw(bytes) { return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer()); }
const fileOf = (bytes, name) => new File([bytes], name);

/* pack values tightly like Litematica */
function pack(values, bits) {
  const words = new Uint32Array(Math.ceil((values.length * bits) / 64) * 2);
  values.forEach((v, i) => {
    for (let k = 0; k < bits; k++) if ((v >> k) & 1) { const b = i * bits + k; words[b >> 5] |= 1 << (b & 31); }
  });
  return words;
}

await test('NBT parses basic compound', () => {
  const o = parseNBT(nbt({ a: I(5), s: Str('hi'), l: L('int', [I(1), I(2)]), c: C({ x: I(-3) }) }));
  eq(o.a, 5); eq(o.s, 'hi'); eq(o.l, [1, 2]); eq(o.c.x, -3);
});

await test('countPacked handles values spanning two longs', () => {
  const vals = Array.from({ length: 100 }, (_, i) => (i * 7) % 5);
  const counts = countPacked(new LongArray(pack(vals, 3)), 3, vals.length, 5);
  eq([...counts], [20, 20, 20, 20, 20]);
});

await test('Litematica file → items', async () => {
  const palette = [C({ Name: Str('minecraft:air') }), C({ Name: Str('minecraft:stone') }), C({ Name: Str('minecraft:oak_slab'), Properties: C({ type: Str('double') }) }), C({ Name: Str('minecraft:oak_door'), Properties: C({ half: Str('upper') }) }), C({ Name: Str('minecraft:wall_torch') })];
  const vals = []; // 4x4x4 = 64
  for (let i = 0; i < 64; i++) vals.push(i < 30 ? 1 : i < 40 ? 2 : i < 45 ? 3 : i < 47 ? 4 : 0);
  const bytes = await gzip(nbt({
    Metadata: C({ Name: Str('Test'), EnclosingSize: C({ x: I(4), y: I(4), z: I(4) }) }),
    Regions: C({ main: C({ Size: C({ x: I(4), y: I(-4), z: I(4) }), BlockStatePalette: L('comp', palette), BlockStates: { t: 'longs', v: pack(vals, 3) } }) }),
  }));
  const res = await readSchematic(fileOf(bytes, 'test.litematic'));
  eq(res.name, 'Test');
  eq(res.items, [{ id: 'minecraft:stone', count: 30 }, { id: 'minecraft:oak_slab', count: 20 }, { id: 'minecraft:torch', count: 2 }]);
});

await test('Structure .nbt (Create) → items', async () => {
  const bytes = await gzip(nbt({
    size: L('int', [I(2), I(1), I(1)]),
    palette: L('comp', [C({ Name: Str('create:andesite_encased_shaft') }), C({ Name: Str('create:cogwheel') })]),
    blocks: L('comp', [C({ state: I(0), pos: L('int', [I(0), I(0), I(0)]) }), C({ state: I(1), pos: L('int', [I(1), I(0), I(0)]) }), C({ state: I(1), pos: L('int', [I(1), I(0), I(0)]) })]),
  }));
  const res = await readSchematic(fileOf(bytes, 'x.nbt'));
  eq(res.items, [{ id: 'create:cogwheel', count: 2 }, { id: 'create:shaft', count: 1 }, { id: 'create:andesite_casing', count: 1 }]);
});

await test('Sponge v3 .schem → items (varints)', async () => {
  const data = [];
  for (let i = 0; i < 200; i++) data.push(1); // index 1
  data.push(0x80 | 2, 1); // varint 130
  const pal = { 'minecraft:air': I(0), 'minecraft:glass': I(1) };
  pal['minecraft:red_candle[candles=3,lit=false]'] = I(130);
  const bytes = await gzip(nbt({ Schematic: C({ Version: I(3), Width: { t: 'short', v: 1 }, Height: { t: 'short', v: 1 }, Length: { t: 'short', v: 201 }, Blocks: C({ Palette: C(pal), Data: { t: 'bytes', v: data } }) }) }));
  const res = await readSchematic(fileOf(bytes, 'x.schem'));
  eq(res.items, [{ id: 'minecraft:glass', count: 200 }, { id: 'minecraft:red_candle', count: 3 }]);
});

await test('block mapping specials', () => {
  eq(blockToItems('minecraft:potted_azalea_bush'), [{ id: 'minecraft:flower_pot', count: 1 }, { id: 'minecraft:azalea', count: 1 }]);
  eq(blockToItems('minecraft:oak_wall_sign'), [{ id: 'minecraft:oak_sign', count: 1 }]);
  eq(blockToItems('minecraft:skeleton_wall_skull'), [{ id: 'minecraft:skeleton_skull', count: 1 }]);
  eq(blockToItems('minecraft:red_bed', { part: 'head' }), []);
  eq(blockToItems('create:belt', { part: 'start' }), [{ id: 'create:shaft', count: 1 }, { id: 'create:belt_connector', count: 1 }]);
  eq(parseBlockState('a:b[x=1,y=z]'), { name: 'a:b', props: { x: '1', y: 'z' } });
});

await test('ZIP reader: stored + deflated entries', async () => {
  const enc = new TextEncoder();
  const files = [['data/create/recipe/a.json', enc.encode('{"type":"create:pressing","ingredients":[{"item":"minecraft:iron_ingot"}],"results":[{"id":"create:iron_sheet"}]}'), 8], ['readme.txt', enc.encode('hello'), 0]];
  const parts = []; const central = []; let off = 0;
  for (const [name, raw, method] of files) {
    const data = method ? await deflateRaw(raw) : raw;
    const nm = enc.encode(name);
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(8, method, true); lh.setUint32(18, data.length, true); lh.setUint32(22, raw.length, true); lh.setUint16(26, nm.length, true);
    parts.push(new Uint8Array(lh.buffer), nm, data);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(10, method, true); ch.setUint32(20, data.length, true); ch.setUint32(24, raw.length, true); ch.setUint16(28, nm.length, true); ch.setUint32(42, off, true);
    central.push(new Uint8Array(ch.buffer), nm);
    off += 30 + nm.length + data.length;
  }
  const cdSize = central.reduce((s, x) => s + x.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, cdSize, true); end.setUint32(16, off, true);
  const buf = await new Blob([...parts, ...central, new Uint8Array(end.buffer)]).arrayBuffer();
  const zip = openZip(buf);
  eq(zip.entries.map((e) => e.name), files.map((f) => f[0]));
  const json = JSON.parse(new TextDecoder().decode(await zip.read(zip.entries[0])));
  eq(parseRecipe('create:a', json).outputs, [{ id: 'create:iron_sheet', count: 1 }]);
  eq(new TextDecoder().decode(await zip.read(zip.entries[1])), 'hello');
});

await test('recipe parsing: vanilla 1.20 / 1.21 formats', () => {
  const shaped = parseRecipe('minecraft:piston', { type: 'minecraft:crafting_shaped', pattern: ['TTT', '#X#', '#R#'], key: { T: { tag: 'minecraft:planks' }, '#': { item: 'minecraft:cobblestone' }, X: { item: 'minecraft:iron_ingot' }, R: { item: 'minecraft:redstone' } }, result: { item: 'minecraft:piston' } });
  eq(shaped.inputs, [{ id: '#minecraft:planks', count: 3 }, { id: 'minecraft:cobblestone', count: 4 }, { id: 'minecraft:iron_ingot', count: 1 }, { id: 'minecraft:redstone', count: 1 }]);
  const new121 = parseRecipe('x:y', { type: 'minecraft:crafting_shapeless', ingredients: ['#minecraft:planks', 'minecraft:stick'], result: { id: 'minecraft:oak_button', count: 2 } });
  eq(new121.inputs, [{ id: '#minecraft:planks', count: 1 }, { id: 'minecraft:stick', count: 1 }]);
  eq(new121.outputs, [{ id: 'minecraft:oak_button', count: 2 }]);
  const smelt = parseRecipe('x:z', { type: 'minecraft:smelting', ingredient: [{ item: 'minecraft:raw_iron' }, { item: 'minecraft:iron_ore' }], result: 'minecraft:iron_ingot' });
  eq(smelt.inputs[0].id, '#any:minecraft:raw_iron|minecraft:iron_ore');
  eq(parseRecipe('x:s', { type: 'minecraft:crafting_special_bookcloning' }), null);
});

await test('recipe parsing: Create formats', () => {
  const mix = parseRecipe('create:mixing/brass', { type: 'create:mixing', ingredients: [{ tag: 'forge:ingots/copper' }, { tag: 'forge:ingots/zinc' }], results: [{ item: 'create:brass_ingot', count: 2 }], heatRequirement: 'heated' });
  eq(mix.heat, 'heated'); eq(mix.outputs, [{ id: 'create:brass_ingot', count: 2 }]);
  const comp = parseRecipe('a:b', { type: 'create:compacting', ingredients: [{ item: 'minecraft:flint' }, { fluid: 'minecraft:lava', amount: 100 }], results: [{ id: 'minecraft:andesite' }] });
  eq(comp.inputs[1], { id: 'fluid:minecraft:lava', count: 100 });
  const crush = parseRecipe('a:c', { type: 'create:crushing', ingredients: [{ item: 'minecraft:gravel' }], results: [{ item: 'minecraft:flint' }, { item: 'minecraft:clay_ball', chance: 0.1 }] });
  eq(crush.outputs[1], { id: 'minecraft:clay_ball', count: 1, chance: 0.1 });
  const dep = parseRecipe('a:d', { type: 'create:deploying', ingredients: [{ item: 'a:x' }, { tag: 'c:tools/wrench' }], results: [{ item: 'a:y' }], keepHeldItem: true });
  eq(dep.inputs, [{ id: 'a:x', count: 1 }]);
  const seq = parseRecipe('create:pm', { type: 'create:sequenced_assembly', ingredient: { item: 'create:golden_sheet' }, transitionalItem: { item: 'create:incomplete_precision_mechanism' }, loops: 5,
    sequence: [{ type: 'create:deploying', ingredients: [{ item: 'create:incomplete_precision_mechanism' }, { item: 'create:cogwheel' }] }, { type: 'create:filling', ingredients: [{ item: 'create:incomplete_precision_mechanism' }, { fluid: 'minecraft:water', amount: 50 }] }],
    results: [{ item: 'create:precision_mechanism', chance: 120 }, { item: 'create:golden_sheet', chance: 8 }] });
  eq(seq.inputs, [{ id: 'create:golden_sheet', count: 1 }, { id: 'create:cogwheel', count: 5 }, { id: 'fluid:minecraft:water', count: 250 }]);
  near(seq.outputs[0].chance, 120 / 128);
  eq(ingredient({ type: 'fluid_tag', fluid_tag: 'c:milk', amount: 250 }), { id: 'fluid:#c:milk', count: 250 });
});

await test('solver: defaults avoid ingot↔nugget/block loops', () => {
  const reg = buildRegistry([{ ...STARTER_PACK, enabled: true }]);
  const res = solve(reg, [{ id: 'create:andesite_alloy', count: 10 }], {});
  const raw = Object.fromEntries(res.raw.map((r) => [r.id, r.amount]));
  eq(raw['minecraft:andesite'], 20);
  eq(raw['minecraft:raw_iron'], 3); // 20 nuggets → 3 ingots
  eq(res.warnings.length, 0);
  const left = Object.fromEntries(res.leftovers.map((r) => [r.id, r.amount]));
  eq(left['minecraft:iron_nugget'], 7);
});

await test('solver: leftovers are whole items, chance outputs are listed apart', () => {
  const pack = { id: 't', enabled: true, names: {}, tags: {}, icons: {}, recipes: [
    { id: 't:crush', type: 'create:crushing', inputs: [{ id: 'minecraft:raw_gold', count: 1 }],
      outputs: [{ id: 'create:crushed_gold', count: 1 }, { id: 'create:crushed_gold', count: 1, chance: 0.75 }, { id: 'create:xp', count: 1, chance: 0.1 }] },
    { id: 't:shaft', type: 'minecraft:crafting_shaped', inputs: [{ id: 'create:alloy', count: 2 }], outputs: [{ id: 'create:shaft', count: 8 }] },
  ] };
  const reg = buildRegistry([pack]);
  const res = solve(reg, [{ id: 'create:crushed_gold', count: 7 }, { id: 'create:shaft', count: 10 }], {});
  const raw = Object.fromEntries(res.raw.map((r) => [r.id, r.amount]));
  eq(raw['minecraft:raw_gold'], 4); // 7 / 1.75 expected per run
  eq(raw['create:alloy'], 4);
  eq(res.leftovers, [{ id: 'create:shaft', amount: 6 }]);
  for (const l of res.leftovers) eq(Number.isInteger(l.amount), true);
  const by = Object.fromEntries(res.byproducts.map((b) => [b.id, b]));
  eq(by['create:xp'].max, 4);
  near(by['create:xp'].expected, 0.4);
  eq(by['create:crushed_gold'].max, 1); // 4 sure + up to 4 extra, 7 needed
});

await test('solver: overrides change the path (andesite via compacting)', () => {
  const reg = buildRegistry([{ ...STARTER_PACK, enabled: true }]);
  const res = solve(reg, [{ id: 'minecraft:andesite', count: 4 }], { 'minecraft:andesite': 'demo:andesite_from_flint' });
  const raw = Object.fromEntries(res.raw.map((r) => [r.id, r.amount]));
  eq(raw['fluid:minecraft:lava'], 400);
  eq(raw['minecraft:gravel'], 4);
  eq(raw['minecraft:flint'], 4);
});

await test('solver: user-forced loop is cut, not infinite', () => {
  const reg = buildRegistry([{ ...STARTER_PACK, enabled: true }]);
  const res = solve(reg, [{ id: 'minecraft:iron_ingot', count: 1 }], { 'minecraft:iron_ingot': 'demo:iron_ingot_from_nuggets', 'minecraft:iron_nugget': 'demo:iron_nugget' });
  if (!res.warnings.length) throw new Error('expected a cycle warning');
});

await test('solver: loop results do not leak to other branches (press needs iron block)', () => {
  const reg = buildRegistry([{ ...STARTER_PACK, enabled: true }]);
  const res = solve(reg, [{ id: 'create:mechanical_press', count: 1 }], {});
  const raw = Object.fromEntries(res.raw.map((r) => [r.id, r.amount]));
  eq(raw['create:mechanical_press'], undefined);
  eq(raw['minecraft:raw_iron'], 10); // 9 for the block + 1 for nuggets
});

await test('solver: tags resolve to a member', () => {
  const reg = buildRegistry([{ ...STARTER_PACK, enabled: true }]);
  const res = solve(reg, [{ id: 'minecraft:stick', count: 4 }], {});
  const raw = Object.fromEntries(res.raw.map((r) => [r.id, r.amount]));
  eq(raw['minecraft:oak_log'], 1);
});

await test('icon models: items are flat, blocks are cubes', () => {
  const models = new Map([
    ['minecraft:item/iron_ingot', { parent: 'minecraft:item/generated', textures: { layer0: 'minecraft:item/iron_ingot' } }],
    ['minecraft:item/stone', { parent: 'minecraft:block/stone' }],
    ['minecraft:block/stone', { parent: 'minecraft:block/cube_all', textures: { all: 'minecraft:block/stone' } }],
    ['minecraft:item/oak_log', { parent: 'minecraft:block/oak_log' }],
    ['minecraft:block/oak_log', { parent: 'block/cube_column', textures: { end: 'block/oak_log_top', side: 'block/oak_log' } }],
    ['minecraft:block/cube_column', { parent: 'block/cube', textures: { particle: '#side', north: '#side', east: '#side', up: '#end' } }],
  ]);
  eq(resolveModel('minecraft:item/iron_ingot', models), { kind: 'flat', layers: ['minecraft:item/iron_ingot'] });
  eq(resolveModel('minecraft:item/stone', models), { kind: 'cube', top: 'minecraft:block/stone', left: 'minecraft:block/stone', right: 'minecraft:block/stone' });
  eq(resolveModel('minecraft:item/oak_log', models), { kind: 'cube', top: 'minecraft:block/oak_log_top', left: 'minecraft:block/oak_log', right: 'minecraft:block/oak_log' });
});

await test('stress: steam, windmill, water wheel outputs', () => {
  eq(generatorOutput(newGenerator('steam_engine')).su, 6 * 16384);
  eq(generatorOutput({ ...newGenerator('steam_engine'), engines: 6, level: 4 }).su, 4 * 16384);
  const wm = generatorOutput(newGenerator('windmill_bearing'));
  eq([wm.rpm, wm.su], [8, 4096]);
  eq(generatorOutput({ ...newGenerator('windmill_bearing'), sails: 5 }).su, 0);
  eq(generatorOutput({ ...newGenerator('water_wheel'), count: 4 }).su, 1024);
});

await test('stress: analysis and max RPM', () => {
  const r = analyze({ generators: [{ type: 'raw_su', su: 1024, count: 1, rpm: 16 }], consumers: [{ type: 'mechanical_press', count: 1, rpm: 32, impact: 8 }, { type: 'encased_fan', count: 2, rpm: 64, impact: 2 }] });
  eq([r.demand, r.free], [512, 512]);
  near(r.sameRpm, 1024 / 12);
  near(r.rows[0].scaledMax, 64); near(r.rows[1].scaledMax, 128);
  near(r.rows[0].soloMax, 96);
  eq(r.rows[0].extra, 2);
  eq(gearSpeed(100, [16]), { rpm: 64, from: 16 });
  eq(proportionalMax([{ impact: 1, count: 1, rpm: 200 }, { impact: 1, count: 1, rpm: 10 }], 300), [256, 44]);
});

await test('stress: share link round-trip with unicode', () => {
  const s = { generators: [], consumers: [{ type: 'custom_consumer', label: 'Дробарка №1', count: 1, rpm: 1, impact: 1 }] };
  eq(decodeSetup(encodeSetup(s)), s);
});

/* ---- report ---- */
const out = document.getElementById('out');
const failed = results.filter((r) => !r[1]);
out.innerHTML = `<h2>${results.length - failed.length}/${results.length} passed</h2>` + results.map(([n, ok, err]) => `<div class="${ok ? 'ok' : 'bad'}">${ok ? '✔' : '✘'} ${n}${err ? `<pre>${err.replace(/</g, '&lt;')}</pre>` : ''}</div>`).join('');
window.__testResults = { passed: results.length - failed.length, failed: failed.map((f) => [f[0], f[2]]) };
