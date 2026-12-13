// Pure stress math, no DOM. See data.js for the model.
import { generatorDef, MAX_RPM, MAX_BOILER_LEVEL } from './data.js';

const num = (v, d = 0) => (Number.isFinite(+v) ? +v : d);

/** SU and RPM produced by one generator row (count included). */
export function generatorOutput(g) {
  const d = generatorDef(g.type);
  const count = Math.max(0, num(g.count, 1));
  const cap = num(g.capacity, d.capacity ?? 0);
  const warnings = [];
  let rpm = 0;
  let su = 0;

  switch (d.kind) {
    case 'fixed':
    case 'motor':
      rpm = Math.min(MAX_RPM, Math.max(0, num(g.rpm, d.rpm)));
      su = cap * rpm * count;
      break;
    case 'windmill': {
      const sails = Math.max(0, Math.floor(num(g.sails)));
      const per = Math.max(1, num(g.sailsPerRpm, d.sailsPerRpm));
      if (sails < d.minSails) {
        warnings.push({ key: 'stress.warn.fewSails', vars: { n: d.minSails } });
        rpm = 0;
      } else {
        rpm = Math.min(d.maxRpm, Math.max(1, Math.floor(sails / per)));
      }
      su = cap * rpm * count;
      break;
    }
    case 'steam': {
      const engines = Math.max(0, Math.floor(num(g.engines)));
      const level = Math.min(MAX_BOILER_LEVEL, Math.max(0, Math.floor(num(g.level))));
      const active = Math.min(engines, level);
      if (engines > level) warnings.push({ key: 'stress.warn.idleEngines', vars: { n: engines - level } });
      rpm = Math.max(0, num(g.rpm, d.rpm));
      // Each powered engine provides capacity × base engine speed.
      su = active * cap * d.rpm * count;
      break;
    }
    case 'raw':
    default:
      rpm = Math.max(0, num(g.rpm));
      su = Math.max(0, num(g.su)) * count;
  }
  return { su, rpm, warnings };
}

export function consumerDemand(c) {
  return Math.max(0, num(c.impact)) * Math.max(0, num(c.count)) * Math.min(MAX_RPM, Math.max(0, num(c.rpm)));
}

/**
 * Full analysis of a setup { generators: [...], consumers: [...] }.
 */
export function analyze(setup) {
  const gens = setup.generators.map(generatorOutput);
  const capacity = gens.reduce((s, g) => s + g.su, 0);
  const rows = setup.consumers.map((c) => ({
    impact: Math.max(0, num(c.impact)),
    count: Math.max(0, num(c.count)),
    rpm: Math.min(MAX_RPM, Math.max(0, num(c.rpm))),
  }));
  const demand = rows.reduce((s, r) => s + r.impact * r.count * r.rpm, 0);
  const free = capacity - demand;
  const perRpmTotal = rows.reduce((s, r) => s + r.impact * r.count, 0);

  // Everything at one shared speed.
  const sameRpm = perRpmTotal > 0 ? Math.min(MAX_RPM, capacity / perRpmTotal) : MAX_RPM;

  // Keep the speed ratios between machines and scale them up/down together.
  const scaled = proportionalMax(rows, capacity);

  const baseSpeeds = [...new Set(gens.map((g) => g.rpm).filter((r) => r > 0))];

  const details = rows.map((r, i) => {
    const own = r.impact * r.count * r.rpm;
    const unit = r.impact * r.count;
    const soloMax = unit > 0 ? clamp((capacity - (demand - own)) / unit, 0, MAX_RPM) : MAX_RPM;
    const oneUnit = r.impact * r.rpm;
    const extra = oneUnit > 0 ? Math.max(0, Math.floor(free / oneUnit)) : Infinity;
    return {
      demand: own,
      soloMax,
      soloGear: gearSpeed(soloMax, baseSpeeds),
      scaledMax: scaled[i],
      scaledGear: gearSpeed(scaled[i], baseSpeeds),
      extra,
    };
  });

  return {
    capacity, demand, free,
    usage: capacity > 0 ? demand / capacity : (demand > 0 ? Infinity : 0),
    over: demand > capacity + 1e-9,
    sameRpm,
    sameGear: gearSpeed(sameRpm, baseSpeeds),
    generators: gens,
    rows: details,
    baseSpeeds,
  };
}

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/**
 * Highest speeds keeping the current ratios between rows, where rows that hit
 * the 256 RPM cap stay there and the rest share the leftover capacity.
 */
export function proportionalMax(rows, capacity) {
  const out = rows.map((r) => (r.impact * r.count > 0 && r.rpm > 0 ? null : r.rpm > 0 ? MAX_RPM : 0));
  let active = rows.map((r, i) => i).filter((i) => out[i] === null);
  let remaining = capacity;
  while (active.length) {
    const weight = active.reduce((s, i) => s + rows[i].impact * rows[i].count * rows[i].rpm, 0);
    const k = remaining / weight;
    const capped = active.filter((i) => rows[i].rpm * k >= MAX_RPM);
    if (!capped.length) {
      for (const i of active) out[i] = Math.max(0, rows[i].rpm * k);
      break;
    }
    for (const i of capped) {
      out[i] = MAX_RPM;
      remaining -= rows[i].impact * rows[i].count * MAX_RPM;
    }
    active = active.filter((i) => !capped.includes(i));
  }
  return out;
}

/**
 * Best speed not above `max` reachable from a generator speed with plain
 * cogwheel ratios (each large↔small cog step doubles or halves the speed).
 * Returns { rpm, from } or null.
 */
export function gearSpeed(max, baseSpeeds) {
  let best = null;
  for (const b of baseSpeeds) {
    let s = b;
    while (s * 2 <= Math.min(max, MAX_RPM) + 1e-9) s *= 2;
    while (s > max + 1e-9 && s >= 1 / 64) s /= 2;
    if (s <= max + 1e-9 && s <= MAX_RPM && (!best || s > best.rpm)) best = { rpm: s, from: b };
  }
  return best;
}

export function encodeSetup(setup) {
  const json = JSON.stringify(setup);
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  bytes.forEach((b) => { bin += String.fromCharCode(b); });
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeSetup(s) {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64);
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(bytes));
}
