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

const VIEW_WINDOW_MS = 24 * 60 * 60 * 1000;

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
  const now = new Date();

  // 補足: 閲覧数のレート制限（同一IPで1時間100回）は設けていません。
  // post_views は記事ごとに1行だけ保持する方式のため、アクセス頻度を数えられないからです。
  // 代わりに、同一IP・同一記事の24時間以内の再閲覧は加算しない方式で過剰な加算を防いでいます。
  try {
    const viewRow = await env.DB
      .prepare('SELECT viewed_at FROM post_views WHERE post_type = ? AND slug = ? AND ip_hash = ?')
      .bind(type, slug, ipHash)
      .first<{ viewed_at: string }>();

    const lastViewedAt = viewRow ? Date.parse(viewRow.viewed_at) : NaN;
    const withinWindow = Number.isFinite(lastViewedAt) && now.getTime() - lastViewedAt < VIEW_WINDOW_MS;

    if (withinWindow) {
      const stats = await readStats(env.DB, type, slug);
      return json({ views: stats.views, counted: false });
    }

    const nowIso = now.toISOString();
    await env.DB
      .prepare(
        `INSERT INTO post_views (post_type, slug, ip_hash, viewed_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT (post_type, slug, ip_hash)
         DO UPDATE SET viewed_at = excluded.viewed_at`
      )
      .bind(type, slug, ipHash, nowIso)
      .run();

    await env.DB
      .prepare(
        `INSERT INTO post_stats (post_type, slug, views, likes)
         VALUES (?, ?, 1, 0)
         ON CONFLICT (post_type, slug)
         DO UPDATE SET views = views + 1`
      )
      .bind(type, slug)
      .run();

    const stats = await readStats(env.DB, type, slug);
    return json({ views: stats.views, counted: true });
  } catch {
    return error('閲覧数を記録できませんでした。', 500);
  }
}
