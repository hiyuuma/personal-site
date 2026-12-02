// Browser side of aws-cost-sim. Recalculates with the same pure model used at build time.
import pricing from './pricing.ap-northeast-1.json';
import { compute, constraints, LEVEL_LABEL, LINE_KEYS, type Config, type Pricing, type Scenario } from './model.ts';
import { FIELD_ORDER, FIELDS, hoursLabel } from './fields.ts';
import { PRESETS, TEMPLATES, matchTemplate, type PresetId, type TemplateId } from './presets.ts';
import { queryToState, stateToQuery } from './state.ts';
import { formatJpy, formatUsd, formatUsdDiff } from '../shared/format.ts';

const P = pricing as Pricing;
const DEMO_PATH = '/demos/aws-cost-sim/';

export function initAwsCostSim(): void {
  document.querySelectorAll<HTMLElement>('[data-demo="aws-cost-sim"]').forEach(init);
}

function init(root: HTMLElement): void {
  if (root.dataset.ready) return;
  root.dataset.ready = '1';
  const mode = root.dataset.mode === 'page' ? 'page' : 'embed';
  const preset = (root.dataset.preset ?? 'ch05') as PresetId;
  const form = root.querySelector<HTMLFormElement>('form')!;
  const $ = <T extends Element = HTMLElement>(sel: string) => root.querySelector<T>(sel);

  let current = { preset, config: { ...PRESETS[preset].config } };
  if (mode === 'page' && location.search) {
    const { state, invalid } = queryToState(new URLSearchParams(location.search), preset);
    current = state;
    $('[data-query-error]')!.hidden = !invalid;
  }
  const baseTotal = () => compute(PRESETS[current.preset].config, P).totalUsd;

  // ---- form <-> config (read elements directly: disabled controls are absent from FormData)
  const radios = (name: string) => [...form.querySelectorAll<HTMLInputElement>(`input[type=radio][name="${name}"]`)];
  const single = (name: string) => form.querySelector<HTMLInputElement | HTMLSelectElement>(`[name="${name}"]:not([type=radio])`);

  function readForm(): Config {
    const c = { ...current.config } as Record<string, string | number>;
    for (const name of FIELD_ORDER) {
      const def = FIELDS[name];
      let raw: string | undefined;
      if (def.kind === 'radio') raw = radios(name).find((r) => r.checked)?.value;
      else raw = single(name)?.value;
      if (raw === undefined || raw === '') continue;
      c[name] = def.kind === 'number' || name === 'az' || name === 'perAz' ? Number(raw) : raw;
    }
    return c as unknown as Config;
  }

  function writeForm(c: Config, numbers: boolean): void {
    for (const name of FIELD_ORDER) {
      const def = FIELDS[name];
      const v = String(c[name]);
      if (def.kind === 'radio') radios(name).forEach((r) => (r.checked = r.value === v));
      else if (def.kind === 'select' || numbers) {
        const el = single(name);
        if (el && el.value !== v) el.value = v;
      }
    }
  }

  // ---- render
  let lastLive = '';
  function render(): void {
    const r = compute(current.config, P);
    const c = r.config;
    current.config = c;
    writeForm(c, false);

    const k = constraints(c);
    for (const name of FIELD_ORDER) {
      const fieldReason = k.disabledFields[name];
      const opt = k.disabledOptions[name];
      const box = $(`[data-field="${name}"]`);
      if (FIELDS[name].kind === 'radio') {
        (box as HTMLFieldSetElement).disabled = Boolean(fieldReason);
        radios(name).forEach((rd) => (rd.disabled = Boolean(opt?.values.includes(rd.value))));
      } else {
        single(name)!.disabled = Boolean(fieldReason);
      }
      const reasonEl = $(`[data-reason-for="${name}"]`)!;
      const reason = fieldReason ?? opt?.reason ?? '';
      reasonEl.textContent = reason;
      reasonEl.hidden = !reason;
    }
    const tpl = $<HTMLSelectElement>('[data-template]')!;
    tpl.value = matchTemplate(c);

    const text = (sel: string, v: string, scope: ParentNode = root) => {
      const el = scope.querySelector<HTMLElement>(sel);
      if (el && el.textContent !== v) el.textContent = v;
    };
    const diff = r.totalUsd - baseTotal();
    text('[data-slot="hoursLabel"]', hoursLabel(c, r.hours));
    text('[data-slot="total"]', formatUsd(r.totalUsd));
    text('[data-slot="jpy"]', formatJpy(r.totalUsd, P.exchangeRate.jpyPerUsd));
    text('[data-slot="diff"]', formatUsdDiff(diff));
    text('[data-slot="perHour"]', formatUsd(r.perHourUsd));

    for (const key of LINE_KEYS) {
      const li = $(`[data-line="${key}"]`)!;
      li.hidden = !r.lines[key].applies;
      text('[data-slot="usd"]', formatUsd(r.lines[key].usd), li);
      text('[data-slot="detail"]', r.lines[key].detail, li);
    }

    const scenario = (id: string, s: Scenario | null) => {
      const box = $(`[data-scenario="${id}"]`)!;
      box.hidden = !s;
      if (!s) return;
      text('[data-slot="level"]', LEVEL_LABEL[s.level], box);
      text('[data-slot="text"]', s.text, box);
      box.dataset.level = s.level;
    };
    scenario('web', r.web);
    scenario('zone', r.zone);
    scenario('dbFail', r.dbFail);
    $('[data-db-source]')!.hidden = c.db !== 'multi';
    text('[data-slot="spof"]', r.spof.length ? r.spof.join('、') : 'ありません（リージョン全体の障害は対象外です）');
    root.querySelectorAll<HTMLElement>('[data-note]').forEach((li) => (li.hidden = !r.notes.includes(li.dataset.note as never)));

    // Screen readers: one polite line with the total and the difference only.
    const base = PRESETS[current.preset].baseLabel;
    root.querySelectorAll<HTMLElement>('[data-slot="baseLabel"]').forEach((el) => (el.textContent = base));
    text('[data-action="reset"]', `${base}に戻す`);
    const live = `合計 ${formatUsd(r.totalUsd)} USD、${base}との差 ${formatUsdDiff(diff)} USD`;
    if (live !== lastLive) {
      if (lastLive) text('[data-slot="live"]', live);
      lastLive = live;
    }

    // URL: the standalone page keeps it in the address bar; an article never touches its own URL.
    const query = stateToQuery(current);
    if (mode === 'page') history.replaceState(history.state, '', `${location.pathname}?${query}${location.hash}`);
    else $<HTMLAnchorElement>('[data-standalone-link]')!.href = `${DEMO_PATH}?${query}`;
  }

  // ---- events
  form.addEventListener('submit', (e) => e.preventDefault());
  form.addEventListener('input', (e) => {
    const t = e.target as HTMLInputElement;
    if (t.name === 'template') return;
    if (t.type === 'number' && (t.value === '' || !t.checkValidity())) return; // wait until the value is usable
    current.config = readForm();
    render();
  });
  form.addEventListener('change', (e) => {
    const t = e.target as HTMLInputElement | HTMLSelectElement;
    if (t.name === 'template' && t.value) {
      current.config = { ...current.config, ...TEMPLATES[t.value as TemplateId].structure };
      writeForm(current.config, true);
      render();
    } else if (t instanceof HTMLInputElement && t.type === 'number') {
      current.config = readForm();
      render();
      writeForm(current.config, true); // show the clamped value after editing
    }
  });

  $('[data-action="reset"]')!.addEventListener('click', () => {
    current = { preset: current.preset, config: { ...PRESETS[current.preset].config } };
    writeForm(current.config, true);
    $('[data-query-error]')!.hidden = true;
    render();
  });

  const copyBtn = $<HTMLButtonElement>('[data-action="copy"]')!;
  const copyStatus = $('[data-copy-status]')!;
  let timer = 0;
  copyBtn.addEventListener('click', async () => {
    const url = new URL(`${DEMO_PATH}?${stateToQuery(current)}`, location.origin).href;
    let msg: string;
    try {
      await navigator.clipboard.writeText(url);
      msg = 'コピーしました';
    } catch {
      msg = 'コピーできませんでした';
    }
    copyBtn.textContent = msg;
    copyStatus.textContent = copyStatus.textContent === msg ? `${msg} ` : msg;
    clearTimeout(timer);
    timer = window.setTimeout(() => {
      copyBtn.textContent = 'この構成のURLをコピー';
      copyStatus.textContent = '';
    }, 2000);
  });

  // ---- enable
  writeForm(current.config, true);
  render();
  $<HTMLFieldSetElement>('[data-controls]')!.disabled = false;
  root.querySelectorAll<HTMLButtonElement>('.demo-actions button').forEach((b) => (b.disabled = false));
  $('[data-nojs]')!.hidden = true;
}
