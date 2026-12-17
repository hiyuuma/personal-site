---
title: "家計の固定費メモを作りました：月合計と年換算を自動計算"
date: 2026-12-17
description: "固定費を登録すると月合計・年換算・次回支払日を自動計算するメモアプリを、OpenCode v2（DeepSeek V4.1 Flash）で作りました。約1分10秒で完成した制作の記録です。"
tags: ["OpenCode", "AIエージェント", "DeepSeek", "家計", "固定費"]
draft: false
---

OpenCode 量産実験の第8弾は、家計の固定費を見える化するメモアプリです。サブスクリプションが増えた時代の、小さな棚卸し道具を意図しました。

## 作ったもの

![家計の固定費メモの画面](/images/opencode-batch/fixed-costs.png)

- 固定費を、名前・金額・支払日・カテゴリで登録できます
- 月合計と年換算を自動計算します
- カテゴリ別の集計と割合を表示します
- 次回支払日までの日数を表示し、近いものは強調されます
- データはブラウザ内に保存されます

## リンク

- 公開ページ：[家計の固定費メモ](https://opencode-batch-apps.pages.dev/fixed-costs/)
- GitHub：[hiyuuma/opencode-batch-fixed-costs](https://github.com/hiyuuma/opencode-batch-fixed-costs)
- まとめページ：[OpenCode Batch Apps](https://opencode-batch-apps.pages.dev/)

## 制作の経緯と発見

担当は DeepSeek V4.1 Flash で、所要時間は約1分10秒でした。入力フォームと集計という定型の組み合わせは、エージェントが最も速く正確に書ける題材のようです。

私自身、開発系のサブスクリプションを多数契約しており、固定費の棚卸しは定期的に必要です。今回のアプリはサーバーを使わずデータがブラウザ内に閉じるため、家計のような情報を入れても外部に送信されません。「データを外に出さない」という性質は、単一 HTML アプリの実用上の利点だと改めて感じました。

## まとめ

定型の CRUD（登録・表示・集計）アプリは、仕様書さえ決まれば1分台で完成します。自分の固定費の棚卸しに、さっそく使うつもりです。
