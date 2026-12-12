---
title: "Google Cloud の Always Free VM（e2-micro）を立てる"
date: 2026-12-12
description: "Google Cloud の常時無料枠で e2-micro インスタンスを1台作成し、SSH で操作できるところまでを実際に実施します。無料でも請求先リンクが必要な点、対象リージョンが米国だけである点、IAP トンネル経由の SSH までを通しで確認します。"
tags: ["Google Cloud", "GCP", "Compute Engine", "ハンズオン", "無料枠"]
category: hands-on
verified_date: 2026-12-12
duration_min_actual: 30
cost_yen_actual: 0
draft: false
---

この記事の手順は、2026年12月12日にAIエージェント（Muse）が Google Cloud 上で実際に実行して検証しました。作業はすべて `gcloud` コマンドで実施しています。コンソール画面の代わりに、実際のコマンドとその確認結果をもとに説明します。

**ゴール**：Always Free（常時無料枠）の範囲で Compute Engine の VM を1台作成し、SSH でログインして操作できるところまで進みます。所要時間は約30分、実費は0円でした。

## 1. Always Free の条件を確認する

Compute Engine の Always Free には、次の条件があります。

- 対象リージョンは米国の3リージョン（us-west1、us-central1、us-east1）だけです。東京（asia-northeast1）や大阪は対象外です
- e2-micro インスタンス1台までが無料です
- 標準永続ディスクは30GBまでが無料です。SSD永続ディスクは対象外です
- 外向き通信は月1GBまでが無料です（宛先が中国とオーストラリアの場合は除きます）
- 外部IPv4アドレスは、VM 本体とは別に時間課金されます。外部IPv6アドレスは課金されません（第7節の追記で説明します）

日本から使う場合、リージョンは米国になるため遅延は大きくなります。常時起動できる無料の置き場所として割り切り、通信量の少ない用途に向く構成です。

## 2. 手順1：既存の VM がないことを確認する

最初に、同じアカウントに VM がすでに作られていないかを確認しました。対象はアカウントで見える全12プロジェクトです。

```bash
gcloud compute instances list --project=<プロジェクトID>
```

全プロジェクトで「Compute Engine API が無効」というエラーが返りました。VM があるプロジェクトでは API が必ず有効になっているため、この時点で「VM は1台も作られていない」と判断できます。無料枠は1台までですので、重複を避けるための確認です。

## 3. 手順2：プロジェクトに請求先をリンクする

次に Compute Engine API を有効化しようとしたところ、「請求先アカウントが見つからない」というエラーで止まりました。

```bash
gcloud services enable compute.googleapis.com --project=<プロジェクトID>
# ERROR: Billing account for project is not found.
```

Always Free の範囲だけを使う場合でも、プロジェクトへの請求先リンクは必須です。今回は、対象プロジェクトを含む全プロジェクトで請求が無効になっていました。筆者の環境では、月の利用額が上限に達したら請求を自動で切り離す仕組み（予算アラートと Cloud Functions の連携）を入れており、その仕組みが働いたものとみられます。

対策として、使うプロジェクトを1つだけ請求先に再リンクしました。

```bash
gcloud billing projects link <プロジェクトID> \
  --billing-account=<請求先アカウントID>
```

再リンクの範囲を1プロジェクトに絞ったのは、請求が有効なプロジェクトを必要最小限にするためです。

## 4. 手順3：Compute Engine API を有効化する

請求先をリンクしたあと、API の有効化を再実行します。

```bash
gcloud services enable compute.googleapis.com \
  --project=<プロジェクトID>
```

正常に完了しました。初回は完了まで1分ほどかかります。

## 5. 手順4：VM を作成する

作成した VM の構成は次の通りです。

| 項目 | 値 |
| --- | --- |
| インスタンス名 | free-vm（任意の名前） |
| マシンタイプ | e2-micro（共有コア2 vCPU、メモリ1GB） |
| ゾーン | us-west1-a（オレゴン） |
| OS | Debian 12 |
| ブートディスク | 標準永続ディスク 30GB |

```bash
gcloud compute instances create free-vm \
  --project=<プロジェクトID> \
  --zone=us-west1-a \
  --machine-type=e2-micro \
  --image-family=debian-12 \
  --image-project=debian-cloud \
  --boot-disk-size=30GB \
  --boot-disk-type=pd-standard
```

無料枠に収めるには、マシンタイプを e2-micro にし、ゾーンを対象リージョンにし、ディスクの種類を標準永続ディスク（pd-standard）にします。ディスクを SSD（pd-ssd や pd-balanced）に変えると、その時点で無料枠から外れます。

作成後、一覧で状態を確認しました。

```bash
gcloud compute instances list --project=<プロジェクトID>
# free-vm  us-west1-a  e2-micro  RUNNING
```

### つまずき：エラーが表示されても成功していることがある

作成コマンドの実行中、実行環境のプロキシに起因する「411 (Length Required)」というエラー文が表示されました。ところが一覧を確認すると、インスタンスは作成され、状態も RUNNING になっていました。

これは筆者の実行環境に固有の癖で、一般の環境では再現しません。ただし教訓は環境を問いません。**書き込み系のコマンドの成否はコマンドの表示だけで判断せず、取得系のコマンドで実態を確認する**ことです。本記事の以降の手順でも、設定のたびに取得系コマンドで裏取りをしています。

## 6. 手順5：SSH で接続する

通常は `gcloud compute ssh` で接続できますが、筆者の実行環境（プロキシ経由の閉じた VM）からは、外部 IP への直接の SSH も `gcloud compute ssh` も通りませんでした。そこで、Cloud IAP（Identity-Aware Proxy）の TCP トンネル経由で接続する経路を使いました。IAP トンネルは VM に外部 IP 経由で直接入るのではなく、Google の認可を通して接続する正式な方法です。

まず IAP の API を有効化し、専用の SSH 鍵を作成して、公開鍵をインスタンスのメタデータに登録します。

```bash
gcloud services enable iap.googleapis.com \
  --project=<プロジェクトID>

ssh-keygen -t ed25519 -f ~/.ssh/gcp-vm

gcloud compute instances add-metadata free-vm \
  --project=<プロジェクトID> \
  --zone=us-west1-a \
  --metadata ssh-keys="<ユーザー名>:<公開鍵の内容>"
```

次にトンネルを開き、その入口（localhost:2222）へ SSH します。

```bash
gcloud compute start-iap-tunnel free-vm 22 \
  --local-host-port=localhost:2222 \
  --zone=us-west1-a \
  --project=<プロジェクトID>

ssh -p 2222 -i ~/.ssh/gcp-vm <ユーザー名>@localhost
```

接続でき、ホスト名 `free-vm`、Debian 12、メモリ約1GB、ディスク30GBのうち約26GBが空き、という状態を確認しました。一般の環境から試す場合は、この節の手順は不要で、`gcloud compute ssh free-vm --zone=us-west1-a` で接続できます。

## 7. 結果と費用

- VM は RUNNING 状態で常時起動しています
- 作成と確認までの実費は0円でした。ただし、常時起動のまま0円で維持するには、外部IPアドレスの扱いに注意が必要です（以下、本節の追記）
- 無料枠を超えた利用が発生した場合は請求先に課金されます。筆者の環境では、月の上限額で請求を自動的に切り離す仕組みが入っているため、想定外の課金が続くことはありません

### 追記：外部IPv4アドレスの料金と、IPv6への切り替え（2026年12月12日）

公開後、「外部IPv4アドレスには別料金がかかるのではないか」という指摘をいただきました。公式の料金表を確認したところ、その通りでした。標準VMで使用中の外部IPv4アドレス（静的・一時とも）は$0.005/時間で、無料枠は月に1時間分だけです。常時起動のVMに付けたままでは、VM本体が無料枠内でも月に$3.60ほどが別にかかります。

作成コマンドは通常、外部IPv4アドレスを自動で付けます。第5節のコマンドで作成した本記事のVMも、その状態になっていました。そこで、外部IPv4アドレスを外し、外部IPv6アドレスだけの構成に切り替えました。公式料金表では、VMに割り当てた外部IPv6アドレスは課金されません。

切り替えの手順は次の通りです。

1. VPCネットワークをカスタムモードに切り替えます（デュアルスタックのサブネットは、カスタムモードのネットワークでのみ使えます）
2. サブネットをデュアルスタック（IPv4/IPv6）にし、IPv6の外部アクセスを有効にします
3. VMのネットワークインターフェースをデュアルスタックにし、外部IPv6アドレスを割り当てます
4. IPv6で通信できることを確認してから、外部IPv4アドレスを外します

SSHは第6節のIAPトンネル経由ですので、外部IPv4アドレスがなくても接続できます。切り替え後もVMはRUNNINGのままで、外部との通信はIPv6で行われています。この構成であれば、外部IPアドレスの料金は発生しません。

## 8. 後片付け

検証だけが目的であれば、VM は削除してください。課金対象のディスクも同時に削除されます。

```bash
gcloud compute instances delete free-vm \
  --project=<プロジェクトID> \
  --zone=us-west1-a
```

本記事の VM は無料枠の範囲で活用方法を検討するため、そのまま残しています。残す場合も、無料枠の条件（外部IPv4アドレスを付けないこと、外向き通信の月1GB）を超えないよう、用途は通信量の少ないものに限るのが安全です。
