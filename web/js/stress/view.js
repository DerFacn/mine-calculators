import { h, numInput, field, toast, copyText, loadJSON, saveJSON } from '../dom.js';
import { t, fmt } from '../i18n.js';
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
  const root = h('div', { class: 'stack' });
  const summary = h('div', { class: 'card' });
  const genBox = h('div');
  const conBox = h('div');

  const refresh = () => { save(); renderSummary(summary); renderLists(); };

  function renderLists() {
    const res = analyze(setup);
    genBox.replaceChildren(...setup.generators.map((g, i) => generatorRow(g, i, refresh)));
    conBox.replaceChildren(...setup.consumers.map((c, i) => consumerRow(c, i, res.rows[i], refresh)));
    if (!setup.generators.length) genBox.append(h('p', { class: 'muted small' }, t('stress.noGenerators')));
    if (!setup.consumers.length) conBox.append(h('p', { class: 'muted small' }, t('stress.noConsumers')));
  }

  const addGen = h('select', { onchange: (e) => { if (!e.target.value) return; setup.generators.push(newGenerator(e.target.value)); e.target.value = ''; refresh(); } },
    h('option', { value: '' }, t('stress.addGenerator')),
    GENERATORS.map((g) => h('option', { value: g.id }, t('gen.' + g.id))));
  const addCon = h('select', { onchange: (e) => { if (!e.target.value) return; setup.consumers.push(newConsumer(e.target.value, lastRpm())); e.target.value = ''; refresh(); } },
    h('option', { value: '' }, t('stress.addConsumer')),
    CONSUMERS.map((c) => h('option', { value: c.id }, t('con.' + c.id))));

  root.append(
    h('div', null,
      h('h1', null, t('stress.title')),
      h('p', { class: 'muted' }, t('stress.intro'))),
    summary,
    h('div', { class: 'grid grid-2' },
      h('section', { class: 'card' },
        h('div', { class: 'card-head' }, h('h2', null, t('stress.sources')), addGen),
        genBox),
      h('section', { class: 'card' },
        h('div', { class: 'card-head' }, h('h2', null, t('stress.consumers')), addCon),
        conBox)),
    h('div', { class: 'card' },
      h('div', { class: 'row' },
        h('button', { class: 'btn', onclick: share }, '🔗 ' + t('stress.share')),
        h('button', { class: 'btn', onclick: exportJson }, '⬇ ' + t('common.exportJson')),
        h('button', { class: 'btn danger', onclick: () => { if (confirm(t('stress.resetConfirm'))) { setup = defaultSetup(); refresh(); } } }, t('common.reset'))),
      h('details', { style: { marginTop: '12px' } },
        h('summary', null, t('stress.howTitle')),
        h('div', { class: 'small muted', style: { marginTop: '8px' } },
          t('stress.how').split('\n').map((p) => h('p', null, p))))),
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
  return h('button', { class: 'btn icon danger', title: t('common.remove'), 'aria-label': t('common.remove'), onclick: () => { list.splice(i, 1); refresh(); } }, '✕');
}

function generatorRow(g, i, refresh) {
  const d = generatorDef(g.type);
  const out = generatorOutput(g);
  const set = (k) => (v) => { g[k] = v; refresh(); };
  const typeSel = h('select', {
    value: g.type,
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
      field(t('stress.f.sailsPerRpm'), numInput(g.sailsPerRpm, set('sailsPerRpm'), { min: 1, max: 64, width: '70px' })),
    );
  } else if (d.kind === 'raw') {
    fields.push(
      field(t('stress.f.su'), numInput(g.su, set('su'), { min: 0, width: '120px' })),
      field(t('stress.f.count'), numInput(g.count, set('count'), { min: 0 })),
      field(t('stress.f.baseRpm'), numInput(g.rpm, set('rpm'), { min: 0, max: MAX_RPM })),
    );
  } else {
    fields.push(field(t('stress.f.count'), numInput(g.count, set('count'), { min: 0 })));
    fields.push(field(t('stress.f.rpm'), numInput(g.rpm, set('rpm'), { min: 0, max: MAX_RPM })));
  }
  if (d.kind !== 'raw') fields.push(field(t('stress.f.capacity'), numInput(g.capacity, set('capacity'), { min: 0, width: '80px' })));

  return h('div', { class: 'entity' },
    h('div', { class: 'entity-head' }, typeSel, removeBtn(setup.generators, i, refresh)),
    h('div', { class: 'entity-fields' }, fields),
    h('div', { class: 'entity-foot' },
      h('span', null, t('stress.provides') + ': ', h('b', null, fmt(out.su) + ' SU')),
      out.rpm ? h('span', null, t('stress.speed') + ': ', h('b', null, fmt(out.rpm, 2) + ' RPM')) : null,
      d.kind === 'steam' ? h('span', null, t('stress.steamHint')) : null,
      out.warnings.map((w) => h('span', { class: 'warn' }, '⚠ ' + t(w.key, w.vars)))),
  );
}

function consumerRow(c, i, res, refresh) {
  const d = consumerDef(c.type);
  const set = (k) => (v) => { c[k] = v; refresh(); };
  const typeSel = h('select', {
    value: c.type,
    onchange: (e) => { const n = newConsumer(e.target.value, c.rpm); n.count = c.count; setup.consumers[i] = n; refresh(); },
  }, CONSUMERS.map((x) => h('option', { value: x.id }, t('con.' + x.id))));

  const gearTxt = (g) => (g ? t('stress.viaGears', { rpm: fmt(g.rpm, 2), from: fmt(g.from, 2) }) : '');

  return h('div', { class: 'entity' },
    h('div', { class: 'entity-head' }, typeSel, removeBtn(setup.consumers, i, refresh)),
    d.custom ? h('input', { type: 'text', class: 'wide', style: { marginTop: '8px' }, placeholder: t('stress.customName'), value: c.label || '', onchange: (e) => { c.label = e.target.value; refresh(); } }) : null,
    h('div', { class: 'entity-fields' },
      field(t('stress.f.count'), numInput(c.count, set('count'), { min: 0 })),
      field(t('stress.f.rpm'), numInput(c.rpm, set('rpm'), { min: 0, max: MAX_RPM, step: 'any' })),
      field(t('stress.f.impact'), numInput(c.impact, set('impact'), { min: 0, step: 'any', width: '80px' }))),
    h('div', { class: 'entity-foot' },
      h('span', null, t('stress.uses') + ': ', h('b', null, fmt(consumerDemand(c)) + ' SU')),
      h('span', { title: gearTxt(res.soloGear) }, t('stress.soloMax') + ': ', h('b', null, fmt(res.soloMax, 1) + ' RPM')),
      h('span', null, t('stress.extra') + ': ', h('b', null, Number.isFinite(res.extra) ? fmt(res.extra) : '∞'))),
  );
}

function renderSummary(box) {
  const r = analyze(setup);
  const pct = r.capacity > 0 ? r.demand / r.capacity : (r.demand > 0 ? 1 : 0);
  const status = r.over
    ? h('span', { class: 'badge bad' }, t('stress.overstressed'))
    : h('span', { class: 'badge ok' }, t('stress.ok'));
  const gear = (g) => (g ? h('div', { class: 'sub' }, t('stress.viaGears', { rpm: fmt(g.rpm, 2), from: fmt(g.from, 2) })) : null);

  const scaledRows = setup.consumers.map((c, i) => h('tr', null,
    h('td', null, c.label || t('con.' + c.type), h('span', { class: 'muted small' }, ` ×${fmt(c.count)}`)),
    h('td', { class: 'num' }, fmt(c.rpm, 2)),
    h('td', { class: 'num' }, h('b', { class: r.rows[i].scaledMax < c.rpm - 1e-9 ? 'bad' : 'ok' }, fmt(r.rows[i].scaledMax, 2))),
    h('td', { class: 'num muted' }, r.rows[i].scaledGear ? fmt(r.rows[i].scaledGear.rpm, 2) : '—'),
    h('td', { class: 'num' }, fmt(r.rows[i].soloMax, 2)),
  ));

  box.replaceChildren(
    h('div', { class: 'card-head' }, h('h2', null, t('stress.summary')), status),
    h('div', { class: 'stats' },
      stat(t('stress.capacity'), fmt(r.capacity) + ' SU'),
      stat(t('stress.demand'), fmt(r.demand) + ' SU'),
      stat(r.free >= 0 ? t('stress.free') : t('stress.missing'), fmt(Math.abs(r.free)) + ' SU', null, r.free >= 0 ? 'ok' : 'bad'),
      stat(t('stress.usage'), Number.isFinite(r.usage) ? fmt(r.usage * 100, 1) + '%' : '∞'),
      stat(t('stress.sameRpm'), fmt(r.sameRpm, 2) + ' RPM', gear(r.sameGear)),
    ),
    h('div', { class: 'meter' + (r.over ? ' over' : '') }, h('div', { style: { width: Math.min(100, pct * 100) + '%' } })),
    setup.consumers.length ? h('details', { open: true, style: { marginTop: '10px' } },
      h('summary', null, t('stress.maxTable')),
      h('div', { class: 'table-wrap' }, h('table', null,
        h('thead', null, h('tr', null,
          h('th', null, t('stress.col.machine')),
          h('th', { class: 'num' }, t('stress.col.now')),
          h('th', { class: 'num', title: t('stress.col.scaledHint') }, t('stress.col.scaled')),
          h('th', { class: 'num', title: t('stress.col.gearHint') }, t('stress.col.gear')),
          h('th', { class: 'num', title: t('stress.col.soloHint') }, t('stress.col.solo')))),
        h('tbody', null, scaledRows))),
      h('p', { class: 'small muted', style: { marginTop: '8px' } }, t('stress.maxNote', { max: MAX_RPM }))) : null,
  );
}

function stat(label, value, sub, cls) {
  return h('div', { class: 'stat' }, h('div', { class: 'label' }, label), h('div', { class: 'value ' + (cls || '') }, value), sub || null);
}
