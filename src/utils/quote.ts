import type { InvoiceItem, Quote, QuoteItem, WorkOrder } from '../types';
import { computeTotals } from './invoice';
import { round2, todayISO } from './format';

export type QuoteState = 'Pendiente' | 'Aprobada' | 'Abonada' | 'Pagada' | 'Facturada' | 'Rechazada' | 'Vencida';

/** Estado visible: combina la decisión del cliente, los pagos y la fecha de validez. */
export function quoteState(q: Quote, today = todayISO()): QuoteState {
  if (q.status === 'Facturada' || q.status === 'Rechazada') return q.status;
  if (q.amountPaid > 0) return q.balance <= 0.009 ? 'Pagada' : 'Abonada';
  if (q.status === 'Pendiente' && q.validUntil < today) return 'Vencida';
  return q.status;
}

const lineTotal = (i: InvoiceItem) => round2((Number(i.quantity) || 0) * (Number(i.unitPrice) || 0));

/**
 * Renglones tal como irán a la factura. El descuento va como renglón negativo (separando
 * gravado y exento) para que cotización y factura den exactamente el mismo total.
 */
export function quoteInvoiceItems(items: QuoteItem[], discountPct: number): InvoiceItem[] {
  const out: InvoiceItem[] = items.map(({ code, ...it }) => ({ ...it, description: code ? `${code} - ${it.description}` : it.description }));
  if (!discountPct) return out;
  for (const taxable of [true, false]) {
    const base = round2(items.filter((i) => i.taxable === taxable).reduce((s, i) => s + lineTotal(i), 0));
    const amount = round2((base * discountPct) / 100);
    if (amount > 0) out.push({ description: `Descuento ${discountPct}%`, quantity: 1, unitPrice: -amount, taxable, inventoryId: null, workOrderId: null });
  }
  return out;
}

export function quoteTotals(items: QuoteItem[], discountPct: number, rate: number) {
  const subtotal = round2(items.reduce((s, i) => s + lineTotal(i), 0));
  const net = computeTotals(quoteInvoiceItems(items, discountPct), rate);
  return { subtotal, discount: round2(subtotal - net.subtotal), itbis: net.itbis, total: net.total };
}

/** Recorta sin partir palabras. */
function shorten(s: string, max: number): string {
  const t = s.replace(/\s+/g, ' ').trim();
  return t.length <= max ? t : `${t.slice(0, max).replace(/\s\S*$/, '')}…`;
}

export function itemsFromWorkOrder(w: WorkOrder): InvoiceItem[] {
  return [
    ...w.partsUsed.map((p) => ({ description: `${p.name} (${p.sku})`, quantity: p.quantity, unitPrice: p.unitPrice, taxable: true, inventoryId: p.inventoryId, workOrderId: w.id })),
    ...(w.laborCost > 0
      ? [{ description: `Mano de obra ${w.orderNumber}: ${shorten(w.workDescription, 200)}`, quantity: 1, unitPrice: w.laborCost, taxable: true, inventoryId: null, workOrderId: w.id }]
      : []),
  ];
}
