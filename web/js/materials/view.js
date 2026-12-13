import { h, numInput, toast, copyText, dropZone, pickFiles, pickFolder, filterByAccept, loadJSON, saveJSON, button, cardHead, notice } from '../dom.js';
import { t, tMaybe, fmt, lang } from '../i18n.js';
import { icon } from '../ui-icons.js';
import { listPacks, savePack, deletePack, importArchive } from './packs.js';
import { buildRegistry, solve, humanize } from './solver.js';
import { readSchematic } from './schematic.js';
import { filesGuide } from './guide.js';

const K_TARGETS = 'mc.materials.targets.v1';
const K_PLAN = 'mc.materials.plan.v1';

const S = {
  tab: 'calc',
  packs: null,
  reg: null,
  targets: loadJSON(K_TARGETS, null) || [{ id: 'create:precision_mechanism', count: 4 }],
  plan: loadJSON(K_PLAN, {}),
  schematic: null,
  schematicError: null,
  importing: null,
  importErrors: [],
};

let root = null;

async function ensurePacks() {
  if (S.packs) return;
  S.packs = await listPacks();
  S.reg = buildRegistry(S.packs);
}

function rebuild() { S.reg = buildRegistry(S.packs); }
const rerender = () => { if (root?.isConnected) root.replaceChildren(...content()); };

export function materialsView(query) {
  root = h('div', { class: 'stack' });
  if (query?.get('tab')) S.tab = query.get('tab');
  if (!S.packs) {
    root.append(h('p', { class: 'muted' }, t('common.loading')));
    ensurePacks().then(rerender).catch((e) => { root.replaceChildren(notice(String(e), 'bad', 'alert')); });
  } else {
    root.append(...content());
  }
  return root;
}

function content() {
  const tabs = [['calc', 'mat.tab.calc', 'grid'], ['schematic', 'mat.tab.schematic', 'cube'], ['packs', 'mat.tab.packs', 'package']];
  return [
    h('div', { class: 'page-head' }, h('h1', null, t('mat.title')), h('p', null, t('mat.intro'))),
    h('div', { class: 'tabs', role: 'tablist' }, tabs.map(([id, key, ic]) => h('button', {
      type: 'button', class: S.tab === id ? 'active' : '', role: 'tab', 'aria-selected': String(S.tab === id),
      onclick: () => { S.tab = id; rerender(); },
    }, icon(ic, 16), t(key)))),
    S.tab === 'calc' ? calcTab() : S.tab === 'schematic' ? schematicTab() : packsTab(),
  ];
}

/* ---------- shared bits ---------- */

const nameOf = (id) => S.reg.name(id, lang());

function itemIcon(id) {
  const url = S.reg.icon(id.replace(/^fluid:/, ''));
  if (url) return h('span', { class: 'ico' }, h('img', { src: url, alt: '', loading: 'lazy', decoding: 'async' }));
  if (id.startsWith('fluid:')) return h('span', { class: 'ico fluid' }, icon('drop', 16));
  if (id.startsWith('#')) return h('span', { class: 'ico tag' }, '#');
  const p = id.slice(id.indexOf(':') + 1).split('_').filter(Boolean);
  return h('span', { class: 'ico' }, ((p[0]?.[0] || '?') + (p[1]?.[0] || '')).toUpperCase());
}

function itemCell(id, showId = true) {
  return h('div', { class: 'item' }, itemIcon(id), h('div', { class: 'text' },
    h('span', { class: 'name', title: nameOf(id) }, nameOf(id)),
    showId ? h('span', { class: 'id' }, id.startsWith('#any:') ? t('mat.anyOf') : id) : null));
}

function amount(id, n) {
  if (id.startsWith('fluid:')) return `${fmt(n, 0)} mB`;
  return fmt(Math.ceil(n - 1e-9));
}

function amountSub(id, n) {
  if (id.startsWith('fluid:')) return n >= 1000 ? t('mat.buckets', { n: fmt(n / 1000, 2) }) : '';
  const whole = Math.ceil(n - 1e-9);
  if (whole < 64) return '';
  const st = Math.floor(whole / 64);
  const rest = whole % 64;
  const sh = whole / (27 * 64);
  return (rest ? t('mat.stacks', { s: fmt(st), r: fmt(rest) }) : t('mat.stacksOnly', { s: fmt(st) })) + (sh >= 1 ? ' · ' + t('mat.shulkers', { n: fmt(sh, 1) }) : '');
}

function amountCell(id, n, strong = true) {
  const sub = amountSub(id, n);
  return h('td', { class: 'num' }, strong ? h('b', null, amount(id, n)) : amount(id, n), sub ? h('div', { class: 'sub' }, sub) : null);
}

function stationName(type) {
  const v = tMaybe('station.' + type.replace(':', '.'));
  if (v) return v;
  const [ns, p] = type.split(':');
  return humanize('x:' + p) + (ns !== 'minecraft' ? ` (${humanize('x:' + ns)})` : '');
}

function recipeSummary(r, forId) {
  const ins = r.inputs.map((i) => `${i.id.startsWith('fluid:') ? i.count + ' mB' : i.count + '×'} ${nameOf(i.id)}`).join(' + ');
  const main = r.outputs.find((o) => o.id === forId) || r.outputs[0];
  const outCount = main.id.startsWith('fluid:') ? main.count + ' mB' : fmt(main.count * (main.chance ?? 1), 2);
  const heat = r.heat ? ` [${t('mat.heat.' + r.heat)}]` : '';
  return `${stationName(r.type)}${heat}: ${ins} → ${outCount}`;
}

function setPlan(id, value) {
  if (value == null || value === '') delete S.plan[id];
  else S.plan[id] = value;
  saveJSON(K_PLAN, S.plan);
  rerender();
}

function choiceSelect(id, current) {
  if (id.startsWith('#')) {
    const members = S.reg.tagMembers(id).slice(0, 80);
    return h('select', { class: 'recipe-select', value: current, 'aria-label': t('mat.col.method'), onchange: (e) => setPlan(id, e.target.value) },
      members.map((m) => h('option', { value: m }, nameOf(m))));
  }
  const recipes = S.reg.byOutput.get(id) || [];
  if (!recipes.length) return h('span', { class: 'muted small' }, t('mat.noRecipe'));
  return h('select', { class: 'recipe-select', value: current, 'aria-label': t('mat.col.method'), onchange: (e) => setPlan(id, e.target.value) },
    h('option', { value: 'raw' }, t('mat.baseResource')),
    recipes.slice(0, 60).map((r) => h('option', { value: r.id }, recipeSummary(r, id))));
}

const copyButton = (text) => button(t('common.copy'), () => copyText(text()).then(() => toast(t('common.copied'))), { ic: 'copy' });

/* ---------- item search ---------- */

function itemSearch(onPick) {
  const wrap = h('div', { class: 'search' });
  const list = h('div', { class: 'search-list hidden', role: 'listbox' });
  let results = [];
  let focus = -1;
  const input = h('input', { type: 'search', placeholder: t('mat.searchPlaceholder'), autocomplete: 'off', 'aria-label': t('mat.searchPlaceholder') });
  const all = S.reg.allItems();

  const draw = () => {
    list.replaceChildren(...results.map((id, i) => h('button', {
      type: 'button', class: i === focus ? 'focus' : '', role: 'option',
      onmousedown: (e) => { e.preventDefault(); pick(id); },
    }, itemCell(id))));
    list.classList.toggle('hidden', !results.length);
  };
  const pick = (id) => { input.value = ''; results = []; draw(); onPick(id); };
  input.addEventListener('input', () => {
    const q = input.value.trim().toLowerCase();
    focus = -1;
    if (q.length < 2) { results = []; draw(); return; }
    const scored = [];
    for (const id of all) {
      const n = nameOf(id).toLowerCase();
      const en = S.reg.name(id, 'en').toLowerCase();
      let s = -1;
      if (n.startsWith(q) || en.startsWith(q)) s = 0;
      else if (n.includes(q) || en.includes(q)) s = 1;
      else if (id.includes(q)) s = 2;
      if (s >= 0) scored.push([s + (S.reg.byOutput.has(id) ? 0 : 0.5), n.length, id]);
    }
    scored.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    results = scored.slice(0, 40).map((x) => x[2]);
    draw();
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { focus = Math.min(results.length - 1, focus + 1); draw(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { focus = Math.max(0, focus - 1); draw(); e.preventDefault(); }
    else if (e.key === 'Enter' && results.length) { pick(results[Math.max(0, focus)]); e.preventDefault(); }
    else if (e.key === 'Escape') { results = []; draw(); }
  });
  input.addEventListener('blur', () => setTimeout(() => list.classList.add('hidden'), 100));
  wrap.append(icon('search', 16, 'lead'), input, list);
  return wrap;
}

/* ---------- calculator tab ---------- */

function saveTargets() { saveJSON(K_TARGETS, S.targets); }

function addTarget(id, count = 1) {
  const ex = S.targets.find((x) => x.id === id);
  if (ex) ex.count += count;
  else S.targets.push({ id, count });
  saveTargets();
  rerender();
}

const removeButton = (onclick) => h('button', { type: 'button', class: 'btn square ghost danger', title: t('common.remove'), 'aria-label': t('common.remove'), onclick }, icon('close', 16));

function calcTab() {
  const targetsCard = h('section', { class: 'card' },
    cardHead(t('mat.targets'), 'layers',
      S.targets.length ? button(t('mat.clearTargets'), () => { S.targets = []; saveTargets(); rerender(); }, { ic: 'reset', cls: 'ghost danger' }) : null),
    h('div', { class: 'row' }, itemSearch((id) => addTarget(id, 1))),
    S.targets.length
      ? h('div', { class: 'table-wrap', style: { marginTop: '12px' } }, h('table', null, h('tbody', null, S.targets.map((tg, i) => h('tr', null,
        h('td', null, itemCell(tg.id)),
        h('td', { class: 'fit' }, h('div', { style: { width: '120px' } }, numInput(tg.count, (v) => { tg.count = v; saveTargets(); rerender(); }, { min: 0, step: 'any' }))),
        h('td', { class: 'fit' }, removeButton(() => { S.targets.splice(i, 1); saveTargets(); rerender(); })))))))
      : h('div', { class: 'empty', style: { marginTop: '12px' } }, t('mat.noTargets')),
  );

  const active = S.targets.filter((x) => x.count > 0);
  if (!active.length) return h('div', { class: 'stack' }, targetsCard, packsHint());

  const res = solve(S.reg, active, S.plan);
  // Tags resolve to one concrete item; show that item's icon and hide trivial tag rows.
  const tagPick = new Map(res.steps.filter((s) => s.kind === 'tag').map((s) => [s.id, s.member]));
  const shownSteps = res.steps.filter((s) => s.kind !== 'tag' || S.reg.tagMembers(s.id).length > 1);
  const chipIcon = (id) => itemIcon(tagPick.get(id) || id);
  const chipName = (id) => nameOf(tagPick.get(id) || id);

  const rawCard = h('section', { class: 'card' },
    cardHead(t('mat.raw'), 'cube',
      Object.keys(S.plan).length ? button(t('mat.resetPaths'), () => { S.plan = {}; saveJSON(K_PLAN, S.plan); rerender(); }, { ic: 'reset', cls: 'ghost' }) : null,
      copyButton(() => res.raw.map((r) => `${amount(r.id, r.amount)}\t${nameOf(r.id)}`).join('\n'))),
    h('p', { class: 'card-sub' }, t('mat.rawHint')),
    h('div', { class: 'table-wrap' }, h('table', null,
      h('thead', null, h('tr', null, h('th', null, t('mat.col.item')), h('th', { class: 'num' }, t('mat.col.amount')), h('th', null, t('mat.col.howToGet')))),
      h('tbody', null, res.raw.map((r) => h('tr', null,
        h('td', null, itemCell(r.id)),
        amountCell(r.id, r.amount),
        h('td', null, S.reg.byOutput.has(r.id) || r.id.startsWith('#') ? choiceSelect(r.id, 'raw') : h('span', { class: 'muted small' }, t('mat.noRecipe'))))))),
  ));

  const stepsCard = h('section', { class: 'card' },
    cardHead(t('mat.steps'), 'gear'),
    h('p', { class: 'card-sub' }, t('mat.stepsHint')),
    shownSteps.length ? h('div', { class: 'table-wrap' }, h('table', { class: 'top' },
      h('thead', null, h('tr', null, h('th', null, t('mat.col.item')), h('th', { class: 'num' }, t('mat.col.needed')), h('th', null, t('mat.col.method')), h('th', { class: 'num' }, t('mat.col.runs')))),
      h('tbody', null, shownSteps.map((s) => h('tr', null,
        h('td', null, itemCell(s.id)),
        amountCell(s.id, s.amount, false),
        h('td', null, choiceSelect(s.id, s.kind === 'tag' ? s.member : s.recipe.id),
          s.kind === 'recipe' ? h('div', { class: 'chips' },
            s.recipe.inputs.map((i) => h('span', { class: 'chip' }, chipIcon(i.id), h('b', null, i.id.startsWith('fluid:') ? fmt(i.count * s.crafts) + ' mB' : fmt(i.count * s.crafts)), chipName(i.id))),
            s.recipe.heat ? h('span', { class: 'badge heat' }, icon('flame', 12), t('mat.heat.' + s.recipe.heat)) : null,
            s.recipe.loops ? h('span', { class: 'badge' }, t('mat.loops', { n: s.recipe.loops })) : null,
            s.recipe.note === 'keepHeld' ? h('span', { class: 'badge' }, t('mat.keepHeld')) : null) : null),
        h('td', { class: 'num' }, s.kind === 'recipe' ? h('b', null, '×' + fmt(s.crafts)) : '—')))))) : h('div', { class: 'empty' }, t('mat.noSteps')),
  );

  const extra = [];
  if (res.leftovers.length || res.byproducts.length) {
    const chip = (id, value, sub) => h('span', { class: 'chip' }, itemIcon(id), h('b', null, value), nameOf(id), sub ? h('span', { class: 'muted' }, sub) : null);
    extra.push(h('section', { class: 'card' },
      cardHead(t('mat.leftovers'), 'package'),
      res.leftovers.length ? h('div', null,
        h('p', { class: 'card-sub' }, t('mat.leftoversHint')),
        h('div', { class: 'chips', style: { marginTop: 0 } }, res.leftovers.map((l) => chip(l.id, l.id.startsWith('fluid:') ? fmt(l.amount) + ' mB' : fmt(l.amount))))) : null,
      res.byproducts.length ? h('div', { style: { marginTop: res.leftovers.length ? '16px' : 0 } },
        h('div', { class: 'section-title' }, t('mat.byproducts')),
        h('p', { class: 'card-sub' }, t('mat.byproductsHint')),
        h('div', { class: 'chips', style: { marginTop: 0 } }, res.byproducts.map((b) => {
          const e = Math.round(b.expected);
          return e >= 1 ? chip(b.id, '≈' + fmt(e), t('mat.upTo', { n: fmt(b.max) })) : chip(b.id, '0–' + fmt(b.max));
        }))) : null));
  }
  if (res.warnings.length) {
    extra.push(notice(h('div', null, res.warnings.slice(0, 5).map((w) => h('div', null, t(w.key, { a: nameOf(w.vars.a), b: nameOf(w.vars.b) })))), 'warn', 'alert'));
  }

  return h('div', { class: 'stack' }, targetsCard, packsHint(), rawCard, stepsCard, ...extra);
}

function packsHint() {
  const imported = S.packs.filter((p) => !p.builtin);
  if (imported.length) return null;
  return notice([t('mat.demoNotice'), ' ',
    h('a', { href: '#', onclick: (e) => { e.preventDefault(); S.tab = 'packs'; rerender(); } }, t('mat.goImport'))]);
}

/* ---------- schematic tab ---------- */

async function onSchematic(files) {
  S.schematicError = null;
  try {
    S.schematic = await readSchematic(files[0]);
  } catch (e) {
    S.schematic = null;
    S.schematicError = e.message === 'legacy' ? t('mat.sch.legacy') : e.message === 'unknown' ? t('mat.sch.unknown') : `${t('mat.sch.failed')}: ${e.message}`;
  }
  rerender();
}

function schematicTab() {
  const sc = S.schematic;
  const zone = dropZone('cube', t('mat.sch.drop'), t('mat.sch.formats'), '.litematic,.nbt,.schem,.schematic', onSchematic);
  const parts = [h('section', { class: 'card' }, zone,
    S.schematicError ? h('div', { style: { marginTop: '12px' } }, notice(S.schematicError, 'bad', 'alert')) : null)];

  if (sc) {
    const toTargets = (replace) => {
      const list = sc.items.map((i) => ({ id: i.id, count: i.count }));
      if (replace) S.targets = list;
      else for (const i of list) { const ex = S.targets.find((x) => x.id === i.id); if (ex) ex.count += i.count; else S.targets.push(i); }
      saveTargets();
      S.tab = 'calc';
      rerender();
    };
    parts.push(h('section', { class: 'card' },
      cardHead(sc.name && sc.name !== 'Unnamed' ? sc.name : sc.fileName, 'file',
        copyButton(() => sc.items.map((i) => `${i.count}\t${nameOf(i.id)}`).join('\n')),
        button(t('mat.sch.add'), () => toTargets(false), { ic: 'plus' }),
        button(t('mat.sch.calc'), () => toTargets(true), { ic: 'arrow', cls: 'primary' })),
      h('p', { class: 'card-sub' },
        [sc.format, sc.size ? `${Math.abs(sc.size.x)} × ${Math.abs(sc.size.y)} × ${Math.abs(sc.size.z)}` : null,
          t('mat.sch.blocks', { n: fmt(sc.blockCount) }), t('mat.sch.kinds', { n: fmt(sc.items.length) }),
          sc.author ? t('mat.sch.author', { a: sc.author }) : null].filter(Boolean).join('  ·  ')),
      h('div', { class: 'table-wrap' }, h('table', null,
        h('thead', null, h('tr', null, h('th', null, t('mat.col.item')), h('th', { class: 'num' }, t('mat.col.amount')))),
        h('tbody', null, sc.items.map((i) => h('tr', null, h('td', null, itemCell(i.id)), amountCell(i.id, i.count)))))),
      h('p', { class: 'small muted', style: { marginTop: '12px' } }, t('mat.sch.note')),
      h('details', { style: { marginTop: '12px' } },
        h('summary', null, t('mat.sch.whereTitle')),
        filesGuide(['schematics']))));
  }
  return h('div', { class: 'stack' }, ...parts);
}

/* ---------- packs tab ---------- */

async function onArchives(all) {
  const files = filterByAccept(all, '.jar,.zip');
  S.importErrors = [];
  if (!files.length) { S.importErrors.push(t('mat.packs.noArchives')); rerender(); return; }
  const label = (name, phase, i) => (files.length > 1 ? `${i + 1} / ${files.length} · ` : '') + t(phase === 'icons' ? 'mat.packs.icons' : 'mat.packs.importing', { name });
  for (const [i, f] of files.entries()) {
    S.importing = { label: label(f.name, '', i), done: 0, total: 1 };
    rerender();
    try {
      const old = S.packs.filter((p) => !p.builtin && p.file === f.name);
      await importArchive(f, (done, total, phase = '') => {
        S.importing = { label: label(f.name, phase, i), done, total };
        const bar = document.getElementById('import-bar');
        if (bar) bar.style.width = (100 * done / Math.max(1, total)) + '%';
        const el = document.getElementById('import-label');
        if (el) el.textContent = S.importing.label;
      });
      // Importing the same file again replaces the earlier copy (e.g. to get icons).
      for (const p of old) await deletePack(p.id);
    } catch (e) {
      S.importErrors.push(`${f.name}: ${e.message === 'empty' ? t('mat.packs.empty') : e.message}`);
    }
    S.packs = await listPacks();
  }
  S.importing = null;
  rebuild();
  rerender();
}

function packsTab() {
  const imp = S.importing;
  return h('div', { class: 'stack' },
    h('section', { class: 'card' },
      imp ? h('div', null,
        h('div', { id: 'import-label' }, imp.label),
        h('div', { class: 'progress' }, h('div', { id: 'import-bar', style: { width: (100 * imp.done / Math.max(1, imp.total)) + '%' } })))
        : h('div', null,
          dropZone('upload', t('mat.packs.drop'), t('mat.packs.formats'), '.jar,.zip', onArchives),
          h('div', { class: 'row', style: { marginTop: '12px' } },
            button(t('mat.packs.pickFiles'), async () => { const f = await pickFiles('.jar,.zip'); if (f.length) onArchives(f); }, { ic: 'file' }),
            button(t('mat.packs.pickFolder'), async () => { const f = await pickFolder(); if (f.length) onArchives(f); }, { ic: 'layers' }))),
      S.importErrors.map((e) => h('div', { style: { marginTop: '10px' } }, notice(e, 'bad', 'alert'))),
      h('p', { class: 'small muted', style: { marginTop: '12px' } }, t('mat.iconsHint')),
      h('details', { style: { marginTop: '16px' }, open: S.packs.filter((p) => !p.builtin).length === 0 },
        h('summary', null, t('mat.packs.whereTitle')),
        filesGuide())),
    h('section', { class: 'card' },
      cardHead(t('mat.packs.list'), 'package', h('span', { class: 'muted small' }, t('mat.packs.total', { r: fmt(S.reg.stats.recipes), i: fmt(S.reg.stats.items) }))),
      h('div', { class: 'table-wrap' }, h('table', null,
        h('thead', null, h('tr', null, h('th', { class: 'fit' }, t('mat.packs.col.on')), h('th', null, t('mat.packs.col.name')), h('th', { class: 'num' }, t('mat.packs.col.recipes')), h('th', { class: 'num' }, t('mat.packs.col.tags')), h('th', { class: 'num' }, t('mat.packs.col.names')), h('th', { class: 'num' }, t('mat.packs.col.icons')), h('th', { class: 'fit' }, ''))),
        h('tbody', null, S.packs.map((p) => h('tr', null,
          h('td', { class: 'fit' }, h('input', { type: 'checkbox', checked: p.enabled, 'aria-label': t('mat.packs.col.on'), onchange: async (e) => { p.enabled = e.target.checked; await savePack(p); rebuild(); rerender(); } })),
          h('td', null, h('div', null, h('b', null, p.builtin ? t('mat.packs.demo') : p.name)), h('div', { class: 'sub' }, p.builtin ? t('mat.packs.demoHint') : h('span', { class: 'mono' }, p.file))),
          h('td', { class: 'num' }, fmt(p.stats?.recipes || 0)),
          h('td', { class: 'num' }, fmt(p.stats?.tags || 0)),
          h('td', { class: 'num' }, fmt(p.stats?.names || 0)),
          h('td', { class: 'num' }, fmt(p.stats?.icons || 0)),
          h('td', { class: 'fit' }, p.builtin ? null : removeButton(async () => {
            if (!confirm(t('mat.packs.confirmDelete', { name: p.name }))) return;
            await deletePack(p.id);
            S.packs = await listPacks();
            rebuild();
            rerender();
          })))))))),
    notice(t('mat.packs.privacy')),
  );
}
