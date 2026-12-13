// Reads schematic files and counts blocks.
//   .litematic  – Litematica
//   .nbt        – vanilla structure files, also used by Create schematics
//   .schem      – Sponge schematic v2/v3 (WorldEdit)
import { maybeGunzip, parseNBT, LongArray } from './binary.js';
import { blockToItems, parseBlockState } from './blockmap.js';

export async function readSchematic(file) {
  const raw = new Uint8Array(await file.arrayBuffer());
  const nbt = parseNBT(await maybeGunzip(raw));
  const ext = (file.name.split('.').pop() || '').toLowerCase();

  let res;
  if (nbt.Regions) res = readLitematic(nbt);
  else if (nbt.blocks && (nbt.palette || nbt.palettes)) res = readStructure(nbt);
  else if (nbt.Schematic || nbt.BlockData || nbt.Palette) res = readSponge(nbt.Schematic || nbt);
  else if (nbt.Blocks && nbt.Data) throw new Error('legacy');
  else throw new Error('unknown');

  res.fileName = file.name;
  res.ext = ext;
  return finalize(res);
}

/** Counts packed palette indices: litematica packs values tightly across longs. */
export function countPacked(longs, bits, volume, paletteSize) {
  const counts = new Float64Array(paletteSize);
  const w = longs instanceof LongArray ? longs.words : longs;
  const mask = bits >= 32 ? 0xffffffff : (1 << bits) - 1;
  for (let i = 0; i < volume; i++) {
    const b = i * bits;
    const wi = Math.floor(b / 32);
    const o = b % 32;
    let v = w[wi] >>> o;
    if (o + bits > 32) v |= w[wi + 1] << (32 - o);
    v = (v & mask) >>> 0;
    if (v < paletteSize) counts[v]++;
  }
  return counts;
}

function stateKey(entry) {
  const props = entry.Properties || {};
  return { name: entry.Name, props };
}

function readLitematic(nbt) {
  const states = [];
  let size = null;
  for (const region of Object.values(nbt.Regions)) {
    const s = region.Size || { x: 0, y: 0, z: 0 };
    const volume = Math.abs(s.x * s.y * s.z);
    const palette = region.BlockStatePalette || [];
    if (!volume || !palette.length) continue;
    const bits = Math.max(2, 32 - Math.clz32(palette.length - 1));
    const counts = countPacked(region.BlockStates, bits, volume, palette.length);
    palette.forEach((p, i) => { if (counts[i]) states.push({ ...stateKey(p), count: counts[i] }); });
  }
  const m = nbt.Metadata || {};
  if (m.EnclosingSize) size = m.EnclosingSize;
  return { format: 'Litematica', name: m.Name || '', author: m.Author || '', size, states };
}

function readStructure(nbt) {
  const palette = nbt.palette || (nbt.palettes && nbt.palettes[0]) || [];
  const counts = new Float64Array(palette.length);
  for (const b of nbt.blocks) if (b.state < palette.length) counts[b.state]++;
  const states = [];
  palette.forEach((p, i) => { if (counts[i]) states.push({ ...stateKey(p), count: counts[i] }); });
  const sz = nbt.size;
  return {
    format: 'Structure NBT (vanilla / Create)',
    name: '',
    author: nbt.author || '',
    size: sz ? { x: sz[0], y: sz[1], z: sz[2] } : null,
    states,
  };
}

function readSponge(s) {
  const blocks = s.Blocks || s; // v3 keeps palette+data in "Blocks"
  const palette = blocks.Palette || {};
  const data = blocks.Data || blocks.BlockData;
  if (!data) throw new Error('unknown');
  const byIndex = [];
  for (const [state, idx] of Object.entries(palette)) byIndex[idx] = state;
  const counts = new Float64Array(byIndex.length);
  const bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  let i = 0;
  while (i < bytes.length) {
    let value = 0;
    let shift = 0;
    let b;
    do {
      b = bytes[i++];
      value |= (b & 0x7f) << shift;
      shift += 7;
    } while (b & 0x80 && i < bytes.length);
    if (value < counts.length) counts[value]++;
  }
  const states = [];
  byIndex.forEach((st, idx) => { if (st && counts[idx]) states.push({ ...parseBlockState(st), count: counts[idx] }); });
  const meta = s.Metadata || {};
  return {
    format: `Sponge schematic v${s.Version || 2}`,
    name: meta.Name || '',
    author: meta.Author || '',
    size: { x: s.Width, y: s.Height, z: s.Length },
    states,
  };
}

function finalize(res) {
  const items = new Map();
  let blocks = 0;
  for (const st of res.states) {
    const out = blockToItems(st.name, st.props);
    if (out.length) blocks += st.count;
    for (const it of out) items.set(it.id, (items.get(it.id) || 0) + it.count * st.count);
  }
  res.items = [...items.entries()].map(([id, count]) => ({ id, count })).sort((a, b) => b.count - a.count);
  res.blockCount = blocks;
  return res;
}
