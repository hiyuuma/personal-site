export interface D1Result<T> {
  results?: T[];
}

export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = unknown>(): Promise<T | null>;
  all<T = unknown>(): Promise<D1Result<T>>;
  run(): Promise<unknown>;
}

export interface D1Database {
  prepare(query: string): D1PreparedStatement;
  batch(statements: D1PreparedStatement[]): Promise<D1Result<unknown>[]>;
}

export interface Env {
  DB: D1Database;
}

export interface FunctionContext {
  request: Request;
  env: Env;
}

export const POST_TYPES = new Set(['articles', 'blog']);
export const SLUG_PATTERN = /^[A-Za-z0-9_-]+$/;
const VISITOR_TOKEN_PATTERN = /^[A-Za-z0-9-]{16,64}$/;

export function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  });
}

export function error(message: string, status: number): Response {
  return json({ error: message }, status);
}

export function validTarget(type: string, slug: string): boolean {
  return POST_TYPES.has(type) && SLUG_PATTERN.test(slug);
}

export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

// post_views / post_likes の ip_hash 列には、ブラウザトークンのハッシュ、
// またはトークンがない利用者のIPハッシュが入ります。
export async function identityHash(request: Request): Promise<string> {
  const visitorToken = request.headers.get('X-Visitor-Token') ?? '';
  if (VISITOR_TOKEN_PATTERN.test(visitorToken)) {
    return sha256Hex(`token:${visitorToken}`);
  }

  const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown';
  return sha256Hex(ip);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export async function readPayload(request: Request): Promise<Record<string, unknown> | null> {
  const contentType = request.headers.get('content-type') ?? '';
  try {
    if (contentType.includes('application/json')) {
      const payload = await request.json();
      return isRecord(payload) ? payload : null;
    }

    if (contentType.includes('application/x-www-form-urlencoded') || contentType.includes('multipart/form-data')) {
      const form = await request.formData();
      const payload: Record<string, unknown> = {};
      for (const [key, value] of form.entries()) {
        if (typeof value === 'string') payload[key] = value;
      }
      return payload;
    }
  } catch {
    return null;
  }
  return null;
}

export function stringValue(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

export interface StatsRow {
  views: number;
  likes: number;
}

export async function readStats(db: D1Database, type: string, slug: string): Promise<StatsRow> {
  const row = await db
    .prepare('SELECT views, likes FROM post_stats WHERE post_type = ? AND slug = ?')
    .bind(type, slug)
    .first<StatsRow>();
  return { views: row?.views ?? 0, likes: row?.likes ?? 0 };
}
