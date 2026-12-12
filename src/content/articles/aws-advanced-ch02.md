---
title: "AWSインフラ実践ハンズオン 第2章 EKSでKubernetesを動かす"
date: 2026-12-10
description: "第1章と同じサンプルアプリをAmazon EKSに載せ替え、マネージドKubernetesの流儀で公開します。クラスタ作成、ノードグループ、DeploymentとService、ログ確認、つまずきポイントと後片付けまでを通しで実施します。"
tags: ["AWS", "ハンズオン", "EKS", "Kubernetes", "コンテナ"]
series: "AWSインフラ実践ハンズオン"
series_order: 2
category: hands-on
verified_date: 2026-12-10
fleet_checked_date: 2026-12-10
---

この章の手順は、2026年12月10日にAIエージェント（Muse）がAWS上で実際に実行して検証しました。イメージビルドにはAWS CodeBuildを使う経路で検証しています（手元のPCでDockerを使う経路も併記します）。公開にはServiceのLoadBalancerタイプ（NLB）を使う経路で検証しています。

補足（2026年12月11日）：本記事の実走ではKubernetes 1.33を使用しましたが、1.33は2026年7月29日に標準サポートを終了し、現在は延長サポート期間（2027年7月29日まで）です。延長サポートではコントロールプレーン料金が$0.10/時から$0.60/時に上がります。新たにクラスタを作成する場合は、標準サポート期間中のバージョンをご利用ください。

**ゴール**：第1章で作ったサンプルアプリをAmazon EKSのクラスタに配置し、ロードバランサーのURLから開けるところまで進みます。最後に作ったリソースをすべて削除します。所要時間は約2時間です。クラスタの作成と削除の待ち時間が長めにかかる点が、第1章との違いです。

第1章のECS Fargateではタスク定義とサービスというECS独自の言葉でコンテナを動かしました。この章では同じアプリをKubernetesの言葉（DeploymentとService）で書き直します。どちらの形が自分のチームに合うかを比べる材料にしてください。

## 2-1. 全体像と、この章で作るもの

作るものは次の通りです。

- **VPCとパブリックサブネット×2**：この章専用の最小構成です
- **ECRリポジトリ**：コンテナイメージの置き場所です。第1章のイメージは削除済みのため作り直します
- **EKSクラスタ**：Kubernetes 1.33、コントロールプレーンはAWSが管理します
- **マネージドノードグループ**：t3.mediumのノード2台です。Podはこのノードの上で動きます
- **DeploymentとService**：アプリの配置と公開を定義するマニフェストです
- **NLB**：ServiceのLoadBalancerタイプで自動作成します

NATゲートウェイは第1章と同じく作りません。ノードにはパブリックIPを割り当て、イメージの取得と外部公開を行います。検証用の構成であり、本番ではプライベートサブネットとNATゲートウェイの利用を検討してください。

第1章との大きな違いは、ノード（EC2インスタンス）が見えることです。Fargateではタスクの下のサーバーを意識しませんでした。EKSのマネージドノードグループでは、インスタンスタイプを選び、ノードの面倒はAWSに任せつつも、容量は自分で決めます。

## 2-2. ネットワークとIAMロールの用意

専用のVPC（`10.2.0.0/16`）を作り、異なるアベイラビリティゾーンにパブリックサブネットを1つずつ置きます。サブネットには `kubernetes.io/role/elb` タグ（値 `1`）を付けます。Serviceがロードバランサーを作るときに、配置先のサブネットを見つける目印になります。

IAMロールは2つ作ります。

- **クラスタロール**：EKSのコントロールプレーンが使うロールです。マネージドポリシー `AmazonEKSClusterPolicy` を付けます
- **ノードロール**：ワーカーノードが使うロールです。`AmazonEKSWorkerNodePolicy`、`AmazonEKS_CNI_Policy`、`AmazonEC2ContainerRegistryReadOnly` の3つを付けます

最後のポリシーがないと、ノードがECRからイメージを取得できません。

## 2-3. コンテナイメージの用意

アプリの中身は第1章と同じです。`index.html` の見出しを「Hello from Amazon EKS」に変えただけの、nginxで配信する静的ページです。

```dockerfile
FROM public.ecr.aws/nginx/nginx:stable
COPY index.html /usr/share/nginx/html/index.html
RUN chmod 644 /usr/share/nginx/html/index.html
```

`chmod` の行は第1章で実際につまずいた対策です。理由は第1章の1-8節で説明しています。

ECRリポジトリ `adv-eks-web` を作り、イメージを登録します。手元にDockerがない環境では、第1章と同じく**AWS CodeBuildでビルドする**方法があります。ソースコード一式をS3に置き、`buildspec.yml` にログインからpushまでのコマンドを書いて実行します。この章の検証では、こちらの経路で実施し、1回目のビルドで成功しました。

## 2-4. クラスタとノードグループの作成

EKSクラスタ `adv-eks-cluster` を作成します。作成には時間がかかります。この章の検証では、作成を始めてからステータスが **ACTIVE** になるまで約9分かかりました。

続いてマネージドノードグループを作成し、t3.mediumのノードを2台用意します。こちらは約2分で **ACTIVE** になりました。`kubectl get nodes` で2台とも **Ready** と表示されれば、アプリを載せる準備は完了です。

```bash
aws eks update-kubeconfig --region ap-northeast-1 --name adv-eks-cluster
kubectl get nodes
```

なお、検証環境では `update-kubeconfig` の直後に `kubectl` が認証エラーになりました。原因と対処は2-8節で説明します。

## 2-5. DeploymentとServiceでアプリを載せる

Kubernetesではアプリの配置をマニフェスト（YAML）で宣言します。第1章のタスク定義とサービスに相当するものが、DeploymentとServiceです。

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: adv-eks-web
spec:
  replicas: 2
  selector:
    matchLabels:
      app: adv-eks-web
  template:
    metadata:
      labels:
        app: adv-eks-web
    spec:
      containers:
        - name: nginx
          image: <アカウントID>.dkr.ecr.ap-northeast-1.amazonaws.com/adv-eks-web:latest
          ports:
            - containerPort: 80
---
apiVersion: v1
kind: Service
metadata:
  name: adv-eks-web
  annotations:
    service.beta.kubernetes.io/aws-load-balancer-type: nlb
spec:
  type: LoadBalancer
  selector:
    app: adv-eks-web
  ports:
    - port: 80
      targetPort: 80
```

- **Deployment**：Podを2つ（`replicas: 2`）維持します。第1章の「希望タスク数2」と同じ考え方です
- **Service**：タイプに **LoadBalancer** を指定すると、AWS側でロードバランサーが自動作成され、そのホスト名が `EXTERNAL-IP` に表示されます。この章ではアノテーションでNLBを指定しました

`kubectl apply -f app.yaml` で適用すると、Pod 2つが **Running** になりました。`kubectl get svc adv-eks-web` で得たホスト名へ `curl` でアクセスし、HTTP 200と自作ページの本文を確認できれば成功です。ただし、成功までには少し待ち時間がありました。詳細は2-8節で説明します。

第1章でALBを使ったのに対し、この章でNLBを使ったのには理由があります。EKSでALBを使うには、AWS Load Balancer Controllerという追加コンポーネントと、Ingressという別のマニフェストが必要です。導入の手数が増えるため、最初の1回は標準機能だけで完結するLoadBalancerタイプを選びました。ALBで公開したい場合は、Controllerを導入したうえでIngressを書く形に発展させてください。パスベースのルーティングやWAFの連携が必要になったら、その時点で切り替えるのが現実的です。

## 2-6. ログの確認

Kubernetesでは、コンテナのログはCloudWatch Logsではなく、まず `kubectl logs` で確認します。

```bash
kubectl logs deployment/adv-eks-web
```

この章の検証では、nginxの起動ログと、先ほどの `curl` に対するアクセスログ（200応答）が確認できました。Podが起動しないときは `kubectl describe pod` でイベントを確認するのが定石です。理由（イメージ取得の失敗など）はイベントに記録されます。

ログをCloudWatch Logsへ集めたい場合は、Fluent Bitなどを追加で導入します。第1章ではログドライバーの設定だけで済んだ点と比べると、EKSは「自分で選んで足す」要素が多いことが分かります。

## 2-7. ECS FargateとEKSの違い

同じアプリを両方に載せて比べると、違いは次のように整理できます。

- **抽象化の単位**：ECSはタスク、EKSはPodです。どちらもコンテナの実行単位ですが、EKSの方が周辺の概念（Service、Ingress、Namespaceなど）が多く、学習の初期費用がかかります
- **サーバーの見え方**：Fargateはノードが見えません。EKSはノードグループのインスタンスタイプと台数を自分で決めます。GPUや特殊なインスタンスが必要なら、EKSの方が選びやすい構成です
- **公開の方法**：ECSはALBとサービスをコンソールやCLIで結び付けます。EKSはServiceやIngressの宣言からロードバランサーが作られます
- **移植性**：Kubernetesのマニフェストは、ほかのKubernetes環境でもほぼ同じ形で使えます。ECSのタスク定義はAWS専用です
- **運用の自由度と負担**：EKSはアドオンやコントローラーを足して拡張できます。その分、バージョンアップや構成管理の責任も自分に残ります

小規模なWebアプリを早く公開するだけなら、第1章のFargateで十分です。チームにKubernetesの経験がある、または将来の移植性を重視するなら、EKSを選ぶ理由になります。

## 2-8. つまずきポイント（検証で実際に起きたこと）

### kubectlが「awsコマンドが見つからない」で認証エラーになる

`aws eks update-kubeconfig` が生成するkubeconfigは、認証のたびに `aws eks get-token` を呼びます。検証環境ではAWS CLIの置き場所がシェルの `PATH` に含まれておらず、`executable aws not found` というエラーになりました。AWS CLIの場所を `PATH` に追加すると、そのまま接続できました。エラーメッセージはKubernetes側の形式で出るため、原因がAWS CLIのパスだと気づくまでに少し時間がかかりました。

### Serviceを作っても、しばらくcurlがつながらない

Podが **Running** になり、Serviceにホスト名が表示された直後は、`curl` が接続エラー（終了コード000）になりました。約2分半の間に7回試して失敗し、8回目でHTTP 200が返りました。NLBの作成、ターゲットの登録、DNSの反映がそろうまでには時間差があります。**Podが起動したことと、外部から届くことは別々に確認する**必要があります。すぐにつながらなくても、マニフェストを疑う前に数分待つのが先です。

## 2-9. 後片付けとコスト確認

EKSは削除の順序を間違えると、ロードバランサーやENIが残ってVPCを消せなくなります。次の順で削除します。

1. **マニフェストの削除**：`kubectl delete -f app.yaml` でServiceとDeploymentを消します。ロードバランサーの削除が始まります
2. **ノードグループ**：削除し、ノードが消えるまで待ちます
3. **EKSクラスタ**：削除し、クラスタが消えるまで待ちます
4. **ECRリポジトリ**（イメージごと強制削除）、**CodeBuildプロジェクト**、ソースを置いた**S3バケット**、クラスタの**ロググループ**
5. **IAMロール×3**（クラスタロール、ノードロール、CodeBuild用ロール）
6. **セキュリティグループ→サブネット→インターネットゲートウェイ→VPC**

費用について、この章の主な課金はEKSコントロールプレーン（1時間あたり0.10ドル）とt3.mediumのノード2台です。検証ではリソースを置いた時間は2時間弱で、費用は1ドル前後に収まる規模でした。ただしEKSはクラスタがあるだけでコントロールプレーンの課金が続きます。検証が終わったら、その日のうちに後片付けまで済ませることを強くおすすめします。

---

次章（第3章）では、静的配信の高速化と防御として、CloudFrontとS3、WAFを組み合わせます。
