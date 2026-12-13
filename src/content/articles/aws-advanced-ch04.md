---
title: "AWSインフラ実践ハンズオン 第4章 AWS CDKでインフラをコード化する"
date: 2026-12-13
description: "第3章で手作業で作ったS3とCloudFrontとOACの構成を、AWS CDKのTypeScriptコードで書き直します。ブートストラップ、synth、deploy、diff、destroyまでを通しで実施します。"
tags: ["AWS", "ハンズオン", "CDK", "CloudFront", "S3", "IaC"]
series: "AWSインフラ実践ハンズオン"
series_order: 4
category: hands-on
verified_date: 2026-12-13
fleet_checked_date: 2026-12-13
---

この章の手順は、2026年12月13日にAIエージェント（Muse）がAWS上で実際に実行して検証しました。CDKのコードはTypeScriptで書き、デプロイと削除までCDKのコマンドで実施しています。

**ゴール**：第3章で手作業で作った静的サイトの配信構成を、AWS CDKのコードで書き直し、デプロイして開けるところまで進みます。あわせて、変更内容をデプロイ前に確認する `cdk diff` と、まとめて削除する `cdk destroy` を確認します。最後に作ったリソースをすべて削除します。所要時間は約2時間です。

第1章から第3章までは、コンソールやCLIでリソースを1つずつ作ってきました。この章では同じ構成をコードで定義します。コードに残ること、変更がデプロイ前に見えること、削除がコマンド1つで済むことが、手作業との違いです。

## 4-1. 全体像と、この章で作るもの

題材は第3章の構成そのままです。

- **S3バケット**：静的ページの置き場所です。パブリックアクセスはすべてブロックします
- **OAC（Origin Access Control）**：CloudFrontからS3へアクセスするときの署名の仕組みです
- **CloudFrontディストリビューション**：配信の窓口です。デフォルト証明書でHTTPSを使います

第3章との違いは作り方だけです。第3章ではOACを作り、ディストリビューションを作り、バケットポリシーを結び付ける、という順序を手作業でたどりました。この章では、その関係をコードに書くとCDKとCloudFormationが順序を解決して作ってくれるか、を確認します。

CDKの実体はCloudFormationです。コードからCloudFormationテンプレートを生成し、そのテンプレートでスタックを作ります。この前提が分かると、後述する synth や diff の動きが読みやすくなります。

## 4-2. CDKの用意とブートストラップ

CDKのプロジェクトはTypeScriptで作ります。主要なライブラリは `aws-cdk-lib` です。スタックのコードは次節で紹介します。

初めてCDKを使うアカウントとリージョンでは、最初にブートストラップが必要です。

```bash
npx cdk bootstrap aws://<アカウントID>/ap-northeast-1
```

ブートストラップでは、テンプレートやアセットを置くためのS3バケットと、デプロイに使うIAMロールなどをまとめた **CDKToolkit** というスタックが作られます。この章の検証では約1分半で完了しました。ブートストラップは環境ごとに1回だけの作業です。

## 4-3. スタックをコードで書く

スタックの中心部分は次の通りです。第3章で手作業でたどった部品が、そのままコンストラクトとして並びます。

```typescript
const bucket = new s3.Bucket(this, 'SiteBucket', {
  blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
  encryption: s3.BucketEncryption.S3_MANAGED,
  removalPolicy: cdk.RemovalPolicy.DESTROY,
  autoDeleteObjects: true,
});

const oac = new cloudfront.S3OriginAccessControl(this, 'SiteOac', {
  signing: cloudfront.Signing.SIGV4_ALWAYS,
});

const distribution = new cloudfront.Distribution(this, 'SiteDistribution', {
  defaultRootObject: 'index.html',
  defaultBehavior: {
    origin: origins.S3BucketOrigin.withOriginAccessControl(bucket, {
      originAccessControl: oac,
    }),
    viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
    cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
  },
});

new s3deploy.BucketDeployment(this, 'DeploySite', {
  sources: [s3deploy.Source.asset(path.join(__dirname, '..', 'site'))],
  destinationBucket: bucket,
});
```

読みどころは3つあります。

- **バケットポリシーを書いていない**：OACと結び付けたオリジンを使うと、このディストリビューション経由の読み取りを許可するバケットポリシーはCDKが生成します。第3章で最後に手作業で設定したポリシーです
- **ページの配置もコードに含まれる**：`BucketDeployment` が、指定したフォルダの中身をバケットへ配置します
- **削除の前提を先に書く**：`removalPolicy: DESTROY` と `autoDeleteObjects: true` は、検証用の構成を `cdk destroy` で消し切るための指定です。本番のデータを置くバケットには付けないでください

なお、OACの指定には新しい書き方（`S3BucketOrigin.withOriginAccessControl`）を使いました。古い記事では `S3Origin` にOAI（Origin Access Identity）を組み合わせる書き方が多く残っています。これから書く場合はOACの書き方を選んでください。

## 4-4. synthで生成物を確認する

デプロイの前に、`cdk synth` で生成されるCloudFormationテンプレートを確認します。

```bash
npx cdk synth
```

この章の検証では、約60行のスタック定義から次のリソースが生成されました。

- **S3バケットとバケットポリシー**：ポリシーはCDKが生成したものです
- **OACとCloudFrontディストリビューション**：コードで指定した通りです
- **Lambda関数とカスタムリソース**：`BucketDeployment` の配置処理と、`autoDeleteObjects` の自動削除処理は、裏側でLambdaのカスタムリソースとして実装されていました

コードに書いた部品が3つでも、生成物はそれより多くなります。便利なコンストラクトほど裏側の仕掛けを持つため、synthの結果を一度は目で確認する習慣が大切です。

## 4-5. deployと動作確認

デプロイはコマンド1つです。

```bash
npx cdk deploy
```

この章の検証ではスタックの作成完了まで約4分かかりました。ディストリビューションのドメイン名は、スタックの出力（Outputs）に表示されるようコードで指定してあります。

動作確認は第3章と同じ2点です。

- **CloudFront経由**：200が返り、「Hello from AWS CDK」のページが表示されます
- **S3へ直接**：オブジェクトのURLへアクセスすると403で拒否されます

手作業で作った第3章と同じ結果が、コードからのデプロイでも再現できました。

## 4-6. diffで変更をデプロイ前に確認する

コード化の利点が一番分かるのが `cdk diff` です。デプロイ済みの状態と、手元のコードの差分を表示します。

検証ではページのHTMLに1文を加えてから diff を実行しました。結果には、ページ配置のカスタムリソースについて「配置するファイル（zip）のハッシュが変わり、リソースが置き換わる可能性がある」という内容が表示されました。

- **表示された差分**：置き換わる可能性があるリソースと、変わるプロパティだけが示されます
- **この実験の変更**：確認だけして、デプロイはせずに元に戻しました

手作業では、変更の影響は作ってみるまで分かりません。コードでは、変更の見通しをデプロイ前に立てられます。インフラの変更を Pull Request でレビューする運用につなげられる点も、この仕組みの価値です。

## 4-7. つまずきポイント（検証で実際に起きたこと）

この章の検証では、ブートストラップ、synth、deploy、動作確認、diff のいずれも1回で成功し、大きなつまずきはありませんでした。その代わり、手作業との進み方の違いで気づいた点を2つ記録します。

### ブートストラップを忘れると deploy が始まらない

CDKは、テンプレートやアセットの置き場所がない環境ではデプロイできません。初回は bootstrap が前提で、これはエラーになって初めて気づくことが多い手順です。この章では先に済ませたため、deploy はそのまま通りました。

### destroy でも CloudFront の待ち時間は消えない

`cdk destroy` はコマンド1つですが、内側では第3章と同じくディストリビューションの削除に時間がかかります。この章の検証では、destroy 全体で約3分半、その大半がCloudFrontの削除待ちでした。コマンドが短くなることと、待ち時間が短くなることは別です。

## 4-8. 実務寄りの大きな例（JavaポートフォリオのCDKスタック）

この章の題材は学習用の最小構成ですが、同じCDKで大きな構成も書けます。筆者のポートフォリオでは、受発注・在庫・請求の基幹アプリを題材に、VPC、ECS Fargate、Aurora Serverless v2、ALBなどを1つのJava CDKスタックで定義しています。

- **公開リポジトリ**：[hiyuuma/aws-java-core-portfolio](https://github.com/hiyuuma/aws-java-core-portfolio)（CDKスタックは `infra/` にあります）
- **検証の範囲**：このスタックは `cdk synth` でテンプレートが生成できることまでを確認済みで、実走デプロイはしていません

大きな構成ほど、コードで全体を俯瞰できる利点が効きます。一方で、デプロイすればデータベースやロードバランサーの費用が発生するため、この章の実走は小さな構成に絞りました。大きな例は、コードと生成テンプレートを読む教材として使ってください。

## 4-9. 後片付けとコスト確認

後片付けはコマンド1つです。

```bash
npx cdk destroy
```

スタックのリソースが依存関係の逆順に削除されます。第3章で順序に気を使いながら手作業で消した流れと比べてください。この章の検証では destroy の完了後に次を確認しました。

- **対象スタック**：DELETE_COMPLETE になっています
- **ディストリビューションとOAC**：一覧に残っていません
- **S3バケット**：サイト用のバケットは消えています

残るのはブートストラップで作った CDKToolkit スタックと資産バケットです。これらは次回以降のCDK利用でも使う土台のため、この章では消さずに残す判断をしました。資産バケットの保管費用はほぼ0です。CDKをもう使わない場合は、このスタックも削除してください。

費用について、この章の課金はCloudFrontとS3のリクエストと保管の少量分だけです。検証ではリソースを置いた時間は15分弱で、費用は1ドル未満に収まる規模でした。CDKそのものとCloudFormationには利用料がかかりません。

---

これで「AWSインフラ実践ハンズオン」は全4章が完結しました。第1章のFargate、第2章のEKS、第3章のCloudFrontとWAF、そしてこの章のCDKと、手作業からコード化までを一通り実走しました。次は新しいシリーズとして、Azureのハンズオンを始める予定です。
