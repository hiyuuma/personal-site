---
title: "Cloudflare Pages に静的サイトをデプロイするハンズオン"
date: 2026-11-25
description: "Astro で作った静的サイトを Cloudflare Pages に載せるまでの手順と実測記録。"
tags: ["Cloudflare", "Astro", "静的サイト"]
category: hands-on
verified_date: 2026-11-25
target_version: "astro 5.x / wrangler 4.x"
duration_min_actual: 47
cost_yen_actual: 0
---

これはサンプル記事です。

Astro で出力した静的サイトを Cloudflare Pages にデプロイするまでを、実際にやりながら記録した。無料枠の範囲で完結し、費用はかからなかった。

## 手順の概要

1. `npm run build` で `dist/` を出力する
2. Cloudflare のダッシュボードから Pages プロジェクトを作成し、Git リポジトリを接続する
3. ビルドコマンドに `npm run build`、出力ディレクトリに `dist` を指定する

## つまずいた点

最初のデプロイでビルドが失敗した。Pages 側の Node.js のバージョンが古いためで、環境変数 `NODE_VERSION` を指定して解決した。ここで10分ほどロスしている。実測の所要時間 47 分にはこのロスも含めてある。

## 所感

接続さえ済めば、あとは push ごとに自動でデプロイされる。個人サイトの用途では十分すぎる手軽さだった。
