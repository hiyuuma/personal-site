# Applied Knowledge Studio

個人サイト「Applied Knowledge Studio」（AKS）のリポジトリ。Cloudflare Pages + Astro。記事は静的生成し、コメントのみ Pages Functions + D1 で提供。
運営：Azure Kamsaki oSushi

- 構成：①個人ブログ（技術ブログ＋テキスト）／②ハンズオン・アーキテクチャ等の「実検証済み」記事／プロフィール＋仕事の窓口
- 方針：情報は全部無料、有料は個人の時間だけ
- 計画：`~/workspace/branding-plan/LEARNING_SITE_PLAN.md`（2026-11-28 承認、Phase 0 実施中）
- 記事化フロー：資料を渡す → Muse が検証 → 本人が実検証 → 補足情報を渡す → Muse が記事化 → 本人確認後に公開

状態：Phase 0（方針・判断材料の整備）。Astro プロジェクトの初期化は Phase 1。

## 開発手順

```sh
npm install   # 依存のインストール
npm run dev   # 開発サーバ起動（http://localhost:4321）
npm run build # 静的ビルド（dist/ に出力）
```

## コメント機能

コメントは Cloudflare Pages Functions と D1（`aks-comments`）で受け付け、承認後に記事へ表示します。管理画面は `/admin` です。

```sh
# 本番D1へスキーマを適用
wrangler d1 execute aks-comments --remote --file=schema.sql

# 本番シークレットを設定（値は対話入力）
wrangler pages secret put TURNSTILE_SECRET
wrangler pages secret put ADMIN_TOKEN

# ローカルD1へスキーマを適用
wrangler d1 execute aks-comments --local --file=schema.sql
```

ローカル開発では `.dev.vars.example` を `.dev.vars` にコピーし、開発用の値を設定してください。`.dev.vars` はコミットしません。
