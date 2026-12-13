import { h, numInput, toast, copyText, dropZone, loadJSON, saveJSON } from '../dom.js';
import { t, tMaybe, fmt, lang } from '../i18n.js';
import { listPacks, savePack, deletePack, importArchive } from './packs.js';
import { buildRegistry, solve, humanize } from './solver.js';
import { readSchematic } from './schematic.js';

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
    ensurePacks().then(rerender).catch((e) => { root.replaceChildren(h('div', { class: 'notice bad' }, String(e))); });
  } else {
    root.append(...content());
  }
  return root;
}

function content() {
  const tabs = [['calc', t('mat.tab.calc')], ['schematic', t('mat.tab.schematic')], ['packs', t('mat.tab.packs')]];
  return [
    h('div', null, h('h1', null, t('mat.title')), h('p', { class: 'muted' }, t('mat.intro'))),
    h('div', { class: 'tabs', role: 'tablist' }, tabs.map(([id, label]) => h('button', {
      class: S.tab === id ? 'active' : '', role: 'tab', 'aria-selected': String(S.tab === id),
      onclick: () => { S.tab = id; rerender(); },
    }, label))),
    S.tab === 'calc' ? calcTab() : S.tab === 'schematic' ? schematicTab() : packsTab(),
  ];
}

/* ---------- shared bits ---------- */

const nameOf = (id) => S.reg.name(id, lang());

function icon(id) {
  const url = S.reg.icon(id.replace(/^fluid:/, ''));
  if (url) return h('span', { class: 'ico img', style: { backgroundImage: `url("${url}")` } });
  if (id.startsWith('fluid:')) return h('span', { class: 'ico fluid' }, '≈');
  if (id.startsWith('#')) return h('span', { class: 'ico tag' }, '#');
  const p = id.slice(id.indexOf(':') + 1).split('_').filter(Boolean);
  return h('span', { class: 'ico' }, ((p[0]?.[0] || '?') + (p[1]?.[0] || '')).toUpperCase());
}

function itemCell(id, showId = true) {
  return h('span', { class: 'item' }, icon(id), h('span', { class: 'name' }, nameOf(id),
    showId ? h('div', { class: 'id' }, id.startsWith('#any:') ? t('mat.anyOf') : id) : null));
}

function amount(id, n) {
  if (id.startsWith('fluid:')) return `${fmt(n, 0)} mB` + (n >= 1000 ? ` (${fmt(n / 1000, 2)} B)` : '');
  const whole = Math.ceil(n - 1e-9);
  let s = fmt(whole);
  if (Math.abs(whole - n) > 1e-6) s = `${fmt(n, 2)} → ${fmt(whole)}`;
  return s;
}

function stacks(id, n) {
  if (id.startsWith('fluid:')) return '';
  n = Math.ceil(n - 1e-9);
  if (n < 64) return '';
  const st = Math.floor(n / 64);
  const rest = n % 64;
  const sh = n / (27 * 64);
  return t('mat.stacks', { s: fmt(st), r: fmt(rest) }) + (sh >= 1 ? ' · ' + t('mat.shulkers', { n: fmt(sh, 1) }) : '');
}

function stationName(type) {
  const k = 'station.' + type.replace(':', '.');
  const v = tMaybe(k);
  if (v) return v;
  const [ns, p] = type.split(':');
  return humanize('x:' + p) + (ns !== 'minecraft' ? ` (${humanize('x:' + ns)})` : '');
}

function recipeSummary(r, forId) {
  const ins = r.inputs.map((i) => `${i.id.startsWith('fluid:') ? i.count + 'mB' : i.count + '×'} ${nameOf(i.id)}`).join(' + ');
  const main = r.outputs.find((o) => o.id === forId) || r.outputs[0];
  const outCount = main.id.startsWith('fluid:') ? main.count + 'mB' : fmt(main.count * (main.chance ?? 1), 2);
  const heat = r.heat ? ` 🔥${r.heat === 'superheated' ? '🔥' : ''}` : '';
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
    return h('select', { class: 'recipe-select', value: current, onchange: (e) => setPlan(id, e.target.value) },
      members.map((m) => h('option', { value: m }, nameOf(m))));
  }
  const recipes = S.reg.byOutput.get(id) || [];
  if (!recipes.length) return h('span', { class: 'muted small' }, t('mat.noRecipe'));
  return h('select', { class: 'recipe-select', value: current, onchange: (e) => setPlan(id, e.target.value) },
    h('option', { value: 'raw' }, '⛏ ' + t('mat.baseResource')),
    recipes.slice(0, 60).map((r) => h('option', { value: r.id }, recipeSummary(r, id))));
}

/* ---------- item search ---------- */

function itemSearch(onPick) {
  const wrap = h('div', { class: 'search' });
  const list = h('div', { class: 'search-list hidden' });
  let results = [];
  let focus = -1;
  const input = h('input', { type: 'search', placeholder: t('mat.searchPlaceholder'), autocomplete: 'off' });
  const all = S.reg.allItems();

  const draw = () => {
    list.replaceChildren(...results.map((id, i) => h('button', {
      type: 'button', class: i === focus ? 'focus' : '',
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
  wrap.append(input, list);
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

function calcTab() {
  const targetsCard = h('section', { class: 'card' },
    h('div', { class: 'card-head' },
      h('h2', null, t('mat.targets')),
      S.targets.length ? h('button', { class: 'btn ghost danger', onclick: () => { S.targets = []; saveTargets(); rerender(); } }, t('mat.clearTargets')) : null),
    h('div', { class: 'row' }, itemSearch((id) => addTarget(id, 1))),
    S.targets.length
      ? h('div', { class: 'table-wrap', style: { marginTop: '10px' } }, h('table', null, h('tbody', null, S.targets.map((tg, i) => h('tr', null,
        h('td', null, itemCell(tg.id)),
        h('td', { class: 'num' }, numInput(tg.count, (v) => { tg.count = v; saveTargets(); rerender(); }, { min: 0, step: 'any', width: '110px' })),
        h('td', { class: 'right', style: { width: '1%' } }, h('button', { class: 'btn icon danger', title: t('common.remove'), onclick: () => { S.targets.splice(i, 1); saveTargets(); rerender(); } }, '✕')))))))
      : h('p', { class: 'muted small', style: { marginTop: '10px' } }, t('mat.noTargets')),
  );

  const active = S.targets.filter((x) => x.count > 0);
  if (!active.length) return h('div', { class: 'stack' }, targetsCard, packsHint());

  const res = solve(S.reg, active, S.plan);

  const rawCard = h('section', { class: 'card' },
    h('div', { class: 'card-head' },
      h('h2', null, t('mat.raw')),
      h('div', { class: 'row' },
        h('button', { class: 'btn', onclick: () => copyText(res.raw.map((r) => `${amount(r.id, r.amount)}\t${nameOf(r.id)}`).join('\n')).then(() => toast(t('common.copied'))) }, '📋 ' + t('common.copy')),
        Object.keys(S.plan).length ? h('button', { class: 'btn ghost', onclick: () => { S.plan = {}; saveJSON(K_PLAN, S.plan); rerender(); } }, t('mat.resetPaths')) : null)),
    h('p', { class: 'small muted' }, t('mat.rawHint')),
    h('div', { class: 'table-wrap' }, h('table', null,
      h('thead', null, h('tr', null, h('th', null, t('mat.col.item')), h('th', { class: 'num' }, t('mat.col.amount')), h('th', null, t('mat.col.howToGet')))),
      h('tbody', null, res.raw.map((r) => h('tr', null,
        h('td', null, itemCell(r.id)),
        h('td', { class: 'num' }, h('b', null, amount(r.id, r.amount)), h('div', { class: 'small muted' }, stacks(r.id, r.amount))),
        h('td', null, S.reg.byOutput.has(r.id) || r.id.startsWith('#') ? choiceSelect(r.id, 'raw') : h('span', { class: 'muted small' }, t('mat.noRecipe'))))))),
  ));

  const stepsCard = h('section', { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', null, t('mat.steps'))),
    h('p', { class: 'small muted' }, t('mat.stepsHint')),
    res.steps.length ? h('div', { class: 'table-wrap' }, h('table', null,
      h('thead', null, h('tr', null, h('th', null, t('mat.col.item')), h('th', { class: 'num' }, t('mat.col.needed')), h('th', null, t('mat.col.method')), h('th', { class: 'num' }, t('mat.col.runs')))),
      h('tbody', null, res.steps.map((s) => h('tr', null,
        h('td', null, itemCell(s.id)),
        h('td', { class: 'num' }, amount(s.id, s.amount)),
        h('td', null, choiceSelect(s.id, s.kind === 'tag' ? s.member : s.recipe.id),
          s.kind === 'recipe' ? h('div', null, s.recipe.inputs.map((i) => h('span', { class: 'chip' }, icon(i.id), `${i.id.startsWith('fluid:') ? fmt(i.count * s.crafts) + ' mB' : fmt(i.count * s.crafts)} ${nameOf(i.id)}`))) : null,
          s.kind === 'recipe' && s.recipe.loops ? h('div', { class: 'small muted' }, t('mat.loops', { n: s.recipe.loops })) : null,
          s.kind === 'recipe' && s.recipe.note === 'keepHeld' ? h('div', { class: 'small muted' }, t('mat.keepHeld')) : null),
        h('td', { class: 'num' }, s.kind === 'recipe' ? '×' + fmt(s.crafts) : '')))))) : h('p', { class: 'muted small' }, t('mat.noSteps')),
  );

  const extra = [];
  if (res.leftovers.length) {
    extra.push(h('section', { class: 'card' },
      h('h2', null, t('mat.leftovers')),
      h('div', null, res.leftovers.map((l) => h('span', { class: 'chip' }, icon(l.id), `${fmt(l.amount, 2)} ${nameOf(l.id)}`)))));
  }
  if (res.warnings.length) {
    extra.push(h('div', { class: 'notice warn' }, res.warnings.slice(0, 5).map((w) => h('div', null, t(w.key, { a: nameOf(w.vars.a), b: nameOf(w.vars.b) })))));
  }

  return h('div', { class: 'stack' }, targetsCard, packsHint(), rawCard, stepsCard, ...extra);
}

function packsHint() {
  const imported = S.packs.filter((p) => !p.builtin);
  if (imported.length) return null;
  return h('div', { class: 'notice' }, t('mat.demoNotice'), ' ',
    h('a', { href: '#', onclick: (e) => { e.preventDefault(); S.tab = 'packs'; rerender(); } }, t('mat.goImport')));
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
  const zone = dropZone([
    h('div', { style: { fontSize: '2rem' } }, '🧱'),
    h('strong', null, t('mat.sch.drop')),
    h('div', { class: 'small' }, t('mat.sch.formats')),
  ], '.litematic,.nbt,.schem,.schematic', onSchematic);

  const parts = [h('section', { class: 'card' }, zone,
    S.schematicError ? h('div', { class: 'notice bad', style: { marginTop: '12px' } }, S.schematicError) : null)];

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
      h('div', { class: 'card-head' },
        h('h2', null, sc.name || sc.fileName),
        h('div', { class: 'row' },
          h('button', { class: 'btn primary', onclick: () => toTargets(true) }, t('mat.sch.calc')),
          h('button', { class: 'btn', onclick: () => toTargets(false) }, t('mat.sch.add')),
          h('button', { class: 'btn', onclick: () => copyText(sc.items.map((i) => `${i.count}\t${nameOf(i.id)}`).join('\n')).then(() => toast(t('common.copied'))) }, '📋 ' + t('common.copy')))),
      h('p', { class: 'small muted' },
        [sc.format, sc.size ? `${Math.abs(sc.size.x)}×${Math.abs(sc.size.y)}×${Math.abs(sc.size.z)}` : null,
          t('mat.sch.blocks', { n: fmt(sc.blockCount) }), t('mat.sch.kinds', { n: fmt(sc.items.length) }),
          sc.author ? t('mat.sch.author', { a: sc.author }) : null].filter(Boolean).join(' · ')),
      h('div', { class: 'table-wrap' }, h('table', null,
        h('thead', null, h('tr', null, h('th', null, t('mat.col.item')), h('th', { class: 'num' }, t('mat.col.amount')), h('th', { class: 'num' }, t('mat.col.stacks')))),
        h('tbody', null, sc.items.map((i) => h('tr', null,
          h('td', null, itemCell(i.id)),
          h('td', { class: 'num' }, fmt(i.count)),
          h('td', { class: 'num muted small' }, stacks(i.id, i.count))))))),
      h('p', { class: 'small muted', style: { marginTop: '10px' } }, t('mat.sch.note'))));
  }
  return h('div', { class: 'stack' }, ...parts);
}

/* ---------- packs tab ---------- */

async function onArchives(files) {
  S.importErrors = [];
  for (const f of files) {
    S.importing = { name: f.name, done: 0, total: 1 };
    rerender();
    try {
      await importArchive(f, (done, total) => {
        S.importing = { name: f.name, done, total };
        const bar = document.getElementById('import-bar');
        if (bar) bar.style.width = (100 * done / Math.max(1, total)) + '%';
      });
    } catch (e) {
      S.importErrors.push(`${f.name}: ${e.message === 'empty' ? t('mat.packs.empty') : e.message}`);
    }
  }
  S.importing = null;
  S.packs = await listPacks();
  rebuild();
  rerender();
}

function packsTab() {
  const zone = dropZone([
    h('div', { style: { fontSize: '2rem' } }, '📦'),
    h('strong', null, t('mat.packs.drop')),
    h('div', { class: 'small' }, t('mat.packs.formats')),
  ], '.jar,.zip', onArchives);

  const imp = S.importing;
  return h('div', { class: 'stack' },
    h('section', { class: 'card' },
      imp ? h('div', null,
        h('div', null, t('mat.packs.importing', { name: imp.name })),
        h('div', { class: 'progress' }, h('div', { id: 'import-bar', style: { width: (100 * imp.done / Math.max(1, imp.total)) + '%' } })))
        : zone,
      S.importErrors.map((e) => h('div', { class: 'notice bad', style: { marginTop: '10px' } }, e)),
      h('details', { style: { marginTop: '12px' } },
        h('summary', null, t('mat.packs.whereTitle')),
        h('div', { class: 'small muted', style: { marginTop: '8px' } }, t('mat.packs.where').split('\n').map((p) => h('p', null, p))))),
    h('section', { class: 'card' },
      h('div', { class: 'card-head' },
        h('h2', null, t('mat.packs.list')),
        h('span', { class: 'muted small' }, t('mat.packs.total', { r: fmt(S.reg.stats.recipes), i: fmt(S.reg.stats.items) }))),
      h('div', { class: 'table-wrap' }, h('table', null,
        h('thead', null, h('tr', null, h('th', null, t('mat.packs.col.on')), h('th', null, t('mat.packs.col.name')), h('th', { class: 'num' }, t('mat.packs.col.recipes')), h('th', { class: 'num' }, t('mat.packs.col.tags')), h('th', { class: 'num' }, t('mat.packs.col.names')), h('th', { class: 'num' }, t('mat.packs.col.icons')), h('th', null, ''))),
        h('tbody', null, S.packs.map((p) => h('tr', null,
          h('td', null, h('input', { type: 'checkbox', checked: p.enabled, 'aria-label': t('mat.packs.col.on'), onchange: async (e) => { p.enabled = e.target.checked; await savePack(p); rebuild(); rerender(); } })),
          h('td', null, h('b', null, p.builtin ? t('mat.packs.demo') : p.name), p.builtin ? h('div', { class: 'small muted' }, t('mat.packs.demoHint')) : h('div', { class: 'small muted mono' }, p.file)),
          h('td', { class: 'num' }, fmt(p.stats?.recipes || 0)),
          h('td', { class: 'num' }, fmt(p.stats?.tags || 0)),
          h('td', { class: 'num' }, fmt(p.stats?.names || 0)),
          h('td', { class: 'num' }, fmt(p.stats?.icons || 0)),
          h('td', { class: 'right' }, p.builtin ? null : h('button', { class: 'btn icon danger', title: t('common.remove'), onclick: async () => {
            if (!confirm(t('mat.packs.confirmDelete', { name: p.name }))) return;
            await deletePack(p.id);
            S.packs = await listPacks();
            rebuild();
            rerender();
          } }, '✕')))))))),
    h('p', { class: 'small muted' }, t('mat.packs.privacy')),
  );
}
