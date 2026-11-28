---
title: "AWSインフラ入門ハンズオン 第7章 S3で作業記録ページを公開する"
date: 2026-11-29
description: "S3の静的サイトホスティングで作業記録ページを公開します。"
tags: ["AWS", "ハンズオン"]
series: "AWSインフラ入門ハンズオン"
series_order: 7
category: hands-on
verified_date: 2026-11-28
fleet_checked_date: 2026-11-28
source_material: "AWSインフラエンジニア入門 ハンズオン学習ガイド"
---

この章の手順は、2026年11月28日にAIエージェント（Muse）がAWS上で実際に実行して検証しました（[検証の記録](/articles/aws-handson-verification-run/)）。

**ゴール**：ここまでの作業記録をまとめたWebページを、サーバーを使わずにS3だけで公開します。所要時間は約1時間、費用は保存容量とリクエスト数に応じたごく少額です。

## 7-1. バケットを作る

1. S3 →「バケットを作成」を押します。
2. バケット名は世界で一意にする必要があるため、`handson-log-<自分の名前>-<日付>` のようにします（小文字・数字・ハイフンのみ）。
3. 「このバケットのブロックパブリックアクセス設定」で「パブリックアクセスをすべてブロック」の**チェックを外し**、警告の確認にチェックを入れます。
4. 「バケットのバージョニング」を「有効にする」にして作成します。

> パブリックアクセスのブロックを外すのは、公開してよいファイルだけを置く専用バケットに限ります。他のバケットでは絶対に外さないでください。

## 7-2. 公開ページを作ってアップロードする

CloudShellで `index.html` を作ります。中身は自分の記録に合わせて書き換えてください。

```bash
cat > index.html <<'EOF'
<!DOCTYPE html>
<html lang="ja">
<head><meta charset="UTF-8"><title>AWS Handson Log</title></head>
<body>
  <h1>AWS ハンズオン作業記録</h1>
  <ul>
    <li>第3章：2AZ構成のVPCを手作業で構築</li>
    <li>第4章：Session Manager で接続するWebサーバー</li>
    <li>第5章：ALB + Auto Scaling で自動復旧を確認</li>
    <li>第6章：プライベートサブネットのRDSに接続</li>
  </ul>
  <p>詳細：GitHub リポジトリ aws-handson-log</p>
</body>
</html>
EOF

aws s3 cp index.html s3://<バケット名>/
```

## 7-3. 静的ウェブサイトホスティングを有効にする

1. バケットの「プロパティ」タブ → 一番下の「静的ウェブサイトホスティング」→「編集」で「有効にする」を選び、インデックスドキュメントに `index.html` を入力します。
2. 「アクセス許可」タブ →「バケットポリシー」→「編集」で次を貼り付けます（バケット名を書き換えます）。

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "PublicRead",
      "Effect": "Allow",
      "Principal": "*",
      "Action": "s3:GetObject",
      "Resource": "arn:aws:s3:::<バケット名>/*"
    }
  ]
}
```

3. 「プロパティ」タブの一番下に表示される「バケットウェブサイトエンドポイント」をブラウザで開きます。

## 7-4. バージョニングで「元に戻す」を体験する

1. `index.html` を少し書き換えて、もう一度 `aws s3 cp` でアップロードします。
2. コンソールでバケットを開き、「バージョンの表示」をオンにすると、古い版が残っていることが分かります。
3. CLIでも確認できます。

```bash
aws s3api list-object-versions --bucket <バケット名> --prefix index.html \
  --query "Versions[].{Id:VersionId,Latest:IsLatest,Time:LastModified}" --output table
```

## 動作確認

- [ ] ウェブサイトエンドポイントで自分のページが表示された
- [ ] `index.html` のバージョンが2つ以上ある
- [ ] バケットポリシーの `Action` が `s3:GetObject` だけになっている（書き込みは公開していない）

## つまずきポイント

- **403 Forbidden**：①ブロックパブリックアクセスが外れているか、②バケットポリシーの `Resource` の末尾に `/*` があるか、を確認します。
- **ファイルがダウンロードされる**：アップロード時のContent-Typeが原因です。`aws s3 cp index.html s3://<バケット名>/ --content-type text/html` で上書きします。

## 発展課題（余裕があれば）

実案件では、バケットは非公開のまま CloudFront の Origin Access Control（OAC）経由で配信し、HTTPS化するのが標準です。この構成に作り替えて、違いを記録に残すと一段上のアピールになります。

## 記録に残すこと

- `docs/ch07.md`：公開URL、バケットポリシー、バージョン一覧の出力
- 中断するとき：残したままで構いません。少額ですが課金は続くため、第10章で削除します

---

[← AWSインフラ入門ハンズオン 第6章 RDSでプライベートなDBを作る](/articles/aws-handson-ch06/) ／ [AWSインフラ入門ハンズオン 第8章 CloudWatchで監視と通知を作る →](/articles/aws-handson-ch08/)
