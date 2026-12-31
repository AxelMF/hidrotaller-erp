import type {
  Client,
  CompanySettings,
  Equipment,
  InventoryItem,
  Invoice,
  InvoiceItem,
  NcfSequence,
  NcfType,
  PartUsed,
  Payment,
  Photo,
  Quote,
  ReadingEntry,
  ReadingSource,
  UserProfile,
  WorkOrder,
} from '../types';
import type { Backend } from './backend';
import { stripId } from './backend';
import { addDays, nowISO, round2, todayISO, uid } from '../utils/format';
import { computeTotals, formatNcf, sequenceStatus, storedStatus } from '../utils/invoice';
import { quoteInvoiceItems, quoteTotals } from '../utils/quote';
import { buildSeed } from '../data/seed';

/**
 * Lógica de negocio. Todas las operaciones que tocan varios documentos
 * (stock, secuencias NCF, lecturas) se ejecutan de forma atómica.
 */

// ───────────── Clientes ─────────────
export async function saveClient(b: Backend, data: Omit<Client, 'id' | 'createdAt'> & { id?: string; createdAt?: string }) {
  const id = data.id || b.newId('clients');
  const doc: Omit<Client, 'id'> = { ...data, createdAt: data.createdAt || nowISO() } as Omit<Client, 'id'>;
  delete (doc as Partial<Client>).id;
  await b.set('clients', id, doc);
  return id;
}

export async function deleteClient(b: Backend, id: string, related: { equipment: number; invoices: number; workOrders: number; quotes: number }) {
  if (related.invoices || related.workOrders || related.quotes) {
    throw new Error('El cliente tiene facturas, cotizaciones u órdenes registradas; no se puede eliminar.');
  }
  if (related.equipment) throw new Error('Elimine o reasigne primero los equipos del cliente.');
  await b.remove('clients', id);
}

// ───────────── Equipos ─────────────
export async function saveEquipment(b: Backend, data: Omit<Equipment, 'id'> & { id?: string }) {
  const id = data.id || b.newId('equipment');
  const doc = { ...data } as Partial<Equipment>;
  delete doc.id;
  await b.set('equipment', id, doc as Omit<Equipment, 'id'>);
  return id;
}

export async function deleteEquipment(b: Backend, id: string, workOrders: number) {
  if (workOrders) throw new Error('El equipo tiene órdenes de trabajo; no se puede eliminar.');
  await b.remove('equipment', id);
}

export interface ReadingInput {
  km: number | null;
  hours: number | null;
  source: ReadingSource;
  note: string;
  date?: string;
}

export async function recordReading(b: Backend, equipmentId: string, input: ReadingInput, by: string) {
  await b.atomic(async (tx) => {
    const eq = await tx.get('equipment', equipmentId);
    if (!eq) throw new Error('Equipo no encontrado');
    const entry: ReadingEntry = {
      date: input.date || nowISO(),
      km: input.km,
      hours: input.hours,
      by,
      source: input.source,
      note: input.note,
    };
    tx.update('equipment', equipmentId, {
      currentKm: input.km ?? eq.currentKm,
      currentHours: input.hours ?? eq.currentHours,
      lastUpdatedAt: entry.date,
      readingHistory: [entry, ...(eq.readingHistory ?? [])].slice(0, 200),
    });
  });
}

// ───────────── Órdenes de trabajo ─────────────
export type WorkOrderInput = Omit<WorkOrder, 'id' | 'orderNumber' | 'createdAt' | 'updatedAt' | 'createdBy' | 'invoiceId'>;

function qtyByItem(parts: PartUsed[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const p of parts) if (p.inventoryId) m.set(p.inventoryId, (m.get(p.inventoryId) ?? 0) + (Number(p.quantity) || 0));
  return m;
}

/** Sube las fotos nuevas (dataURL) al almacenamiento y devuelve la lista final. */
export async function uploadPendingPhotos(b: Backend, orderId: string, photos: Photo[]): Promise<Photo[]> {
  const out: Photo[] = [];
  for (const p of photos) {
    if (p.url.startsWith('data:') && b.mode !== 'demo') {
      const up = await b.uploadImage(`workOrders/${orderId}/${p.id}.jpg`, p.url);
      out.push({ ...p, url: up.url, path: up.path });
    } else out.push(p);
  }
  return out;
}

export async function saveWorkOrder(b: Backend, input: WorkOrderInput, by: string, existingId?: string): Promise<string> {
  const id = existingId || b.newId('workOrders');
  const photos = await uploadPendingPhotos(b, id, input.photos);

  await b.atomic(async (tx) => {
    // ── lecturas ──
    const existing = existingId ? await tx.get('workOrders', existingId) : null;
    if (existingId && !existing) throw new Error('Orden no encontrada');
    const counter = existing ? null : await tx.get('counters', 'workOrders');
    const eq = await tx.get('equipment', input.equipmentId);
    if (!eq) throw new Error('Equipo no encontrado');

    const oldQty = qtyByItem(existing?.partsUsed ?? []);
    const newQty = qtyByItem(input.partsUsed);
    const itemIds = new Set([...oldQty.keys(), ...newQty.keys()]);
    const items = new Map<string, InventoryItem>();
    for (const itemId of itemIds) {
      const it = await tx.get('inventory', itemId);
      if (it) items.set(itemId, it);
    }

    // ── escrituras: inventario (solo la diferencia) ──
    for (const itemId of itemIds) {
      const it = items.get(itemId);
      if (!it) continue;
      const delta = (newQty.get(itemId) ?? 0) - (oldQty.get(itemId) ?? 0);
      if (delta !== 0) tx.update('inventory', itemId, { stock: round2(it.stock - delta) });
    }

    // ── equipo: lecturas y mantenimientos realizados ──
    const eqPatch: Partial<Equipment> = {};
    const kmUp = input.recordedKm != null && input.recordedKm > (eq.currentKm || 0);
    const hrsUp = input.recordedHours != null && input.recordedHours > (eq.currentHours || 0);
    if (kmUp) eqPatch.currentKm = input.recordedKm as number;
    if (hrsUp) eqPatch.currentHours = input.recordedHours as number;
    if (kmUp || hrsUp) {
      eqPatch.lastUpdatedAt = nowISO();
      eqPatch.readingHistory = [
        { date: nowISO(), km: input.recordedKm, hours: input.recordedHours, by, source: 'orden' as const, note: 'Registrado en orden de trabajo' },
        ...(eq.readingHistory ?? []),
      ].slice(0, 200);
    }
    const previouslyDone = new Set(existing?.performedRuleIds ?? []);
    const newlyDone = input.performedRuleIds.filter((r) => !previouslyDone.has(r));
    if (newlyDone.length) {
      eqPatch.maintenanceRules = eq.maintenanceRules.map((r) => {
        if (!newlyDone.includes(r.id)) return r;
        const reading = r.metric === 'hours' ? input.recordedHours ?? eq.currentHours : input.recordedKm ?? eq.currentKm;
        return { ...r, lastDoneAt: reading, lastDoneDate: input.date, done: r.kind === 'once' ? true : r.done };
      });
    }
    if (Object.keys(eqPatch).length) tx.update('equipment', eq.id, eqPatch);

    // ── orden ──
    let orderNumber = existing?.orderNumber ?? '';
    if (!existing) {
      const next = (counter?.value ?? 0) + 1;
      tx.set('counters', 'workOrders', { value: next });
      orderNumber = `OT-${input.date.slice(0, 4)}-${String(next).padStart(4, '0')}`;
    }
    const doc: Omit<WorkOrder, 'id'> = {
      ...input,
      photos,
      orderNumber,
      status: existing?.status === 'Facturado' ? 'Facturado' : input.status,
      invoiceId: existing?.invoiceId ?? null,
      createdAt: existing?.createdAt ?? nowISO(),
      createdBy: existing?.createdBy ?? by,
      updatedAt: nowISO(),
    };
    tx.set('workOrders', id, doc);
  });
  return id;
}

export async function setWorkOrderStatus(b: Backend, id: string, status: WorkOrder['status']) {
  await b.update('workOrders', id, { status, updatedAt: nowISO() });
}

export async function deleteWorkOrder(b: Backend, wo: WorkOrder, quotes: Quote[]) {
  if (wo.invoiceId) throw new Error('La orden ya fue facturada. Anule la factura primero.');
  const quote = quotes.find((q) => q.status !== 'Rechazada' && q.workOrderIds.includes(wo.id));
  if (quote) throw new Error(`La orden está en la cotización ${quote.quoteNumber}. Quítela de la cotización primero.`);
  await b.atomic(async (tx) => {
    const qty = qtyByItem(wo.partsUsed);
    const items: InventoryItem[] = [];
    for (const itemId of qty.keys()) {
      const it = await tx.get('inventory', itemId);
      if (it) items.push(it);
    }
    for (const it of items) tx.update('inventory', it.id, { stock: round2(it.stock + (qty.get(it.id) ?? 0)) });
    tx.remove('workOrders', wo.id);
  });
  for (const p of wo.photos) await b.deleteFile(p.path);
}

// ───────────── Cotizaciones ─────────────
export type QuoteInput = Pick<Quote, 'clientId' | 'equipmentId' | 'ficha' | 'issueDate' | 'validUntil' | 'workOrderIds' | 'items' | 'discountPct' | 'itbisRate' | 'notes'>;

export async function saveQuote(b: Backend, input: QuoteInput, by: string, existingId?: string): Promise<string> {
  if (!input.items.length) throw new Error('La cotización no tiene renglones.');
  const id = existingId || b.newId('quotes');
  await b.atomic(async (tx) => {
    const existing = existingId ? await tx.get('quotes', existingId) : null;
    if (existingId && !existing) throw new Error('Cotización no encontrada');
    if (existing?.invoiceId) throw new Error('La cotización ya fue facturada y no se puede modificar');
    const counter = existing ? null : await tx.get('counters', 'quotes');
    const client = await tx.get('clients', input.clientId);
    if (!client) throw new Error('Cliente no encontrado');

    const totals = quoteTotals(input.items, input.discountPct, input.itbisRate);
    const amountPaid = existing?.amountPaid ?? 0;
    if (amountPaid > totals.total + 0.009) throw new Error('El nuevo total es menor que lo ya pagado por el cliente');
    let quoteNumber = existing?.quoteNumber ?? '';
    if (!existing) {
      const next = (counter?.value ?? 0) + 1;
      tx.set('counters', 'quotes', { value: next });
      quoteNumber = String(next).padStart(5, '0');
    }
    tx.set('quotes', id, {
      ...input,
      ...totals,
      quoteNumber,
      clientName: client.name,
      clientRnc: client.rncOrCedula,
      clientAddress: client.address,
      amountPaid,
      balance: round2(totals.total - amountPaid),
      payments: existing?.payments ?? [],
      status: existing?.status ?? 'Pendiente',
      invoiceId: null,
      createdAt: existing?.createdAt ?? nowISO(),
      createdBy: existing?.createdBy ?? by,
      updatedAt: nowISO(),
    });
  });
  return id;
}

export async function setQuoteStatus(b: Backend, id: string, status: 'Pendiente' | 'Aprobada' | 'Rechazada') {
  await b.atomic(async (tx) => {
    const q = await tx.get('quotes', id);
    if (!q) throw new Error('Cotización no encontrada');
    if (q.invoiceId) throw new Error('La cotización ya fue facturada');
    if (status === 'Rechazada' && q.amountPaid > 0) throw new Error('La cotización tiene pagos. Elimínelos antes de rechazarla.');
    tx.update('quotes', id, { status, updatedAt: nowISO() });
  });
}

/** Agrega (`add`) o quita (`removeId`) un pago mientras la cotización no se ha facturado. */
export async function changeQuotePayment(b: Backend, id: string, change: { add: Omit<Payment, 'id' | 'by'> } | { removeId: string }, by: string) {
  await b.atomic(async (tx) => {
    const q = await tx.get('quotes', id);
    if (!q) throw new Error('Cotización no encontrada');
    if (q.invoiceId) throw new Error('La cotización ya fue facturada: registre el pago en la factura');
    if (q.status === 'Rechazada') throw new Error('La cotización está rechazada');
    let payments = q.payments;
    if ('add' in change) {
      if (!(change.add.amount > 0)) throw new Error('El monto debe ser mayor que cero');
      if (change.add.amount > q.balance + 0.009) throw new Error('El pago excede el saldo pendiente');
      payments = [...payments, { ...change.add, id: uid('pay'), by }];
    } else payments = payments.filter((p) => p.id !== change.removeId);
    const amountPaid = round2(payments.reduce((s, p) => s + p.amount, 0));
    tx.update('quotes', id, { payments, amountPaid, balance: round2(q.total - amountPaid), status: amountPaid > 0 ? 'Aprobada' : q.status, updatedAt: nowISO() });
  });
}

export async function deleteQuote(b: Backend, q: Quote) {
  if (q.invoiceId) throw new Error('La cotización ya fue facturada; no se puede eliminar.');
  if (q.amountPaid > 0) throw new Error('La cotización tiene pagos registrados; no se puede eliminar.');
  await b.remove('quotes', q.id);
}

// ───────────── Facturación ─────────────
export interface InvoiceInput {
  clientId: string;
  ncfType: NcfType;
  sequenceId: string;
  issueDate: string;
  creditDays: number;
  workOrderIds: string[];
  items: InvoiceItem[];
  notes: string;
  itbisRate: number;
}

export async function createInvoice(b: Backend, data: InvoiceInput, by: string, quoteId: string | null = null): Promise<string> {
  const id = b.newId('invoices');
  await b.atomic(async (tx) => {
    const quote = quoteId ? await tx.get('quotes', quoteId) : null;
    if (quoteId && !quote) throw new Error('Cotización no encontrada');
    if (quote?.invoiceId) throw new Error('La cotización ya fue facturada');
    if (quote?.status === 'Rechazada') throw new Error('La cotización está rechazada');
    // Desde cotización: renglones, ITBIS y pagos salen de la cotización guardada
    const input: InvoiceInput = quote
      ? { ...data, clientId: quote.clientId, workOrderIds: quote.workOrderIds, items: quoteInvoiceItems(quote.items, quote.discountPct), itbisRate: quote.itbisRate }
      : data;
    if (!input.items.length) throw new Error('La factura no tiene renglones.');

    const seq = await tx.get('ncfSequences', input.sequenceId);
    if (!seq) throw new Error('Secuencia NCF no encontrada');
    if (!seq.active) throw new Error('La secuencia NCF seleccionada no está activa');
    if (seq.type !== input.ncfType) throw new Error('La secuencia no corresponde al tipo de comprobante');
    const st = sequenceStatus(seq, input.issueDate);
    if (!st.nextNcf) throw new Error(`Secuencia ${seq.prefix} no disponible: ${st.messages.join(', ')}`);

    const client = await tx.get('clients', input.clientId);
    if (!client) throw new Error('Cliente no encontrado');

    const orders: WorkOrder[] = [];
    for (const woId of input.workOrderIds) {
      const wo = await tx.get('workOrders', woId);
      if (!wo) throw new Error('Orden de trabajo no encontrada');
      if (wo.invoiceId) throw new Error(`La orden ${wo.orderNumber} ya está facturada`);
      orders.push(wo);
    }

    // Renglones manuales con artículo de inventario → descontar stock
    const manualQty = new Map<string, number>();
    for (const it of input.items) {
      if (it.inventoryId && !it.workOrderId) manualQty.set(it.inventoryId, (manualQty.get(it.inventoryId) ?? 0) + it.quantity);
    }
    const invItems: InventoryItem[] = [];
    for (const itemId of manualQty.keys()) {
      const it = await tx.get('inventory', itemId);
      if (!it) continue;
      if (quote && (manualQty.get(itemId) ?? 0) > it.stock) throw new Error(`Stock insuficiente de ${it.name} (disponible ${it.stock}). Ajuste el inventario antes de facturar.`);
      invItems.push(it);
    }

    // ── escrituras ──
    const nextNumber = seq.currentNumber + 1;
    tx.update('ncfSequences', seq.id, { currentNumber: nextNumber });
    for (const it of invItems) tx.update('inventory', it.id, { stock: round2(it.stock - (manualQty.get(it.id) ?? 0)) });
    for (const wo of orders) tx.update('workOrders', wo.id, { status: 'Facturado', invoiceId: id, updatedAt: nowISO() });

    const totals = computeTotals(input.items, input.itbisRate);
    const dueDate = addDays(input.issueDate, input.creditDays);
    const amountPaid = quote?.amountPaid ?? 0;
    const balance = round2(totals.total - amountPaid);
    if (quote) tx.update('quotes', quote.id, { status: 'Facturada', invoiceId: id, updatedAt: nowISO() });
    const invoice: Omit<Invoice, 'id'> = {
      ncf: formatNcf(seq.prefix, nextNumber),
      ncfType: input.ncfType,
      sequenceId: seq.id,
      clientId: client.id,
      clientName: client.name,
      clientRnc: client.rncOrCedula,
      issueDate: input.issueDate,
      dueDate,
      creditDays: input.creditDays,
      workOrderIds: input.workOrderIds,
      items: input.items,
      ...totals,
      amountPaid,
      balance,
      status: storedStatus(balance, amountPaid, dueDate),
      payments: quote?.payments ?? [],
      notes: input.notes,
      quoteId,
      createdAt: nowISO(),
      createdBy: by,
    };
    tx.set('invoices', id, invoice);
  });
  return id;
}

export async function registerPayment(b: Backend, invoiceId: string, p: Omit<Payment, 'id' | 'by'>, by: string) {
  if (!(p.amount > 0)) throw new Error('El monto debe ser mayor que cero');
  await b.atomic(async (tx) => {
    const inv = await tx.get('invoices', invoiceId);
    if (!inv) throw new Error('Factura no encontrada');
    if (inv.status === 'Anulada') throw new Error('La factura está anulada');
    if (p.amount > inv.balance + 0.009) throw new Error('El pago excede el saldo pendiente');
    const payments = [...(inv.payments ?? []), { ...p, id: uid('pay'), by }];
    const amountPaid = round2(payments.reduce((s, x) => s + x.amount, 0));
    const balance = round2(inv.total - amountPaid);
    tx.update('invoices', invoiceId, { payments, amountPaid, balance, status: storedStatus(balance, amountPaid, inv.dueDate) });
  });
}

export async function deletePayment(b: Backend, invoiceId: string, paymentId: string) {
  await b.atomic(async (tx) => {
    const inv = await tx.get('invoices', invoiceId);
    if (!inv) throw new Error('Factura no encontrada');
    const payments = (inv.payments ?? []).filter((x) => x.id !== paymentId);
    const amountPaid = round2(payments.reduce((s, x) => s + x.amount, 0));
    const balance = round2(inv.total - amountPaid);
    tx.update('invoices', invoiceId, { payments, amountPaid, balance, status: storedStatus(balance, amountPaid, inv.dueDate) });
  });
}

/** Anula la factura (el NCF queda consumido, como exige la DGII) y libera las órdenes. */
export async function voidInvoice(b: Backend, invoiceId: string, reason: string) {
  await b.atomic(async (tx) => {
    const inv = await tx.get('invoices', invoiceId);
    if (!inv) throw new Error('Factura no encontrada');
    if (inv.amountPaid > 0) throw new Error('La factura tiene pagos registrados. Elimine los pagos antes de anular.');
    const quote = inv.quoteId ? await tx.get('quotes', inv.quoteId) : null;
    const orders: WorkOrder[] = [];
    for (const woId of inv.workOrderIds) {
      const wo = await tx.get('workOrders', woId);
      if (wo) orders.push(wo);
    }
    const manualQty = new Map<string, number>();
    for (const it of inv.items) if (it.inventoryId && !it.workOrderId) manualQty.set(it.inventoryId, (manualQty.get(it.inventoryId) ?? 0) + it.quantity);
    const invItems: InventoryItem[] = [];
    for (const itemId of manualQty.keys()) {
      const it = await tx.get('inventory', itemId);
      if (it) invItems.push(it);
    }
    for (const wo of orders) tx.update('workOrders', wo.id, { status: 'Completado', invoiceId: null, updatedAt: nowISO() });
    for (const it of invItems) tx.update('inventory', it.id, { stock: round2(it.stock + (manualQty.get(it.id) ?? 0)) });
    tx.update('invoices', invoiceId, { status: 'Anulada', balance: 0, notes: `${inv.notes ? inv.notes + '\n' : ''}ANULADA: ${reason}` });
    // después de anular: la cotización queda libre para facturarse de nuevo
    if (quote?.invoiceId === invoiceId) tx.update('quotes', quote.id, { status: 'Aprobada', invoiceId: null, updatedAt: nowISO() });
  });
}

/** Recalcula y guarda el estado "Vencida" de las facturas abiertas (se ejecuta al cargar). */
export async function refreshOverdueStatuses(b: Backend, invoices: Invoice[]) {
  const today = todayISO();
  for (const inv of invoices) {
    if (inv.status === 'Anulada') continue;
    const st = storedStatus(inv.balance, inv.amountPaid, inv.dueDate, today);
    if (st !== inv.status) await b.update('invoices', inv.id, { status: st });
  }
}

// ───────────── NCF ─────────────
export async function saveSequence(b: Backend, data: Omit<NcfSequence, 'id' | 'createdAt'> & { id?: string; createdAt?: string }) {
  if (data.endNumber < data.startNumber) throw new Error('El número final debe ser mayor que el inicial');
  if (data.currentNumber < data.startNumber - 1 || data.currentNumber > data.endNumber) {
    throw new Error('El último número usado está fuera del rango');
  }
  const id = data.id || b.newId('ncfSequences');
  const doc = { ...data, createdAt: data.createdAt || nowISO() } as Partial<NcfSequence>;
  delete doc.id;
  await b.set('ncfSequences', id, doc as Omit<NcfSequence, 'id'>);
  return id;
}

// ───────────── Inventario ─────────────
export async function saveInventoryItem(b: Backend, data: Omit<InventoryItem, 'id'> & { id?: string }) {
  const id = data.id || b.newId('inventory');
  const doc = { ...data } as Partial<InventoryItem>;
  delete doc.id;
  await b.set('inventory', id, doc as Omit<InventoryItem, 'id'>);
  return id;
}

export async function adjustStock(b: Backend, itemId: string, delta: number) {
  await b.atomic(async (tx) => {
    const it = await tx.get('inventory', itemId);
    if (!it) throw new Error('Artículo no encontrado');
    const stock = round2(it.stock + delta);
    if (stock < 0) throw new Error('El stock no puede quedar negativo');
    tx.update('inventory', itemId, { stock });
  });
}

// ───────────── Configuración / Usuarios ─────────────
export async function saveSettings(b: Backend, s: CompanySettings) {
  await b.set('settings', 'company', stripId(s));
}

export async function saveUserProfile(b: Backend, p: UserProfile) {
  await b.set('users', p.id, stripId(p));
}

/** Carga / resetea los datos de prueba en el motor activo. */
export async function loadSeedData(b: Backend, current: UserProfile | null) {
  const seed = buildSeed(todayISO());
  await b.replaceCollections(seed);
  if (current) await saveUserProfile(b, current);
}
