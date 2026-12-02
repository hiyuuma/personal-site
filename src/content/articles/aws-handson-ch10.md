---
title: "AWSインフラ入門ハンズオン 第10章 後片付けとコスト確認"
date: 2026-11-29
description: "全リソースの後片付けと請求確認を行います。付録として作業記録テンプレートと次のステップも収録します。"
tags: ["AWS", "ハンズオン"]
series: "AWSインフラ入門ハンズオン"
series_order: 10
category: hands-on
verified_date: 2026-11-28
fleet_checked_date: 2026-11-28
source_material: "AWSインフラエンジニア入門 ハンズオン学習ガイド"
---

この章の手順は、2026年11月28日にAIエージェント（Muse）がAWS上で実際に実行して検証しました（[検証の記録](/articles/aws-handson-verification-run/)）。

**ゴール**：作ったリソースを依存関係の順に削除し、課金が止まったことを請求画面で確かめます。「消すまでが構築」です。所要時間は約1時間です。

## 10-1. 削除の順番

依存されている側を先に消そうとするとエラーになります。上から順に消してください。

1. **Auto Scalingグループ** `handson-web-asg`：削除するとEC2も自動で終了します
2. **ロードバランサー** `handson-alb`
3. **ターゲットグループ** `handson-web-tg`、**起動テンプレート** `handson-web-lt`
4. **RDS** `handson-db`（第6章で削除済みならスキップ）→ **DBサブネットグループ** `handson-db-subnet`
5. **S3バケット**：「空にする」でバージョンも含めて全削除してから、バケットを削除
6. **CloudWatch**：アラーム2つとダッシュボード
7. **SNSトピック** `handson-alerts`
8. **CloudFormationスタック** `handson-cfn-vpc`（第9章で削除済みならスキップ）
9. **VPC** `handson-vpc`：VPCを削除すると、サブネット・ルートテーブル・IGW・セキュリティグループもまとめて消えます
10. **IAM**：`handson-ec2-ssm-role` と `test-readonly`

`admin-yourname`、MFA、Budgetsは今後の学習でも使うので残します。

## 10-2. 消し忘れを探す

次の画面で、何も残っていないことを確認します。

- [ ] EC2 →「インスタンス」：すべて「終了済み」
- [ ] EC2 →「ボリューム」：使用されていないボリュームがない
- [ ] EC2 →「Elastic IP」：割り当てたままのアドレスがない
- [ ] RDS →「スナップショット」：手動スナップショットがない
- [ ] VPC →「NATゲートウェイ」：ない（作っていなければ0件のはず）

各サービスの画面は今表示しているリージョンだけを表示します。東京以外で何か作ってしまった可能性があるときは、EC2のダッシュボードにある「EC2グローバルビュー」で全リージョンを確認できます。

## 10-3. 請求を確認する

1. 「請求とコスト管理」→「請求書」で、当月のサービス別の料金を開きます。
2. どの章のどのサービスが一番かかったかを見ます。多くの場合、ALB・EC2・パブリックIPv4・RDSが上位に来ます。
3. 「無料利用枠」画面でクレジットの残高を確認します。
4. 翌日にもう一度開き、前日から料金が増えていないことを確認します。

作る前の見積もりと実際の請求額を比べるときは、[デモ：構成と月額の見積もり](/demos/aws-cost-sim/)を使えます。

## 記録に残すこと

- `docs/ch10.md`：サービス別の料金表、一番高かったサービスとその理由、次に同じ構成を作るなら削れる費用
- `README.md` を仕上げます。完成構成図、章ごとのリンク、全体の振り返り（学んだこと3つ・難しかったこと3つ）を載せると、そのままポートフォリオになります

## 付録A 作業記録テンプレート

各章の `docs/chXX.md` は、次のテンプレートをコピーして埋めます。5つの見出しを毎回同じにすることで、後から読み返したときや面談で説明するときに迷いません。

## 章ごとの記録（docs/chXX.md）

```markdown
# 第X章 ○○

- 実施日：2026-MM-DD
- 所要時間：○時間○分
- 費用（その日の請求画面の増分）：約 ○ USD

## 1. 作ったもの
| リソース | 名前 | 主な設定 |
| --- | --- | --- |
|  |  |  |

## 2. 構成図
![構成図](../diagrams/chXX.png)

## 3. 動作確認の結果
- [x] ○○が表示された（スクリーンショット：../screenshots/chXX/01.png）

## 4. つまずいたことと解決方法
| 起きたこと | 原因 | 解決方法 | 調べた資料 |
| --- | --- | --- | --- |
|  |  |  |  |

## 5. 振り返り3行
- できたこと：
- 詰まったこと：
- 次に調べること：
```

## リポジトリのREADME（README.md）

```markdown
# AWS ハンズオン作業記録

AWS 東京リージョンに、2AZ構成のWebシステム（ALB + Auto Scaling + RDS）を
手作業で構築し、監視とIaC化までを行った記録です。

## 完成構成図
![architecture](diagrams/architecture.png)

## 使ったサービス
IAM / VPC / EC2 / Systems Manager / ELB / EC2 Auto Scaling / RDS / S3 / CloudWatch / SNS / CloudFormation

## 章ごとの記録
- [第0章 学習環境の準備](docs/ch00.md)
- [第3章 VPC](docs/ch03.md)
- （以下、各章へのリンク）

## 工夫した点
- SSHを使わず Session Manager で接続した
- コストを考え、NAT Gateway を使わない構成にした（理由：docs/ch03.md）

## 学んだこと・難しかったこと
```

## 進捗チェック

このドキュメント上でチェックを付けながら進められます。

- [ ] 第0章 学習環境の準備
- [ ] 第1章 AWSの基礎概念
- [ ] 第2章 IAM
- [ ] 第3章 VPC
- [ ] 第4章 EC2
- [ ] 第5章 ALB + Auto Scaling
- [ ] 第6章 RDS
- [ ] 第7章 S3
- [ ] 第8章 CloudWatch
- [ ] 第9章 CloudFormation
- [ ] 第10章 後片付け
- [ ] README.md を仕上げて公開した

## 記録を書くときの3つのコツ

- **その場で書く**：作業が終わってからまとめると、エラー文や設定値を忘れます。手順の合間にメモを貼るだけで十分です。
- **失敗を消さない**：「何が起きて、どう直したか」は、成功した手順より価値のある記録です。
- **機密情報を残さない**：アカウントID、アクセスキー、パスワード、メールアドレスは、スクリーンショットでも必ず伏せます。

## 付録B 次のステップと学習ロードマップ

このガイドを終えたら、同じ「作る → 記録する → 消す」の流れで、次の順に広げていくのがおすすめです。

| 順番 | テーマ | やること | 身につくこと |
| --- | --- | --- | --- |
| 1 | 本番に近いネットワーク | Webサーバーをプライベートサブネットに移し、VPCエンドポイント経由でSession Managerを使う | 閉域設計、エンドポイントの理解 |
| 2 | HTTPSと独自ドメイン | Route 53でドメインを取得し、ACMの証明書をALBとCloudFrontに付ける | DNS、証明書、TLS |
| 3 | ログ運用 | CloudWatch Agentでnginxのログを収集し、CloudWatch Logs Insightsで検索する | ログ設計、障害調査 |
| 4 | IaCの拡張 | 第5〜8章の構成もCloudFormationで書き、Terraform版も作って比較する | IaCの設計、ツール比較 |
| 5 | コンテナ | 同じWebページをECS on Fargateで動かす | コンテナ運用の基礎 |
| 6 | 資格 | AWS Certified Solutions Architect – Associate を受験する | 設計知識の体系化 |

## 学習の進め方のコツ

- **公式ドキュメントを一次情報にする**：ブログ記事は画面や料金が古いことがあります。手順が合わないときは、そのサービスの「ユーザーガイド」を確認します。
- **AWS Skill Builder を使う**：AWS公式の学習サイトで、無料のデジタルコースや模擬問題があります。
- **料金は都度確かめる**：[AWS Pricing Calculator](https://calculator.aws/) で、作る前に月額の目安を出す習慣をつけます。

## 出典

- [AWS Free Tier now offers $200 in credits and 6-month free plan（AWS What's New, 2025年7月）](https://aws.amazon.com/about-aws/whats-new/2025/07/aws-free-tier-credits-month-free-plan/)
- [Everything you need to know to get started with AWS Free Tier（AWS Builder Center）](https://builder.aws.com/content/3BlPcDGddaB6WkPvUf1LIy1rzIm/everything-you-need-to-know-to-get-started-with-aws-free-tier)

コンソールの画面名やボタン名は、AWS側の更新で変わることがあります。見つからないときは、各サービス画面上部の検索欄で機能名を検索してください。

---

[← AWSインフラ入門ハンズオン 第9章 CloudFormationでネットワークをコード化する](/articles/aws-handson-ch09/)
