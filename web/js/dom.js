// Tiny DOM helpers. No framework on purpose: the whole app is static files.
import { icon } from './ui-icons.js';

const PROPS = new Set(['value', 'checked', 'selected', 'disabled', 'multiple', 'indeterminate']);

export function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  let deferredValue;
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'value') deferredValue = v;
    else if (PROPS.has(k)) el[k] = v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  append(el, children);
  if (deferredValue !== undefined) el.value = deferredValue;
  return el;
}

export function append(el, children) {
  for (const c of [children].flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : String(c));
  }
  return el;
}

export function clear(el) { el.replaceChildren(); return el; }

export function toast(text, ms = 2200) {
  const el = h('div', { class: 'toast', role: 'status' }, icon('check', 16), text);
  document.body.append(el);
  setTimeout(() => el.remove(), ms);
}

/** Number field with - / + buttons. Mouse wheel is ignored so pages scroll normally. */
export function numInput(value, onChange, opts = {}) {
  const min = opts.min ?? 0;
  const step = typeof opts.step === 'number' ? opts.step : 1;
  const clamp = (v) => {
    if (!Number.isFinite(v)) v = min;
    if (min != null) v = Math.max(min, v);
    if (opts.max != null) v = Math.min(opts.max, v);
    return v;
  };
  const input = h('input', {
    type: 'number', value, min, max: opts.max, step: opts.step ?? 1, inputmode: 'decimal',
    onchange: () => { const v = clamp(parseFloat(input.value)); input.value = v; onChange(v); },
  });
  input.addEventListener('wheel', () => input.blur(), { passive: true });
  const bump = (dir) => {
    const cur = parseFloat(input.value) || 0;
    // Step to the next whole multiple of `step`, so 2.5 + 1 gives 3.
    const next = dir > 0 ? Math.floor(cur / step + 1e-9) * step + step : Math.ceil(cur / step - 1e-9) * step - step;
    const v = clamp(Math.round(next * 1e6) / 1e6);
    if (v === cur) return;
    input.value = v;
    onChange(v);
  };
  const stepBtn = (dir, name) => h('button', { type: 'button', class: 'step', tabindex: -1, 'aria-label': dir > 0 ? '+' : '-', onclick: (e) => { e.preventDefault(); bump(dir); } }, icon(name, 14));
  return h('div', { class: 'num-input' }, stepBtn(-1, 'minus'), input, stepBtn(1, 'plus'));
}

export function field(label, control, cls) {
  return h('label', { class: 'field' + (cls ? ' ' + cls : '') }, h('span', null, label), control);
}

/** Button with an optional leading icon. */
export function button(label, onclick, { ic, cls = '', title } = {}) {
  return h('button', { type: 'button', class: 'btn ' + cls, onclick, title: title || (label ? null : undefined), 'aria-label': label ? null : title },
    ic ? icon(ic, 16) : null, label || null);
}

export function cardHead(title, ic, ...actions) {
  return h('div', { class: 'card-head' },
    h('div', { class: 'title' }, ic ? icon(ic, 18) : null, h('h2', null, title)),
    actions.length ? h('div', { class: 'actions' }, actions) : null);
}

export function notice(text, kind = '', ic = 'info') {
  return h('div', { class: 'notice ' + kind }, icon(ic, 16), h('div', null, text));
}

export function copyText(text) {
  if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
  const ta = h('textarea', { style: { position: 'fixed', opacity: '0' } }, text);
  document.body.append(ta);
  ta.select();
  document.execCommand('copy');
  ta.remove();
  return Promise.resolve();
}

export function pickFiles(accept, multiple = true) {
  return new Promise((resolve) => {
    const input = h('input', { type: 'file', accept, multiple });
    input.addEventListener('change', () => resolve([...input.files]));
    input.click();
  });
}

/** Opens a folder picker and returns every file inside it (subfolders included). */
export function pickFolder() {
  return new Promise((resolve) => {
    const input = h('input', { type: 'file', webkitdirectory: true, multiple: true });
    input.addEventListener('change', () => resolve([...input.files]));
    input.click();
  });
}

/** Files from a drop, walking into dropped folders. */
async function droppedFiles(dt) {
  const entries = [...(dt?.items || [])].map((i) => i.webkitGetAsEntry?.()).filter(Boolean);
  if (!entries.length) return [...(dt?.files || [])];
  const out = [];
  const walk = async (entry) => {
    if (entry.isFile) { out.push(await new Promise((res, rej) => entry.file(res, rej))); return; }
    const reader = entry.createReader();
    for (;;) {
      const batch = await new Promise((res, rej) => reader.readEntries(res, rej));
      if (!batch.length) break;
      for (const e of batch) await walk(e);
    }
  };
  for (const e of entries) await walk(e);
  return out;
}

/** Keeps files whose name ends with one of the extensions in `accept` (".jar,.zip"). */
export function filterByAccept(files, accept) {
  const exts = accept.split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
  return files.filter((f) => exts.some((x) => f.name.toLowerCase().endsWith(x)));
}

/** A drop zone that also opens a file picker on click. Dropped folders are read too. */
export function dropZone(iconName, title, hint, accept, onFiles) {
  const el = h('div', { class: 'drop', tabindex: 0, role: 'button' },
    h('div', { class: 'tile' }, icon(iconName, 24)),
    h('strong', null, title),
    h('div', { class: 'small' }, hint));
  const open = async () => { const f = await pickFiles(accept); if (f.length) onFiles(f); };
  el.addEventListener('click', open);
  el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
  el.addEventListener('dragover', (e) => { e.preventDefault(); el.classList.add('over'); });
  el.addEventListener('dragleave', () => el.classList.remove('over'));
  el.addEventListener('drop', async (e) => {
    e.preventDefault();
    el.classList.remove('over');
    const files = filterByAccept(await droppedFiles(e.dataTransfer), accept);
    if (files.length) onFiles(files);
  });
  return el;
}

export function loadJSON(key, fallback) {
  try {
    const v = localStorage.getItem(key);
    return v ? JSON.parse(v) : fallback;
  } catch { return fallback; }
}

export function saveJSON(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage full or disabled */ }
}
