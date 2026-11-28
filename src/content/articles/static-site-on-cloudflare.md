---
title: "【サンプル】Cloudflare Pages に静的サイトをデプロイするハンズオン"
date: 2026-11-25
description: "Astro で作った静的サイトを Cloudflare Pages に載せる手順のサンプル記事です。"
tags: ["Cloudflare", "Astro", "静的サイト"]
category: hands-on
target_version: "astro 5.x / wrangler 4.x"
---

これはサンプル記事です。記事の書き方の見本として置いてあります。

Astro で出力した静的サイトを Cloudflare Pages にデプロイするまでの手順を想定したサンプルです。このサイト自体の実際の構築記録は、ブログの「このサイトの作り方」をご覧ください。

## 手順の概要

1. `npm run build` で `dist/` を出力します
2. Cloudflare のダッシュボードから Pages プロジェクトを作成し、Git リポジトリを接続します
3. ビルドコマンドに `npm run build`、出力ディレクトリに `dist` を指定します

## つまずいた点

最初のデプロイでビルドが失敗しました。Pages 側の Node.js のバージョンが古いためで、環境変数 `NODE_VERSION` を指定して解決しました。ここで10分ほどロスしています。

## 所感

接続さえ済めば、あとはデプロイも簡単です。個人サイトの用途では十分すぎる手軽さでした。
