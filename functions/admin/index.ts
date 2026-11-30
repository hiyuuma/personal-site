interface D1Result<T> {
  results?: T[];
}

interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  all<T = unknown>(): Promise<D1Result<T>>;
  run(): Promise<unknown>;
}

interface D1Database {
  prepare(query: string): D1PreparedStatement;
}

interface Env {
  DB: D1Database;
  ADMIN_TOKEN?: string;
}

interface FunctionContext {
  request: Request;
  env: Env;
}

interface CommentRow {
  id: number;
  post_type: string;
  slug: string;
  name: string | null;
  body: string;
  created_at: string;
}

const COOKIE_NAME = 'aks_admin';

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function htmlResponse(body: string, status = 200, headers: HeadersInit = {}): Response {
  return new Response(body, {
    status,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      ...headers,
    },
  });
}

function layout(title: string, content: string): string {
  return `<!doctype html>
<html lang="ja">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)}</title>
  <style>
    :root {
      color-scheme: light dark;
      --bg: #fcfbf8;
      --fg: #252420;
      --muted: #625d54;
      --border: #ddd8ce;
      --surface: #f4f1ea;
      --control-border: #8b8275;
      --accent: #285779;
    }
    @media (prefers-color-scheme: dark) {
      :root {
        --bg: #1c1b19;
        --fg: #ece8df;
        --muted: #b7b0a4;
        --border: #3e3a34;
        --surface: #252320;
        --control-border: #82796c;
        --accent: #a0c6e3;
      }
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: "Hiragino Sans", "Yu Gothic", "Meiryo", "Noto Sans JP", system-ui, sans-serif;
      line-height: 1.75;
      color: var(--fg);
      background: var(--bg);
    }
    main {
      max-width: 48rem;
      margin: 0 auto;
      padding: 2.5rem 1.25rem 4rem;
    }
    h1 { font-size: 1.75rem; line-height: 1.4; margin: 0 0 1.5rem; }
    h2 { font-size: 1.25rem; line-height: 1.4; margin: 2.5rem 0 1rem; }
    label { display: block; margin-bottom: 0.375rem; }
    input[type="password"] {
      width: min(100%, 24rem);
      min-height: 48px;
      padding: 0.5rem 0.75rem;
      font: inherit;
      font-size: 1rem;
      color: var(--fg);
      background: var(--bg);
      border: 1px solid var(--control-border);
      border-radius: 4px;
    }
    button {
      min-height: 44px;
      padding: 0.375rem 0.875rem;
      font: inherit;
      font-size: 0.95rem;
      color: #fff;
      background: var(--accent);
      border: 1px solid var(--accent);
      border-radius: 4px;
      cursor: pointer;
    }
    button.secondary {
      color: var(--fg);
      background: var(--surface);
      border-color: var(--control-border);
    }
    form.login-form { margin-top: 1.5rem; }
    form.login-form button { margin-top: 1rem; }
    .message { color: var(--muted); }
    .error { color: #a33; }
    .comment {
      margin: 1rem 0;
      padding: 1rem;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 4px;
    }
    .comment-meta {
      display: flex;
      flex-wrap: wrap;
      gap: 0.25rem 0.75rem;
      color: var(--muted);
      font-size: 0.85rem;
      font-variant-numeric: tabular-nums;
    }
    .comment-name { margin: 0.75rem 0 0.25rem; font-weight: 600; }
    .comment-body { margin: 0; white-space: normal; overflow-wrap: anywhere; }
    .actions { display: flex; gap: 0.75rem; margin-top: 1rem; }
    :focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; }
  </style>
</head>
<body>
  <main>${content}</main>
</body>
</html>`;
}

function loginPage(errorMessage = ''): string {
  return layout('コメント管理', `
    <h1>コメント管理</h1>
    <p class="message">管理用トークンを入力してください。</p>
    ${errorMessage ? `<p class="error">${escapeHtml(errorMessage)}</p>` : ''}
    <form class="login-form" method="post" action="/admin">
      <label for="token">管理用トークン</label>
      <input type="password" id="token" name="token" autocomplete="current-password" required>
      <button type="submit">ログイン</button>
    </form>
  `);
}

function unconfiguredPage(): string {
  return layout('コメント管理', `
    <h1>コメント管理</h1>
    <p class="message">管理用トークンが設定されていません。管理者に設定をご確認ください。</p>
  `);
}

function cookieToken(request: Request): string | null {
  const header = request.headers.get('cookie');
  if (!header) return null;

  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === COOKIE_NAME) {
      try {
        return decodeURIComponent(rest.join('='));
      } catch {
        return null;
      }
    }
  }
  return null;
}

function isAuthenticated(request: Request, env: Env): boolean {
  return Boolean(env.ADMIN_TOKEN) && cookieToken(request) === env.ADMIN_TOKEN;
}

function commentHtml(comment: CommentRow, pending: boolean): string {
  const body = escapeHtml(comment.body).replaceAll('\n', '<br>');
  const actionButtons = pending
    ? `<button type="submit" name="action" value="approve">承認</button>
       <button class="secondary" type="submit" name="action" value="reject">却下</button>`
    : `<button class="secondary" type="submit" name="action" value="reject">却下（取り消し）</button>`;

  return `<article class="comment">
    <div class="comment-meta">
      <span>${escapeHtml(comment.post_type)}</span>
      <span>${escapeHtml(comment.slug)}</span>
      <time datetime="${escapeHtml(comment.created_at)}">${escapeHtml(comment.created_at)}</time>
    </div>
    <p class="comment-name">${escapeHtml(comment.name || '匿名')}</p>
    <p class="comment-body">${body}</p>
    <form class="actions" method="post" action="/admin">
      <input type="hidden" name="id" value="${escapeHtml(comment.id)}">
      ${actionButtons}
    </form>
  </article>`;
}

function adminPage(pending: CommentRow[], approved: CommentRow[]): string {
  const pendingHtml = pending.length
    ? pending.map((comment) => commentHtml(comment, true)).join('\n')
    : '<p class="message">承認待ちのコメントはありません。</p>';
  const approvedHtml = approved.length
    ? approved.map((comment) => commentHtml(comment, false)).join('\n')
    : '<p class="message">承認済みのコメントはありません。</p>';

  return layout('コメント管理', `
    <h1>コメント管理</h1>
    <section>
      <h2>承認待ち</h2>
      ${pendingHtml}
    </section>
    <section>
      <h2>承認済み（最近20件）</h2>
      ${approvedHtml}
    </section>
  `);
}

async function fetchComments(env: Env, status: 'pending' | 'approved', limit?: number): Promise<CommentRow[]> {
  const limitClause = limit ? ' LIMIT ?' : '';
  const statement = env.DB.prepare(
    `SELECT id, post_type, slug, name, body, created_at
     FROM comments
     WHERE status = ?
     ORDER BY created_at DESC${limitClause}`
  );
  const bound = limit ? statement.bind(status, limit) : statement.bind(status);
  const { results = [] } = await bound.all<CommentRow>();
  return results;
}

export async function onRequestGet({ request, env }: FunctionContext): Promise<Response> {
  if (!env.ADMIN_TOKEN) {
    return htmlResponse(unconfiguredPage(), 500);
  }
  if (!isAuthenticated(request, env)) {
    return htmlResponse(loginPage(), 401);
  }

  try {
    const [pending, approved] = await Promise.all([
      fetchComments(env, 'pending'),
      fetchComments(env, 'approved', 20),
    ]);
    return htmlResponse(adminPage(pending, approved));
  } catch {
    return htmlResponse(layout('コメント管理', `
      <h1>コメント管理</h1>
      <p class="error">コメントを読み込めませんでした。時間をおいて再度お試しください。</p>
    `), 500);
  }
}

export async function onRequestPost({ request, env }: FunctionContext): Promise<Response> {
  const form = await request.formData();
  const token = form.get('token');

  if (typeof token === 'string') {
    if (!env.ADMIN_TOKEN || token !== env.ADMIN_TOKEN) {
      return htmlResponse(loginPage('トークンが一致しませんでした。入力内容をご確認ください。'), 401);
    }

    const adminUrl = new URL('/admin', request.url).toString();
    return new Response(null, {
      status: 303,
      headers: {
        location: adminUrl,
        'set-cookie': `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/admin; Max-Age=43200; HttpOnly; Secure; SameSite=Lax`,
      },
    });
  }

  if (!env.ADMIN_TOKEN) {
    return htmlResponse(unconfiguredPage(), 500);
  }
  if (!isAuthenticated(request, env)) {
    return htmlResponse(loginPage(), 401);
  }

  const action = form.get('action');
  const idValue = form.get('id');
  const id = typeof idValue === 'string' && /^\d+$/.test(idValue) ? Number(idValue) : null;

  if ((action !== 'approve' && action !== 'reject') || id === null) {
    return htmlResponse(layout('コメント管理', `
      <h1>コメント管理</h1>
      <p class="error">操作内容が正しくありません。管理画面から再度お試しください。</p>
    `), 400);
  }

  try {
    await env.DB
      .prepare('UPDATE comments SET status = ? WHERE id = ?')
      .bind(action === 'approve' ? 'approved' : 'rejected', id)
      .run();
  } catch {
    return htmlResponse(layout('コメント管理', `
      <h1>コメント管理</h1>
      <p class="error">コメントを更新できませんでした。時間をおいて再度お試しください。</p>
    `), 500);
  }

  return new Response(null, {
    status: 303,
    headers: { location: new URL('/admin', request.url).toString() },
  });
}
