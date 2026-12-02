import {
  D1Database,
  FunctionContext,
  error,
  json,
  readStats,
  sha256Hex,
  validTarget,
  POST_TYPES,
  SLUG_PATTERN,
} from './_stats-common';

const LIST_LIMIT = 50;

export async function onRequestGet({ request, env }: FunctionContext): Promise<Response> {
  const url = new URL(request.url);
  const listParam = url.searchParams.get('list');

  if (listParam !== null) {
    return handleList(listParam, env.DB);
  }

  const type = url.searchParams.get('type') ?? '';
  const slug = url.searchParams.get('slug') ?? '';

  if (!validTarget(type, slug)) {
    return error('対象の記事が正しくありません。', 400);
  }

  const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown';
  const ipHash = await sha256Hex(ip);

  try {
    const stats = await readStats(env.DB, type, slug);
    const likeRow = await env.DB
      .prepare('SELECT 1 AS liked FROM post_likes WHERE post_type = ? AND slug = ? AND ip_hash = ?')
      .bind(type, slug, ipHash)
      .first<{ liked: number }>();

    return json({ views: stats.views, likes: stats.likes, liked: likeRow !== null });
  } catch {
    return error('統計情報を読み込めませんでした。', 500);
  }
}

async function handleList(listParam: string, db: D1Database): Promise<Response> {
  const keys = listParam
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0)
    .slice(0, LIST_LIMIT);

  const targets: { key: string; type: string; slug: string }[] = [];
  const seen = new Set<string>();
  for (const entry of keys) {
    const separator = entry.indexOf(':');
    if (separator <= 0) continue;
    const type = entry.slice(0, separator);
    const slug = entry.slice(separator + 1);
    if (!POST_TYPES.has(type) || !SLUG_PATTERN.test(slug)) continue;
    const key = `${type}:${slug}`;
    if (seen.has(key)) continue;
    seen.add(key);
    targets.push({ key, type, slug });
  }

  try {
    const statements = targets.map((target) =>
      db
        .prepare('SELECT views, likes FROM post_stats WHERE post_type = ? AND slug = ?')
        .bind(target.type, target.slug)
    );
    const results = statements.length > 0 ? await db.batch(statements) : [];

    const stats: Record<string, { views: number; likes: number }> = {};
    targets.forEach((target, index) => {
      const row = results[index]?.results?.[0] as { views: number; likes: number } | undefined;
      stats[target.key] = { views: row?.views ?? 0, likes: row?.likes ?? 0 };
    });

    return json({ stats });
  } catch {
    return error('統計情報を読み込めませんでした。', 500);
  }
}
