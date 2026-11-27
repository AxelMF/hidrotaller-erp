import type { jsPDF as JsPDFType } from 'jspdf';
import type { Client, CompanySettings, Equipment, Invoice, WorkOrder } from '../types';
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
  const logo = company?.logoDataUrl || (company?.logoUrl ? await urlToDataUrl(company.logoUrl) : null);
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
  doc.text(company?.name || 'Servicios Hidráulicos y Mecánica', x, 13, { maxWidth: W - x - 70 });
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
