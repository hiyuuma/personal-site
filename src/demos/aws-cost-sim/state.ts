// URL schema for aws-cost-sim (v=1). Keys are short; values are readable.

import { decodeQuery, encodeQuery, type Schema } from '../shared/url-state.ts';
import { DB_CLASSES, INSTANCE_TYPES, LIMITS, normalize, type Config } from './model.ts';
import { DEFAULT_PRESET, PRESETS, PRESET_IDS, type PresetId } from './presets.ts';

export const URL_VERSION = '1';

/** URL key -> Config field */
const KEYS: Record<string, keyof Config> = {
  az: 'az',
  n: 'perAz',
  it: 'instance',
  vol: 'volumeGb',
  lb: 'lb',
  heal: 'heal',
  pl: 'placement',
  nat: 'nat',
  db: 'db',
  dbc: 'dbClass',
  dbs: 'dbStorageGb',
  tr: 'traffic',
  hm: 'hours',
  hpd: 'hoursPerDay',
  days: 'days',
};

const int = (k: keyof typeof LIMITS) => ({ kind: 'int', min: LIMITS[k][0], max: LIMITS[k][1] }) as const;

export const SCHEMA: Schema = {
  p: { kind: 'enum', values: PRESET_IDS },
  az: int('az'),
  n: int('perAz'),
  it: { kind: 'enum', values: INSTANCE_TYPES },
  vol: int('volumeGb'),
  lb: { kind: 'enum', values: ['none', 'alb'] },
  heal: { kind: 'enum', values: ['off', 'on'] },
  pl: { kind: 'enum', values: ['public', 'private'] },
  nat: { kind: 'enum', values: ['shared', 'per-az'] },
  db: { kind: 'enum', values: ['none', 'single', 'multi'] },
  dbc: { kind: 'enum', values: DB_CLASSES },
  dbs: int('dbStorageGb'),
  tr: { kind: 'enum', values: ['learn', 'small', 'medium'] },
  hm: { kind: 'enum', values: ['always', 'study'] },
  hpd: int('hoursPerDay'),
  days: int('days'),
};

export interface State {
  preset: PresetId;
  config: Config;
}

function toFlat(s: State): Record<string, string | number> {
  const flat: Record<string, string | number> = { p: s.preset };
  for (const [k, f] of Object.entries(KEYS)) flat[k] = s.config[f];
  return flat;
}

export function stateToQuery(s: State): string {
  return encodeQuery(toFlat(s), SCHEMA, URL_VERSION);
}

/**
 * Restore state from a query. The preset (p) decides the defaults for keys that are absent.
 * `invalid` is true when part of the query had to be replaced with defaults.
 */
export function queryToState(query: URLSearchParams, fallbackPreset: PresetId = DEFAULT_PRESET): { state: State; invalid: boolean } {
  const pRaw = query.get('p');
  const preset = (PRESET_IDS as string[]).includes(pRaw ?? '') ? (pRaw as PresetId) : fallbackPreset;
  const defaults = toFlat({ preset, config: PRESETS[preset].config });
  const { values, invalid } = decodeQuery(query, SCHEMA, defaults, URL_VERSION);
  const config = { ...PRESETS[preset].config };
  for (const [k, f] of Object.entries(KEYS)) (config as Record<string, unknown>)[f] = values[k];
  const normalized = normalize(config);
  // An impossible combination in a shared URL (e.g. az=1 with lb=alb) also counts as "could not read".
  const changed = (Object.keys(config) as (keyof Config)[]).some((k) => config[k] !== normalized[k]);
  return { state: { preset, config: normalized }, invalid: invalid || changed };
}
