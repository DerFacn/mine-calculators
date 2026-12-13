// Default kinetic stress values of the Create mod (server config defaults,
// Create 0.5.1 / 6.x). Servers and modpacks can change them, so every value
// is editable in the UI.
//
// In Create, a consumer uses  impact × |RPM|  stress units (SU), and a
// generator provides  capacity × |its own RPM|  SU. Gearing changes speed,
// never the total stress budget of the network.

export const MAX_RPM = 256;

/** Stress consumers: impact is SU per RPM for ONE block. */
export const CONSUMERS = [
  { id: 'mechanical_press', impact: 8 },
  { id: 'mechanical_mixer', impact: 4 },
  { id: 'millstone', impact: 4 },
  { id: 'crushing_wheel', impact: 8 },
  { id: 'mechanical_saw', impact: 4 },
  { id: 'mechanical_drill', impact: 4 },
  { id: 'deployer', impact: 4 },
  { id: 'encased_fan', impact: 2 },
  { id: 'mechanical_crafter', impact: 2 },
  { id: 'mechanical_arm', impact: 2 },
  { id: 'mechanical_pump', impact: 4 },
  { id: 'mechanical_bearing', impact: 4 },
  { id: 'clockwork_bearing', impact: 4 },
  { id: 'mechanical_piston', impact: 4 },
  { id: 'rope_pulley', impact: 4 },
  { id: 'turntable', impact: 4 },
  { id: 'weighted_ejector', impact: 2 },
  { id: 'cuckoo_clock', impact: 1 },
  { id: 'custom_consumer', impact: 4, custom: true },
];

/**
 * Generators. `capacity` is SU per RPM (Create config value).
 * kind:
 *   fixed    – fixed speed (water wheels, hand crank)
 *   windmill – speed from sail count
 *   steam    – steam engines on a boiler
 *   motor    – adjustable speed (creative motor)
 *   raw      – "I just know my SU"
 */
export const GENERATORS = [
  { id: 'steam_engine', kind: 'steam', capacity: 1024, rpm: 16 },
  { id: 'windmill_bearing', kind: 'windmill', capacity: 512, sailsPerRpm: 8, minSails: 8, maxRpm: 16 },
  { id: 'water_wheel', kind: 'fixed', capacity: 32, rpm: 8 },
  { id: 'large_water_wheel', kind: 'fixed', capacity: 128, rpm: 4 },
  { id: 'hand_crank', kind: 'fixed', capacity: 8, rpm: 32 },
  { id: 'creative_motor', kind: 'motor', capacity: 16384, rpm: 64 },
  { id: 'raw_su', kind: 'raw', su: 2048, rpm: 0 },
];

export const MAX_BOILER_LEVEL = 18;

export const consumerDef = (id) => CONSUMERS.find((c) => c.id === id) || CONSUMERS[CONSUMERS.length - 1];
export const generatorDef = (id) => GENERATORS.find((g) => g.id === id) || GENERATORS[GENERATORS.length - 1];

export function newGenerator(id) {
  const d = generatorDef(id);
  const g = { type: d.id, count: 1 };
  if (d.kind === 'fixed' || d.kind === 'motor') Object.assign(g, { rpm: d.rpm, capacity: d.capacity });
  if (d.kind === 'windmill') Object.assign(g, { sails: 64, capacity: d.capacity, sailsPerRpm: d.sailsPerRpm });
  if (d.kind === 'steam') Object.assign(g, { engines: 6, level: MAX_BOILER_LEVEL, capacity: d.capacity, rpm: d.rpm });
  if (d.kind === 'raw') Object.assign(g, { su: d.su, rpm: d.rpm });
  return g;
}

export function newConsumer(id, rpm = 64) {
  const d = consumerDef(id);
  return { type: d.id, count: 1, rpm, impact: d.impact, label: '' };
}
