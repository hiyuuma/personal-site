// List of demos. Pages /demos/ and /demos/<id>/ are generated from this.
import awsPricing from './aws-cost-sim/pricing.ap-northeast-1.json';

export interface DemoEntry {
  id: string;
  title: string; // shown after "デモ："
  summary: string;
  description: string; // meta description of the standalone page
  /** Articles that embed or link to the demo (content collection ids) */
  articles: string[];
  /** publication date of the data the demo uses (YYYY-MM-DD) */
  dataAsOf: string;
  /** date the estimates were checked against the AWS Pricing Calculator (not a hands-on verification) */
  checkedDate: string;
}

export const DEMOS: DemoEntry[] = [
  {
    id: 'aws-cost-sim',
    title: '構成と月額の見積もり',
    summary: 'AWSハンズオンの構成を切り替えると、月額の見積もりと、障害が起きたときの影響が変わります。',
    description:
      'AWSハンズオン（東京リージョン）の構成を切り替えて、月額の見積もりと障害時の影響を比べられるデモです。AWSの公開価格に基づく概算です。',
    articles: ['aws-handson-ch05', 'aws-handson-ch06', 'aws-handson-ch03'],
    dataAsOf: awsPricing.dataAsOf,
    checkedDate: '2026-12-02',
  },
];

const STALE_DAYS = 120;

/** Build-time freshness check (§3.7). Warns, never fails the build. */
export function warnIfStale(entry: DemoEntry, now = new Date()): void {
  const age = (now.getTime() - new Date(`${entry.dataAsOf}T00:00:00Z`).getTime()) / 86_400_000;
  if (age > STALE_DAYS) {
    console.warn(
      `[demos] ${entry.id}: data is ${Math.floor(age)} days old (dataAsOf ${entry.dataAsOf}). Run scripts/update_pricing.py.`,
    );
  }
}
