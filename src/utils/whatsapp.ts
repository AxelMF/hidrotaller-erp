import type { Client, CompanySettings, Equipment, Invoice, Quote } from '../types';
import { BRAND } from '../config/brand';
import { daysOverdue, invoiceStatus, isOpen } from './invoice';
import { fmtDate, money, num, round2 } from './format';

/** Normaliza teléfono dominicano a formato internacional para wa.me (1 + 10 dígitos). */
export function normalizePhone(phone: string): string {
  const digits = (phone || '').replace(/\D/g, '');
  if (digits.length === 10) return `1${digits}`;
  return digits;
}

export function waLink(phone: string, message: string): string {
  const p = normalizePhone(phone);
  return `https://wa.me/${p}?text=${encodeURIComponent(message)}`;
}

export function mailLink(email: string, subject: string, body: string): string {
  return `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export function buildReminderMessage(client: Client, invoices: Invoice[], company: CompanySettings | null): string {
  const open = invoices.filter((i) => i.clientId === client.id && isOpen(i)).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const total = round2(open.reduce((s, i) => s + i.balance, 0));
  const overdue = open.filter((i) => invoiceStatus(i) === 'Vencida');
  const lines = open.map((i) => {
    const st = invoiceStatus(i);
    const tag = st === 'Vencida' ? `VENCIDA hace ${daysOverdue(i)} días` : `vence ${fmtDate(i.dueDate)}`;
    return `• NCF ${i.ncf} — ${fmtDate(i.issueDate)} — Saldo ${money(i.balance)} (${tag})`;
  });
  const who = client.contactName ? client.contactName : client.name;
  return [
    `Saludos ${who}, le escribimos de ${company?.name || 'nuestro taller'}.`,
    '',
    open.length
      ? `Le compartimos el estado de cuenta de ${client.name}. Tiene ${open.length} factura(s) pendiente(s)${overdue.length ? `, de las cuales ${overdue.length} está(n) vencida(s)` : ''}:`
      : `Le informamos que ${client.name} no tiene facturas pendientes. ¡Gracias por su puntualidad!`,
    ...lines,
    '',
    open.length ? `*Total pendiente: ${money(total)}*` : '',
    open.length ? 'Agradeceremos coordinar el pago o enviarnos el comprobante de transferencia. Quedamos atentos.' : '',
    '',
    company?.phone ? `Tel.: ${company.phone}` : '',
  ]
    .filter((l, idx, arr) => !(l === '' && arr[idx - 1] === ''))
    .join('\n')
    .trim();
}

export function buildQuoteMessage(client: Client, q: Quote, company: CompanySettings | null): string {
  return [
    `Saludos ${client.contactName || client.name}, le escribimos de ${company?.name || BRAND.name}.`,
    '',
    `Le compartimos la cotización *N.º ${q.quoteNumber}* por *${money(q.total)}* (ITBIS incluido), válida hasta el ${fmtDate(q.validUntil)}:`,
    ...q.items.map((i) => `• ${i.description}`),
    '',
    'Quedamos atentos a su aprobación.',
  ].join('\n');
}

export function buildReadingRequestMessage(client: Client, eq: Equipment, company: CompanySettings | null): string {
  return [
    `Saludos ${client.contactName || client.name}, le escribimos de ${company?.name || 'nuestro taller'}.`,
    '',
    `Para mantener al día el plan de mantenimiento preventivo del equipo *${eq.brand} ${eq.model}* (${eq.plateOrSerial}${eq.ficha ? ', ficha ' + eq.ficha : ''}), ¿nos podría enviar por favor:`,
    `• Kilometraje actual (último registrado: ${num(eq.currentKm)} km)`,
    `• Horas del horómetro hidráulico / PTO (último registrado: ${num(eq.currentHours)} h)`,
    '',
    'Una foto del tablero y del horómetro nos sirve. ¡Gracias!',
  ].join('\n');
}
