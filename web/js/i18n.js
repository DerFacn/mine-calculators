import en from './locales/en.js';
import uk from './locales/uk.js';

export const LANGS = { en, uk };
const KEY = 'mc.lang';
const listeners = new Set();

function detect() {
  const saved = localStorage.getItem(KEY);
  if (saved && LANGS[saved]) return saved;
  const nav = (navigator.languages || [navigator.language || 'en']).map((l) => l.toLowerCase());
  return nav.some((l) => l.startsWith('uk')) ? 'uk' : 'en';
}

let current = detect();
document.documentElement.lang = current;

export function lang() { return current; }

export function setLang(l) {
  if (!LANGS[l] || l === current) return;
  current = l;
  localStorage.setItem(KEY, l);
  document.documentElement.lang = l;
  listeners.forEach((fn) => fn(l));
}

export function onLangChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }

/** Translate a key. `vars` fills {name} placeholders. Falls back to English, then to the key. */
export function t(key, vars) {
  let s = LANGS[current][key] ?? LANGS.en[key] ?? key;
  if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
  return s;
}

/** Same as t() but returns undefined when the key is missing in both languages. */
export function tMaybe(key) { return LANGS[current][key] ?? LANGS.en[key]; }

const nf = {};
export function fmt(n, digits = 0) {
  if (!Number.isFinite(n)) return '∞';
  const k = current + digits;
  nf[k] ??= new Intl.NumberFormat(current === 'uk' ? 'uk-UA' : 'en-US', { maximumFractionDigits: digits });
  return nf[k].format(n);
}
