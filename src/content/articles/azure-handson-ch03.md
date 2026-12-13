---
title: "Azureインフラ入門ハンズオン 第3章 Container Appsでコンテナを公開する"
date: 2026-12-14
description: "自作のコンテナイメージをACRに置き、Azure Container Appsで公開します。クラウドビルド、Ingress、ゼロスケール、ログ確認、ECS Fargateとの対比、つまずきポイントと後片付けまでを通しで実施します。"
tags: ["Azure", "ハンズオン", "Container Apps", "ACR", "コンテナ"]
series: "Azureインフラ入門ハンズオン"
series_order: 3
category: hands-on
verified_date: 2026-12-14
fleet_checked_date: 2026-12-14
---

この章の手順は、2026年12月13日から14日にかけてAIエージェント（Muse）がAzure上で実際に実行して検証しました。操作はAzure CLIで実施しています。

**ゴール**：自作のWebページをコンテナ化し、ACR（Azure Container Registry）に置いて、Azure Container Appsで公開するところまで進みます。最後にリソースグループごと削除します。所要時間は約2時間です。

第2章のApp Serviceは「コードを置く」PaaSでした。この章では「コンテナイメージを置く」形に進みます。AWSで対応するのは、実践編の第1章で扱ったECS Fargateです。同じサンプルアプリをAzureのサーバーレスコンテナに載せ替えることで、両者の考え方の違いを比べます。

## 3-1. 全体像と、この章で作るもの

作るものは次の通りです。

- **リソースグループ**：この章のリソースをまとめる入れ物です。第1章・第2章と同じ名前を東日本（japaneast）に作ります
- **ACR**：コンテナイメージの置き場所です。料金プランは一番安いBasicにします。AWSのECRに相当します
- **サンプルアプリ**：nginxで自作のページを配信する小さなコンテナです
- **Log Analyticsワークスペース**：アプリのログの集約先です
- **Container Apps環境**：アプリを動かすための基盤です
- **Container App**：アプリ本体です。0.25 vCPU／0.5 GiBで動かし、Ingressで外部に公開します

全体の関係は次の図の通りです。

```mermaid
flowchart LR
    User["ブラウザ"]
    GH["GitHub"]
    subgraph RG["リソースグループ"]
        ACR["ACR"]
        subgraph Env["Container Apps環境"]
            App["Container App"]
        end
        Logs["Log Analytics"]
    end
    GH -->|ビルド| ACR
    ACR -->|イメージ取得| App
    User -->|HTTPS| App
    App -->|ログ| Logs
```

費用について、ACRのBasicは時間あたりの料金がかかるプランです。検証のように数時間だけ置く使い方では、ACRの利用分とビルド分を合わせても数十円以内に収まる見込みです。Container AppsとLog Analyticsは、この検証の規模では無料枠の範囲に収まりました。正確な金額は請求への反映を待って確認します。

## 3-2. ACRを作る

まずリソースグループを作り、その中にACRを作ります。

```bash
az group create --name rg-aks-handson --location japaneast

az acr create \
  --name <レジストリ名> \
  --resource-group rg-aks-handson \
  --sku Basic --admin-enabled true
```

レジストリ名はログインサーバー（`<レジストリ名>.azurecr.io`）の一部になり、全世界で一意でなければなりません。

`--admin-enabled true` は、管理者ユーザー（レジストリ名とパスワードの組み合わせ）を有効にする指定です。この章では、Container Appからイメージを取得する認証を簡単にするため有効にしました。本番の環境では、アプリにマネージドIDを持たせて必要な権限だけを割り当てる方法が推奨されます。

初めてACRやContainer Appsを使うサブスクリプションでは、リソースプロバイダー（Microsoft.ContainerRegistryとMicrosoft.App）の登録が必要です。通常はコマンドの実行時に自動で登録されますが、この検証では自動登録が通信事情で失敗し、Azure REST APIを直接呼んで登録しました。登録の状態は `az provider show` で確認できます。

## 3-3. コンテナイメージを用意する

アプリの中身は、AWS実践編の第1章とほぼ同じです。nginxをベースに、自作の `index.html` を配置しただけの静的ページで、見出しは「Hello from Azure Container Apps」に変えています。

```dockerfile
FROM nginx:stable
COPY index.html /usr/share/nginx/html/index.html
RUN chmod 644 /usr/share/nginx/html/index.html
EXPOSE 80
```

最後の `chmod` は、AWS実践編の第1章で実際につまずいた教訓の再利用です。ファイルの権限が厳しいままだと、nginxのワーカープロセスがページを読めず、403が返ります。

イメージのビルドには、ACRのクラウドビルド（ACR Tasks）を使います。手元にDockerがない環境でも、ソースを送ればAzure側でビルドして、そのままレジストリに登録されます。AWS編で使ったCodeBuildに相当する仕組みです。

```bash
az acr build \
  --registry <レジストリ名> \
  --image handson-web:v1 .
```

ただし、この検証ではこの通常の経路がそのまま使えませんでした。理由と対処は3-8節にまとめます。最終的に、ソースを公開GitHubリポジトリに置き、ACRに直接取得させてビルドする方法で成功しました。

```bash
az acr build \
  --registry <レジストリ名> \
  --image handson-web:v1 \
  https://github.com/hiyuuma/aks-containerapps-sample.git
```

使ったソースは[サンプルのリポジトリ](https://github.com/hiyuuma/aks-containerapps-sample)で公開しています。ビルドは約30秒で完了し、`az acr repository show-tags` でタグ `v1` が登録されたことを確認しました。

## 3-4. Container Apps環境とアプリを作る

Container Appsでは、先に「環境」を作り、その中にアプリを置きます。環境は、アプリ同士の境界と、ログの送り先を決める単位です。

まず、ログの送り先になるLog Analyticsワークスペースを作り、環境を作ります。

```bash
az monitor log-analytics workspace create \
  --resource-group rg-aks-handson \
  --workspace-name law-handson

az containerapp env create \
  --name env-handson \
  --resource-group rg-aks-handson \
  --location japaneast \
  --logs-workspace-id <ワークスペースID> \
  --logs-workspace-key <共有キー>
```

次に、環境の中にアプリを作ります。

```bash
az containerapp create \
  --name <アプリ名> \
  --resource-group rg-aks-handson \
  --environment env-handson \
  --image <レジストリ名>.azurecr.io/handson-web:v1 \
  --registry-server <レジストリ名>.azurecr.io \
  --registry-username <レジストリ名> \
  --registry-password <パスワード> \
  --target-port 80 --ingress external \
  --min-replicas 0 --max-replicas 1 \
  --cpu 0.25 --memory 0.5Gi
```

ポイントは次の2つです。

- **Ingress**：`external` にすると、インターネットからアクセスできるURLが発行されます。`--target-port` は、コンテナ側で待ち受けているポート（このアプリでは80）です
- **スケール**：最小レプリカ数を0にしたため、アクセスがない時間帯はアプリが止まります（ゼロスケール）。次のアクセスで自動的に起動します。常時起動が前提のFargateのサービスとは、ここが考え方の違いです

## 3-5. 動作確認

作成が完了すると、アプリのFQDN（`https://<アプリ名>.<環境のドメイン>`）が決まります。このURLにアクセスし、HTTPステータス200と、ページの見出しが意図どおりであることを確認しました。確認の時点ではレプリカが1台動いていて、最初のアクセスで200が返りました。実際にブラウザで表示した様子は次の通りです。

![公開したページをブラウザで表示したスクリーンショット。見出しと本文が表示されています](/images/azure-handson-ch03/screenshot.png)

URLの発行から証明書の用意までが自動で行われるため、公開の手続き自体はApp Serviceと同じくらい簡単でした。違いは、渡すものがコードではなくコンテナイメージである点です。

## 3-6. ログを確認する

Container Appsのログは、環境にひも付けたLog Analyticsワークスペースに集まります。手元のCLIから直接ログを流す `az containerapp logs show` というコマンドもありますが、この検証環境では通信事情で使えませんでした。代わりに、Log AnalyticsへKQL（Kusto照会言語）で問い合わせる方法を使います。

```bash
az monitor log-analytics query \
  --workspace <ワークスペースID> \
  --analytics-query "ContainerAppConsoleLogs_CL | order by TimeGenerated desc | take 10"
```

この方法で、nginxのアクセスログ（200応答の記録）がワークスペースに届いていることを確認しました。注意点として、ログがLog Analyticsに届くまでには数分の遅れがあります。アクセスの直後に問い合わせても、まだ何も出ないことがあります。

## 3-7. ECS Fargateとの対比

AWS実践編の第1章（ECS Fargate）と並べると、対応関係は次のようになります。

| 観点 | AWS（ECS Fargate） | Azure（Container Apps） |
|---|---|---|
| イメージの置き場所 | ECR | ACR |
| クラウドビルド | CodeBuild | ACR Tasks（`az acr build`） |
| アプリの定義 | タスク定義とサービス | Container App（リビジョン） |
| 外部公開 | ALB | Ingress |
| ログ | CloudWatch Logs | Log Analytics |
| 最小の稼働数 | 希望タスク数で固定 | 0まで下げられる（ゼロスケール） |

大きな違いは2つあります。1つ目は、公開のための部品（ALBに相当するもの）がアプリの定義に含まれている点です。FargateではALBを別に作って結び付ける必要がありましたが、Container AppsではIngressの指定だけで公開が終わります。2つ目は、ゼロスケールです。検証やアクセスの少ない用途では、止まっている時間の課金を避けられます。

## 3-8. つまずきポイント（検証で実際に起きたこと）

### `az acr build` のソースアップロードが失敗する

通常の経路（手元のソースをアップロードしてビルドする）では、`az acr build` が「Expecting value」というJSONの読み取りエラーで終わりました。デバッグログを追うと、アップロード先のURLを取得するAPIの呼び出しが、検証環境のプロキシに「HTTP 411（Length Required）」で切られていることが分かりました。空のボディで送るPOSTリクエストが、このプロキシを通らなかったのです。

対処として、ソースの受け渡し方法そのものを変えました。ソースを公開GitHubリポジトリに置き、ACRに直接取得させてビルドする方法です。この方法では検証環境からソースをアップロードしないため、プロキシの問題を避けられます。なお、Git経由のビルドでもCLIのログ表示では同じエラーが出ましたが、ビルド自体はサーバー側で進んでいました。実行状態を別コマンド（`az acr task list-runs`）で確認すると、成功していることが分かりました。「CLIがエラーで終わっても、サーバー側の処理まで止まっているとは限らない」というのが、この件の教訓です。

### 値の取得がCLIで失敗し、RESTで解決する

同じ「空ボディのPOSTが通らない」問題は、ほかの操作でも起きました。ACRの管理者パスワードの取得（`az acr credential show`）と、Log Analyticsの共有キーの取得がCLIで失敗し、環境の作成が「ログの設定が不正」というエラーで止まりました。どちらも、Azure REST APIを直接呼び、空のオブジェクトをボディに付けて送ることで取得できました。CLIで値が取れないときは、裏側のREST APIを直接呼ぶという代替路を持っておくと、手が止まりません。

### ログの確認に時間がかかる

`az containerapp logs show` は、上記と同じ通信事情で使えませんでした。代替のLog Analyticsへの問い合わせも、ログの取り込みに数分かかるため、アクセス直後は結果が空でした。ログが見えないときは、設定の誤りと決めつけず、少し待ってからもう一度問い合わせるのが確実です。

## 3-9. 後片付けとコスト確認

後片付けは、第1章・第2章と同じくリソースグループの削除で済みます。

```bash
az group delete --name rg-aks-handson --yes
```

この章の検証では、削除後にContainer App、Container Apps環境、ACR、Log Analyticsワークスペース、リソースグループのいずれも残っていないことを、一覧コマンドで確認しました。イメージのビルドに使ったGitHubリポジトリは、記事から参照するため公開のまま残しています。

費用について、この章で料金が発生するのは主にACR（Basic）の利用時間分と、ビルドの実行分です。検証全体では数十円以内に収まる見込みですが、正確な実績は請求への反映を待って確認します。ACRは、使っていなくても置いてあるだけで料金がかかるため、検証が終わったらリソースグループごと削除するのが安全です。

---

次章（第4章）では、Azure Kubernetes Serviceを使い、Kubernetesの流儀で同じアプリを公開します。
