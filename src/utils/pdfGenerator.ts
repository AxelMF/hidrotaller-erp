import type { jsPDF as JsPDFType } from 'jspdf';
import type { Client, CompanySettings, Equipment, Invoice, Quote, WorkOrder } from '../types';
import { BRAND } from '../config/brand';
import { NCF_LABELS } from '../types';
import { fmtDate, money, num, safeFileName } from './format';
import { imageSize, urlToDataUrl } from './image';
import { invoiceStatus } from './invoice';
import { ruleStatus } from './maintenance';

const NAVY: [number, number, number] = [15, 23, 42];
const AMBER: [number, number, number] = [245, 158, 11];
const STEEL: [number, number, number] = [100, 116, 139];
const LIGHT: [number, number, number] = [241, 245, 249];

type AutoTable = (doc: JsPDFType, opts: Record<string, unknown>) => void;

async function libs(): Promise<{ jsPDF: typeof JsPDFType; autoTable: AutoTable }> {
  const [{ jsPDF }, at] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  return { jsPDF, autoTable: at.default as unknown as AutoTable };
}

function lastY(doc: JsPDFType): number {
  return (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 40;
}

function imgFormat(dataUrl: string): string {
  const m = /^data:image\/(\w+)/.exec(dataUrl);
  const f = (m?.[1] ?? 'jpeg').toUpperCase();
  return f === 'JPG' ? 'JPEG' : f;
}

async function header(doc: JsPDFType, company: CompanySettings | null, title: string, subtitle: string) {
  const W = doc.internal.pageSize.getWidth();
  doc.setFillColor(...NAVY);
  doc.rect(0, 0, W, 34, 'F');
  doc.setFillColor(...AMBER);
  doc.rect(0, 34, W, 1.6, 'F');

  let x = 12;
  const logo = company?.logoDataUrl || (await urlToDataUrl(company?.logoUrl || BRAND.logo));
  if (logo) {
    try {
      const { w, h } = await imageSize(logo);
      const maxH = 22;
      const maxW = 34;
      const scale = Math.min(maxW / w, maxH / h);
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(10, 6, w * scale + 4, h * scale + 4, 2, 2, 'F');
      doc.addImage(logo, imgFormat(logo), 12, 8, w * scale, h * scale);
      x = 12 + w * scale + 8;
    } catch {
      /* logo inválido: se omite */
    }
  }
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(company?.name || BRAND.name, x, 13, { maxWidth: W - x - 70 });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  const info = [company?.rnc ? `RNC: ${company.rnc}` : '', company?.address || '', [company?.phone, company?.email].filter(Boolean).join(' · ')].filter(Boolean);
  doc.text(info, x, 19, { maxWidth: W - x - 70 });

  doc.setTextColor(...AMBER);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(title, W - 12, 14, { align: 'right' });
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(9);
  doc.text(subtitle, W - 12, 21, { align: 'right' });
}

function footer(doc: JsPDFType, company: CompanySettings | null) {
  const pages = doc.getNumberOfPages();
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    doc.setDrawColor(...AMBER);
    doc.setLineWidth(0.5);
    doc.line(12, H - 14, W - 12, H - 14);
    doc.setFontSize(7.5);
    doc.setTextColor(...STEEL);
    doc.setFont('helvetica', 'normal');
    doc.text(company?.reportFooter || '', 12, H - 9, { maxWidth: W - 60 });
    doc.text(`Página ${p} de ${pages}`, W - 12, H - 9, { align: 'right' });
  }
}

function sectionTitle(doc: JsPDFType, y: number, text: string): number {
  const W = doc.internal.pageSize.getWidth();
  if (y > doc.internal.pageSize.getHeight() - 40) {
    doc.addPage();
    y = 20;
  }
  doc.setFillColor(...LIGHT);
  doc.rect(12, y, W - 24, 7, 'F');
  doc.setFillColor(...AMBER);
  doc.rect(12, y, 1.5, 7, 'F');
  doc.setTextColor(...NAVY);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(text.toUpperCase(), 16, y + 4.9);
  return y + 10;
}

function paragraph(doc: JsPDFType, y: number, text: string): number {
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(30, 41, 59);
  const lines = doc.splitTextToSize(text || '—', W - 28) as string[];
  for (const line of lines) {
    if (y > H - 22) {
      doc.addPage();
      y = 20;
    }
    doc.text(line, 14, y);
    y += 4.6;
  }
  return y + 2;
}

function infoGrid(doc: JsPDFType, autoTable: AutoTable, y: number, left: [string, string][], right: [string, string][]) {
  const rows = Array.from({ length: Math.max(left.length, right.length) }, (_, i) => [left[i]?.[0] ?? '', left[i]?.[1] ?? '', right[i]?.[0] ?? '', right[i]?.[1] ?? '']);
  autoTable(doc, {
    startY: y,
    body: rows,
    theme: 'plain',
    margin: { left: 12, right: 12 },
    styles: { fontSize: 8.8, cellPadding: { top: 1.2, bottom: 1.2, left: 2, right: 2 }, textColor: [30, 41, 59] },
    columnStyles: { 0: { fontStyle: 'bold', textColor: STEEL, cellWidth: 30 }, 2: { fontStyle: 'bold', textColor: STEEL, cellWidth: 30 } },
  });
  return lastY(doc) + 4;
}

const URGENCY_COLOR: Record<string, [number, number, number]> = { Baja: [16, 185, 129], Media: [245, 158, 11], Crítica: [220, 38, 38] };

// ─────────────────────────── Informe técnico ───────────────────────────
export async function generateWorkOrderPdf(wo: WorkOrder, client: Client | undefined, eq: Equipment | undefined, company: CompanySettings | null, opts: { includePrices?: boolean } = {}) {
  const { jsPDF, autoTable } = await libs();
  const doc = new jsPDF({ unit: 'mm', format: 'letter' });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  await header(doc, company, 'INFORME TÉCNICO', `${wo.orderNumber} · ${fmtDate(wo.date)}`);

  let y = 42;
  y = sectionTitle(doc, y, 'Cliente y equipo');
  y = infoGrid(
    doc,
    autoTable,
    y,
    [
      ['Cliente', client?.name ?? '—'],
      ['RNC/Cédula', client?.rncOrCedula ?? '—'],
      ['Contacto', client?.contactName || client?.phone || '—'],
      ['Dirección', client?.address ?? '—'],
    ],
    [
      ['Equipo', eq ? `${eq.type} ${eq.brand} ${eq.model}` : '—'],
      ['Año / Placa', eq ? `${eq.year} · ${eq.plateOrSerial}${eq.ficha ? ' · Ficha ' + eq.ficha : ''}` : '—'],
      ['Km al servicio', wo.recordedKm != null ? `${num(wo.recordedKm)} km` : '—'],
      ['Horas al servicio', wo.recordedHours != null ? `${num(wo.recordedHours)} h` : '—'],
    ],
  );
  y = infoGrid(doc, autoTable, y - 3, [['Técnico', wo.technician || '—']], [['Estado', wo.status]]);

  y = sectionTitle(doc, y, 'Trabajos realizados');
  y = paragraph(doc, y, wo.workDescription);

  // Hallazgos con nivel de urgencia
  y = sectionTitle(doc, y, 'Hallazgos encontrados');
  const color = URGENCY_COLOR[wo.urgencyLevel] ?? STEEL;
  doc.setFillColor(...color);
  doc.roundedRect(14, y - 3.5, 38, 6, 1.5, 1.5, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text(`URGENCIA: ${wo.urgencyLevel.toUpperCase()}`, 33, y + 0.6, { align: 'center' });
  y = paragraph(doc, y + 7, wo.findings);

  y = sectionTitle(doc, y, 'Recomendaciones');
  y = paragraph(doc, y, wo.recommendations);

  if (wo.observations) {
    y = sectionTitle(doc, y, 'Observaciones');
    y = paragraph(doc, y, wo.observations);
  }

  if (eq && wo.performedRuleIds.length) {
    y = sectionTitle(doc, y, 'Mantenimiento preventivo realizado');
    const names = eq.maintenanceRules.filter((r) => wo.performedRuleIds.includes(r.id)).map((r) => `• ${r.name}`);
    y = paragraph(doc, y, names.join('\n'));
  }

  // Repuestos
  y = sectionTitle(doc, y, 'Repuestos e insumos utilizados');
  const includePrices = opts.includePrices ?? false;
  const head = includePrices ? [['Código', 'Descripción', 'Cant.', 'Precio', 'Importe']] : [['Código', 'Descripción', 'Cant.']];
  const body = wo.partsUsed.length
    ? wo.partsUsed.map((p) => (includePrices ? [p.sku, p.name, num(p.quantity), money(p.unitPrice), money(p.quantity * p.unitPrice)] : [p.sku, p.name, num(p.quantity)]))
    : [[{ content: 'No se utilizaron repuestos', colSpan: includePrices ? 5 : 3, styles: { halign: 'center', textColor: STEEL } }]];
  autoTable(doc, {
    startY: y,
    head,
    body,
    margin: { left: 12, right: 12 },
    headStyles: { fillColor: NAVY, textColor: 255, fontSize: 8.5 },
    styles: { fontSize: 8.5 },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: includePrices ? { 2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right' } } : { 2: { halign: 'right' } },
  });
  y = lastY(doc) + 6;

  // Estado del plan preventivo
  if (eq && eq.maintenanceRules.length) {
    y = sectionTitle(doc, y, 'Estado del plan de mantenimiento');
    autoTable(doc, {
      startY: y,
      head: [['Servicio', 'Medición', 'Estado']],
      body: eq.maintenanceRules.map((r) => {
        const st = ruleStatus(r, eq);
        return [r.name, r.kind === 'once' ? `A las ${num(r.value)} ${r.metric === 'hours' ? 'h' : 'km'}` : `Cada ${num(r.value)} ${r.metric === 'hours' ? 'h' : 'km'}`, st.label];
      }),
      margin: { left: 12, right: 12 },
      headStyles: { fillColor: NAVY, textColor: 255, fontSize: 8.5 },
      styles: { fontSize: 8.5 },
    });
    y = lastY(doc) + 6;
  }

  // Galería de fotos (2 por fila)
  if (wo.photos.length) {
    y = sectionTitle(doc, y, `Evidencia fotográfica (${wo.photos.length})`);
    const colW = (W - 24 - 6) / 2;
    const maxH = 62;
    let col = 0;
    let rowH = 0;
    for (const p of wo.photos) {
      const data = await urlToDataUrl(p.url);
      if (!data) continue;
      const { w, h } = await imageSize(data);
      const scale = Math.min(colW / w, maxH / h);
      const iw = w * scale;
      const ih = h * scale;
      if (y + ih + 10 > H - 18) {
        doc.addPage();
        y = 20;
        col = 0;
        rowH = 0;
      }
      const x = 12 + col * (colW + 6) + (colW - iw) / 2;
      try {
        doc.addImage(data, imgFormat(data), x, y, iw, ih);
      } catch {
        continue;
      }
      doc.setFontSize(7.5);
      doc.setTextColor(...STEEL);
      doc.text(`${p.stage}${p.caption ? ' — ' + p.caption : ''}`, 12 + col * (colW + 6) + colW / 2, y + ih + 4, { align: 'center', maxWidth: colW });
      rowH = Math.max(rowH, ih + 8);
      col++;
      if (col === 2) {
        col = 0;
        y += rowH;
        rowH = 0;
      }
    }
    y += rowH + 4;
  }

  // Firmas
  if (y > H - 45) {
    doc.addPage();
    y = 30;
  }
  y = Math.max(y + 10, H - 42);
  doc.setDrawColor(...STEEL);
  doc.setLineWidth(0.3);
  doc.line(20, y, 90, y);
  doc.line(W - 90, y, W - 20, y);
  doc.setFontSize(8.5);
  doc.setTextColor(...NAVY);
  doc.text('Técnico responsable', 55, y + 5, { align: 'center' });
  doc.text('Recibido conforme (cliente)', W - 55, y + 5, { align: 'center' });

  footer(doc, company);
  doc.save(`Informe_${wo.orderNumber}_${safeFileName(client?.name ?? '', 30)}.pdf`);
}

// ─────────────────────────── Factura ───────────────────────────
export async function generateInvoicePdf(inv: Invoice, client: Client | undefined, company: CompanySettings | null) {
  const { jsPDF, autoTable } = await libs();
  const doc = new jsPDF({ unit: 'mm', format: 'letter' });
  const W = doc.internal.pageSize.getWidth();
  const status = invoiceStatus(inv);
  await header(doc, company, inv.ncfType === 'B02' ? 'FACTURA DE CONSUMO' : 'FACTURA DE CRÉDITO FISCAL', `NCF: ${inv.ncf}`);

  let y = 42;
  autoTable(doc, {
    startY: y,
    body: [
      [{ content: 'FACTURAR A', styles: { fontStyle: 'bold', textColor: STEEL } }, { content: 'DATOS DEL COMPROBANTE', styles: { fontStyle: 'bold', textColor: STEEL } }],
      [
        `${inv.clientName}\nRNC/Cédula: ${inv.clientRnc || '—'}\n${client?.address ?? ''}\n${client?.phone ?? ''} ${client?.email ? '· ' + client.email : ''}`,
        `Tipo: ${NCF_LABELS[inv.ncfType]}\nNCF: ${inv.ncf}\nFecha de emisión: ${fmtDate(inv.issueDate)}\nVencimiento: ${fmtDate(inv.dueDate)} (${inv.creditDays === 0 ? 'Contado' : inv.creditDays + ' días'})`,
      ],
    ],
    theme: 'plain',
    margin: { left: 12, right: 12 },
    styles: { fontSize: 9, cellPadding: 2, textColor: [30, 41, 59] },
  });
  y = lastY(doc) + 4;

  autoTable(doc, {
    startY: y,
    head: [['#', 'Descripción', 'Cant.', 'Precio unit.', 'ITBIS', 'Importe']],
    body: inv.items.map((it, i) => [String(i + 1), it.description, num(it.quantity), money(it.unitPrice), it.taxable ? '18%' : 'Exento', money(it.quantity * it.unitPrice)]),
    margin: { left: 12, right: 12 },
    headStyles: { fillColor: NAVY, textColor: 255, fontSize: 8.5 },
    styles: { fontSize: 8.5 },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: { 0: { cellWidth: 8 }, 2: { halign: 'right', cellWidth: 16 }, 3: { halign: 'right', cellWidth: 28 }, 4: { halign: 'center', cellWidth: 16 }, 5: { halign: 'right', cellWidth: 30 } },
  });
  y = lastY(doc) + 4;

  const totals: [string, string][] = [
    ['Subtotal', money(inv.subtotal)],
    ['ITBIS (18%)', money(inv.itbis)],
    ['TOTAL', money(inv.total)],
    ['Pagado', money(inv.amountPaid)],
    ['Saldo pendiente', money(inv.balance)],
  ];
  autoTable(doc, {
    startY: y,
    body: totals,
    theme: 'plain',
    margin: { left: W - 12 - 80, right: 12 },
    tableWidth: 80,
    styles: { fontSize: 9.5, cellPadding: 1.6 },
    columnStyles: { 0: { fontStyle: 'bold', textColor: STEEL }, 1: { halign: 'right', fontStyle: 'bold' } },
    didParseCell: (data: { row: { index: number }; cell: { styles: Record<string, unknown> } }) => {
      if (data.row.index === 2) {
        data.cell.styles.fillColor = NAVY;
        data.cell.styles.textColor = AMBER;
        data.cell.styles.fontSize = 11;
      }
    },
  });
  const afterTotals = lastY(doc);

  // Sello de estado
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  const stColor: Record<string, [number, number, number]> = { Pagada: [16, 185, 129], Vencida: [220, 38, 38], Anulada: [100, 116, 139], Parcial: [245, 158, 11], Pendiente: [14, 116, 144] };
  doc.setTextColor(...(stColor[status] ?? STEEL));
  doc.text(status.toUpperCase(), 14, y + 10);
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...STEEL);
  if (inv.workOrderIds.length) doc.text(`Órdenes de trabajo incluidas: ${inv.workOrderIds.length}`, 14, y + 16);
  if (inv.notes) doc.text(doc.splitTextToSize(`Notas: ${inv.notes}`, W - 120) as string[], 14, y + 22);

  y = afterTotals + 8;
  if (inv.payments.length) {
    y = sectionTitle(doc, y, 'Pagos recibidos');
    autoTable(doc, {
      startY: y,
      head: [['Fecha', 'Método', 'Referencia', 'Monto']],
      body: inv.payments.map((p) => [fmtDate(p.date), p.method, p.reference || '—', money(p.amount)]),
      margin: { left: 12, right: 12 },
      headStyles: { fillColor: NAVY, textColor: 255, fontSize: 8.5 },
      styles: { fontSize: 8.5 },
      columnStyles: { 3: { halign: 'right' } },
    });
  }

  footer(doc, company);
  doc.save(`Factura_${inv.ncf}.pdf`);
}

// ─────────────────────────── Cotización (formato H&M) ───────────────────────────
const Q_BLUE: [number, number, number] = [33, 92, 152];
const Q_TITLE: [number, number, number] = [0, 32, 96];
const Q_LIGHT: [number, number, number] = [218, 233, 248];
const Q_GRAY: [number, number, number] = [231, 231, 231];
const BLACK: [number, number, number] = [0, 0, 0];

const dmy = (iso: string) => iso.slice(0, 10).split('-').reverse().join('/');

export async function buildQuotePdf(q: Quote, company: CompanySettings | null): Promise<JsPDFType> {
  const { jsPDF, autoTable } = await libs();
  const doc = new jsPDF({ unit: 'mm', format: 'letter' });
  const H = doc.internal.pageSize.getHeight();
  // columnas del modelo: margen, descripción, cuadro derecho, borde
  const L = 18;
  const D = 35.5;
  const R = 136;
  const E = 196.5;
  const STEP = 3.9;
  const text = (s: string, x: number, y: number, o: { bold?: boolean; size?: number; color?: [number, number, number]; align?: 'left' | 'right' | 'center'; maxWidth?: number } = {}) => {
    doc.setFont('helvetica', o.bold ? 'bold' : 'normal');
    doc.setFontSize(o.size ?? 8.5);
    doc.setTextColor(...(o.color ?? BLACK));
    const lines = doc.splitTextToSize(s, o.maxWidth ?? 200) as string[];
    doc.text(lines, x, y, { align: o.align ?? 'left' });
    return lines.length;
  };
  const bar = (x: number, y: number, w: number, h: number, c: [number, number, number]) => {
    doc.setFillColor(...c);
    doc.rect(x, y, w, h, 'F');
  };

  const logo = company?.logoDataUrl || (await urlToDataUrl(company?.logoUrl || BRAND.logo));
  if (logo) {
    try {
      const { w, h } = await imageSize(logo);
      const scale = Math.min(32 / w, 26 / h);
      doc.addImage(logo, imgFormat(logo), L, 14, w * scale, h * scale);
    } catch {
      /* logo inválido: se omite */
    }
  }
  text('COTIZACIÓN', 63, 33, { bold: true, size: 26, color: Q_TITLE });

  // Empresa
  let y = 49;
  for (const line of [company?.name || BRAND.name, company?.rnc && `RNC: ${company.rnc}`, company?.address && `Dirección: ${company.address}`, company?.phone && `Teléfono: ${company.phone}`, company?.email]) {
    if (line) y += STEP * text(line, D, y, { maxWidth: 90 });
  }
  y += STEP;
  text('NCF: N/A', D, y, { bold: true });
  text(`Fecha de vencimiento: ${dmy(q.validUntil)}`, D, y + STEP);
  const leftEnd = y + STEP;

  // Número, fecha y cliente
  bar(R, 45.8, 18, STEP * 2, Q_BLUE);
  text('Cotización N°', R + 0.6, 48.7, { color: [255, 255, 255], size: 7.8 });
  text('Fecha', R + 0.6, 48.7 + STEP, { color: [255, 255, 255], size: 7.8 });
  text(q.quoteNumber, 175, 48.7, { align: 'right' });
  text(dmy(q.issueDate), 175, 48.7 + STEP, { align: 'right' });
  bar(R, 57.6, E - R, STEP, Q_BLUE);
  text('DATOS DEL CLIENTE', R + 0.6, 60.4, { bold: true, color: [255, 255, 255], size: 8 });
  let ry = 64.6;
  ry += STEP * text(q.clientName, R + 0.6, ry, { bold: true, maxWidth: E - R - 1 });
  if (q.clientRnc) ry += STEP * text(q.clientRnc, R + 0.6, ry);
  if (q.clientAddress) ry += STEP * text(q.clientAddress, R + 0.6, ry, { maxWidth: E - R - 1 });

  // Renglones
  autoTable(doc, {
    startY: Math.max(leftEnd, ry) + 5,
    head: [['CÓDIGO', 'DESCRIPCIÓN', 'CANT.', 'PRECIO', 'IMPORTE']],
    body: q.items.map((i) => [i.code, i.description, num(i.quantity), money(i.unitPrice), money(i.quantity * i.unitPrice)]),
    theme: 'plain',
    margin: { left: L, right: 215.9 - E, top: 18, bottom: 18 },
    rowPageBreak: 'avoid',
    styles: { fontSize: 8.5, textColor: BLACK, cellPadding: { top: 0.7, bottom: 0.7, left: 0.6, right: 1.4 } },
    headStyles: { fillColor: Q_BLUE, textColor: 255, fontStyle: 'bold' },
    columnStyles: { 0: { cellWidth: 17.5 }, 2: { cellWidth: 17, halign: 'right' }, 3: { cellWidth: 24, halign: 'right' }, 4: { cellWidth: 25, halign: 'right' } },
    didParseCell: (d: { section: string; column: { index: number }; cell: { styles: Record<string, unknown> } }) => {
      if (d.section === 'head' && d.column.index >= 2) d.cell.styles.halign = 'right';
    },
  });

  // Totales, ficha y nota (posición fija del modelo; si no cabe, otra página)
  const banks = (company?.bankAccounts ?? '').split('\n').map((s) => s.trim()).filter(Boolean);
  const pct = `${Math.round(q.itbisRate * 10000) / 100}%`;
  const rows: [string, string, string, boolean][] = [
    ['SUB TOTAL', '', money(q.subtotal), false],
    ['DESC', `${q.discountPct}%`, money(q.discount), false],
    ['SUB TOTAL', '', money(q.subtotal - q.discount), true],
    ['ITBIS', pct, money(q.itbis), true],
  ];
  const noteLines = doc.splitTextToSize(q.notes, R - D - 3) as string[];
  const boxH = Math.max(STEP * 6, STEP * 3 + noteLines.length * 3.6 + 2);
  const needed = boxH + (q.amountPaid > 0 ? STEP * 2 : 0) + 6 + banks.length * STEP;
  let ty = Math.max(162, lastY(doc) + 6);
  if (ty + needed > H - 10) {
    if (lastY(doc) + 6 + needed <= H - 10) ty = H - 10 - needed;
    else {
      doc.addPage();
      ty = 20;
    }
  }
  bar(L, ty, E - L, boxH, Q_GRAY);
  bar(R, ty, 39, boxH, Q_LIGHT);
  rows.forEach(([label, mid, value, bold], i) => {
    const by = ty + 2.9 + i * STEP;
    text(label, R + 0.6, by, { size: 8 });
    if (mid) text(mid, 174, by, { size: 8, align: 'right' });
    text(value, E - 1.4, by, { size: 8, bold, align: 'right' });
  });
  bar(R, ty + boxH - STEP, E - R, STEP, Q_BLUE);
  text('TOTAL', R + 0.6, ty + boxH - 1.1, { bold: true, size: 8, color: [255, 255, 255] });
  text(money(q.total), E - 1.4, ty + boxH - 1.1, { bold: true, size: 8, color: [255, 255, 255], align: 'right' });
  text('Ficha:', D - 6, ty + 2.9 + STEP, { bold: true, align: 'right' });
  text(q.ficha, D, ty + 2.9 + STEP, { maxWidth: R - D - 3 });
  text('Nota:', D - 6, ty + 2.9 + STEP * 2, { bold: true, align: 'right' });
  if (q.notes) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text(noteLines, D, ty + 2.9 + STEP * 2);
  }

  let by = ty + boxH + 3;
  if (q.amountPaid > 0) {
    for (const [label, value] of [['PAGADO', q.amountPaid], ['PENDIENTE', q.balance]] as [string, number][]) {
      text(label, R + 0.6, by, { size: 8 });
      text(money(value), E - 1.4, by, { size: 8, bold: true, align: 'right' });
      by += STEP;
    }
  }
  by += 3;
  // Cuentas: el tramo desde "Banco:" en negrita, centrado
  for (const line of banks) {
    const at = line.search(/banco\s*:/i);
    const a = at < 0 ? line : line.slice(0, at);
    const b = at < 0 ? '' : line.slice(at);
    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'normal');
    const wa = doc.getTextWidth(a);
    doc.setFont('helvetica', 'bold');
    const x = (L + E - wa - doc.getTextWidth(b)) / 2;
    text(a, x, by);
    if (b) text(b, x + wa, by, { bold: true });
    by += STEP;
  }
  return doc;
}

export async function generateQuotePdf(q: Quote, company: CompanySettings | null) {
  (await buildQuotePdf(q, company)).save(`Cotizacion_${q.quoteNumber}_${safeFileName(q.clientName, 30)}.pdf`);
}
