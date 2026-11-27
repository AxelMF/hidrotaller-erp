import type { Client, Equipment, InventoryItem, Invoice } from '../types';
import { invoiceStatus, isDueSoon, isOpen } from './invoice';
import { levelRank, ruleStatus, type RuleStatus } from './maintenance';
import { round2, todayISO } from './format';

export interface ClientAccount {
  billed: number;
  paid: number;
  balance: number;
  openCount: number;
  overdueCount: number;
  overdueAmount: number;
}

export function clientAccount(clientId: string, invoices: Invoice[]): ClientAccount {
  const today = todayISO();
  const mine = invoices.filter((i) => i.clientId === clientId && i.status !== 'Anulada');
  const open = mine.filter(isOpen);
  const overdue = open.filter((i) => invoiceStatus(i, today) === 'Vencida');
  return {
    billed: round2(mine.reduce((s, i) => s + i.total, 0)),
    paid: round2(mine.reduce((s, i) => s + i.amountPaid, 0)),
    balance: round2(open.reduce((s, i) => s + i.balance, 0)),
    openCount: open.length,
    overdueCount: overdue.length,
    overdueAmount: round2(overdue.reduce((s, i) => s + i.balance, 0)),
  };
}

export interface MaintenanceAlert {
  equipment: Equipment;
  client: Client | undefined;
  status: RuleStatus;
}

export function maintenanceAlerts(equipment: Equipment[], clientById: Map<string, Client>, includeOk = false): MaintenanceAlert[] {
  const out: MaintenanceAlert[] = [];
  for (const eq of equipment) {
    for (const r of eq.maintenanceRules ?? []) {
      const st = ruleStatus(r, eq);
      if (includeOk || st.level === 'warn' || st.level === 'due') out.push({ equipment: eq, client: clientById.get(eq.clientId), status: st });
    }
  }
  return out.sort((a, b) => levelRank(b.status.level) - levelRank(a.status.level) || (a.status.remaining ?? 0) - (b.status.remaining ?? 0));
}

export function lowStock(items: InventoryItem[]): InventoryItem[] {
  return items.filter((i) => i.stock <= i.minStock).sort((a, b) => a.stock - a.minStock - (b.stock - b.minStock));
}

export function receivablesSummary(invoices: Invoice[]) {
  const today = todayISO();
  const open = invoices.filter(isOpen);
  const overdue = open.filter((i) => invoiceStatus(i, today) === 'Vencida');
  const dueToday = open.filter((i) => i.dueDate === today);
  const dueSoon = open.filter((i) => isDueSoon(i, 7, today));
  return {
    total: round2(open.reduce((s, i) => s + i.balance, 0)),
    openCount: open.length,
    overdue,
    overdueAmount: round2(overdue.reduce((s, i) => s + i.balance, 0)),
    dueToday,
    dueSoon,
  };
}
