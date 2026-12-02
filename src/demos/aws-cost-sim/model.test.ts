// Golden tests for aws-cost-sim. Run: npm test  (node --test, Node 24 strips TS types)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compute, constraints, normalize, type Config, type Pricing } from './model.ts';
import { fromTemplate, matchTemplate, PRESETS } from './presets.ts';
import { queryToState, stateToQuery } from './state.ts';

const pricing: Pricing = JSON.parse(readFileSync(new URL('./pricing.ap-northeast-1.json', import.meta.url), 'utf8'));
const r2 = (v: number) => Math.round(v * 100) / 100;

// DEMO_DESIGN.md §4.5 (2026-12-01 rates, 730 h, learning traffic). Expected values in USD.
const GOLDEN: { name: string; config: Config; lines: Partial<Record<string, number>>; total: number; perHour: number }[] = [
  { name: '第4章', config: fromTemplate('ch04'), lines: { ec2: 9.93, ebs: 0.77, alb: 0, ipv4: 3.65, nat: 0, rds: 0 }, total: 14.35, perHour: 0.0197 },
  { name: '第5章', config: fromTemplate('ch05'), lines: { ec2: 19.86, ebs: 1.54, alb: 17.74, ipv4: 14.6, nat: 0, rds: 0 }, total: 53.73, perHour: 0.0736 },
  { name: '第6章', config: fromTemplate('ch06'), lines: { ec2: 19.86, ebs: 1.54, alb: 17.74, ipv4: 14.6, nat: 0, rds: 21.01 }, total: 74.74, perHour: 0.1024 },
  { name: '第6章をマルチAZに', config: { ...fromTemplate('ch06'), db: 'multi' }, lines: { rds: 42.02 }, total: 95.75, perHour: 0.1312 },
  { name: '本番寄り', config: fromTemplate('prod'), lines: { ec2: 19.86, ebs: 1.54, alb: 17.74, ipv4: 14.6, nat: 90.52, rds: 42.02 }, total: 186.27, perHour: 0.2552 },
];

for (const g of GOLDEN) {
  test(`golden §4.5: ${g.name}`, () => {
    const r = compute(g.config, pricing);
    for (const [k, v] of Object.entries(g.lines)) assert.equal(r2(r.lines[k as keyof typeof r.lines].usd), v, k);
    assert.equal(r2(r.totalUsd), g.total);
    assert.equal(Math.round(r.perHourUsd * 1e4) / 1e4, g.perHour);
  });
}

test('NAT per AZ alone exceeds EC2 + ALB + RDS (multi-AZ) — the finding quoted in §4.5', () => {
  const r = compute(fromTemplate('prod'), pricing);
  assert.equal(r2(r.lines.ec2.usd + r.lines.alb.usd + r.lines.rds.usd), 79.62);
  assert.ok(r.lines.nat.usd > 79.62);
});

// §4.6: verification run. Actual cost (Cost Explorer, 2026-11-28): ELB 0.049, EC2 0.049, IPv4 0.016 USD.
test('verification run (study mode, ~2 h): ELB / EC2 / IPv4 within the same order of magnitude as the bill', () => {
  const r = compute(PRESETS.run.config, pricing);
  const actual = { alb: 0.049, ec2: 0.049, ipv4: 0.016 };
  const est = { alb: r.lines.alb.usd, ec2: r.lines.ec2.usd + r.lines.ebs.usd, ipv4: r.lines.ipv4.usd };
  for (const k of Object.keys(actual) as (keyof typeof actual)[]) {
    const ratio = est[k] / actual[k];
    assert.ok(ratio > 0.1 && ratio < 10, `${k}: estimate ${est[k]} vs actual ${actual[k]} (x${ratio.toFixed(2)})`);
  }
  assert.equal(r.hours, 2);
});

test('rule: one AZ disables ALB and multi-AZ DB, and normalize coerces them', () => {
  const c: Config = { ...fromTemplate('prod'), az: 1 };
  const k = constraints(c);
  assert.deepEqual(k.disabledOptions.lb?.values, ['alb']);
  assert.deepEqual(k.disabledOptions.db?.values, ['multi']);
  const n = normalize(c);
  assert.equal(n.lb, 'none');
  assert.equal(n.db, 'single');
});

test('rule: public placement disables NAT count and charges no NAT', () => {
  const c = fromTemplate('ch05');
  assert.ok(constraints(c).disabledFields.nat);
  const r = compute({ ...c, nat: 'per-az' }, pricing);
  assert.equal(r.lines.nat.usd, 0);
  assert.equal(r.lines.nat.applies, false);
});

test('rule: no DB disables class and storage', () => {
  const k = constraints(fromTemplate('ch05'));
  assert.ok(k.disabledFields.dbClass && k.disabledFields.dbStorageGb);
});

test('rule: no load balancer with 2+ servers warns but still charges them', () => {
  const c: Config = { ...fromTemplate('ch05'), lb: 'none' };
  const r = compute(c, pricing);
  assert.ok(r.notes.includes('no-lb-extra'));
  assert.equal(r2(r.lines.ec2.usd), 19.86);
  assert.ok(r.spof.includes('振り分けの仕組みがない'));
});

test('shared NAT: one NAT, AZ failure note, listed as single point of failure', () => {
  const r = compute({ ...fromTemplate('prod'), nat: 'shared' }, pricing);
  assert.equal(r2(r.lines.nat.usd), r2(0.062 * 730));
  assert.equal(r2(r.lines.ipv4.usd), r2(3 * 0.005 * 730)); // ALB x2 + NAT x1
  assert.match(r.zone.text, /NAT Gateway のあるAZ/);
  assert.ok(r.spof.includes('NAT Gateway が1つ'));
});

test('traffic: small = 1 LCU, 50 GB (under the 100 GB free tier); medium = 5 LCU, 500 GB', () => {
  const small = compute({ ...fromTemplate('ch05'), traffic: 'small' }, pricing);
  assert.equal(r2(small.lines.alb.usd), r2((0.0243 + 0.008) * 730));
  assert.equal(small.lines.transfer.usd, 0);
  const mid = compute({ ...fromTemplate('prod'), traffic: 'medium' }, pricing);
  assert.equal(r2(mid.lines.transfer.usd), r2(400 * 0.114));
  assert.equal(r2(mid.lines.nat.usd), r2(2 * 0.062 * 730 + 500 * 0.062));
});

test('availability: chapter 5 survives one server and one AZ; chapter 4 does not', () => {
  const ch05 = compute(fromTemplate('ch05'), pricing);
  assert.equal(ch05.web.level, 'ok');
  assert.equal(ch05.zone.level, 'ok');
  assert.deepEqual(ch05.spof, []);
  const ch04 = compute(fromTemplate('ch04'), pricing);
  assert.equal(ch04.web.level, 'down');
  assert.equal(ch04.zone.level, 'down');
  assert.deepEqual(ch04.spof, ['AZが1つ', 'Webサーバーが1台']);
  assert.equal(compute(fromTemplate('ch06'), pricing).dbFail?.level, 'down');
  assert.equal(compute(fromTemplate('prod'), pricing).dbFail?.level, 'partial');
});

test('templates are recognized; study mode hours = hours/day x days', () => {
  assert.equal(matchTemplate(fromTemplate('prod')), 'prod');
  assert.equal(matchTemplate({ ...fromTemplate('ch05'), perAz: 2 }), '');
  const r = compute({ ...fromTemplate('ch05'), hours: 'study', hoursPerDay: 3, days: 10 }, pricing);
  assert.equal(r.hours, 30);
  assert.equal(r2(r.lines.alb.usd), r2(0.0243 * 30));
});

test('URL: round trip restores the same state', () => {
  const state = { preset: 'ch06' as const, config: { ...fromTemplate('prod'), perAz: 3, instance: 't4g.small', traffic: 'medium' as const } };
  const q = stateToQuery(state);
  const back = queryToState(new URLSearchParams(q));
  assert.equal(back.invalid, false);
  assert.deepEqual(back.state, state);
});

test('URL: bad values, unknown keys and impossible combinations fall back and are flagged', () => {
  const bad = queryToState(new URLSearchParams('v=1&p=ch05&az=9&it=x9.huge'));
  assert.equal(bad.invalid, true);
  assert.equal(bad.state.config.az, 2);
  assert.equal(bad.state.config.instance, 't3.micro');
  assert.equal(queryToState(new URLSearchParams('v=1&zzz=1')).invalid, true);
  assert.equal(queryToState(new URLSearchParams('v=2&az=1')).state.config.az, 2);
  const combo = queryToState(new URLSearchParams('v=1&az=1&lb=alb'));
  assert.equal(combo.invalid, true);
  assert.equal(combo.state.config.lb, 'none');
  assert.equal(queryToState(new URLSearchParams('utm_source=x')).invalid, false);
  assert.equal(queryToState(new URLSearchParams('')).invalid, false);
});
