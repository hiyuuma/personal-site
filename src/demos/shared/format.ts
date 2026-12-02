// Money and unit formatting (Intl.NumberFormat, ja-JP).

const usd2 = new Intl.NumberFormat('ja-JP', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const usdSmall = new Intl.NumberFormat('ja-JP', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
const int = new Intl.NumberFormat('ja-JP', { maximumFractionDigits: 0 });
const rate = new Intl.NumberFormat('ja-JP', { maximumFractionDigits: 6 });

/** 53.73 / 0.0736 — two decimals, up to four below 1 USD so small study-mode amounts stay visible. */
export function formatUsd(v: number): string {
  return (Math.abs(v) < 1 && v !== 0 ? usdSmall : usd2).format(v);
}

/** Signed difference: "+132.54" / "−0.50" / "0.00". */
export function formatUsdDiff(v: number): string {
  const r = Math.round(v * 100) / 100;
  if (r === 0) return '0.00';
  return (r > 0 ? '+' : '−') + formatUsd(Math.abs(r));
}

/** Yen estimate, rounded to 10 yen from 100 yen up (the rate itself is an estimate). */
export function formatJpy(usd: number, jpyPerUsd: number): string {
  const yen = usd * jpyPerUsd;
  const rounded = yen >= 100 ? Math.round(yen / 10) * 10 : Math.round(yen);
  return int.format(rounded);
}

export function formatInt(v: number): string {
  return int.format(v);
}

/** Unit price as published (0.0136, 0.0243 ...), no trailing zeros. */
export function formatRate(v: number): string {
  return rate.format(v);
}

/** "2026-12-01" -> "2026年12月1日" without timezone surprises. */
export function formatIsoDate(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return `${y}年${m}月${d}日`;
}
