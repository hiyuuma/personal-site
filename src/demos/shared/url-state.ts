// URL query <-> demo state, with validation.
// Pure module: no DOM access, so it runs in Astro (build time), the browser and `node --test`.

export type FieldSpec =
  | { kind: 'enum'; values: readonly string[] }
  | { kind: 'int'; min: number; max: number };

export type Schema = Record<string, FieldSpec>; // URL key -> spec

/** Keys that other sites append to shared links; they are ignored silently. */
const IGNORED = /^(utm_.*|fbclid|gclid|ref)$/;

export interface Decoded {
  values: Record<string, string | number>;
  /** true when the query had a bad value, an unknown key or an unknown version. */
  invalid: boolean;
}

/**
 * Read `query` against `schema`. Missing keys fall back to `defaults`.
 * Bad values / unknown keys also fall back, and set `invalid`.
 * A version other than `version` resets everything to `defaults`.
 */
export function decodeQuery(
  query: URLSearchParams,
  schema: Schema,
  defaults: Record<string, string | number>,
  version: string,
): Decoded {
  const values: Record<string, string | number> = { ...defaults };
  let invalid = false;
  const v = query.get('v');
  if (v !== null && v !== version) return { values, invalid: true };
  for (const [key, raw] of query) {
    if (key === 'v' || IGNORED.test(key)) continue;
    const spec = schema[key];
    if (!spec) {
      invalid = true;
      continue;
    }
    const parsed = parseValue(raw, spec);
    if (parsed === undefined) invalid = true;
    else values[key] = parsed;
  }
  return { values, invalid };
}

export function parseValue(raw: string, spec: FieldSpec): string | number | undefined {
  if (spec.kind === 'enum') return spec.values.includes(raw) ? raw : undefined;
  if (!/^\d{1,4}$/.test(raw)) return undefined;
  const n = Number(raw);
  return n >= spec.min && n <= spec.max ? n : undefined;
}

/** Serialize in schema order so the same state always gives the same URL. */
export function encodeQuery(values: Record<string, string | number>, schema: Schema, version: string): string {
  const q = new URLSearchParams({ v: version });
  for (const key of Object.keys(schema)) {
    if (values[key] !== undefined) q.set(key, String(values[key]));
  }
  return q.toString();
}
