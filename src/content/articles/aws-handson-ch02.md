---
title: "AWSインフラ入門ハンズオン 第2章 IAMで権限を設計する"
date: 2026-11-29
description: "作業用IAMユーザーとEC2用ロールを作り、権限が拒否される体験まで行います。"
tags: ["AWS", "ハンズオン"]
series: "AWSインフラ入門ハンズオン"
series_order: 2
category: hands-on
verified_date: 2026-11-28
fleet_checked_date: 2026-11-28
source_material: "AWSインフラエンジニア入門 ハンズオン学習ガイド"
---

この章の手順は、2026年11月28日にAIエージェント（Muse）がAWS上で実際に実行して検証しました（[検証の記録](/articles/aws-handson-verification-run/)）。

**ゴール**：「人に付ける権限（ユーザー・グループ）」と「サーバーに付ける権限（ロール）」の違いを、実際に拒否される体験を通して理解します。所要時間は約1時間、費用はかかりません。

## 2-1. 読み取り専用ユーザーで「拒否」を体験する

1. IAM →「ユーザーグループ」→「グループを作成」で、名前を `readonly-group`、ポリシーに `ReadOnlyAccess` を付けて作成します。
2. ユーザー `test-readonly` を作成し、コンソールアクセスを有効にして `readonly-group` に追加します。
3. ブラウザのシークレットウィンドウで `test-readonly` としてログインします。
4. S3を開き「バケットを作成」を試します。`AccessDenied` で失敗すれば成功です。
5. 一覧は見られるのに作成はできない、という状態を確認したらログアウトします。

## 2-2. ポリシーのJSONを読む

IAM →「ポリシー」で `AmazonS3ReadOnlyAccess` を開き、「JSON」タブを表示します。次の3要素を必ず読みます。

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": ["s3:Get*", "s3:List*"],
      "Resource": "*"
    }
  ]
}
```

- **Effect**：許可（Allow）か拒否（Deny）か。Denyが1つでもあれば、Allowより優先されます。
- **Action**：どの操作か。`s3:Get*` はGetで始まるS3の操作すべてを意味します。
- **Resource**：どの対象か。`*` はすべてのリソースです。

## 2-3. EC2用のIAMロールを作る

第4章以降、EC2にはSSHではなく **Systems Manager の Session Manager** で接続します。そのための権限をロールとして用意します。

1. IAM →「ロール」→「ロールを作成」を押します。
2. 信頼されたエンティティは「AWSのサービス」、ユースケースは「EC2」を選びます。
3. ポリシーに `AmazonSSMManagedInstanceCore` を付けます。
4. ロール名を `handson-ec2-ssm-role` にして作成します。

## 2-4. CloudShellで自分が誰かを確認する

アクセスキーをPCに保存せずにAWS CLIを使えるのが CloudShell です。コンソール右上の端末アイコンから開き、次を実行します。

```bash
aws sts get-caller-identity
aws iam list-users --query "Users[].UserName" --output table
```

1つ目の出力の `Arn` に `admin-yourname` が含まれていれば、IAMユーザーとして操作できています。

## 動作確認

- [ ] `test-readonly` でS3バケットの作成が拒否された
- [ ] `handson-ec2-ssm-role` がロール一覧にある
- [ ] CloudShellで `get-caller-identity` の結果が表示された

## つまずきポイント

- **作った直後のユーザーで操作が弾かれる**：IAMの変更が行き渡るまでには時間差があります。作成直後に InvalidAccessKeyId などのエラーが出たら、数分待ってから再試行してください（2026-11-28 の実走検証でも、発行直後のキーで同じ現象が起きました）。

- **ロール作成時にEC2が選べない**：「信頼されたエンティティタイプ」で「AWSのサービス」を選んでいるか確認します。
- **アクセスキーを作りたくなる**：学習中はCloudShellで足ります。アクセスキーを作った場合は、GitHubに絶対にコミットしないでください。漏れると数時間で悪用されます。

## 記録に残すこと

- `docs/ch02.md`：ユーザーとロールの違いを一文で、拒否されたときのエラーメッセージ（アカウントIDは伏せる）
- 後片付け：`test-readonly` ユーザーはこの章の最後に削除して構いません

---

[← AWSインフラ入門ハンズオン 第1章 AWSの基礎概念](/articles/aws-handson-ch01/) ／ [AWSインフラ入門ハンズオン 第3章 VPCで2AZのネットワークを作る →](/articles/aws-handson-ch03/)
