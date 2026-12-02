// aws-cost-sim: pure model. Input config + price data -> cost breakdown, availability, notes.
// No DOM and no imports of data: the caller passes the pricing JSON, so the same code runs at
// build time (Astro), in the browser and under `node --test`.

export interface Pricing {
  dataAsOf: string;
  exchangeRate: { jpyPerUsd: number; asOf: string; source: string; detail?: string };
  rates: {
    ec2Hour: Record<string, number>;
    ebsGp3GbMonth: number;
    natHour: number;
    natGb: number;
    rdsHour: Record<string, { single: number; multi: number }>;
    rdsGp3GbMonth: { single: number; multi: number };
    albHour: number;
    albLcuHour: number;
    publicIpv4Hour: number;
    dataOutGb: number;
    dataOutFreeGb: number;
  };
}

export const INSTANCE_TYPES = ['t3.micro', 't3.small', 't3.medium', 't3.large', 't4g.micro', 't4g.small', 'm7i.large'] as const;
export const DB_CLASSES = ['db.t4g.micro', 'db.t4g.small', 'db.t4g.medium', 'db.m7g.large'] as const;

export interface Config {
  az: number; // 1-3
  perAz: number; // web servers per AZ, 1-3
  instance: string;
  volumeGb: number; // 8-100
  lb: 'none' | 'alb';
  heal: 'off' | 'on'; // Auto Scaling (automatic replacement)
  placement: 'public' | 'private';
  nat: 'shared' | 'per-az';
  db: 'none' | 'single' | 'multi';
  dbClass: string;
  dbStorageGb: number; // 20-500
  traffic: 'learn' | 'small' | 'medium';
  hours: 'always' | 'study';
  hoursPerDay: number; // 1-24
  days: number; // 1-30
}

export const LIMITS = {
  az: [1, 3],
  perAz: [1, 3],
  volumeGb: [8, 100],
  dbStorageGb: [20, 500],
  hoursPerDay: [1, 24],
  days: [1, 30],
} as const;

export const HOURS_PER_MONTH = 730;

/** Traffic presets (§4.2): average ALB LCU and monthly GB sent to the internet (also used as NAT processed GB). */
export const TRAFFIC = {
  learn: { lcu: 0, gb: 0 },
  small: { lcu: 1, gb: 50 },
  medium: { lcu: 5, gb: 500 },
} as const;

export type LineKey = 'ec2' | 'ebs' | 'alb' | 'ipv4' | 'nat' | 'rds' | 'transfer';
export const LINE_KEYS: LineKey[] = ['ec2', 'ebs', 'alb', 'ipv4', 'nat', 'rds', 'transfer'];

export interface Line {
  usd: number;
  applies: boolean; // false -> the resource is not in this configuration
  detail: string; // unit price x quantity, shown when the row is opened
}

export type Level = 'ok' | 'partial' | 'down';
export interface Scenario {
  level: Level;
  text: string;
}

export type NoteKey = 'ebs-stop' | 'alb-delete' | 'nat-idle' | 'rds-stop' | 'study-delete' | 'no-lb-extra' | 'transfer-free';

export interface Result {
  config: Config; // normalized
  hours: number;
  lines: Record<LineKey, Line>;
  totalUsd: number;
  perHourUsd: number;
  web: Scenario;
  zone: Scenario;
  dbFail: Scenario | null;
  spof: string[];
  notes: NoteKey[];
}

// ------------------------------------------------------------------ combination rules

export interface Constraints {
  /** option values that cannot be chosen, with the reason shown next to the control */
  disabledOptions: Partial<Record<keyof Config, { values: string[]; reason: string }>>;
  /** whole controls that cannot be used, with the reason */
  disabledFields: Partial<Record<keyof Config, string>>;
}

export function constraints(c: Config): Constraints {
  const out: Constraints = { disabledOptions: {}, disabledFields: {} };
  if (c.az === 1) {
    out.disabledOptions.lb = { values: ['alb'], reason: 'ALB には2つ以上のAZが必要です。' };
    out.disabledOptions.db = { values: ['multi'], reason: 'マルチAZのDBには2つ以上のAZが必要です。' };
  }
  if (c.placement === 'public') {
    out.disabledFields.nat = 'Webサーバーをパブリックサブネットに置く場合は、NAT Gateway を使いません。';
  } else if (c.az === 1) {
    out.disabledFields.nat = 'AZが1つのときは、NAT Gateway も1つです。';
  }
  if (c.db === 'none') {
    out.disabledFields.dbClass = 'データベースを使う場合に選べます。';
    out.disabledFields.dbStorageGb = 'データベースを使う場合に選べます。';
  }
  if (c.hours === 'always') {
    out.disabledFields.hoursPerDay = '「学習時間」を選ぶと入力できます。';
    out.disabledFields.days = '「学習時間」を選ぶと入力できます。';
  }
  return out;
}

const clamp = (v: number, [lo, hi]: readonly [number, number]) =>
  Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : lo;

/** Coerce a config into a valid one (out-of-range numbers, impossible combinations). */
export function normalize(input: Config): Config {
  const c: Config = { ...input };
  c.az = clamp(c.az, LIMITS.az);
  c.perAz = clamp(c.perAz, LIMITS.perAz);
  c.volumeGb = clamp(c.volumeGb, LIMITS.volumeGb);
  c.dbStorageGb = clamp(c.dbStorageGb, LIMITS.dbStorageGb);
  c.hoursPerDay = clamp(c.hoursPerDay, LIMITS.hoursPerDay);
  c.days = clamp(c.days, LIMITS.days);
  if (!(INSTANCE_TYPES as readonly string[]).includes(c.instance)) c.instance = 't3.micro';
  if (!(DB_CLASSES as readonly string[]).includes(c.dbClass)) c.dbClass = 'db.t4g.micro';
  if (c.az === 1) {
    if (c.lb === 'alb') c.lb = 'none';
    if (c.db === 'multi') c.db = 'single';
  }
  return c;
}

// ------------------------------------------------------------------ cost

const r2 = (v: number) => Math.round(v * 1e10) / 1e10; // strip float noise only

export function compute(input: Config, p: Pricing): Result {
  const c = normalize(input);
  const R = p.rates;
  const H = c.hours === 'always' ? HOURS_PER_MONTH : c.hoursPerDay * c.days;
  const share = H / HOURS_PER_MONTH; // fraction of the month the resources exist
  const n = c.az * c.perAz;
  const z = c.az;
  const alb = c.lb === 'alb';
  const priv = c.placement === 'private';
  const natCount = priv ? (c.nat === 'per-az' ? z : 1) : 0;
  const traffic = TRAFFIC[c.traffic];
  const gb = traffic.gb * share;

  const ec2Rate = R.ec2Hour[c.instance];
  const lines = {} as Record<LineKey, Line>;
  lines.ec2 = {
    usd: r2(n * ec2Rate * H),
    applies: true,
    detail: `${ec2Rate} USD/時 × ${n}台 × ${H}時間`,
  };
  lines.ebs = {
    usd: r2(n * c.volumeGb * R.ebsGp3GbMonth * share),
    applies: true,
    detail: `${R.ebsGp3GbMonth} USD/GiB・月 × ${c.volumeGb} GiB × ${n}台${share === 1 ? '' : ` × ${H}/${HOURS_PER_MONTH}か月`}`,
  };
  lines.alb = alb
    ? {
        usd: r2((R.albHour + traffic.lcu * R.albLcuHour) * H),
        applies: true,
        detail:
          `本体 ${R.albHour} USD/時 × ${H}時間` +
          (traffic.lcu ? ` ＋ LCU ${R.albLcuHour} USD/時 × ${traffic.lcu} LCU × ${H}時間` : '（LCU は 0 として計算）'),
      }
    : { usd: 0, applies: false, detail: 'ロードバランサーなし' };
  const ipCount = (priv ? 0 : n) + (alb ? z : 0) + natCount;
  const ipParts = [
    !priv ? `Webサーバー ${n}` : '',
    alb ? `ALB ${z}` : '',
    natCount ? `NAT Gateway ${natCount}` : '',
  ].filter(Boolean);
  lines.ipv4 = {
    usd: r2(ipCount * R.publicIpv4Hour * H),
    applies: ipCount > 0,
    detail: `${R.publicIpv4Hour} USD/時 × ${ipCount}個（${ipParts.join('、') || 'なし'}）× ${H}時間`,
  };
  lines.nat = natCount
    ? {
        usd: r2(natCount * R.natHour * H + gb * R.natGb),
        applies: true,
        detail: `${R.natHour} USD/時 × ${natCount}個 × ${H}時間 ＋ 処理データ ${R.natGb} USD/GB × ${round1(gb)} GB`,
      }
    : { usd: 0, applies: false, detail: 'NAT Gateway なし' };
  if (c.db === 'none') {
    lines.rds = { usd: 0, applies: false, detail: 'データベースなし' };
  } else {
    const kind = c.db === 'multi' ? 'multi' : 'single';
    const hr = R.rdsHour[c.dbClass][kind];
    const st = R.rdsGp3GbMonth[kind];
    lines.rds = {
      usd: r2(hr * H + c.dbStorageGb * st * share),
      applies: true,
      detail:
        `${c.dbClass}（${kind === 'multi' ? 'マルチAZ' : 'シングルAZ'}）${hr} USD/時 × ${H}時間 ＋ ` +
        `ストレージ ${st} USD/GiB・月 × ${c.dbStorageGb} GiB${share === 1 ? '' : ` × ${H}/${HOURS_PER_MONTH}か月`}`,
    };
  }
  const billable = Math.max(0, gb - R.dataOutFreeGb);
  lines.transfer = {
    usd: r2(billable * R.dataOutGb),
    applies: traffic.gb > 0,
    detail: `インターネットへの送信 ${round1(gb)} GB − 無料分 ${R.dataOutFreeGb} GB → ${round1(billable)} GB × ${R.dataOutGb} USD/GB`,
  };

  const totalUsd = r2(LINE_KEYS.reduce((s, k) => s + lines[k].usd, 0));
  return {
    config: c,
    hours: H,
    lines,
    totalUsd,
    perHourUsd: r2(totalUsd / H),
    ...availability(c),
    notes: notes(c),
  };
}

const round1 = (v: number) => Math.round(v * 10) / 10;

// ------------------------------------------------------------------ availability (rule-based, no numbers)

export const LEVEL_LABEL: Record<Level, string> = {
  ok: '続きます',
  partial: '一部または一時的に止まります',
  down: '止まります',
};

export const RDS_FAILOVER_SOURCE =
  'https://docs.aws.amazon.com/ja_jp/AmazonRDS/latest/UserGuide/Concepts.MultiAZ.Failover.html';

function availability(c: Config): Pick<Result, 'web' | 'zone' | 'dbFail' | 'spof'> {
  const n = c.az * c.perAz;
  const alb = c.lb === 'alb';
  const healText = c.heal === 'on' ? 'Auto Scaling が代わりのサーバーを自動で起動します。' : '減った台数は手作業で戻す必要があります。';

  let web: Scenario;
  if (n >= 2 && alb) {
    web = { level: 'ok', text: `ALB が残りのサーバーに振り分けるので、表示は続きます。${healText}` };
  } else if (n >= 2) {
    web = {
      level: 'partial',
      text: '振り分ける仕組みがないため、止まったサーバーに接続していた利用者には表示されなくなります。',
    };
  } else if (c.heal === 'on') {
    web = { level: 'partial', text: 'サーバーが1台のため、Auto Scaling が代わりを起動するまで止まります。' };
  } else {
    web = { level: 'down', text: 'サーバーが1台のため、手作業で復旧するまで止まります。' };
  }

  let zone: Scenario;
  if (c.az === 1) {
    zone = { level: 'down', text: 'すべてが1つのAZにあるため、そのAZが止まると全体が止まります。' };
  } else {
    const parts: string[] = [];
    let level: Level = 'ok';
    if (alb) parts.push('Webの表示は残りのAZで続きます（処理能力は減ります）。');
    else {
      parts.push('ロードバランサーがないため、止まったAZのサーバーに接続していた利用者には表示されなくなります。');
      level = 'partial';
    }
    if (c.placement === 'private' && c.nat === 'shared') {
      parts.push('NAT Gateway のあるAZが止まると、他のAZのサーバーも、ソフトウェア更新などの外向きの通信ができなくなります。');
      level = 'partial';
    }
    if (c.db === 'single') {
      parts.push('DBのあるAZが止まると、そのAZが戻るまでDBを使えません。');
      level = 'partial';
    } else if (c.db === 'multi') {
      parts.push('DBは別のAZのスタンバイへ自動で切り替わります（切り替え中は短時間つながりません）。');
      level = 'partial';
    }
    zone = { level, text: parts.join('') };
  }

  let dbFail: Scenario | null = null;
  if (c.db === 'multi') {
    dbFail = {
      level: 'partial',
      text: 'スタンバイへ自動で切り替わります。切り替えには通常60〜120秒かかり、その間はDBにつながりません。',
    };
  } else if (c.db === 'single') {
    dbFail = { level: 'down', text: 'スタンバイがないため、復旧するまでDBを使えません。' };
  }

  const spof: string[] = [];
  if (c.az === 1) spof.push('AZが1つ');
  if (n === 1) spof.push('Webサーバーが1台');
  if (n >= 2 && !alb) spof.push('振り分けの仕組みがない');
  if (c.placement === 'private' && c.nat === 'shared' && c.az > 1) spof.push('NAT Gateway が1つ');
  if (c.db === 'single') spof.push('DBがシングルAZ');
  return { web, zone, dbFail, spof };
}

// ------------------------------------------------------------------ notes

export const NOTE_TEXT: Record<NoteKey, string> = {
  'ebs-stop': 'EC2 を停止しても、EBS（ディスク）の料金はかかり続けます。',
  'alb-delete': 'ALB は停止できません。削除するまで、本体とパブリックIPv4の料金がかかります。',
  'nat-idle': 'NAT Gateway は、通信がなくても置いてあるだけで時間課金されます。',
  'rds-stop': 'RDS は一時停止しても7日後に自動で起動し、課金が再開します。停止中もストレージの料金はかかります。',
  'study-delete':
    '学習時間の計算では、作業のたびにリソースを作成し、終わったら削除するものとしています。停止したまま残すと、EBS と DB のストレージの料金は月の全時間分かかります。',
  'no-lb-extra': 'リクエストを振り分ける仕組みがないため、2台目以降は使われません（費用は計上しています）。',
  'transfer-free': 'インターネットへの送信は毎月100 GBまで無料です（アカウント全体での合計）。この無料分を引いて計算しています。',
};

function notes(c: Config): NoteKey[] {
  const out: NoteKey[] = [];
  const n = c.az * c.perAz;
  if (c.lb === 'none' && n >= 2) out.push('no-lb-extra');
  out.push('ebs-stop');
  if (c.lb === 'alb') out.push('alb-delete');
  if (c.placement === 'private') out.push('nat-idle');
  if (c.db !== 'none') out.push('rds-stop');
  if (c.hours === 'study') out.push('study-delete');
  if (c.traffic !== 'learn') out.push('transfer-free');
  return out;
}
