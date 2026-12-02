// Chapter configurations. A "template" is a structure the reader can switch to;
// an "embed preset" is what an article starts from (template + emphasized controls).

import type { Config } from './model.ts';

export type TemplateId = 'ch04' | 'ch05' | 'ch06' | 'prod';

/** Structure only. Usage (traffic, hours) is kept when a template is applied. */
type Structure = Omit<Config, 'traffic' | 'hours' | 'hoursPerDay' | 'days'>;

const CH05: Structure = {
  az: 2,
  perAz: 1,
  instance: 't3.micro',
  volumeGb: 8,
  lb: 'alb',
  heal: 'on',
  placement: 'public',
  nat: 'per-az',
  db: 'none',
  dbClass: 'db.t4g.micro',
  dbStorageGb: 20,
};

export const TEMPLATES: Record<TemplateId, { label: string; structure: Structure }> = {
  ch04: { label: '第4章（EC2 1台）', structure: { ...CH05, az: 1, lb: 'none', heal: 'off' } },
  ch05: { label: '第5章（ALB＋2AZ）', structure: CH05 },
  ch06: { label: '第6章（＋RDS）', structure: { ...CH05, db: 'single' } },
  prod: {
    label: '本番寄り（プライベート＋NAT＋マルチAZ）',
    structure: { ...CH05, placement: 'private', nat: 'per-az', db: 'multi' },
  },
};

export const TEMPLATE_IDS = Object.keys(TEMPLATES) as TemplateId[];

const ALWAYS = { traffic: 'learn', hours: 'always', hoursPerDay: 2, days: 1 } as const;

export function fromTemplate(id: TemplateId, usage: Pick<Config, 'traffic' | 'hours' | 'hoursPerDay' | 'days'> = ALWAYS): Config {
  return { ...TEMPLATES[id].structure, ...usage };
}

/** Which template the config matches exactly (structure only), if any. */
export function matchTemplate(c: Config): TemplateId | '' {
  for (const id of TEMPLATE_IDS) {
    const s = TEMPLATES[id].structure;
    if ((Object.keys(s) as (keyof Structure)[]).every((k) => s[k] === c[k])) return id;
  }
  return '';
}

export type PresetId = 'ch05' | 'ch06' | 'ch03-nat' | 'run';

export interface Preset {
  /** Name of the starting configuration, used as "◯◯との差額" */
  baseLabel: string;
  config: Config;
  /** Controls moved to the top of the control area for this article */
  emphasis: (keyof Config)[];
}

export const PRESETS: Record<PresetId, Preset> = {
  ch05: { baseLabel: '第5章の構成', config: fromTemplate('ch05'), emphasis: ['az', 'perAz', 'lb', 'heal'] },
  ch06: { baseLabel: '第6章の構成', config: fromTemplate('ch06'), emphasis: ['db', 'dbClass', 'dbStorageGb'] },
  'ch03-nat': { baseLabel: '第5章の構成', config: fromTemplate('ch05'), emphasis: ['placement', 'nat'] },
  // Verification run: chapter 6 structure for about two hours (§4.6)
  run: {
    baseLabel: '検証の実走（約2時間）',
    config: fromTemplate('ch06', { traffic: 'learn', hours: 'study', hoursPerDay: 2, days: 1 }),
    emphasis: ['hours', 'hoursPerDay', 'days'],
  },
};

export const PRESET_IDS = Object.keys(PRESETS) as PresetId[];
export const DEFAULT_PRESET: PresetId = 'ch05';
