---
title: "AWSインフラ入門ハンズオン 第4章 EC2でWebサーバーを立てる"
date: 2026-11-29
description: "EC2でWebサーバーを1台立て、Session Managerで接続して表示を確認します。"
tags: ["AWS", "ハンズオン"]
series: "AWSインフラ入門ハンズオン"
series_order: 4
category: hands-on
verified_date: 2026-11-28
fleet_checked_date: 2026-11-28
source_material: "AWSインフラエンジニア入門 ハンズオン学習ガイド"
---

この章の手順は、2026年11月28日にAIエージェント（Muse）がAWS上で実際に実行して検証しました（[検証の記録](/articles/aws-handson-verification-run/)）。

**ゴール**：SSHキーを使わずに接続できるWebサーバーを1台立て、ブラウザに「自分のインスタンスID」を表示させます。所要時間は約1.5時間、費用はEC2とパブリックIPv4の時間課金です（無料プランのクレジットから引かれます）。

## 4-1. ユーザーデータを用意する

ユーザーデータは「起動時に1回だけ自動実行されるスクリプト」です。手作業の設定をなくすことで、同じサーバーを何台でも作れるようになります。第5章でもそのまま使うので、`docs/userdata.sh` として保存しておきます。

```bash
#!/bin/bash
dnf install -y nginx

# インスタンスメタデータ（IMDSv2）から自分の情報を取得
TOKEN=$(curl -s -X PUT "http://169.254.169.254/latest/api/token" \
  -H "X-aws-ec2-metadata-token-ttl-seconds: 300")
INSTANCE_ID=$(curl -s -H "X-aws-ec2-metadata-token: $TOKEN" \
  http://169.254.169.254/latest/meta-data/instance-id)
AZ=$(curl -s -H "X-aws-ec2-metadata-token: $TOKEN" \
  http://169.254.169.254/latest/meta-data/placement/availability-zone)

cat > /usr/share/nginx/html/index.html <<EOF
<h1>AWS Handson</h1>
<p>Instance: ${INSTANCE_ID}</p>
<p>AZ: ${AZ}</p>
EOF

systemctl enable --now nginx
```

## 4-2. インスタンスを起動する

EC2 →「インスタンスを起動」で、次のとおりに設定します。

| 項目 | 設定値 |
| --- | --- |
| 名前 | handson-web-01 |
| AMI | Amazon Linux 2023 |
| インスタンスタイプ | 「無料利用枠の対象」と表示されるもの（t3.micro など） |
| キーペア | キーペアなしで続行 |
| VPC | handson-vpc |
| サブネット | handson-public-1a |
| パブリックIPの自動割り当て | 有効化 |
| セキュリティグループ | 既存の handson-web-sg |
| 高度な詳細 → IAMインスタンスプロフィール | handson-ec2-ssm-role |
| 高度な詳細 → ユーザーデータ | 4-1のスクリプトを貼り付け |

「インスタンスを起動」を押し、ステータスチェックが「2/2のチェックに合格しました」になるまで2〜3分待ちます。

## 4-3. ブラウザで確認する

1. インスタンスの詳細から「パブリックIPv4アドレス」をコピーします。
2. ブラウザで `http://<パブリックIP>` を開きます（`https` ではありません）。
3. 「Instance: i-xxxxxxxx」「AZ: ap-northeast-1a」と表示されれば成功です。

## 4-4. Session Managerでサーバーに入る

1. インスタンスを選び「接続」→「Session Manager」タブ →「接続」を押します。
2. ブラウザ上にシェルが開きます。次のコマンドでサーバーの状態を確認します。

```bash
sudo systemctl status nginx     # nginx が active (running) か
curl -s localhost               # サーバー内からページを取得
df -h; free -m                  # ディスクとメモリ
sudo tail -n 30 /var/log/cloud-init-output.log   # ユーザーデータの実行ログ
```

SSHのポート22を開けず、鍵も配らずに接続できるのがSession Managerの利点です。現場でも「22番を開けない」運用が増えています。

## 動作確認

- [ ] ブラウザにインスタンスIDとAZが表示された
- [ ] Session Managerで接続し、`systemctl status nginx` が running だった
- [ ] セキュリティグループに22番ポートのルールがない

## つまずきポイント

- **ブラウザでつながらない**：①`https` で開いていないか、②`handson-web-sg` に「HTTP 80／マイIP」があるか、③サブネットがパブリックか、の順に確認します。
- **Session Managerの接続ボタンが押せない**：IAMロールが付いているか確認します。付け忘れた場合は「アクション」→「セキュリティ」→「IAMロールを変更」で後から付けられます。反映まで数分かかります。
- **ページが nginx の初期画面のまま**：`cloud-init-output.log` でスクリプトのエラーを探します。

## 記録に残すこと

- `docs/ch04.md`：設定表、ブラウザ表示とSession Manager画面のスクリーンショット
- `docs/userdata.sh`：ユーザーデータ本体
- 中断するとき：インスタンスを「停止」します。停止中はEC2の時間課金と自動割り当てのパブリックIPの課金が止まります（ディスクの課金は続きます）

---

[← AWSインフラ入門ハンズオン 第3章 VPCで2AZのネットワークを作る](/articles/aws-handson-ch03/) ／ [AWSインフラ入門ハンズオン 第5章 ALBとAuto Scalingで冗長化する →](/articles/aws-handson-ch05/)
