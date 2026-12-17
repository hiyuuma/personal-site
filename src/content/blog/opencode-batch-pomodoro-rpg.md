---
title: "集中ポモドーロRPGを作りました：集中するほどキャラが育つタイマー"
date: 2026-12-17
description: "ポモドーロタイマーに経験値とキャラクターの進化を取り入れた「集中ポモドーロRPG」を、OpenCode v2（DeepSeek V4.1 Flash）で作りました。約4分40秒で完成した制作の記録です。"
tags: ["OpenCode", "AIエージェント", "DeepSeek", "ポモドーロ", "生産性"]
draft: false
---

OpenCode 量産実験の第4弾は、集中作業のためのポモドーロタイマーに、育成ゲームの要素を組み合わせたアプリです。

## 作ったもの

![集中ポモドーロRPGの画面](/images/opencode-batch/pomodoro-rpg.png)

- 25分の基本プリセットに加え、5分・15分・50分のプリセットを選べます
- 集中を終えると経験値が貯まり、キャラクターが6段階に進化します
- 本日の集中合計と履歴を表示します
- 終了は音（Web Audio）で知らせます。ミュートも可能です
- データはブラウザ内に保存されます

## リンク

- 公開ページ：[集中ポモドーロRPG](https://opencode-batch-apps.pages.dev/pomodoro-rpg/)
- GitHub：[hiyuuma/opencode-batch-pomodoro-rpg](https://github.com/hiyuuma/opencode-batch-pomodoro-rpg)
- まとめページ：[OpenCode Batch Apps](https://opencode-batch-apps.pages.dev/)

## 制作の経緯と発見

担当は DeepSeek V4.1 Flash で、所要時間は約4分40秒でした。今回の12本の中で、仕様の要素数（タイマー、経験値、進化、履歴、音）が多い部類でしたが、追加の指示なしに一通り実装されました。

検収では構文チェックと主要機能の有無を確認しました。「タイマーとしての正確さ」よりも「続けたくなる仕掛け」がこのアプリの要点で、進化の段階表示があるだけで、ただのタイマーより開く理由が生まれます。ゲーム開発で学んだ「ごほうびの設計」は、道具系のアプリでも効くという小さな発見でした。

## まとめ

道具に育成要素を足すという発想は、AI への仕様書に1行書くだけで実現できました。発想を形にするコストが下がると、試せる発想の数そのものが増えます。
