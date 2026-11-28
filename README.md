# Applied Knowledge Studio

個人サイト「Applied Knowledge Studio」（AKS）のリポジトリ。Cloudflare Pages + Astro、完全静的。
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
