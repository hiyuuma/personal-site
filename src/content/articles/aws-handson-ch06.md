---
title: "AWSインフラ入門ハンズオン 第6章 RDSでプライベートなDBを作る"
date: 2026-11-29
description: "RDS for MySQLをプライベートサブネットに作り、Webサーバーから接続します。"
tags: ["AWS", "ハンズオン"]
series: "AWSインフラ入門ハンズオン"
series_order: 6
category: hands-on
verified_date: 2026-11-28
fleet_checked_date: 2026-11-28
source_material: "AWSインフラエンジニア入門 ハンズオン学習ガイド"
---

この章の手順は、2026年11月28日にAIエージェント（Muse）がAWS上で実際に実行して検証しました（[検証の記録](/articles/aws-handson-verification-run/)）。

**ゴール**：インターネットから見えないプライベートサブネットにMySQLを置き、Webサーバーからだけ接続できることを確かめます。所要時間は約1.5時間、費用はRDSの時間課金です。

## 6-1. DBサブネットグループを作る

1. RDS →「サブネットグループ」→「DBサブネットグループを作成」を押します。
2. 名前 `handson-db-subnet`、VPC `handson-vpc` を選びます。
3. AZ `ap-northeast-1a` と `1c` を選び、それぞれ**プライベートサブネット**（10.0.11.0/24 と 10.0.12.0/24）を追加します。

## 6-2. データベースを作る

RDS →「データベースの作成」→「標準作成」で、次のとおりに設定します。

| 項目 | 設定値 |
| --- | --- |
| エンジン | MySQL |
| テンプレート | 無料利用枠（表示されない場合は「開発/テスト」） |
| 配置 | シングルAZ |
| DBインスタンス識別子 | handson-db |
| マスターユーザー名 | admin |
| 認証情報の管理 | セルフマネージド（パスワードを自分で決めて控える） |
| インスタンスクラス | 無料利用枠の対象のもの（db.t4g.micro など） |
| ストレージ | 20 GiB、ストレージの自動スケーリングはオフ |
| VPC / サブネットグループ | handson-vpc / handson-db-subnet |
| パブリックアクセス | なし |
| セキュリティグループ | handson-db-sg（defaultは外す） |
| 最初のデータベース名（追加設定内） | handson |

作成には10分前後かかります。待っている間に次の2点を `docs/ch06.md` に書いておきます。

- **マルチAZにしない理由**：マルチAZは別AZに待機系を持つ構成で、本番では基本ですが料金がほぼ2倍になるためです。
- **実案件との違い**：本番ではパスワードを Secrets Manager で管理するのが一般的です。

## 6-3. WebサーバーからDBに接続する

1. RDSの詳細画面で「エンドポイント」（`handson-db.xxxx.ap-northeast-1.rds.amazonaws.com`）をコピーします。
2. ASGのインスタンスのどれか1台に Session Manager で接続し、次を実行します。

```bash
sudo dnf install -y mariadb105
mysql -h <エンドポイント> -u admin -p handson
```

3. パスワードを入力して `mysql>` が表示されたら、次のSQLを実行します。

```sql
CREATE TABLE logs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  chapter VARCHAR(10),
  memo VARCHAR(255),
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO logs (chapter, memo) VALUES ('ch06', 'RDSに初めて接続できた');
SELECT * FROM logs;
exit
```

## 6-4. 外からは入れないことを確かめる

CloudShellで同じ `mysql` コマンド（CloudShellでは `sudo dnf install -y mariadb105` が必要）を実行し、タイムアウトで失敗することを確認します。CloudShellは `handson-vpc` の外にあり、DBはプライベートサブネットにあるためです。**つながらないことの確認も、立派な動作確認です。**

## 動作確認

- [ ] Webサーバーから `SELECT * FROM logs;` の結果が表示された
- [ ] CloudShellからの接続が失敗した
- [ ] RDSの「接続とセキュリティ」で「パブリックアクセス可能：いいえ」になっている

## つまずきポイント

- **Webサーバーからもタイムアウトする**：`handson-db-sg` のインバウンドの送信元が `handson-web-sg` になっているか確認します。IPアドレスで指定していると、Auto Scalingで台数が入れ替わったときに通らなくなります。
- **Access denied**：ユーザー名かパスワードの誤りです。パスワードは「変更」から再設定できます。

## 記録に残すこと

- `docs/ch06.md`：設定表、マルチAZにしない理由、SQLの実行結果、CloudShellで失敗した画面
- 中断するとき：RDSは「一時的に停止」できますが、7日後に自動で起動し課金が再開します。この章の記録を残したら、「最終スナップショットを作成しない」を選んで削除して構いません

---

[← AWSインフラ入門ハンズオン 第5章 ALBとAuto Scalingで冗長化する](/articles/aws-handson-ch05/) ／ [AWSインフラ入門ハンズオン 第7章 S3で作業記録ページを公開する →](/articles/aws-handson-ch07/)
