# Phase 1 レポート：Astro 骨格

2026-11-28 / 担当：Devin（SWE-2.1 medium）

## 作ったもの

個人サイト「Applied Knowledge Studio」の静的サイト骨格。Astro（静的出力、SSR アダプタなし）で構築し、指示書の要件をすべて実装した。

- **プロジェクト初期化**：`astro`, `@astrojs/rss`, `@astrojs/sitemap` のみ。それ以外の依存は追加していない。`site` は仮の `https://applied-knowledge-studio.pages.dev`。
- **Content Collections**（`src/content.config.ts`）：`blog` と `articles` を Zod スキーマで定義。`articles` は category（enum）・verified_date・fleet_checked_date・target_version・duration_min_actual・cost_yen_actual・source_material を持つ。
- **「実検証済み」バッジ**：`verified_date` があり `duration_min_actual` と `cost_yen_actual` が揃った記事だけに表示（判定は `src/utils/content.ts` の `isVerified`）。一覧・記事ページの双方に出る。
- **ページ**：
  - `/` サイト名＋一文説明、blog/articles 混在の新着 5 件、セクション導線、仕事の窓口への導線
  - `/blog/` 一覧（日付降順、draft 除外）、`/blog/[slug]/` 記事ページ
  - `/articles/` 一覧（カテゴリとタグによるブラウザ側絞り込み、素の JS）、`/articles/[slug]/` 記事ページ（実測ボックス：実施日・所要時間・費用・対象バージョンを frontmatter から表示）
  - `/about/` プロフィール（運営名・AKS の名前の由来）と仕事の窓口（料金表、問い合わせは「準備中」）
  - `/rss.xml`、`sitemap-index.xml`、`404` ページ
- **デザイン**：プレーン CSS（`src/styles/global.css`）。本文幅 42rem、システムフォントスタック、`prefers-color-scheme` 追従の CSS 変数でダーク/ライト両対応。グラデーション・絵文字装飾なし。
- **サンプルコンテンツ**：blog 2 本、articles 2 本（冒頭に「これはサンプル記事です」と明記）。articles 1 本（static-site-on-cloudflare）に verified_date・実測値を入れ、バッジと実測ボックスの表示を確認できるようにした。もう 1 本（rag-chunk-size）は実測なしで、バッジが出ないことの対照になる。
- **README.md**：既存内容を残し、開発手順（install / dev / build）を追記。

## ビルド結果

`npm run build` エラーなしで完了。`dist/` に以下が出力された。

```
/404.html
/about/index.html
/articles/index.html
/articles/rag-chunk-size/index.html
/articles/static-site-on-cloudflare/index.html
/blog/index.html
/blog/editor-setup/index.html
/blog/first-post/index.html
/index.html
/rss.xml
/sitemap-index.xml（+ sitemap-0.xml）
```

9 ページビルド。375px 幅のスクリーンショット（headless Chromium）で `/`, `/blog/`, `/articles/`, 記事ページ, `/about/` を確認し、横スクロールや崩れがないことを目視で確認した。

## ファイル構成

```
astro.config.mjs        # site 設定、sitemap 統合
tsconfig.json           # astro/tsconfigs/strict
src/
  content.config.ts     # blog / articles コレクション定義
  layouts/Base.astro    # ヘッダー・フッター共通レイアウト
  components/
    VerifiedBadge.astro # 実検証済みバッジ
    MeasureBox.astro    # 実測ボックス
  pages/
    index.astro         # トップ
    blog/index.astro, blog/[slug].astro
    articles/index.astro, articles/[slug].astro
    about.astro, 404.astro, rss.xml.ts
  styles/global.css     # 全サイト共通のプレーン CSS
  utils/content.ts      # isVerified / formatDate
  content/blog/*.md     # サンプル 2 本
  content/articles/*.md # サンプル 2 本
docs/PHASE1_REPORT.md   # 本書
```

## 残課題

- **デザインの最終仕上げは別担当**。現状はタイポグラフィ基調の素案レベル。配色・コントラストの微調整、フッターや導線の見せ方は仕上げ工程で詰める想定。
- **問い合わせ窓口は「準備中」の仮文言**。フォームかメールアドレスのどちらで開くか要判断。
- **絞り込みフィルタはカテゴリ・タグ各 1 条件のみ**。件数が増えたら複数タグ選択や検索の要否を再検討。
- **fleet_checked_date と source_material はスキーマに定義済みだが表示面には未反映**。複数環境での再検証運用（fleet チェック）の表示仕様は Phase 2 以降で詰める必要がある。
- **OGP / アイコン未整備**。ファビコンも Astro デフォルトのまま（favicon は未配置なら要追加）。
- **Cloudflare Pages への接続・デプロイは別工程**（本フェーズの範囲外）。

## Git

ローカルコミット 2 件（初期化＋骨格一式 / 本レポート）。push はしていない。
