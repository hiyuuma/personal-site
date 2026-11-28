---
title: "AWSインフラ入門ハンズオン 第9章 CloudFormationでネットワークをコード化する"
date: 2026-11-29
description: "第3章のネットワークをCloudFormationテンプレートで再現し、ドリフト検出まで体験します。"
tags: ["AWS", "ハンズオン"]
series: "AWSインフラ入門ハンズオン"
series_order: 9
category: hands-on
verified_date: 2026-11-28
fleet_checked_date: 2026-11-28
source_material: "AWSインフラエンジニア入門 ハンズオン学習ガイド"
---

この章の手順は、2026年11月28日にAIエージェント（Muse）がAWS上で実際に実行して検証しました（[検証の記録](/articles/aws-handson-verification-run/)）。

**ゴール**：第3章で1時間以上かけて手作業で作ったVPC一式を、テンプレート1枚から数分で作り、消せるようにします。所要時間は約2時間、作るリソースはすべて無料です。

## 9-1. なぜコード化するのか

- **再現性**：同じ構成を何度でも、誰が作っても同じに作れます。
- **レビュー**：変更内容をGitの差分で確認できます。
- **削除漏れ防止**：スタックを消せば、作ったリソースがまとめて消えます。

現場では CloudFormation、AWS CDK、Terraform のどれかを使うことがほとんどです。まずはAWS標準の CloudFormation で考え方を身につけます。

## 9-2. テンプレートを書く

第3章と同じ構成を、別のCIDR（10.1.0.0/16）で作ります。手作業のVPCと共存させて見比べるためです。CloudShellで `vpc.yaml` を作り、次の内容を保存します。リポジトリにも `cfn/vpc.yaml` として置きます。

```yaml
AWSTemplateFormatVersion: '2010-09-09'
Description: Handson VPC (2AZ / public + private subnets)

Parameters:
  EnvName:
    Type: String
    Default: cfn
  VpcCidr:
    Type: String
    Default: 10.1.0.0/16

Resources:
  Vpc:
    Type: AWS::EC2::VPC
    Properties:
      CidrBlock: !Ref VpcCidr
      EnableDnsSupport: true
      EnableDnsHostnames: true
      Tags: [{ Key: Name, Value: !Sub '${EnvName}-vpc' }]

  Igw:
    Type: AWS::EC2::InternetGateway
    Properties:
      Tags: [{ Key: Name, Value: !Sub '${EnvName}-igw' }]
  IgwAttach:
    Type: AWS::EC2::VPCGatewayAttachment
    Properties:
      VpcId: !Ref Vpc
      InternetGatewayId: !Ref Igw

  # /24 を16個に分け、1・2番目をパブリック、11・12番目をプライベートに使う
  PublicSubnet1:
    Type: AWS::EC2::Subnet
    Properties:
      VpcId: !Ref Vpc
      CidrBlock: !Select [1, !Cidr [!Ref VpcCidr, 16, 8]]
      AvailabilityZone: !Select [0, !GetAZs '']
      MapPublicIpOnLaunch: true
      Tags: [{ Key: Name, Value: !Sub '${EnvName}-public-1' }]
  PublicSubnet2:
    Type: AWS::EC2::Subnet
    Properties:
      VpcId: !Ref Vpc
      CidrBlock: !Select [2, !Cidr [!Ref VpcCidr, 16, 8]]
      AvailabilityZone: !Select [1, !GetAZs '']
      MapPublicIpOnLaunch: true
      Tags: [{ Key: Name, Value: !Sub '${EnvName}-public-2' }]
  PrivateSubnet1:
    Type: AWS::EC2::Subnet
    Properties:
      VpcId: !Ref Vpc
      CidrBlock: !Select [11, !Cidr [!Ref VpcCidr, 16, 8]]
      AvailabilityZone: !Select [0, !GetAZs '']
      Tags: [{ Key: Name, Value: !Sub '${EnvName}-private-1' }]
  PrivateSubnet2:
    Type: AWS::EC2::Subnet
    Properties:
      VpcId: !Ref Vpc
      CidrBlock: !Select [12, !Cidr [!Ref VpcCidr, 16, 8]]
      AvailabilityZone: !Select [1, !GetAZs '']
      Tags: [{ Key: Name, Value: !Sub '${EnvName}-private-2' }]

  PublicRt:
    Type: AWS::EC2::RouteTable
    Properties:
      VpcId: !Ref Vpc
      Tags: [{ Key: Name, Value: !Sub '${EnvName}-public-rt' }]
  PublicDefaultRoute:
    Type: AWS::EC2::Route
    DependsOn: IgwAttach
    Properties:
      RouteTableId: !Ref PublicRt
      DestinationCidrBlock: 0.0.0.0/0
      GatewayId: !Ref Igw
  PublicAssoc1:
    Type: AWS::EC2::SubnetRouteTableAssociation
    Properties: { SubnetId: !Ref PublicSubnet1, RouteTableId: !Ref PublicRt }
  PublicAssoc2:
    Type: AWS::EC2::SubnetRouteTableAssociation
    Properties: { SubnetId: !Ref PublicSubnet2, RouteTableId: !Ref PublicRt }

  PrivateRt:
    Type: AWS::EC2::RouteTable
    Properties:
      VpcId: !Ref Vpc
      Tags: [{ Key: Name, Value: !Sub '${EnvName}-private-rt' }]
  PrivateAssoc1:
    Type: AWS::EC2::SubnetRouteTableAssociation
    Properties: { SubnetId: !Ref PrivateSubnet1, RouteTableId: !Ref PrivateRt }
  PrivateAssoc2:
    Type: AWS::EC2::SubnetRouteTableAssociation
    Properties: { SubnetId: !Ref PrivateSubnet2, RouteTableId: !Ref PrivateRt }

  AlbSg:
    Type: AWS::EC2::SecurityGroup
    Properties:
      GroupDescription: Allow HTTP from internet
      VpcId: !Ref Vpc
      SecurityGroupIngress:
        - { IpProtocol: tcp, FromPort: 80, ToPort: 80, CidrIp: 0.0.0.0/0 }
  WebSg:
    Type: AWS::EC2::SecurityGroup
    Properties:
      GroupDescription: Allow HTTP from ALB only
      VpcId: !Ref Vpc
      SecurityGroupIngress:
        - { IpProtocol: tcp, FromPort: 80, ToPort: 80, SourceSecurityGroupId: !Ref AlbSg }
  DbSg:
    Type: AWS::EC2::SecurityGroup
    Properties:
      GroupDescription: Allow MySQL from web only
      VpcId: !Ref Vpc
      SecurityGroupIngress:
        - { IpProtocol: tcp, FromPort: 3306, ToPort: 3306, SourceSecurityGroupId: !Ref WebSg }

Outputs:
  VpcId:
    Value: !Ref Vpc
  PublicSubnets:
    Value: !Join [',', [!Ref PublicSubnet1, !Ref PublicSubnet2]]
  PrivateSubnets:
    Value: !Join [',', [!Ref PrivateSubnet1, !Ref PrivateSubnet2]]
```

## 9-3. デプロイする

```bash
aws cloudformation deploy \
  --template-file vpc.yaml \
  --stack-name handson-cfn-vpc

aws cloudformation describe-stacks --stack-name handson-cfn-vpc \
  --query "Stacks[0].Outputs" --output table
```

CloudFormationのコンソールで `handson-cfn-vpc` の「イベント」タブを開くと、リソースが作られた順番が分かります。VPCの「リソースマップ」で、第3章の手作業VPCと同じ形になっているかを見比べます。

## 9-4. 変更とドリフト検出を試す

1. **変更**：テンプレートの `Default: cfn` を `Default: cfn2` に変えて再度 `deploy` します。「イベント」で、Nameタグだけが更新されたことを確認します。
2. **ドリフト**：コンソールで `WebSg` に手作業でルール（例：TCP 8080／マイIP）を追加します。スタックの「スタックアクション」→「ドリフトの検出」を実行し、「DRIFTED」と表示されることを確認します。
3. 手作業の変更がコードとずれる様子を見たら、追加したルールを手で削除します。「手で触らずにコードを直す」のがIaC運用の基本です。

## 9-5. 削除する

```bash
aws cloudformation delete-stack --stack-name handson-cfn-vpc
aws cloudformation wait stack-delete-complete --stack-name handson-cfn-vpc
```

作ったリソースがまとめて消えたことを、VPCの一覧で確認します。

## 動作確認

- [ ] テンプレートからVPC一式が作成され、Outputsが表示された
- [ ] ドリフト検出で「DRIFTED」を確認した
- [ ] スタック削除で、関連リソースがすべて消えた

## つまずきポイント

- **YAMLのエラー**：インデントはスペース2つで揃えます。タブは使えません。
- **ROLLBACK\_COMPLETE で止まる**：「イベント」タブで最初に `CREATE_FAILED` になったリソースの理由を読みます。直したら、一度スタックを削除してから作り直します。

## 記録に残すこと

- `cfn/vpc.yaml`：テンプレート本体（コミット履歴そのものが記録になります）
- `docs/ch09.md`：手作業とIaCでかかった時間の比較、ドリフト検出の画面

---

[← AWSインフラ入門ハンズオン 第8章 CloudWatchで監視と通知を作る](/articles/aws-handson-ch08/) ／ [AWSインフラ入門ハンズオン 第10章 後片付けとコスト確認 →](/articles/aws-handson-ch10/)
