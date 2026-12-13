// Binary helpers: gzip / raw deflate via the browser's DecompressionStream,
// a minimal ZIP (jar) reader and a Named Binary Tag (NBT) parser.

export async function decompress(bytes, format) {
  if (typeof DecompressionStream === 'undefined') throw new Error('DecompressionStream is not supported by this browser');
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream(format));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export const isGzip = (b) => b.length > 2 && b[0] === 0x1f && b[1] === 0x8b;

export async function maybeGunzip(bytes) {
  return isGzip(bytes) ? decompress(bytes, 'gzip') : bytes;
}

/* ---------------- ZIP ---------------- */

/**
 * Lists the entries of a ZIP/JAR archive. Returns [{ name, method, compSize, size, offset }]
 * and a `read(entry)` function that resolves to the entry's bytes.
 */
export function openZip(buffer) {
  const u8 = new Uint8Array(buffer);
  const dv = new DataView(buffer);
  // End of central directory: search backwards (comment can be up to 64 KiB).
  let eocd = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 22 - 0xffff); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('Not a ZIP/JAR archive');
  let count = dv.getUint16(eocd + 10, true);
  let cdOffset = dv.getUint32(eocd + 16, true);

  // ZIP64 end of central directory locator
  if ((cdOffset === 0xffffffff || count === 0xffff) && eocd >= 20 && dv.getUint32(eocd - 20, true) === 0x07064b50) {
    const z64 = Number(dv.getBigUint64(eocd - 12, true));
    if (dv.getUint32(z64, true) === 0x06064b50) {
      count = Number(dv.getBigUint64(z64 + 32, true));
      cdOffset = Number(dv.getBigUint64(z64 + 48, true));
    }
  }

  const dec = new TextDecoder();
  const entries = [];
  let p = cdOffset;
  for (let n = 0; n < count; n++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true);
    let compSize = dv.getUint32(p + 20, true);
    let size = dv.getUint32(p + 24, true);
    const nameLen = dv.getUint16(p + 28, true);
    const extraLen = dv.getUint16(p + 30, true);
    const commentLen = dv.getUint16(p + 32, true);
    let offset = dv.getUint32(p + 42, true);
    const name = dec.decode(u8.subarray(p + 46, p + 46 + nameLen));
    // ZIP64 extra field
    if (size === 0xffffffff || compSize === 0xffffffff || offset === 0xffffffff) {
      let e = p + 46 + nameLen;
      const end = e + extraLen;
      while (e + 4 <= end) {
        const id = dv.getUint16(e, true);
        const len = dv.getUint16(e + 2, true);
        if (id === 0x0001) {
          let q = e + 4;
          if (size === 0xffffffff) { size = Number(dv.getBigUint64(q, true)); q += 8; }
          if (compSize === 0xffffffff) { compSize = Number(dv.getBigUint64(q, true)); q += 8; }
          if (offset === 0xffffffff) { offset = Number(dv.getBigUint64(q, true)); }
        }
        e += 4 + len;
      }
    }
    if (!name.endsWith('/')) entries.push({ name, method, compSize, size, offset });
    p += 46 + nameLen + extraLen + commentLen;
  }

  async function read(entry) {
    const o = entry.offset;
    if (dv.getUint32(o, true) !== 0x04034b50) throw new Error('Bad local header: ' + entry.name);
    const start = o + 30 + dv.getUint16(o + 26, true) + dv.getUint16(o + 28, true);
    const data = u8.subarray(start, start + entry.compSize);
    if (entry.method === 0) return data;
    if (entry.method === 8) return decompress(data, 'deflate-raw');
    throw new Error(`Unsupported compression ${entry.method} in ${entry.name}`);
  }

  return { entries, read };
}

/* ---------------- NBT ---------------- */

/** A TAG_Long_Array kept as 32-bit words: words[2i] = low half, words[2i+1] = high half. */
export class LongArray {
  constructor(words) { this.words = words; }
  get length() { return this.words.length / 2; }
}

/**
 * Parses (uncompressed) NBT bytes. Returns the root compound as a plain object.
 * Byte/short/int/float/double → number, long → BigInt, byte/int arrays → typed arrays,
 * long arrays → LongArray, lists → arrays, compounds → objects.
 */
export function parseNBT(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const dec = new TextDecoder();
  let p = 0;

  const str = () => {
    const len = dv.getUint16(p);
    p += 2;
    const s = dec.decode(bytes.subarray(p, p + len));
    p += len;
    return s;
  };

  function payload(type) {
    switch (type) {
      case 1: return dv.getInt8(p++);
      case 2: { const v = dv.getInt16(p); p += 2; return v; }
      case 3: { const v = dv.getInt32(p); p += 4; return v; }
      case 4: { const v = dv.getBigInt64(p); p += 8; return v; }
      case 5: { const v = dv.getFloat32(p); p += 4; return v; }
      case 6: { const v = dv.getFloat64(p); p += 8; return v; }
      case 7: {
        const len = dv.getInt32(p); p += 4;
        const v = new Int8Array(bytes.buffer.slice(bytes.byteOffset + p, bytes.byteOffset + p + len));
        p += len;
        return v;
      }
      case 8: return str();
      case 9: {
        const t = dv.getUint8(p++);
        const len = dv.getInt32(p); p += 4;
        const arr = new Array(Math.max(0, len));
        for (let i = 0; i < len; i++) arr[i] = payload(t);
        return arr;
      }
      case 10: {
        const obj = {};
        for (;;) {
          const t = dv.getUint8(p++);
          if (t === 0) break;
          const name = str();
          obj[name] = payload(t);
        }
        return obj;
      }
      case 11: {
        const len = dv.getInt32(p); p += 4;
        const v = new Int32Array(len);
        for (let i = 0; i < len; i++, p += 4) v[i] = dv.getInt32(p);
        return v;
      }
      case 12: {
        const len = dv.getInt32(p); p += 4;
        const w = new Uint32Array(len * 2);
        for (let i = 0; i < len; i++, p += 8) {
          w[2 * i + 1] = dv.getUint32(p);
          w[2 * i] = dv.getUint32(p + 4);
        }
        return new LongArray(w);
      }
      default: throw new Error('Unknown NBT tag type ' + type + ' at ' + p);
    }
  }

  const rootType = dv.getUint8(p++);
  if (rootType !== 10) throw new Error('NBT root is not a compound');
  str(); // root name
  return payload(10);
}
