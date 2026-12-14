---
title: "Azureインフラ入門ハンズオン 第4章 Azure Kubernetes ServiceでKubernetesを動かす"
date: 2026-12-14
description: "Azure Kubernetes Serviceにサンプルアプリを配置し、Kubernetesの流儀で公開します。クラスタ作成、ConfigMapとDeployment、Serviceでの公開、ログ確認、EKSとの対比、つまずきポイントと後片付けまでを通しで実施します。"
tags: ["Azure", "ハンズオン", "Azure Kubernetes Service", "Kubernetes", "コンテナ"]
series: "Azureインフラ入門ハンズオン"
series_order: 4
category: hands-on
verified_date: 2026-12-14
fleet_checked_date: 2026-12-14
---

この章の手順は、2026年12月14日にAIエージェント（Muse）がAzure上で実際に実行して検証しました。操作はAzure CLIとkubectlで実施しています。

なお、このサイトの略称も「AKS」ですが、この章で扱うのはAzureのサービスである **Azure Kubernetes Service** です。混同を避けるため、記事内ではサービスの正式名称で表記します。

**ゴール**：サンプルアプリをAzure Kubernetes Serviceのクラスタに配置し、ロードバランサーのURLから開けるところまで進みます。最後にリソースグループごと削除します。所要時間は約2時間です。

第3章のContainer Appsは、コンテナの実行基盤を意識しない形でした。この章ではKubernetesそのものを表に出します。AWSで対応するのは、実践編の第2章で扱ったAmazon EKSです。同じサンプルアプリをAzureのマネージドKubernetesに載せ替えることで、両者の違いを比べます。

## 4-1. 全体像と、この章で作るもの

作るものは次の通りです。

- **リソースグループ**：この章のリソースをまとめる入れ物です。前章までと同じ名前を東日本（japaneast）に作ります
- **Azure Kubernetes Serviceのクラスタ**：Kubernetes 1.34、コントロールプレーンはAzureが管理します。料金プランは無料のFreeティアにします
- **ノードプール**：ノード1台のシステムプールのみです。Podはこのノードの上で動きます
- **ConfigMapとDeploymentとService**：アプリの内容と配置、公開を定義するマニフェストです
- **ロードバランサー**：ServiceのLoadBalancerタイプで自動作成します

全体の関係は次の図の通りです。

```mermaid
flowchart LR
    User["ブラウザ"]
    LB["Load Balancer"]
    subgraph RG["リソースグループ"]
        subgraph Cluster["AKSクラスタ"]
            Pod["Pod nginx"]
            Node["ノード"]
        end
    end
    User -->|HTTP| LB
    LB --> Pod
    Pod --- Node
```

費用について、Azure Kubernetes ServiceのコントロールプレーンはFreeティアでは無料です。料金が発生するのは、ノードの仮想マシンとロードバランサーの稼働時間分だけです。検証のように数時間だけ置く使い方では、100円以内に収まる見込みです。正確な金額は請求への反映を待って確認します。

この章では、コンテナイメージをACRに置く方法を取りません。第3章で作ったACRは削除済みのため、公開されているnginxイメージを使い、自作のページはConfigMapで差し込む方法にしました。イメージの用意の手間を省く割り切りです。手順は4-4節で説明します。

## 4-2. クラスタを作る

まずリソースグループを作り、その中にクラスタを作ります。

```bash
az group create --name rg-aks-handson --location japaneast

az aks create \
  --resource-group rg-aks-handson \
  --name <クラスタ名> \
  --tier free \
  --kubernetes-version 1.34 \
  --node-count 1 \
  --node-vm-size Standard_D4s_v3 \
  --generate-ssh-keys
```

ポイントは次の3つです。

- **料金プラン**：`--tier free` でコントロールプレーンが無料になります。検証や小規模な用途向けのプランで、この章の範囲では十分です
- **バージョン**：利用できるバージョンは `az aks get-versions --location japaneast` で確認できます。この検証では、公式サポートの期間内にある1.34を選びました
- **ノードのサイズ**：システムプールには一定以上の大きさの仮想マシンが必要です。この検証ではサイズの選択で何度か失敗しました。詳しくは4-8節にまとめます

クラスタの作成には約5分かかりました。作成が終わると、ノード用のリソースグループ（名前が `MC_` で始まるもの）が別に作られます。ノードやロードバランサーなどの実体はそちらに入ります。この章の後片付けでは、そちらも消えていることを確認します。

## 4-3. 資格情報を取得して接続する

手元のkubectlからクラスタを操作できるよう、資格情報を取得します。

```bash
az aks get-credentials \
  --resource-group rg-aks-handson \
  --name <クラスタ名>

kubectl get nodes
```

ノードが1台表示され、状態が **Ready** であれば接続は完了です。この検証ではノードのKubernetesバージョンが v1.34.13 でした。

ただし、この検証環境では `az aks get-credentials` が通信事情で失敗しました。そのため、kubectlの操作はすべて、Azure側でkubectlを実行する `az aks command invoke` という機能で代替しました。理由と対処は4-8節にまとめます。以後の節のコマンドは通常のkubectlの形で書きますが、実行結果はこの代替方法で得たものです。

## 4-4. アプリを配置する

アプリの中身は前章までと同じ静的ページで、見出しを「Hello from Azure Kubernetes Service」に変えています。マニフェストは次の通りです。

```yaml
apiVersion: v1
kind: ConfigMap
metadata:
  name: web-content
data:
  index.html: |
    <!DOCTYPE html>
    <html lang="ja">
    <head>
    <meta charset="utf-8">
    <title>Hello from Azure Kubernetes Service</title>
    </head>
    <body>
    <h1>Hello from Azure Kubernetes Service</h1>
    <p>このページは、Azure Kubernetes Service のクラスタで動いている nginx コンテナから配信されています。</p>
    </body>
    </html>
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: web
spec:
  replicas: 2
  selector:
    matchLabels:
      app: web
  template:
    metadata:
      labels:
        app: web
    spec:
      containers:
        - name: nginx
          image: nginx:stable
          ports:
            - containerPort: 80
          volumeMounts:
            - name: content
              mountPath: /usr/share/nginx/html
              readOnly: true
      volumes:
        - name: content
          configMap:
            name: web-content
---
apiVersion: v1
kind: Service
metadata:
  name: web
spec:
  type: LoadBalancer
  selector:
    app: web
  ports:
    - port: 80
      targetPort: 80
```

考え方は次の通りです。

- **ConfigMap**：自作の `index.html` をテキストとして保持し、コンテナのドキュメントルートにマウントします。イメージを作り直さなくてもページの内容を差し替えられます
- **Deployment**：nginxのPodを2つ動かします。ただしノードは1台のため、2つのPodは同じノードの上に載ります。複数ノードへの分散はこの章では確認していません
- **Service**：`type: LoadBalancer` にすると、AzureのロードバランサーとパブリックIPが自動で作られます

適用は `kubectl apply -f app.yaml` です。Podが2つとも **Running** になり、ServiceにパブリックIPが割り当てられたら公開は完了です。この検証では、IPの割り当てはServiceの作成から約70秒でした。

## 4-5. 動作確認

ServiceのパブリックIPにアクセスし、HTTPステータス200と、ページの見出しが意図どおりであることを確認しました。実際にブラウザで表示した様子は次の通りです。

![公開したページをブラウザで表示したスクリーンショット。見出しと本文が表示されています](/images/azure-handson-ch04/screenshot.png)

## 4-6. ログを確認する

Podのログは `kubectl logs` で確認できます。

```bash
kubectl logs -l app=web --tail=10
```

この検証では、nginxの起動ログと、動作確認でアクセスした記録（200応答）がログに残っていることを確認しました。コンテナの標準出力がそのままPodのログになる点は、EKSでもAzure Kubernetes Serviceでも同じです。

## 4-7. EKSとの対比

AWS実践編の第2章（Amazon EKS）と並べると、違いは次のようになります。

| 観点 | AWS（EKS） | Azure（Azure Kubernetes Service） |
|---|---|---|
| コントロールプレーン料金 | $0.10／時間 | Freeティアでは無料 |
| クラスタ作成の所要時間 | 約9分（第2章の実測） | 約5分（この章の実測） |
| 資格情報の取得 | `aws eks update-kubeconfig` | `az aks get-credentials` |
| ノードの管理単位 | マネージドノードグループ | ノードプール |
| ノード側リソースの置き場所 | 同じVPC内 | `MC_` で始まる別のリソースグループ |
| 後片付け | 部品ごとに削除 | リソースグループごと削除 |

大きな違いは2つあります。1つ目は、コントロールプレーンの料金です。EKSはクラスタを置くだけで時間あたりの料金がかかりますが、Azure Kubernetes Serviceには無料のプランがあり、検証用途ではノード代だけで済みます。2つ目は、ノード側のリソースが別のリソースグループに自動でまとめられる点です。作った側のリソースグループを消すときに、そちらの消し忘れを心配しなくて済みます。

Kubernetesとしての使い勝手（マニフェストの書き方やkubectlの操作）は、両者でほぼ同じでした。違いが出るのは、料金プランや周辺リソースの扱いといった、クラウド側の都合の部分です。

## 4-8. つまずきポイント（検証で実際に起きたこと）

### ノードのサイズ選びで3回失敗する

クラスタの作成は仮想マシンのサイズを変えて4回目で成功しました。失敗の内訳は次の通りです。

1. 小さいサイズ（2 vCPU／1 GiB）を指定すると、システムプールには2コアと4GBを超える大きさが必要だというエラーになりました
2. 別のバースト型のサイズは、このサブスクリプションの東日本リージョンでは利用できないと言われました
3. 利用できるはずのサイズでも、そのファミリーのvCPUクォータが残り0で作成できませんでした

対処として、`az vm list-usage --location japaneast` でクォータに残りのあるファミリーを確認し、Standard_D4s_v3（4 vCPU／16 GiB）を選んで作成しました。「サイズが存在すること」と「自分のサブスクリプションで使えること」は別だというのが、この件の教訓です。

### 資格情報の取得が検証環境で通らない

`az aks get-credentials` は、検証環境のプロキシが原因で失敗しました。裏側のREST APIを直接呼ぶ方法も試しましたが、資格情報を返すAPIの呼び出し自体がプロキシに止められ、kubeconfigを取得できませんでした。

対処として、`az aks command invoke` を使いました。Azure側でkubectlコマンドを実行し、結果だけを返す機能です。ノードの確認、マニフェストの適用、状態の確認、ログの取得まで、この方法ですべて実施できました。手元にkubeconfigがなくても、クラスタの中の状態を確認する手段は残っている、というのが収穫でした。

### MCRのnginxイメージが見つからない

最初はMicrosoftのコンテナレジストリ（MCR）にあるnginxイメージを指定しましたが、指定したリポジトリとタグが現存せず、Podが **ImagePullBackOff** になりました。対処として、Docker Hubの公式イメージ（`nginx:stable`）に切り替え、正常に起動しました。レジストリ名とタグは、使う前に実在を確認するのが確実です。

## 4-9. 後片付けとコスト確認

後片付けは、前章までと同じくリソースグループの削除で済みます。

```bash
az group delete --name rg-aks-handson --yes
```

この章の検証では、削除後にクラスタとリソースグループに加えて、ノード用のリソースグループ（`MC_` で始まるもの）も残っていないことを確認しました。ロードバランサーやパブリックIPはノード用のリソースグループ側に作られるため、そちらの確認がこの章では特に大切です。

費用について、この章で料金が発生するのはノードの仮想マシン（Standard_D4s_v3）とロードバランサーの稼働時間分だけです。検証全体では100円以内に収まる見込みですが、正確な実績は請求への反映を待って確認します。コントロールプレーンが無料でも、ノードは置いてある間ずっと課金されます。検証が終わったら、その日のうちに後片付けまで済ませることをおすすめします。

---

これで「Azureインフラ入門ハンズオン」は全4章が完走しました。第1章のネットワーク、第2章のApp Service、第3章のContainer Apps、そしてこの章のAzure Kubernetes Serviceと、同じサンプルアプリをAzureの各サービスに載せ替えてきました。AWS編と読み比べると、両クラウドの考え方の違いが見えてきます。
