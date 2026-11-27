import type { AlertLevel, Equipment, MaintenanceRule, Metric } from '../types';
import { num, uid } from './format';

export interface RuleStatus {
  rule: MaintenanceRule;
  level: AlertLevel;
  current: number;
  nextAt: number | null;
  remaining: number | null;
  label: string;
}

const UNIT: Record<Metric, string> = { hours: 'h', km: 'km' };

export function metricUnit(m: Metric): string {
  return UNIT[m];
}

export function ruleStatus(rule: MaintenanceRule, eq: Pick<Equipment, 'currentHours' | 'currentKm'>): RuleStatus {
  const current = rule.metric === 'hours' ? Number(eq.currentHours) || 0 : Number(eq.currentKm) || 0;
  const u = UNIT[rule.metric];

  if (rule.kind === 'once' && rule.done) {
    return { rule, level: 'done', current, nextAt: null, remaining: null, label: `Realizado${rule.lastDoneDate ? ' ' + rule.lastDoneDate : ''}` };
  }

  const nextAt = rule.kind === 'once' ? rule.value : (Number(rule.lastDoneAt) || 0) + rule.value;
  const remaining = nextAt - current;
  let level: AlertLevel = 'ok';
  if (remaining <= 0) level = 'due';
  else if (remaining <= rule.warnBefore) level = 'warn';

  const label =
    remaining <= 0
      ? `Vencido por ${num(Math.abs(remaining))} ${u}`
      : `Faltan ${num(remaining)} ${u} (a las ${num(nextAt)} ${u})`;
  return { rule, level, current, nextAt, remaining, label };
}

const RANK: Record<AlertLevel, number> = { due: 3, warn: 2, ok: 1, done: 0 };

export function worstLevel(levels: AlertLevel[]): AlertLevel {
  // 'done' (regla única ya realizada) cuenta como "al día"
  return levels.reduce<AlertLevel>((w, l) => (RANK[l] > RANK[w] ? l : w), 'ok');
}

export function equipmentStatus(eq: Equipment): { level: AlertLevel; rules: RuleStatus[]; hours: AlertLevel; km: AlertLevel } {
  const rules = (eq.maintenanceRules ?? []).map((r) => ruleStatus(r, eq));
  return {
    rules,
    level: worstLevel(rules.map((r) => r.level)),
    hours: worstLevel(rules.filter((r) => r.rule.metric === 'hours').map((r) => r.level)),
    km: worstLevel(rules.filter((r) => r.rule.metric === 'km').map((r) => r.level)),
  };
}

export function levelRank(l: AlertLevel): number {
  return RANK[l];
}

export const LEVEL_LABEL: Record<AlertLevel, string> = {
  ok: 'Al día',
  warn: 'Próximo',
  due: 'Vencido',
  done: 'Realizado',
};

export function defaultRules(kind: 'hydraulic' | 'forklift' = 'hydraulic', engineKm = 5000): MaintenanceRule[] {
  if (kind === 'forklift') {
    return [
      { id: uid('r'), name: '1er chequeo sistema hidráulico', metric: 'hours', kind: 'once', value: 250, warnBefore: 50, lastDoneAt: null, lastDoneDate: null, done: false },
      { id: uid('r'), name: 'Cambio de filtros de retorno', metric: 'hours', kind: 'interval', value: 500, warnBefore: 50, lastDoneAt: 0, lastDoneDate: null, done: false },
      { id: uid('r'), name: 'Mantenimiento de motor (horas)', metric: 'hours', kind: 'interval', value: 250, warnBefore: 25, lastDoneAt: 0, lastDoneDate: null, done: false },
    ];
  }
  return [
    { id: uid('r'), name: '1er chequeo sistema hidráulico', metric: 'hours', kind: 'once', value: 250, warnBefore: 50, lastDoneAt: null, lastDoneDate: null, done: false },
    { id: uid('r'), name: 'Cambio de filtros de retorno', metric: 'hours', kind: 'interval', value: 500, warnBefore: 50, lastDoneAt: 0, lastDoneDate: null, done: false },
    { id: uid('r'), name: 'Mantenimiento básico de motor', metric: 'km', kind: 'interval', value: engineKm, warnBefore: 500, lastDoneAt: 0, lastDoneDate: null, done: false },
  ];
}
