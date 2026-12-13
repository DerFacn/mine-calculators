// Recipe packs: stored in the browser's IndexedDB, never uploaded anywhere.
import { openZip } from './binary.js';
import { parseRecipe } from './recipes.js';
import { STARTER_PACK } from './starter.js';
import { buildIcons } from './icons.js';

const DB = 'mine-calculators';
const STORE = 'packs';
const BUILTIN_KEY = 'mc.materials.builtin.enabled';

function db() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx(mode, fn) {
  const d = await db();
  return new Promise((resolve, reject) => {
    const t = d.transaction(STORE, mode);
    const store = t.objectStore(STORE);
    const req = fn(store);
    t.oncomplete = () => resolve(req?.result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}

export async function listPacks() {
  let stored = [];
  try { stored = (await tx('readonly', (s) => s.getAll())) || []; } catch (e) { console.warn('IndexedDB unavailable', e); }
  stored.sort((a, b) => a.createdAt - b.createdAt);
  const builtin = { ...STARTER_PACK, enabled: localStorage.getItem(BUILTIN_KEY) !== '0' };
  return [builtin, ...stored];
}

export async function savePack(pack) {
  if (pack.builtin) {
    localStorage.setItem(BUILTIN_KEY, pack.enabled ? '1' : '0');
    return;
  }
  await tx('readwrite', (s) => s.put(pack));
}

export async function deletePack(id) {
  await tx('readwrite', (s) => s.delete(id));
}

const RE_RECIPE = /^data\/([^/]+)\/recipes?\/(.+)\.json$/;
const RE_TAG = /^data\/([^/]+)\/tags\/items?\/(.+)\.json$/;
const RE_LANG = /^assets\/([^/]+)\/lang\/(en_us|uk_ua)\.json$/;
const RE_TEX = /^assets\/([^/]+)\/textures\/(item|block)\/([^/]+)\.png$/;

function toBase64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

function stripJsonComments(text) {
  // Some mods ship JSON with a BOM or // comments.
  return text.replace(/^﻿/, '').replace(/^\s*\/\/.*$/gm, '');
}

/**
 * Imports a mod .jar, a datapack/resourcepack .zip or the Minecraft client .jar.
 * @param {File} file
 * @param {(done:number,total:number,phase?:string)=>void} onProgress
 */
export async function importArchive(file, onProgress = () => {}) {
  const zip = openZip(await file.arrayBuffer());
  const dec = new TextDecoder();
  const jobs = [];
  let meta = null;

  for (const e of zip.entries) {
    let m;
    if ((m = e.name.match(RE_RECIPE))) jobs.push({ e, kind: 'recipe', id: `${m[1]}:${m[2]}` });
    else if ((m = e.name.match(RE_TAG))) jobs.push({ e, kind: 'tag', id: `${m[1]}:${m[2]}` });
    else if ((m = e.name.match(RE_LANG))) jobs.push({ e, kind: 'lang', lang: m[2] === 'uk_ua' ? 'uk' : 'en' });
    else if ((m = e.name.match(RE_TEX)) && e.size < 64 * 1024) jobs.push({ e, kind: 'tex', id: `${m[1]}:${m[3]}`, item: m[2] === 'item' });
    else if (/^META-INF\/(neoforge\.)?mods\.toml$/.test(e.name) || e.name === 'fabric.mod.json' || e.name === 'version.json' || e.name === 'pack.mcmeta') jobs.push({ e, kind: 'meta' });
  }

  const pack = {
    id: 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
    name: file.name.replace(/\.(jar|zip)$/i, ''),
    file: file.name,
    enabled: true,
    createdAt: Date.now(),
    recipes: [],
    tags: {},
    names: { en: {}, uk: {} },
    icons: {},
  };
  const blockIcons = {};
  let done = 0;
  const total = jobs.length;
  const BATCH = 48;

  for (let i = 0; i < jobs.length; i += BATCH) {
    await Promise.all(jobs.slice(i, i + BATCH).map(async (job) => {
      try {
        const bytes = await zip.read(job.e);
        if (job.kind === 'tex') {
          const url = 'data:image/png;base64,' + toBase64(bytes);
          if (job.item) pack.icons[job.id] = url;
          else blockIcons[job.id] = url;
          return;
        }
        const text = dec.decode(bytes);
        if (job.kind === 'meta') {
          meta = readMeta(job.e.name, text, meta);
          return;
        }
        const json = JSON.parse(stripJsonComments(text));
        if (job.kind === 'recipe') {
          const r = parseRecipe(job.id, json);
          if (r) pack.recipes.push(r);
        } else if (job.kind === 'tag') {
          const values = (json.values || []).map((v) => (typeof v === 'string' ? v : v.id)).filter(Boolean);
          const prev = pack.tags[job.id] || [];
          pack.tags[job.id] = json.replace ? values : [...new Set([...prev, ...values])];
        } else if (job.kind === 'lang') {
          addLang(pack.names[job.lang], json);
        }
      } catch (err) {
        // One broken file should not stop the import.
        console.debug('skip', job.e.name, err.message);
      } finally {
        done++;
      }
    }));
    onProgress(done, total);
  }

  for (const [id, url] of Object.entries(blockIcons)) if (!pack.icons[id]) pack.icons[id] = url;
  // Proper inventory icons rendered from item models (blocks as small cubes).
  try {
    Object.assign(pack.icons, await buildIcons(zip, (d, t) => onProgress(d, t, 'icons')));
  } catch (err) {
    console.warn('icon rendering failed', err);
  }
  if (meta?.name) pack.name = meta.version ? `${meta.name} ${meta.version}` : meta.name;
  pack.stats = {
    recipes: pack.recipes.length,
    tags: Object.keys(pack.tags).length,
    names: Object.keys(pack.names.en).length + Object.keys(pack.names.uk).length,
    icons: Object.keys(pack.icons).length,
  };
  if (!pack.stats.recipes && !pack.stats.names && !pack.stats.tags) throw new Error('empty');
  await savePack(pack);
  return pack;
}

function readMeta(name, text, prev) {
  const meta = prev || {};
  if (name.endsWith('mods.toml')) {
    if (!meta.name) {
      const n = text.match(/displayName\s*=\s*"([^"]+)"/);
      const v = text.match(/^\s*version\s*=\s*"([^"$]+)"/m);
      if (n) meta.name = n[1];
      if (v) meta.version = v[1];
    }
  } else if (name === 'fabric.mod.json') {
    try { const j = JSON.parse(text); meta.name ||= j.name; meta.version ||= j.version; } catch { /* ignore */ }
  } else if (name === 'version.json') {
    try { const j = JSON.parse(text); if (j.id) { meta.name = 'Minecraft'; meta.version = j.id; } } catch { /* ignore */ }
  }
  return meta;
}

/** lang keys item.ns.path / block.ns.path / fluid... / tag.item.ns.path → names by id */
function addLang(target, json) {
  for (const [key, value] of Object.entries(json)) {
    if (typeof value !== 'string') continue;
    let m;
    if ((m = key.match(/^item\.([a-z0-9_.-]+?)\.([a-z0-9_/.-]+)$/))) target[`${m[1]}:${m[2]}`] = value;
    else if ((m = key.match(/^block\.([a-z0-9_.-]+?)\.([a-z0-9_/.-]+)$/))) {
      const id = `${m[1]}:${m[2]}`;
      if (!(id in target)) target[id] = value;
    } else if ((m = key.match(/^fluid(?:_type)?\.([a-z0-9_.-]+?)\.([a-z0-9_/.-]+)$/))) target[`fluid:${m[1]}:${m[2]}`] = value;
    else if ((m = key.match(/^tag\.item\.([a-z0-9_.-]+?)\.([a-z0-9_.-]+)$/))) target[`#${m[1]}:${m[2].replace(/\./g, '/')}`] = value;
  }
}
