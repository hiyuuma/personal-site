---
title: "AWSインフラ入門ハンズオン 第8章 CloudWatchで監視と通知を作る"
date: 2026-11-29
description: "CloudWatchのアラームとSNS通知、ダッシュボードを作ります。"
tags: ["AWS", "ハンズオン"]
series: "AWSインフラ入門ハンズオン"
series_order: 8
category: hands-on
verified_date: 2026-11-28
fleet_checked_date: 2026-11-28
source_material: "AWSインフラエンジニア入門 ハンズオン学習ガイド"
---

この章の手順は、2026年11月28日にAIエージェント（Muse）がAWS上で実際に実行して検証しました（[検証の記録](/articles/aws-handson-verification-run/)）。

**ゴール**：サーバーの異常をメールで受け取り、負荷が上がると台数が自動で増える様子を確かめます。第5章のALBとAuto Scalingが動いている状態で始めます。所要時間は約1.5時間です。

## 8-1. 通知先（SNSトピック）を作る

1. SNS →「トピック」→「トピックの作成」で、タイプ「スタンダード」、名前 `handson-alerts` で作成します。
2. 「サブスクリプションの作成」で、プロトコル「Eメール」、エンドポイントに自分のメールアドレスを入れます。
3. 届いたメールの「Confirm subscription」を押し、状態が「確認済み」になることを確認します。

## 8-2. アラームを2つ作る

CloudWatch →「アラーム」→「アラームの作成」→「メトリクスの選択」から作ります。

| アラーム名 | メトリクス | 条件 | 通知先 |
| --- | --- | --- | --- |
| handson-unhealthy-host | ApplicationELB → TargetGroup → UnHealthyHostCount（handson-web-tg） | 最大値が 1 以上、期間 1分、1回 | handson-alerts |
| handson-high-cpu | EC2 → Auto Scaling グループ別 → CPUUtilization（handson-web-asg） | 平均が 70% 以上、期間 5分、1回 | handson-alerts |

どちらも「アラーム状態」のときにSNSへ通知するように設定します。

## 8-3. 障害を起こしてメールを受け取る

1. ASGのインスタンス1台に Session Manager で入り、`sudo systemctl stop nginx` を実行します。
2. 数分でヘルスチェックに落ち、`handson-unhealthy-host` が「アラーム状態」になってメールが届きます。
3. その後、Auto Scalingがそのインスタンスを入れ替え、アラームが「OK」に戻ることを確認します。

「異常を検知 → 通知 → 自動復旧 → 正常に戻る」という一連の流れを、時刻付きで `docs/ch08.md` に記録してください。障害対応報告書の練習になります。

## 8-4. 負荷をかけて自動で台数を増やす

1. ASGの2台それぞれに Session Manager で入り、CPUに負荷をかけます。

```bash
# CPUのコア数だけ負荷プロセスを起動
for i in $(seq $(nproc)); do yes > /dev/null & done
top    # q で抜ける。%Cpu が 100 近くになっていればOK
```

2. 5〜10分待つと、ASGの「アクティビティ」に台数を増やす履歴が出て、インスタンスが3台以上になります。
3. 確認できたら、両方のインスタンスで `pkill yes` を実行して負荷を止めます。台数は15分ほどかけて2台に戻ります。

> t3系のインスタンスは、CPUを使い続けると追加料金が発生する場合があります。負荷テストは15分程度で止めてください。

## 8-5. ダッシュボードを作る

CloudWatch →「ダッシュボード」→ `handson-dashboard` を作成し、次の3つの折れ線グラフを並べます。

- ALBのリクエスト数（RequestCount）
- ALBの応答時間（TargetResponseTime）
- ASGの平均CPU使用率（CPUUtilization）

## 動作確認

- [ ] nginxを止めたときにアラームメールが届いた
- [ ] 負荷テストで台数が3台以上に増えた
- [ ] ダッシュボードで負荷テストの山がグラフに見える

## つまずきポイント

- **メールが届かない**：SNSのサブスクリプションが「確認待ち」のままです。迷惑メールフォルダを確認します。
- **台数が増えない**：第5章でスケーリングポリシーを設定したか、ASGの「最大」が2のままになっていないかを確認します。

## 記録に残すこと

- `docs/ch08.md`：アラーム設定表、障害の時系列（検知・通知・復旧の時刻）、ダッシュボードのスクリーンショット
- 中断するとき：第5章と同じく、ASGの希望・最小を0にしてALBを削除します。アラームとSNSは残して構いません

---

[← AWSインフラ入門ハンズオン 第7章 S3で作業記録ページを公開する](/articles/aws-handson-ch07/) ／ [AWSインフラ入門ハンズオン 第9章 CloudFormationでネットワークをコード化する →](/articles/aws-handson-ch09/)
