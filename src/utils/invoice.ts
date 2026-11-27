import type { Invoice, InvoiceItem, InvoiceStatus, NcfSequence } from '../types';
import { daysBetween, round2, todayISO } from './format';

export const DEFAULT_ITBIS = 0.18;

export function computeTotals(items: InvoiceItem[], rate = DEFAULT_ITBIS) {
  let subtotal = 0;
  let taxableBase = 0;
  for (const it of items) {
    const line = round2((Number(it.quantity) || 0) * (Number(it.unitPrice) || 0));
    subtotal += line;
    if (it.taxable) taxableBase += line;
  }
  subtotal = round2(subtotal);
  const itbis = round2(taxableBase * rate);
  return { subtotal, itbis, total: round2(subtotal + itbis) };
}

/** Estado calculado en vivo (una factura pendiente pasa a "Vencida" sola al pasar su fecha). */
export function invoiceStatus(inv: Invoice, today = todayISO()): InvoiceStatus {
  if (inv.status === 'Anulada') return 'Anulada';
  if (inv.balance <= 0.009) return 'Pagada';
  if (inv.dueDate < today) return 'Vencida';
  if (inv.amountPaid > 0) return 'Parcial';
  return 'Pendiente';
}

export function storedStatus(balance: number, amountPaid: number, dueDate: string, today = todayISO()): InvoiceStatus {
  if (balance <= 0.009) return 'Pagada';
  if (dueDate < today) return 'Vencida';
  if (amountPaid > 0) return 'Parcial';
  return 'Pendiente';
}

export function daysOverdue(inv: Invoice, today = todayISO()): number {
  return Math.max(0, daysBetween(inv.dueDate, today));
}

export function isOpen(inv: Invoice): boolean {
  return inv.status !== 'Anulada' && inv.balance > 0.009;
}

/** Abiertas que vencen entre hoy y `days` días */
export function isDueSoon(inv: Invoice, days = 7, today = todayISO()): boolean {
  if (!isOpen(inv)) return false;
  const d = daysBetween(today, inv.dueDate);
  return d >= 0 && d <= days;
}

export function formatNcf(prefix: string, n: number): string {
  return `${prefix}${String(n).padStart(8, '0')}`;
}

export interface SequenceStatus {
  remaining: number;
  used: number;
  total: number;
  daysToExpire: number;
  nextNcf: string | null;
  level: 'ok' | 'warn' | 'due';
  messages: string[];
}

export function sequenceStatus(seq: NcfSequence, today = todayISO()): SequenceStatus {
  const total = seq.endNumber - seq.startNumber + 1;
  const used = Math.max(0, seq.currentNumber - seq.startNumber + 1);
  const remaining = Math.max(0, seq.endNumber - seq.currentNumber);
  const daysToExpire = daysBetween(today, seq.expirationDate);
  const messages: string[] = [];
  let level: SequenceStatus['level'] = 'ok';
  const lowThreshold = Math.max(10, Math.round(total * 0.1));
  if (remaining === 0) {
    level = 'due';
    messages.push('Secuencia agotada');
  } else if (remaining <= lowThreshold) {
    level = 'warn';
    messages.push(`Quedan solo ${remaining} comprobantes`);
  }
  if (daysToExpire < 0) {
    level = 'due';
    messages.push('Secuencia vencida');
  } else if (daysToExpire <= 30) {
    if (level !== 'due') level = 'warn';
    messages.push(`Vence en ${daysToExpire} días`);
  }
  const nextNcf = remaining > 0 && daysToExpire >= 0 ? formatNcf(seq.prefix, seq.currentNumber + 1) : null;
  return { remaining, used, total, daysToExpire, nextNcf, level, messages };
}

/** Primera secuencia activa y utilizable del tipo dado */
export function pickSequence(seqs: NcfSequence[], type: string, today = todayISO()): NcfSequence | null {
  return (
    seqs
      .filter((s) => s.active && s.type === type)
      .filter((s) => sequenceStatus(s, today).nextNcf)
      .sort((a, b) => a.expirationDate.localeCompare(b.expirationDate))[0] ?? null
  );
}
