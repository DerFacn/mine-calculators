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

export function numInput(value, onChange, opts = {}) {
  return h('input', {
    type: 'number', value, min: opts.min ?? 0, max: opts.max, step: opts.step ?? 1,
    onchange: (e) => {
      let v = parseFloat(e.target.value);
      if (!Number.isFinite(v)) v = opts.min ?? 0;
      if (opts.min != null) v = Math.max(opts.min, v);
      if (opts.max != null) v = Math.min(opts.max, v);
      e.target.value = v;
      onChange(v);
    },
  });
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

/** A drop zone that also opens a file picker on click. */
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
  el.addEventListener('drop', (e) => {
    e.preventDefault();
    el.classList.remove('over');
    const files = [...(e.dataTransfer?.files || [])];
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
