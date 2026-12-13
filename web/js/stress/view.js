import { h, numInput, field, toast, copyText, loadJSON, saveJSON, button, cardHead } from '../dom.js';
import { t, fmt } from '../i18n.js';
import { icon } from '../ui-icons.js';
import { CONSUMERS, GENERATORS, MAX_RPM, MAX_BOILER_LEVEL, generatorDef, newGenerator, newConsumer, consumerDef } from './data.js';
import { analyze, generatorOutput, consumerDemand, encodeSetup, decodeSetup } from './calc.js';

const KEY = 'mc.stress.v1';

function defaultSetup() {
  return {
    generators: [newGenerator('steam_engine')],
    consumers: [
      { ...newConsumer('mechanical_press', 64), count: 2 },
      { ...newConsumer('mechanical_mixer', 64), count: 2 },
      { ...newConsumer('crushing_wheel', 128), count: 2 },
    ],
  };
}

let setup = null;

function load(query) {
  if (query?.get('s')) {
    try {
      const s = decodeSetup(query.get('s'));
      if (Array.isArray(s.generators) && Array.isArray(s.consumers)) {
        setup = s;
        save();
        history.replaceState(null, '', '#/stress');
        return;
      }
    } catch { /* ignore broken links */ }
  }
  setup ??= loadJSON(KEY, null) || defaultSetup();
}

const save = () => saveJSON(KEY, setup);

export function stressView(query) {
  load(query);
  const summary = h('section', { class: 'card' });
  const genBox = h('div');
  const conBox = h('div');

  const refresh = () => { save(); renderSummary(summary); renderLists(); };

  function renderLists() {
    const res = analyze(setup);
    genBox.replaceChildren(...setup.generators.map((g, i) => generatorRow(g, i, refresh)));
    conBox.replaceChildren(...setup.consumers.map((c, i) => consumerRow(c, i, res.rows[i], refresh)));
    if (!setup.generators.length) genBox.append(h('div', { class: 'empty' }, t('stress.noGenerators')));
    if (!setup.consumers.length) conBox.append(h('div', { class: 'empty' }, t('stress.noConsumers')));
  }

  const addSelect = (placeholder, list, prefix, onPick) => h('select', {
    class: 'select-add', 'aria-label': placeholder,
    onchange: (e) => { if (!e.target.value) return; onPick(e.target.value); e.target.value = ''; refresh(); },
  }, h('option', { value: '' }, placeholder), list.map((x) => h('option', { value: x.id }, t(prefix + x.id))));

  const root = h('div', { class: 'stack' },
    h('div', { class: 'page-head' }, h('h1', null, t('stress.title')), h('p', null, t('stress.intro'))),
    summary,
    h('div', { class: 'grid grid-2' },
      h('section', { class: 'card' },
        cardHead(t('stress.sources'), 'bolt', addSelect(t('stress.addGenerator'), GENERATORS, 'gen.', (id) => setup.generators.push(newGenerator(id)))),
        genBox),
      h('section', { class: 'card' },
        cardHead(t('stress.consumers'), 'gear', addSelect(t('stress.addConsumer'), CONSUMERS, 'con.', (id) => setup.consumers.push(newConsumer(id, lastRpm())))),
        conBox)),
    h('section', { class: 'card' },
      h('div', { class: 'row' },
        button(t('stress.share'), share, { ic: 'link' }),
        button(t('common.exportJson'), exportJson, { ic: 'download' }),
        button(t('common.reset'), () => { if (confirm(t('stress.resetConfirm'))) { setup = defaultSetup(); refresh(); } }, { ic: 'reset', cls: 'ghost danger' })),
      h('details', { style: { marginTop: '16px' } },
        h('summary', null, t('stress.howTitle')),
        h('div', { class: 'prose' }, t('stress.how').split('\n').map((p) => h('p', null, p))))),
  );
  renderSummary(summary);
  renderLists();
  return root;
}

function lastRpm() {
  const c = setup.consumers[setup.consumers.length - 1];
  return c ? c.rpm : 64;
}

function share() {
  const url = location.href.split('#')[0] + '#/stress?s=' + encodeSetup(setup);
  copyText(url).then(() => toast(t('stress.linkCopied')));
}

function exportJson() {
  const blob = new Blob([JSON.stringify(setup, null, 2)], { type: 'application/json' });
  const a = h('a', { href: URL.createObjectURL(blob), download: 'create-stress-setup.json' });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function removeBtn(list, i, refresh) {
  return h('button', { type: 'button', class: 'btn square ghost danger', title: t('common.remove'), 'aria-label': t('common.remove'), onclick: () => { list.splice(i, 1); refresh(); } }, icon('close', 16));
}

const metric = (k, v, cls) => h('div', null, h('span', { class: 'k' }, k), h('span', { class: 'v ' + (cls || '') }, v));

function generatorRow(g, i, refresh) {
  const d = generatorDef(g.type);
  const out = generatorOutput(g);
  const set = (k) => (v) => { g[k] = v; refresh(); };
  const typeSel = h('select', {
    value: g.type, 'aria-label': t('stress.sources'),
    onchange: (e) => { setup.generators[i] = { ...newGenerator(e.target.value), count: g.count }; refresh(); },
  }, GENERATORS.map((x) => h('option', { value: x.id }, t('gen.' + x.id))));

  const fields = [];
  if (d.kind === 'steam') {
    fields.push(
      field(t('stress.f.engines'), numInput(g.engines, set('engines'), { min: 0, max: 64 })),
      field(t('stress.f.boilerLevel'), h('select', { value: String(g.level), onchange: (e) => set('level')(+e.target.value) },
        Array.from({ length: MAX_BOILER_LEVEL + 1 }, (_, n) => h('option', { value: String(n) }, n === MAX_BOILER_LEVEL ? `${n} (${t('stress.max')})` : String(n))))),
      field(t('stress.f.boilers'), numInput(g.count, set('count'), { min: 0 })),
    );
  } else if (d.kind === 'windmill') {
    fields.push(
      field(t('stress.f.sails'), numInput(g.sails, set('sails'), { min: 0, max: 4096 })),
      field(t('stress.f.windmills'), numInput(g.count, set('count'), { min: 0 })),
      field(t('stress.f.sailsPerRpm'), numInput(g.sailsPerRpm, set('sailsPerRpm'), { min: 1, max: 64 })),
    );
  } else if (d.kind === 'raw') {
    fields.push(
      field(t('stress.f.su'), numInput(g.su, set('su'), { min: 0 })),
      field(t('stress.f.count'), numInput(g.count, set('count'), { min: 0 })),
      field(t('stress.f.baseRpm'), numInput(g.rpm, set('rpm'), { min: 0, max: MAX_RPM })),
    );
  } else {
    fields.push(field(t('stress.f.count'), numInput(g.count, set('count'), { min: 0 })));
    fields.push(field(t('stress.f.rpm'), numInput(g.rpm, set('rpm'), { min: 0, max: MAX_RPM })));
  }
  if (d.kind !== 'raw') fields.push(field(t('stress.f.capacity'), numInput(g.capacity, set('capacity'), { min: 0 })));

  const notes = [];
  if (d.kind === 'steam') notes.push(h('span', null, t('stress.steamHint')));
  out.warnings.forEach((w) => notes.push(h('span', { class: 'warn' }, t(w.key, w.vars))));

  return h('div', { class: 'entity' },
    h('div', { class: 'entity-head' }, typeSel, removeBtn(setup.generators, i, refresh)),
    h('div', { class: 'entity-body' }, fields),
    notes.length ? h('div', { class: 'entity-note' }, notes) : null,
    h('div', { class: 'entity-foot' },
      metric(t('stress.provides'), fmt(out.su) + ' SU', 'ok'),
      metric(t('stress.speed'), out.rpm ? fmt(out.rpm, 2) + ' RPM' : '—')),
  );
}

function consumerRow(c, i, res, refresh) {
  const d = consumerDef(c.type);
  const set = (k) => (v) => { c[k] = v; refresh(); };
  const typeSel = h('select', {
    value: c.type, 'aria-label': t('stress.consumers'),
    onchange: (e) => { const n = newConsumer(e.target.value, c.rpm); n.count = c.count; setup.consumers[i] = n; refresh(); },
  }, CONSUMERS.map((x) => h('option', { value: x.id }, t('con.' + x.id))));

  return h('div', { class: 'entity' },
    h('div', { class: 'entity-head' }, typeSel, removeBtn(setup.consumers, i, refresh)),
    h('div', { class: 'entity-body' },
      d.custom ? field(t('stress.customName'), h('input', { type: 'text', value: c.label || '', onchange: (e) => { c.label = e.target.value; refresh(); } }), 'wide') : null,
      field(t('stress.f.count'), numInput(c.count, set('count'), { min: 0 })),
      field(t('stress.f.rpm'), numInput(c.rpm, set('rpm'), { min: 0, max: MAX_RPM, step: 'any' })),
      field(t('stress.f.impact'), numInput(c.impact, set('impact'), { min: 0, step: 'any' }))),
    h('div', { class: 'entity-foot' },
      metric(t('stress.uses'), fmt(consumerDemand(c)) + ' SU'),
      metric(t('stress.soloMax'), fmt(res.soloMax, 1) + ' RPM'),
      metric(t('stress.extra'), Number.isFinite(res.extra) ? fmt(res.extra) : '∞')),
  );
}

function renderSummary(box) {
  const r = analyze(setup);
  const pct = r.capacity > 0 ? r.demand / r.capacity : (r.demand > 0 ? 1 : 0);
  const status = r.over
    ? h('span', { class: 'status bad' }, icon('alert', 14), t('stress.overstressed'))
    : h('span', { class: 'status ok' }, icon('check', 14), t('stress.ok'));
  const gear = (g) => (g ? h('div', { class: 'sub' }, t('stress.viaGears', { rpm: fmt(g.rpm, 2), from: fmt(g.from, 2) })) : null);

  const rows = setup.consumers.map((c, i) => h('tr', null,
    h('td', null, c.label || t('con.' + c.type)),
    h('td', { class: 'num' }, '×' + fmt(c.count)),
    h('td', { class: 'num' }, fmt(c.rpm, 2)),
    h('td', { class: 'num' }, h('b', { class: r.rows[i].scaledMax < c.rpm - 1e-9 ? 'bad' : 'ok' }, fmt(r.rows[i].scaledMax, 2))),
    h('td', { class: 'num muted' }, r.rows[i].scaledGear ? fmt(r.rows[i].scaledGear.rpm, 2) : '—'),
    h('td', { class: 'num' }, fmt(r.rows[i].soloMax, 2)),
  ));

  box.replaceChildren(...[
    cardHead(t('stress.summary'), 'layers', status),
    h('div', { class: 'stats' },
      stat(t('stress.capacity'), fmt(r.capacity) + ' SU'),
      stat(t('stress.demand'), fmt(r.demand) + ' SU'),
      stat(r.free >= 0 ? t('stress.free') : t('stress.missing'), fmt(Math.abs(r.free)) + ' SU', null, r.free >= 0 ? 'ok' : 'bad'),
      stat(t('stress.usage'), Number.isFinite(r.usage) ? fmt(r.usage * 100, 1) + '%' : '∞', null, r.over ? 'bad' : ''),
      stat(t('stress.sameRpm'), fmt(r.sameRpm, 2) + ' RPM', gear(r.sameGear)),
    ),
    h('div', { class: 'meter' + (r.over ? ' over' : ''), role: 'progressbar', 'aria-valuenow': Math.round(pct * 100), 'aria-valuemin': 0, 'aria-valuemax': 100 },
      h('div', { style: { width: Math.min(100, pct * 100) + '%' } })),
    setup.consumers.length ? [
      h('div', { class: 'section-title' }, t('stress.maxTable')),
      h('div', { class: 'table-wrap' }, h('table', null,
        h('thead', null, h('tr', null,
          h('th', null, t('stress.col.machine')),
          h('th', { class: 'num' }, t('stress.f.count')),
          h('th', { class: 'num' }, t('stress.col.now')),
          h('th', { class: 'num', title: t('stress.col.scaledHint') }, t('stress.col.scaled')),
          h('th', { class: 'num', title: t('stress.col.gearHint') }, t('stress.col.gear')),
          h('th', { class: 'num', title: t('stress.col.soloHint') }, t('stress.col.solo')))),
        h('tbody', null, rows))),
      h('p', { class: 'small muted', style: { marginTop: '10px' } }, t('stress.maxNote', { max: MAX_RPM })),
    ] : null,
  ].flat().filter(Boolean));
}

function stat(label, value, sub, cls) {
  return h('div', { class: 'stat' }, h('div', { class: 'label' }, label), h('div', { class: 'value ' + (cls || '') }, value), sub || null);
}
