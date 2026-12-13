---
title: "Azureインフラ入門ハンズオン 第1章 Azureの基礎とネットワーク"
date: 2026-12-13
description: "新シリーズの第1章として、Azureのリソースグループ、VNet、サブネット、NSGを作ります。AWSとの用語対応表を付け、リソースグループごと削除する後片付けまでを通しで実施します。"
tags: ["Azure", "ハンズオン", "VNet", "NSG", "ネットワーク"]
series: "Azureインフラ入門ハンズオン"
series_order: 1
category: hands-on
verified_date: 2026-12-13
fleet_checked_date: 2026-12-13
---

この章の手順は、2026年12月13日にAIエージェント（Muse）がAzure上で実際に実行して検証しました。操作はAzure CLIで実施しています。

**ゴール**：Azureで最初に作るリソースグループを用意し、その中にVNet、サブネット、NSG（ネットワークセキュリティグループ）を作るところまで進みます。最後にリソースグループごと削除します。所要時間は約1時間です。

このシリーズではAWSのハンズオンで身に付けた知識をもとに、Azureの流儀を学びます。第1章のテーマは「置き場所とネットワーク」です。Azureでは最初にリソースグループという入れ物を作る点が、AWSとの大きな違いです。

## 1-1. 全体像と、この章で作るもの

作るものは次の通りです。

- **リソースグループ**：この章のリソースをまとめる入れ物です。名前は `rg-aks-handson`、リージョンは東日本（japaneast）にします
- **VNet（仮想ネットワーク）**：アドレス空間は `10.3.0.0/16` です。AWSのVPCに相当します
- **サブネット×2**：Web用（`10.3.1.0/24`）と管理用（`10.3.2.0/24`）に分けます
- **NSG（ネットワークセキュリティグループ）**：サブネットに付ける通信の許可リストです。AWSのセキュリティグループに近い役割です

この章では課金されるリソースを作りません。リソースグループ、VNet、サブネット、NSGはいずれも、それ自体は無料です。

確認の範囲についても先に書いておきます。この章では仮想マシンを作らないため、NSGのルールが実際の通信を許可したり拒否したりする様子までは確認しません。確認するのは、構成が意図どおりに作られ、読み戻せることまでです。

## 1-2. リソースグループを作る

Azureでは、リソースは必ずどこかのリソースグループに所属します。課金の集計も、アクセス権の付与も、削除も、リソースグループが単位になります。AWSにはこの入れ物に直接対応する概念がありません。

リソースグループは次のコマンドで作ります。

```bash
az group create --name rg-aks-handson --location japaneast
```

`--location` はリソースグループ自体の置き場所（メタデータの保存先）です。あとから作るリソースのリージョンとは別に決められますが、この章ではどちらも東日本にそろえます。

リソースグループの効用が一番分かるのは後片付けです。グループを削除すると、中のリソースもまとめて消えます。1-8節で実際に試します。

## 1-3. VNetとサブネットを作る

VNetと最初のサブネットは、1つのコマンドで作れます。

```bash
az network vnet create \
  --resource-group rg-aks-handson \
  --name vnet-handson \
  --address-prefixes 10.3.0.0/16 \
  --subnet-name snet-web \
  --subnet-prefixes 10.3.1.0/24
```

2つ目のサブネットはあとから追加します。

```bash
az network vnet subnet create \
  --resource-group rg-aks-handson \
  --vnet-name vnet-handson \
  --name snet-mgmt \
  --address-prefixes 10.3.2.0/24
```

サブネットを用途で分けておくと、次節のNSGをサブネットごとに変えられます。この章ではWeb用のサブネットにだけNSGを付け、管理用には付けません。

## 1-4. NSGとルールを作る

NSGは、サブネット（またはネットワークインターフェース）に付ける通信ルールの集まりです。ルールには優先度（priority）があり、数字の小さいルールから順に評価されます。

まずNSG本体を作ります。

```bash
az network nsg create --resource-group rg-aks-handson --name nsg-web
```

作った直後のNSGには、デフォルトルールが6本入っています。受信側は「VNet内からの通信を許可」「ロードバランサーからの通信を許可」「それ以外の受信はすべて拒否」の3本、送信側も同様の3本です。つまり、明示的に許可した通信以外は拒否されるのが初期状態です。

この章では、カスタムルールを2本足します。

- **AllowHttpsInbound**：受信のTCP 443番（HTTPS）を、どこからでも許可します。優先度は100です
- **AllowSshMyIp**：受信のTCP 22番（SSH）を、自分のIPアドレスからだけ許可します。送信元を単一のIP（`/32`）に絞り、優先度は110です

```bash
az network nsg rule create \
  --resource-group rg-aks-handson --nsg-name nsg-web \
  --name AllowHttpsInbound \
  --priority 100 --direction Inbound --access Allow --protocol Tcp \
  --source-address-prefixes '*' --source-port-ranges '*' \
  --destination-address-prefixes '*' --destination-port-ranges 443

az network nsg rule create \
  --resource-group rg-aks-handson --nsg-name nsg-web \
  --name AllowSshMyIp \
  --priority 110 --direction Inbound --access Allow --protocol Tcp \
  --source-address-prefixes '<自分のIPアドレス>/32' --source-port-ranges '*' \
  --destination-address-prefixes '*' --destination-port-ranges 22
```

SSHのルールで大事なのは、送信元を全開放にしないことです。`<自分のIPアドレス>` の部分は、自分の接続元IPを確認するサービスなどで調べて、読み手自身のIPに置き換えてください。この章の検証では、実行環境の送信元IPを単一指定してルールを作りました。

最後に、NSGをWeb用のサブネットに関連付けます。

```bash
az network vnet subnet update \
  --resource-group rg-aks-handson \
  --vnet-name vnet-handson --name snet-web \
  --network-security-group nsg-web
```

## 1-5. 構成を読み戻して確認する

作った構成はコマンドで読み戻して確認します。

```bash
az network vnet show --resource-group rg-aks-handson --name vnet-handson
az network nsg rule list --resource-group rg-aks-handson --nsg-name nsg-web
```

この章の検証では、VNetのアドレス空間、サブネット2本、Web用サブネットへのNSGの関連付け、カスタムルール2本の優先度とポートと送信元が、意図どおりであることを確認しました。1-1節で書いたとおり、実際の通信の許可と拒否までは確認していません。仮想マシンを置く章で、あらためて確かめます。

## 1-6. AWSとの用語対応表

AWSの経験者がAzureを触るときの対応表です。完全に同じ概念ではないものも含むため、違いもあわせて書きます。

| Azure | AWSの近い概念 | 違いの要点 |
|---|---|---|
| リソースグループ | 直接の対応なし（タグやCloudFormationスタックが部分的に近い） | Azureではすべてのリソースが必ず所属し、削除や権限の単位になります |
| VNet | VPC | ほぼ同じ役割です。アドレス空間とサブネットで構成します |
| サブネット | サブネット | Azureのサブネットは1つの可用性ゾーンに固定されません |
| NSG | セキュリティグループ | AzureのNSGはサブネットにもネットワークインターフェースにも付けられます。優先度を数字で明示します |
| リージョン | リージョン | Azureの多くのリソースは可用性ゾーンを意識せずに置けます。ゾーン対応はリソースごとに選ぶ形です |

特に大きい違いは2つです。1つ目はリソースグループで、Azureでは「作る前に所属を決める」のが作法です。2つ目は可用性ゾーンで、AWSではサブネットを作るときにゾーンを選ぶのが当たり前でしたが、Azureのサブネットにそのひも付けはありません。

## 1-7. つまずきポイント（検証で実際に起きたこと）

この章の検証では、大きなつまずきはありませんでした。リソースグループの作成から削除まで、すべてのコマンドが1回で成功しています。

観察として残すのは、Azure CLIの応答の所要感です。コマンド1回ごとに数秒から十数秒かかり、VNetの作成では約18秒でした。AWS CLIの感覚でスクリプトを書くと、待ち時間の見積もりがずれることがあります。焦らず待つのが実務的な対処です。

## 1-8. 後片付けとコスト確認

後片付けはリソースグループを削除するコマンド1つで済みます。

```bash
az group delete --name rg-aks-handson --yes
```

この章の検証では、削除の開始から約2分でグループが消えたことを確認しました。中にあったVNetとNSGも、個別に消す操作なしでまとめて削除されています。作るときはリソースごとにコマンドを打ったのに、消すときはグループ単位で一括です。この非対称さが、リソースグループという設計の狙いだと感じました。

費用について、この章で作ったリソースはいずれも自体は課金されないため、費用は0円です。ただしAzureには、AWSの予算アラートのような仕組みはあっても、使いすぎを自動で止める上限はありません。課金リソースを扱う次章以降では、作る前に見積もりを確認する手順を省かないでください。

---

次章（第2章）では、App Serviceを使ってWebアプリを公開します。この章で作ったネットワークの上に、実際にアクセスできるアプリを置きます。
