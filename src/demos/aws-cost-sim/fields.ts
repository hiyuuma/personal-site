// Control metadata for aws-cost-sim. Labels are reader-facing (です・ます調 / noun labels).
import { DB_CLASSES, INSTANCE_TYPES, LIMITS, type Config, type LineKey } from './model.ts';

export type FieldKind = 'radio' | 'select' | 'number';
export interface FieldDef {
  name: keyof Config;
  label: string;
  kind: FieldKind;
  options?: { value: string; label: string }[];
  min?: number;
  max?: number;
  unit?: string;
}

const opts = (pairs: [string | number, string][]) => pairs.map(([value, label]) => ({ value: String(value), label }));

export const FIELDS: Record<keyof Config, FieldDef> = {
  az: { name: 'az', label: 'AZの数', kind: 'radio', options: opts([[1, '1'], [2, '2'], [3, '3']]) },
  perAz: { name: 'perAz', label: 'Webサーバーの台数（AZあたり）', kind: 'radio', options: opts([[1, '1台'], [2, '2台'], [3, '3台']]) },
  instance: { name: 'instance', label: 'インスタンスタイプ', kind: 'select', options: INSTANCE_TYPES.map((t) => ({ value: t, label: t })) },
  volumeGb: { name: 'volumeGb', label: 'ルートボリューム（gp3）', kind: 'number', min: LIMITS.volumeGb[0], max: LIMITS.volumeGb[1], unit: 'GiB' },
  lb: { name: 'lb', label: 'ロードバランサー', kind: 'radio', options: opts([['none', 'なし'], ['alb', 'ALB']]) },
  heal: { name: 'heal', label: '自動復旧（Auto Scaling）', kind: 'radio', options: opts([['off', 'なし'], ['on', 'あり']]) },
  placement: {
    name: 'placement',
    label: 'Webサーバーの置き場所',
    kind: 'radio',
    options: opts([['public', 'パブリックサブネット（ハンズオンの方式）'], ['private', 'プライベートサブネット＋NAT Gateway']]),
  },
  nat: { name: 'nat', label: 'NAT Gatewayの数', kind: 'radio', options: opts([['shared', '1つ（共用）'], ['per-az', 'AZごとに1つ']]) },
  db: { name: 'db', label: 'データベース', kind: 'radio', options: opts([['none', 'なし'], ['single', 'RDS シングルAZ'], ['multi', 'RDS マルチAZ']]) },
  dbClass: { name: 'dbClass', label: 'DBインスタンスクラス', kind: 'radio', options: DB_CLASSES.map((c) => ({ value: c, label: c })) },
  dbStorageGb: { name: 'dbStorageGb', label: 'DBストレージ（gp3）', kind: 'number', min: LIMITS.dbStorageGb[0], max: LIMITS.dbStorageGb[1], unit: 'GiB' },
  traffic: {
    name: 'traffic',
    label: '通信量の目安',
    kind: 'radio',
    options: opts([['learn', '学習・検証（ほぼゼロ）'], ['small', '小規模（月50 GB）'], ['medium', '中規模（月500 GB）']]),
  },
  hours: { name: 'hours', label: '稼働時間', kind: 'radio', options: opts([['always', 'つけっぱなし（月730時間）'], ['study', '学習時間']]) },
  hoursPerDay: { name: 'hoursPerDay', label: '1日あたり', kind: 'number', min: LIMITS.hoursPerDay[0], max: LIMITS.hoursPerDay[1], unit: '時間' },
  days: { name: 'days', label: '日数', kind: 'number', min: LIMITS.days[0], max: LIMITS.days[1], unit: '日' },
};

/** Control order (the reader's mental order: servers -> network -> database -> usage). */
export const FIELD_ORDER: (keyof Config)[] = [
  'az', 'perAz', 'instance', 'volumeGb', 'lb', 'heal', 'placement', 'nat', 'db', 'dbClass', 'dbStorageGb', 'traffic', 'hours', 'hoursPerDay', 'days',
];

export const LINE_LABEL: Record<LineKey, string> = {
  ec2: 'EC2（Webサーバー）',
  ebs: 'EBS（ディスク）',
  alb: 'ALB',
  ipv4: 'パブリックIPv4',
  nat: 'NAT Gateway',
  rds: 'RDS（データベース）',
  transfer: 'データ転送',
};

export function hoursLabel(c: Config, hours: number): string {
  return c.hours === 'always'
    ? '月額の見積もり（つけっぱなし・730時間）'
    : `1か月の見積もり（1日${c.hoursPerDay}時間×${c.days}日＝${hours}時間）`;
}
