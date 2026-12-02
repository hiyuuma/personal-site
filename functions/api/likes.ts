import {
  FunctionContext,
  error,
  json,
  readPayload,
  readStats,
  sha256Hex,
  stringValue,
  validTarget,
} from './_stats-common';

const RATE_LIMIT_PER_HOUR = 100;

export async function onRequestPost({ request, env }: FunctionContext): Promise<Response> {
  const payload = await readPayload(request);
  if (!payload) {
    return error('送信形式が正しくありません。', 400);
  }

  const type = stringValue(payload.type);
  const slug = stringValue(payload.slug);

  if (!validTarget(type, slug)) {
    return error('対象の記事が正しくありません。', 400);
  }

  const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown';
  const ipHash = await sha256Hex(ip);
  const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();

  // 補足: レート制限は post_likes の created_at から数えています。
  // いいねを取り消すと行が消えるため厳密な回数ではありませんが、
  // 短時間に大量の操作を行う利用を抑止する目的では十分と判断しています。
  try {
    const countRow = await env.DB
      .prepare('SELECT COUNT(*) AS count FROM post_likes WHERE ip_hash = ? AND created_at >= ?')
      .bind(ipHash, since)
      .first<{ count: number }>();

    if ((countRow?.count ?? 0) >= RATE_LIMIT_PER_HOUR) {
      return error('操作が集中しています。1時間ほど待ってから再度お試しください。', 429);
    }

    const existing = await env.DB
      .prepare('SELECT 1 AS liked FROM post_likes WHERE post_type = ? AND slug = ? AND ip_hash = ?')
      .bind(type, slug, ipHash)
      .first<{ liked: number }>();

    let liked: boolean;
    if (existing) {
      await env.DB
        .prepare('DELETE FROM post_likes WHERE post_type = ? AND slug = ? AND ip_hash = ?')
        .bind(type, slug, ipHash)
        .run();
      await env.DB
        .prepare(
          `INSERT INTO post_stats (post_type, slug, views, likes)
           VALUES (?, ?, 0, 0)
           ON CONFLICT (post_type, slug)
           DO UPDATE SET likes = MAX(0, likes - 1)`
        )
        .bind(type, slug)
        .run();
      liked = false;
    } else {
      await env.DB
        .prepare('INSERT INTO post_likes (post_type, slug, ip_hash, created_at) VALUES (?, ?, ?, ?)')
        .bind(type, slug, ipHash, new Date().toISOString())
        .run();
      await env.DB
        .prepare(
          `INSERT INTO post_stats (post_type, slug, views, likes)
           VALUES (?, ?, 0, 1)
           ON CONFLICT (post_type, slug)
           DO UPDATE SET likes = likes + 1`
        )
        .bind(type, slug)
        .run();
      liked = true;
    }

    const stats = await readStats(env.DB, type, slug);
    return json({ likes: stats.likes, liked });
  } catch {
    return error('いいねを保存できませんでした。', 500);
  }
}
