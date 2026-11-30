interface D1Result<T> {
  results?: T[];
}

interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = unknown>(): Promise<T | null>;
  all<T = unknown>(): Promise<D1Result<T>>;
  run(): Promise<unknown>;
}

interface D1Database {
  prepare(query: string): D1PreparedStatement;
}

interface Env {
  DB: D1Database;
  TURNSTILE_SECRET?: string;
}

interface FunctionContext {
  request: Request;
  env: Env;
}

interface CommentRow {
  id: number;
  name: string | null;
  body: string;
  created_at: string;
}

const POST_TYPES = new Set(['articles', 'blog']);
const SLUG_PATTERN = /^[A-Za-z0-9_-]+$/;

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  });
}

function error(message: string, status: number): Response {
  return json({ error: message }, status);
}

function validTarget(type: string, slug: string): boolean {
  return POST_TYPES.has(type) && SLUG_PATTERN.test(slug);
}

function lengthOf(value: string): number {
  return Array.from(value).length;
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

async function readPayload(request: Request): Promise<Record<string, unknown> | null> {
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

function stringValue(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

async function verifyTurnstile(secret: string, token: string, ip: string): Promise<boolean> {
  if (!token) return false;

  const body = new URLSearchParams({
    secret,
    response: token,
  });
  if (ip !== 'unknown') body.set('remoteip', ip);

  try {
    const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body,
    });
    if (!response.ok) return false;
    const result = await response.json() as { success?: boolean };
    return result.success === true;
  } catch {
    return false;
  }
}

export async function onRequestGet({ request, env }: FunctionContext): Promise<Response> {
  const url = new URL(request.url);
  const type = url.searchParams.get('type') ?? '';
  const slug = url.searchParams.get('slug') ?? '';

  if (!validTarget(type, slug)) {
    return error('コメントの対象が正しくありません。', 400);
  }

  try {
    const { results = [] } = await env.DB
      .prepare(
        `SELECT id, name, body, created_at
         FROM comments
         WHERE post_type = ? AND slug = ? AND status = 'approved'
         ORDER BY created_at ASC`
      )
      .bind(type, slug)
      .all<CommentRow>();

    return json({ comments: results });
  } catch {
    return error('コメントを読み込めませんでした。', 500);
  }
}

export async function onRequestPost({ request, env }: FunctionContext): Promise<Response> {
  const payload = await readPayload(request);
  if (!payload) {
    return error('送信形式が正しくありません。', 400);
  }

  if (stringValue(payload.website)) {
    return json({ ok: true });
  }

  const type = stringValue(payload.type);
  const slug = stringValue(payload.slug);
  const name = stringValue(payload.name) || '匿名';
  const body = stringValue(payload.body);
  const turnstileToken = stringValue(payload.turnstileToken ?? payload['cf-turnstile-token']);

  if (!validTarget(type, slug)) {
    return error('コメントの対象が正しくありません。', 400);
  }
  if (!body) {
    return error('本文を入力してください。', 400);
  }
  if (lengthOf(body) > 1000) {
    return error('本文は1000文字以内で入力してください。', 400);
  }
  if (lengthOf(name) > 50) {
    return error('名前は50文字以内で入力してください。', 400);
  }

  const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown';

  if (env.TURNSTILE_SECRET) {
    const verified = await verifyTurnstile(env.TURNSTILE_SECRET, turnstileToken, ip);
    if (!verified) {
      return error('確認テストに失敗しました。時間をおいて再度お試しください。', 400);
    }
  }

  const ipHash = await sha256Hex(ip);
  const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();

  try {
    const countRow = await env.DB
      .prepare('SELECT COUNT(*) AS count FROM comments WHERE ip_hash = ? AND created_at >= ?')
      .bind(ipHash, since)
      .first<{ count: number }>();

    if ((countRow?.count ?? 0) >= 5) {
      return error('投稿が集中しています。1時間ほど待ってから再度お試しください。', 429);
    }

    await env.DB
      .prepare(
        `INSERT INTO comments (post_type, slug, name, body, status, ip_hash, created_at)
         VALUES (?, ?, ?, ?, 'pending', ?, ?)`
      )
      .bind(type, slug, name, body, ipHash, new Date().toISOString())
      .run();

    return json({ ok: true });
  } catch {
    return error('コメントを保存できませんでした。', 500);
  }
}
