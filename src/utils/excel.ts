import type { Client, InventoryItem, Invoice } from '../types';
import { daysOverdue, invoiceStatus } from './invoice';
import { round2, safeFileName, todayISO } from './format';

/** Carga diferida de SheetJS (reduce el peso de la carga inicial). */
async function xlsx() {
  return import('xlsx');
}

type Row = Record<string, string | number | null>;

async function download(sheets: { name: string; rows: Row[]; widths?: number[] }[], filename: string) {
  const XLSX = await xlsx();
  const wb = XLSX.utils.book_new();
  for (const s of sheets) {
    const ws = XLSX.utils.json_to_sheet(s.rows.length ? s.rows : [{ Información: 'Sin datos para el período' }]);
    if (s.widths) ws['!cols'] = s.widths.map((w) => ({ wch: w }));
    XLSX.utils.book_append_sheet(wb, ws, s.name.slice(0, 31));
  }
  XLSX.writeFile(wb, filename);
}

const yyyymmdd = (iso: string) => iso.slice(0, 10).replace(/-/g, '');
const idType = (rnc: string) => {
  const n = (rnc || '').replace(/\D/g, '').length;
  return n === 9 ? '1' : n === 11 ? '2' : '3';
};

/**
 * Reporte 607 (Ventas de Bienes y Servicios) – estructura de columnas de la
 * herramienta de envío de la DGII. Las facturas anuladas se excluyen (van en el 608).
 */
export async function export607(invoices: Invoice[], period: string, company: { rnc: string } | null) {
  const list = invoices.filter((i) => i.issueDate.startsWith(period) && i.status !== 'Anulada').sort((a, b) => a.ncf.localeCompare(b.ncf));
  const rows: Row[] = list.map((i) => {
    const paidBy = (m: string) => round2(i.payments.filter((p) => p.method === m).reduce((s, p) => s + p.amount, 0));
    const efectivo = paidBy('Efectivo');
    const banco = round2(paidBy('Transferencia') + paidBy('Cheque'));
    const tarjeta = paidBy('Tarjeta');
    const credito = round2(i.total - efectivo - banco - tarjeta);
    return {
      'RNC/Cédula o Pasaporte': (i.clientRnc || '').replace(/\D/g, ''),
      'Tipo Identificación': idType(i.clientRnc),
      'Número Comprobante Fiscal': i.ncf,
      'Número Comprobante Fiscal Modificado': '',
      'Tipo de Ingreso': '01',
      'Fecha Comprobante': yyyymmdd(i.issueDate),
      'Fecha de Retención': '',
      'Monto Facturado': i.subtotal,
      'ITBIS Facturado': i.itbis,
      'ITBIS Retenido por Terceros': 0,
      'ITBIS Percibido': 0,
      'Retención Renta por Terceros': 0,
      'ISR Percibido': 0,
      'Impuesto Selectivo al Consumo': 0,
      'Otros Impuestos/Tasas': 0,
      'Monto Propina Legal': 0,
      Efectivo: efectivo,
      'Cheque/ Transferencia/ Depósito': banco,
      'Tarjeta Débito/Crédito': tarjeta,
      'Venta a Crédito': Math.max(0, credito),
      'Bonos o Certificados de Regalo': 0,
      Permuta: 0,
      'Otras Formas de Ventas': 0,
    };
  });
  const voided = invoices.filter((i) => i.issueDate.startsWith(period) && i.status === 'Anulada');
  const summary: Row[] = [
    { Concepto: 'RNC Emisor', Valor: (company?.rnc || '').replace(/\D/g, '') },
    { Concepto: 'Período', Valor: period.replace('-', '') },
    { Concepto: 'Cantidad de registros', Valor: rows.length },
    { Concepto: 'Total Monto Facturado', Valor: round2(list.reduce((s, i) => s + i.subtotal, 0)) },
    { Concepto: 'Total ITBIS Facturado', Valor: round2(list.reduce((s, i) => s + i.itbis, 0)) },
    { Concepto: 'Total General', Valor: round2(list.reduce((s, i) => s + i.total, 0)) },
    { Concepto: 'Comprobantes anulados (reportar en 608)', Valor: voided.map((v) => v.ncf).join(', ') || 'Ninguno' },
  ];
  await download(
    [
      { name: '607', rows, widths: [18, 8, 16, 16, 8, 12, 12, 14, 14, 10, 10, 10, 10, 10, 10, 10, 12, 14, 12, 14, 10, 10, 10] },
      { name: 'Resumen', rows: summary, widths: [40, 30] },
    ],
    `607_${(company?.rnc || 'RNC').replace(/\D/g, '')}_${period.replace('-', '')}.xlsx`,
  );
}

export async function exportInvoices(invoices: Invoice[], filename = `facturas_${todayISO()}.xlsx`) {
  const rows: Row[] = invoices.map((i) => ({
    NCF: i.ncf,
    Tipo: i.ncfType,
    Cliente: i.clientName,
    'RNC/Cédula': i.clientRnc,
    Emisión: i.issueDate,
    Vencimiento: i.dueDate,
    Subtotal: i.subtotal,
    ITBIS: i.itbis,
    Total: i.total,
    Pagado: i.amountPaid,
    Saldo: i.balance,
    Estado: invoiceStatus(i),
    'Días de atraso': daysOverdue(i),
  }));
  await download([{ name: 'Facturas', rows, widths: [14, 6, 36, 16, 12, 12, 12, 12, 12, 12, 12, 10, 8] }], filename);
}

export async function exportReceivables(invoices: Invoice[], clients: Client[]) {
  const open = invoices.filter((i) => i.status !== 'Anulada' && i.balance > 0.009);
  const byClient: Row[] = clients
    .map((c) => {
      const mine = open.filter((i) => i.clientId === c.id);
      const overdue = mine.filter((i) => invoiceStatus(i) === 'Vencida');
      const bucket = (min: number, max: number) => round2(mine.filter((i) => daysOverdue(i) >= min && daysOverdue(i) <= max && invoiceStatus(i) === 'Vencida').reduce((s, i) => s + i.balance, 0));
      return {
        Cliente: c.name,
        'RNC/Cédula': c.rncOrCedula,
        Teléfono: c.phone,
        'Facturas abiertas': mine.length,
        'Facturas vencidas': overdue.length,
        'Corriente (no vencido)': round2(mine.filter((i) => invoiceStatus(i) !== 'Vencida').reduce((s, i) => s + i.balance, 0)),
        '1-30 días': bucket(1, 30),
        '31-60 días': bucket(31, 60),
        '61-90 días': bucket(61, 90),
        '+90 días': bucket(91, 100000),
        'Saldo total': round2(mine.reduce((s, i) => s + i.balance, 0)),
      };
    })
    .filter((r) => (r['Facturas abiertas'] as number) > 0);
  const detail: Row[] = open.map((i) => ({
    Cliente: i.clientName,
    NCF: i.ncf,
    Emisión: i.issueDate,
    Vencimiento: i.dueDate,
    Total: i.total,
    Pagado: i.amountPaid,
    Saldo: i.balance,
    Estado: invoiceStatus(i),
    'Días de atraso': daysOverdue(i),
  }));
  await download(
    [
      { name: 'Antigüedad por cliente', rows: byClient, widths: [36, 16, 16, 10, 10, 14, 12, 12, 12, 12, 14] },
      { name: 'Detalle facturas', rows: detail, widths: [36, 14, 12, 12, 12, 12, 12, 10, 8] },
    ],
    `cuentas_por_cobrar_${todayISO()}.xlsx`,
  );
}

export async function exportAccountStatement(client: Client, invoices: Invoice[]) {
  const mine = invoices.filter((i) => i.clientId === client.id).sort((a, b) => a.issueDate.localeCompare(b.issueDate));
  const rows: Row[] = [];
  let running = 0;
  for (const i of mine) {
    if (i.status === 'Anulada') {
      rows.push({ Fecha: i.issueDate, Documento: i.ncf, Concepto: 'Factura ANULADA', Débito: 0, Crédito: 0, Balance: round2(running), Vence: i.dueDate, Estado: 'Anulada' });
      continue;
    }
    running += i.total;
    rows.push({ Fecha: i.issueDate, Documento: i.ncf, Concepto: 'Factura', Débito: i.total, Crédito: 0, Balance: round2(running), Vence: i.dueDate, Estado: invoiceStatus(i) });
    for (const p of i.payments) {
      running -= p.amount;
      rows.push({ Fecha: p.date, Documento: i.ncf, Concepto: `Pago ${p.method} ${p.reference}`.trim(), Débito: 0, Crédito: p.amount, Balance: round2(running), Vence: '', Estado: '' });
    }
  }
  const header: Row[] = [
    { Campo: 'Cliente', Valor: client.name },
    { Campo: 'RNC/Cédula', Valor: client.rncOrCedula },
    { Campo: 'Días de crédito', Valor: client.creditDays },
    { Campo: 'Fecha de corte', Valor: todayISO() },
    { Campo: 'Saldo pendiente', Valor: round2(running) },
  ];
  await download(
    [
      { name: 'Estado de cuenta', rows, widths: [12, 14, 34, 14, 14, 14, 12, 10] },
      { name: 'Cliente', rows: header, widths: [20, 40] },
    ],
    `estado_cuenta_${safeFileName(client.name)}_${todayISO()}.xlsx`,
  );
}

export async function exportInventory(items: InventoryItem[]) {
  const rows: Row[] = items.map((i) => ({
    SKU: i.sku,
    Nombre: i.name,
    Categoría: i.category,
    'Marcas compatibles': i.compatibleBrands.join(', '),
    Unidad: i.unit,
    Stock: i.stock,
    'Stock mínimo': i.minStock,
    'Reponer': i.stock <= i.minStock ? 'SÍ' : '',
    Costo: i.cost,
    Precio: i.price,
    'Valor al costo': round2(i.stock * i.cost),
    Ubicación: i.location,
  }));
  await download([{ name: 'Inventario', rows, widths: [14, 40, 18, 24, 8, 8, 10, 8, 10, 10, 12, 16] }], `inventario_${todayISO()}.xlsx`);
}
