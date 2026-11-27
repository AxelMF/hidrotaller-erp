import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, Plus, Save, Trash2 } from 'lucide-react';
import { useData } from '../context/DataContext';
import { useAuth } from '../context/AuthContext';
import { errorMessage, useToast } from '../context/ToastContext';
import { Card, Field, NumberInput, PageHeader } from '../components/ui';
import { SearchSelect } from '../components/SearchSelect';
import { WorkOrderStatusBadge } from '../components/StatusBadges';
import { can } from '../config/permissions';
import { createInvoice } from '../services/operations';
import { NCF_LABELS, type InvoiceItem, type NcfType, type WorkOrder } from '../types';
import { addDays, fmtDate, money, num, todayISO } from '../utils/format';
import { computeTotals, pickSequence, sequenceStatus } from '../utils/invoice';

function itemsFromWorkOrder(w: WorkOrder): InvoiceItem[] {
  return [
    ...w.partsUsed.map((p) => ({ description: `${p.name} (${p.sku})`, quantity: p.quantity, unitPrice: p.unitPrice, taxable: true, inventoryId: p.inventoryId, workOrderId: w.id })),
    ...(w.laborCost > 0
      ? [{ description: `Mano de obra ${w.orderNumber}: ${w.workDescription.slice(0, 80)}`, quantity: 1, unitPrice: w.laborCost, taxable: true, inventoryId: null, workOrderId: w.id }]
      : []),
  ];
}

export default function InvoiceFormPage() {
  const [params] = useSearchParams();
  const nav = useNavigate();
  const toast = useToast();
  const { profile } = useAuth();
  const { clients, clientById, workOrders, equipmentById, ncfSequences, inventory, inventoryById, settings, backend, by } = useData();
  const [clientId, setClientId] = useState(params.get('clientId') ?? '');
  const [ncfType, setNcfType] = useState<NcfType>('B01');
  const [sequenceId, setSequenceId] = useState('');
  const [issueDate, setIssueDate] = useState(todayISO());
  const [creditDays, setCreditDays] = useState(0);
  const [woIds, setWoIds] = useState<string[]>(params.get('wo') ? [params.get('wo') as string] : []);
  const [manual, setManual] = useState<InvoiceItem[]>([]);
  const [notes, setNotes] = useState('');
  const [pick, setPick] = useState('');
  const [saving, setSaving] = useState(false);
  const lastClient = useRef('');

  const client = clientById.get(clientId);
  const rate = settings?.itbisRate ?? 0.18;

  // Al cambiar de cliente: tipo NCF y crédito por defecto
  useEffect(() => {
    if (!client || lastClient.current === client.id) return;
    if (lastClient.current) setWoIds([]);
    lastClient.current = client.id;
    setNcfType(client.ncfTypeDefault);
    setCreditDays(client.creditDays);
  }, [client]);

  // Secuencia automática
  const usable = ncfSequences.filter((s) => s.type === ncfType && s.active);
  useEffect(() => {
    const auto = pickSequence(ncfSequences, ncfType, issueDate);
    setSequenceId(auto?.id ?? '');
  }, [ncfType, ncfSequences, issueDate]);
  const seq = ncfSequences.find((s) => s.id === sequenceId);
  const seqSt = seq ? sequenceStatus(seq, issueDate) : null;

  const pendingOrders = workOrders.filter((w) => w.clientId === clientId && !w.invoiceId).sort((a, b) => a.date.localeCompare(b.date));
  const woItems = woIds.flatMap((id) => {
    const w = workOrders.find((x) => x.id === id);
    return w ? itemsFromWorkOrder(w) : [];
  });
  const [woOverrides, setWoOverrides] = useState<Record<number, Partial<InvoiceItem>>>({});
  useEffect(() => setWoOverrides({}), [woIds.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps
  const woItemsFinal = woItems.map((it, i) => ({ ...it, ...woOverrides[i] }));
  const items = [...woItemsFinal, ...manual];
  const totals = computeTotals(items, rate);

  const clientOptions = useMemo(() => clients.map((c) => ({ value: c.id, label: c.name, sub: `${c.rncOrCedula} · ${c.ncfTypeDefault} · ${c.creditDays === 0 ? 'contado' : c.creditDays + ' días'}` })), [clients]);
  const invOptions = useMemo(() => inventory.map((i) => ({ value: i.id, label: i.name, sub: `${i.sku} · stock ${num(i.stock)} · ${money(i.price)}` })), [inventory]);

  function addInventory(id: string) {
    const it = inventoryById.get(id);
    if (!it) return;
    setManual((m) => [...m, { description: it.name, quantity: 1, unitPrice: it.price, taxable: true, inventoryId: it.id, workOrderId: null }]);
    setPick('');
  }
  const setManualItem = (idx: number, patch: Partial<InvoiceItem>) => setManual((m) => m.map((x, i) => (i === idx ? { ...x, ...patch } : x)));

  const needsRnc = ncfType === 'B01' || ncfType === 'B14' || ncfType === 'B15';
  const rncDigits = (client?.rncOrCedula ?? '').replace(/\D/g, '').length;

  async function save() {
    if (!client) return toast('Seleccione el cliente', 'error');
    if (!seq) return toast(`No hay secuencia ${ncfType} activa y disponible. Registre una en Secuencias NCF.`, 'error');
    if (needsRnc && ![9, 11].includes(rncDigits)) return toast(`El comprobante ${ncfType} requiere RNC/Cédula válido del cliente`, 'error');
    if (!items.length) return toast('Agregue al menos un renglón', 'error');
    if (items.some((i) => !i.description.trim() || !(i.quantity > 0))) return toast('Revise descripciones y cantidades', 'error');
    for (const m of manual) {
      const it = m.inventoryId ? inventoryById.get(m.inventoryId) : undefined;
      if (it && m.quantity > it.stock) return toast(`Stock insuficiente de ${it.name} (disponible ${num(it.stock)})`, 'error');
    }
    if (!confirm(`Se emitirá la factura con NCF ${seqSt?.nextNcf} por ${money(totals.total)}. ¿Continuar?`)) return;
    setSaving(true);
    try {
      const id = await createInvoice(backend, { clientId, ncfType, sequenceId, issueDate, creditDays, workOrderIds: woIds, items, notes, itbisRate: rate }, by);
      toast('Factura emitida');
      nav(`/facturas/${id}`, { replace: true });
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setSaving(false);
    }
  }

  if (!can(profile?.role, 'createInvoice')) return <div className="p-6 text-slate-500">Sin permiso para emitir facturas.</div>;

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <button className="btn-ghost btn-sm -ml-2" onClick={() => nav(-1)}>
        <ArrowLeft className="h-4 w-4" /> Volver
      </button>
      <PageHeader title="Nueva factura" subtitle="Comprobante fiscal DGII · ITBIS 18%" />

      <Card title="1 · Cliente y comprobante">
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Cliente" className="md:col-span-2">
            <SearchSelect options={clientOptions} value={clientId} onChange={setClientId} placeholder="Buscar cliente…" />
          </Field>
          <Field label="Tipo de comprobante">
            <select className="input" value={ncfType} onChange={(e) => setNcfType(e.target.value as NcfType)}>
              {Object.entries(NCF_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </Field>
          <Field label="Secuencia" hint={seqSt ? `Próximo NCF: ${seqSt.nextNcf ?? '—'} · quedan ${seqSt.remaining}` : undefined}>
            <select className="input" value={sequenceId} onChange={(e) => setSequenceId(e.target.value)}>
              <option value="">— Sin secuencia disponible —</option>
              {usable.map((s) => {
                const st = sequenceStatus(s, issueDate);
                return (
                  <option key={s.id} value={s.id} disabled={!st.nextNcf}>
                    {s.prefix} {s.startNumber}–{s.endNumber} · vence {fmtDate(s.expirationDate)} {st.nextNcf ? '' : '(no disponible)'}
                  </option>
                );
              })}
            </select>
          </Field>
          <Field label="Fecha de emisión">
            <input type="date" className="input" value={issueDate} onChange={(e) => setIssueDate(e.target.value)} />
          </Field>
          <Field label="Días de crédito" hint={`Vence: ${fmtDate(addDays(issueDate, creditDays))}`}>
            <NumberInput value={creditDays} onChange={(v) => setCreditDays(v ?? 0)} min={0} />
          </Field>
        </div>
        {seqSt && seqSt.messages.length > 0 && (
          <div className="mt-3 flex items-center gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
            <AlertTriangle className="h-4 w-4" /> {seqSt.messages.join(' · ')}
          </div>
        )}
        {client && needsRnc && ![9, 11].includes(rncDigits) && (
          <div className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-800">El cliente no tiene RNC/Cédula válido, requerido para {ncfType}.</div>
        )}
      </Card>

      {clientId && (
        <Card title={`2 · Trabajos a facturar (${pendingOrders.length} sin facturar)`}>
          {pendingOrders.length === 0 ? (
            <p className="text-sm text-slate-500">Este cliente no tiene órdenes pendientes de facturar.</p>
          ) : (
            <div className="space-y-2">
              {pendingOrders.map((w) => {
                const eq = equipmentById.get(w.equipmentId);
                const checked = woIds.includes(w.id);
                const sub = w.partsUsed.reduce((s, p) => s + p.quantity * p.unitPrice, 0) + w.laborCost;
                return (
                  <label key={w.id} className={`flex cursor-pointer items-center justify-between gap-3 rounded-xl border p-3 ${checked ? 'border-brand-500 bg-amber-50' : 'border-slate-200'}`}>
                    <span className="flex min-w-0 items-center gap-3">
                      <input type="checkbox" className="h-5 w-5 accent-amber-500" checked={checked} onChange={(e) => setWoIds((ids) => (e.target.checked ? [...ids, w.id] : ids.filter((x) => x !== w.id)))} />
                      <span className="min-w-0">
                        <span className="block text-sm font-semibold">
                          {w.orderNumber} · {fmtDate(w.date)} · {eq ? `${eq.brand} ${eq.model} (${eq.plateOrSerial})` : ''}
                        </span>
                        <span className="block truncate text-xs text-slate-500">{w.workDescription}</span>
                      </span>
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-1">
                      <span className="text-sm font-bold">{money(sub)}</span>
                      <WorkOrderStatusBadge status={w.status} />
                    </span>
                  </label>
                );
              })}
            </div>
          )}
        </Card>
      )}

      <Card title="3 · Detalle de la factura">
        <div className="space-y-2">
          {woItemsFinal.map((it, idx) => (
            <div key={`wo-${idx}`} className="grid grid-cols-12 items-center gap-2 rounded-xl bg-slate-50 p-2 text-sm">
              <div className="col-span-12 md:col-span-6">{it.description}</div>
              <div className="col-span-3 md:col-span-1 text-right">{num(it.quantity)}</div>
              <div className="col-span-5 md:col-span-2">
                <NumberInput value={it.unitPrice} onChange={(v) => setWoOverrides((o) => ({ ...o, [idx]: { ...o[idx], unitPrice: v ?? 0 } }))} className="min-h-[36px] py-1 text-right" />
              </div>
              <label className="col-span-2 md:col-span-1 flex items-center gap-1 text-xs">
                <input type="checkbox" checked={it.taxable} onChange={(e) => setWoOverrides((o) => ({ ...o, [idx]: { ...o[idx], taxable: e.target.checked } }))} /> ITBIS
              </label>
              <div className="col-span-2 md:col-span-2 text-right font-semibold">{money(it.quantity * it.unitPrice)}</div>
            </div>
          ))}
          {manual.map((it, idx) => (
            <div key={`m-${idx}`} className="grid grid-cols-12 items-end gap-2 rounded-xl border border-slate-200 p-2">
              <div className="col-span-12 md:col-span-5">
                <input className="input min-h-[40px]" value={it.description} onChange={(e) => setManualItem(idx, { description: e.target.value })} placeholder="Descripción" />
                {it.inventoryId && <span className="text-[11px] text-slate-500">Artículo de inventario: se descontará del stock</span>}
              </div>
              <div className="col-span-3 md:col-span-2"><NumberInput value={it.quantity} onChange={(v) => setManualItem(idx, { quantity: v ?? 0 })} className="min-h-[40px]" /></div>
              <div className="col-span-4 md:col-span-2"><NumberInput value={it.unitPrice} onChange={(v) => setManualItem(idx, { unitPrice: v ?? 0 })} className="min-h-[40px]" /></div>
              <label className="col-span-2 md:col-span-1 flex min-h-[40px] items-center gap-1 text-xs">
                <input type="checkbox" checked={it.taxable} onChange={(e) => setManualItem(idx, { taxable: e.target.checked })} /> ITBIS
              </label>
              <div className="col-span-2 md:col-span-1 text-right text-sm font-semibold">{money(it.quantity * it.unitPrice)}</div>
              <div className="col-span-1 flex justify-end">
                <button className="btn-ghost btn-sm text-red-600" onClick={() => setManual((m) => m.filter((_, i) => i !== idx))} aria-label="Quitar"><Trash2 className="h-4 w-4" /></button>
              </div>
            </div>
          ))}
          <div className="grid gap-2 md:grid-cols-2">
            <SearchSelect options={invOptions} value={pick} onChange={(v) => v && addInventory(v)} placeholder="Agregar artículo de inventario (venta de mostrador)…" />
            <button className="btn-secondary" onClick={() => setManual((m) => [...m, { description: '', quantity: 1, unitPrice: 0, taxable: true, inventoryId: null, workOrderId: null }])}>
              <Plus className="h-4 w-4" /> Renglón libre (servicio)
            </button>
          </div>
        </div>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <Field label="Notas">
            <textarea className="input min-h-[80px]" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Orden de compra, condiciones, etc." />
          </Field>
          <div className="rounded-2xl bg-navy-900 p-4 text-white">
            <div className="flex justify-between text-sm"><span className="text-slate-300">Subtotal</span><span>{money(totals.subtotal)}</span></div>
            <div className="flex justify-between text-sm"><span className="text-slate-300">ITBIS ({Math.round(rate * 100)}%)</span><span>{money(totals.itbis)}</span></div>
            <div className="mt-2 flex justify-between border-t border-navy-700 pt-2 text-xl font-bold"><span>Total</span><span className="text-brand-400">{money(totals.total)}</span></div>
            <div className="mt-1 text-xs text-slate-400">NCF a asignar: {seqSt?.nextNcf ?? '—'}</div>
          </div>
        </div>
      </Card>

      <div className="pb-safe sticky bottom-[72px] z-20 flex gap-2 rounded-2xl bg-white/90 p-2 shadow-lg backdrop-blur md:bottom-4">
        <button className="btn-secondary flex-1" onClick={() => nav(-1)}>Cancelar</button>
        <button className="btn-primary flex-[2]" onClick={save} disabled={saving}>
          <Save className="h-5 w-5" /> {saving ? 'Emitiendo…' : `Emitir factura ${money(totals.total)}`}
        </button>
      </div>
    </div>
  );
}
