import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Plus, Save, Trash2, UserPlus } from 'lucide-react';
import { useData } from '../context/DataContext';
import { useAuth } from '../context/AuthContext';
import { errorMessage, useToast } from '../context/ToastContext';
import { Card, EmptyState, Field, NumberInput, PageHeader } from '../components/ui';
import { ClientForm } from '../components/ClientForm';
import { SearchSelect } from '../components/SearchSelect';
import { can } from '../config/permissions';
import { saveQuote } from '../services/operations';
import type { QuoteItem } from '../types';
import { addDays, fmtDate, money, num, todayISO } from '../utils/format';
import { itemsFromWorkOrder, quoteTotals } from '../utils/quote';

const BLANK: QuoteItem = { code: '', description: '', quantity: 1, unitPrice: 0, taxable: true, inventoryId: null, workOrderId: null };

export default function QuoteFormPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const nav = useNavigate();
  const toast = useToast();
  const { profile } = useAuth();
  const { clients, equipment, equipmentById, workOrders, quotes, inventory, inventoryById, settings, backend, by } = useData();
  const existing = id ? quotes.find((q) => q.id === id) : undefined;
  const startWo = !id ? workOrders.find((w) => w.id === params.get('wo') && !w.invoiceId) : undefined;

  const fromWo = (woId: string): QuoteItem[] => {
    const w = workOrders.find((x) => x.id === woId);
    return w ? itemsFromWorkOrder(w).map((i) => ({ ...i, code: '' })) : [];
  };

  const [clientId, setClientId] = useState(existing?.clientId ?? startWo?.clientId ?? params.get('clientId') ?? '');
  const [equipmentId, setEquipmentId] = useState(existing?.equipmentId ?? startWo?.equipmentId ?? '');
  const [ficha, setFicha] = useState(existing?.ficha ?? equipmentById.get(startWo?.equipmentId ?? '')?.ficha ?? '');
  const [issueDate, setIssueDate] = useState(existing?.issueDate ?? todayISO());
  const [validUntil, setValidUntil] = useState(existing?.validUntil ?? addDays(todayISO(), 30));
  const [woIds, setWoIds] = useState<string[]>(existing?.workOrderIds ?? (startWo ? [startWo.id] : []));
  const [items, setItems] = useState<QuoteItem[]>(existing?.items ?? (startWo ? fromWo(startWo.id) : [{ ...BLANK }]));
  const [discountPct, setDiscountPct] = useState(existing?.discountPct ?? 0);
  const [notes, setNotes] = useState(existing?.notes ?? '');
  const [newClient, setNewClient] = useState(false);
  const [saving, setSaving] = useState(false);

  // Otro cliente: el equipo y los trabajos del anterior ya no aplican
  const lastClient = useRef(clientId);
  useEffect(() => {
    if (lastClient.current === clientId) return;
    lastClient.current = clientId;
    setEquipmentId('');
    setFicha('');
    setWoIds([]);
    setItems((l) => l.filter((i) => !i.workOrderId));
  }, [clientId]);

  const rate = existing?.itbisRate ?? settings?.itbisRate ?? 0.18;
  const totals = quoteTotals(items, discountPct, rate);
  const clientOptions = useMemo(() => clients.map((c) => ({ value: c.id, label: c.name, sub: `${c.rncOrCedula} · ${c.phone}` })), [clients]);
  const eqOptions = useMemo(
    () => equipment.filter((e) => e.clientId === clientId).map((e) => ({ value: e.id, label: `${e.brand} ${e.model}`, sub: `${e.plateOrSerial}${e.ficha ? ' · Ficha ' + e.ficha : ''}` })),
    [equipment, clientId],
  );
  const invOptions = useMemo(() => inventory.map((i) => ({ value: i.id, label: i.name, sub: `${i.sku} · stock ${num(i.stock)} · ${money(i.price)}` })), [inventory]);
  const orders = workOrders.filter((w) => w.clientId === clientId && (!w.invoiceId || woIds.includes(w.id))).sort((a, b) => b.date.localeCompare(a.date));

  const setItem = (idx: number, patch: Partial<QuoteItem>) => setItems((l) => l.map((x, i) => (i === idx ? { ...x, ...patch } : x)));

  function pickEquipment(eqId: string) {
    setEquipmentId(eqId);
    setFicha(equipmentById.get(eqId)?.ficha ?? '');
  }

  function toggleOrder(woId: string, on: boolean) {
    setWoIds((l) => (on ? [...l, woId] : l.filter((x) => x !== woId)));
    setItems((l) => (on ? [...l.filter((i) => i.description.trim() || i.unitPrice), ...fromWo(woId)] : l.filter((i) => i.workOrderId !== woId)));
    const w = workOrders.find((x) => x.id === woId);
    if (on && w && !equipmentId) pickEquipment(w.equipmentId);
  }

  function addInventory(itemId: string) {
    const it = inventoryById.get(itemId);
    if (it) setItems((l) => [...l.filter((i) => i.description.trim() || i.unitPrice), { ...BLANK, code: it.sku, description: it.name, unitPrice: it.price, inventoryId: it.id }]);
  }

  async function save() {
    if (!clientId) return toast('Seleccione el cliente', 'error');
    if (!items.length) return toast('Agregue al menos un renglón', 'error');
    if (items.some((i) => !i.description.trim() || !(i.quantity > 0) || i.unitPrice < 0)) return toast('Revise descripciones, cantidades y precios', 'error');
    if (!(totals.total > 0)) return toast('El total debe ser mayor que cero', 'error');
    if (!issueDate || !validUntil || validUntil < issueDate) return toast('Revise las fechas: la validez no puede ser anterior a la cotización', 'error');
    if (discountPct < 0 || discountPct >= 100) return toast('El descuento debe estar entre 0 y 99%', 'error');
    setSaving(true);
    try {
      const qid = await saveQuote(backend, { clientId, equipmentId: equipmentId || null, ficha: ficha.trim(), issueDate, validUntil, workOrderIds: woIds, items, discountPct, itbisRate: rate, notes: notes.trim() }, by, id);
      toast(id ? 'Cotización actualizada' : 'Cotización creada');
      nav(`/cotizaciones/${qid}`, { replace: true });
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setSaving(false);
    }
  }

  if (!can(profile?.role, 'editQuote')) return <div className="p-6 text-slate-500">Su rol no puede crear cotizaciones.</div>;
  if (id && !existing) return <EmptyState title="Cotización no encontrada" />;
  if (existing?.invoiceId) return <EmptyState title="La cotización ya fue facturada y no se puede modificar" />;

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <button className="btn-ghost btn-sm -ml-2" onClick={() => nav(-1)}>
        <ArrowLeft className="h-4 w-4" /> Volver
      </button>
      <PageHeader title={existing ? `Editar cotización ${existing.quoteNumber}` : 'Nueva cotización'} subtitle="El número se asigna al guardar. No consume comprobante fiscal." />

      <Card
        title="1 · Cliente y equipo"
        actions={<button type="button" className="btn-secondary btn-sm" onClick={() => setNewClient(true)}><UserPlus className="h-4 w-4" /> Cliente nuevo</button>}
      >
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Cliente" className="md:col-span-2">
            <SearchSelect options={clientOptions} value={clientId} onChange={setClientId} placeholder="Buscar cliente…" />
          </Field>
          <Field label="Equipo (opcional)">
            <SearchSelect options={eqOptions} value={equipmentId} onChange={pickEquipment} placeholder={clientId ? 'Buscar equipo…' : 'Elija primero el cliente'} disabled={!clientId} />
          </Field>
          <Field label="Ficha">
            <input className="input" value={ficha} onChange={(e) => setFicha(e.target.value)} placeholder="Ej. AC-EU-1443" />
          </Field>
          <Field label="Fecha">
            <input type="date" className="input" value={issueDate} onChange={(e) => setIssueDate(e.target.value)} />
          </Field>
          <Field label="Válida hasta" hint={validUntil ? fmtDate(validUntil) : undefined}>
            <input type="date" className="input" value={validUntil} onChange={(e) => setValidUntil(e.target.value)} />
          </Field>
        </div>
      </Card>

      {orders.length > 0 && (
        <Card title="2 · Trabajos a cotizar (opcional)">
          <div className="space-y-2">
            {orders.map((w) => {
              const eq = equipmentById.get(w.equipmentId);
              const checked = woIds.includes(w.id);
              return (
                <label key={w.id} className={`flex cursor-pointer items-center gap-3 rounded-xl border p-3 ${checked ? 'border-brand-500 bg-amber-50' : 'border-slate-200'}`}>
                  <input type="checkbox" className="h-5 w-5 accent-amber-500" checked={checked} onChange={(e) => toggleOrder(w.id, e.target.checked)} />
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold">{w.orderNumber} · {fmtDate(w.date)} · {eq ? `${eq.brand} ${eq.model}` : ''}</span>
                    <span className="block truncate text-xs text-slate-500">{w.workDescription}</span>
                  </span>
                </label>
              );
            })}
          </div>
        </Card>
      )}

      <Card title={`${orders.length ? 3 : 2} · Detalle`}>
        <div className="space-y-2">
          {items.map((it, idx) => (
            <div key={idx} className="grid grid-cols-12 items-end gap-2 rounded-xl border border-slate-200 p-2">
              <input aria-label="Código" className="input col-span-4 min-h-[40px] md:col-span-2" value={it.code} onChange={(e) => setItem(idx, { code: e.target.value })} placeholder="Código" />
              <input aria-label="Descripción" className="input col-span-8 min-h-[40px] md:col-span-4" value={it.description} onChange={(e) => setItem(idx, { description: e.target.value })} placeholder="Descripción" />
              <div className="col-span-3 md:col-span-1"><NumberInput value={it.quantity} onChange={(v) => setItem(idx, { quantity: v ?? 0 })} className="min-h-[40px] px-2" placeholder="Cant." /></div>
              <div className="col-span-5 md:col-span-2"><NumberInput value={it.unitPrice} onChange={(v) => setItem(idx, { unitPrice: v ?? 0 })} className="min-h-[40px]" placeholder="Precio" /></div>
              <label className="col-span-4 flex min-h-[40px] items-center gap-1 text-xs md:col-span-1">
                <input type="checkbox" checked={it.taxable} onChange={(e) => setItem(idx, { taxable: e.target.checked })} /> ITBIS
              </label>
              <div className="col-span-12 flex items-center justify-end gap-1 text-sm font-semibold md:col-span-2">
                {money(it.quantity * it.unitPrice)}
                <button type="button" className="btn-ghost btn-sm text-red-600" onClick={() => setItems((l) => l.filter((_, i) => i !== idx))} aria-label="Quitar"><Trash2 className="h-4 w-4" /></button>
              </div>
            </div>
          ))}
          <div className="grid gap-2 md:grid-cols-2">
            <SearchSelect options={invOptions} value="" onChange={(v) => v && addInventory(v)} placeholder="Agregar artículo de inventario…" />
            <button type="button" className="btn-secondary" onClick={() => setItems((l) => [...l, { ...BLANK }])}>
              <Plus className="h-4 w-4" /> Renglón libre (servicio)
            </button>
          </div>
        </div>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <div className="space-y-4">
            <Field label="Descuento (%)">
              <NumberInput value={discountPct} onChange={(v) => setDiscountPct(v ?? 0)} min={0} />
            </Field>
            <Field label="Nota">
              <textarea className="input min-h-[80px]" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Condiciones, tiempo de entrega, garantía…" />
            </Field>
          </div>
          <div className="self-start rounded-2xl bg-navy-900 p-4 text-sm text-white">
            <div className="flex justify-between"><span className="text-slate-300">Subtotal</span><span>{money(totals.subtotal)}</span></div>
            {totals.discount > 0 && <div className="flex justify-between"><span className="text-slate-300">Descuento ({discountPct}%)</span><span>-{money(totals.discount)}</span></div>}
            <div className="flex justify-between"><span className="text-slate-300">ITBIS ({Math.round(rate * 100)}%)</span><span>{money(totals.itbis)}</span></div>
            <div className="mt-2 flex justify-between border-t border-navy-700 pt-2 text-xl font-bold"><span>Total</span><span className="text-brand-400">{money(totals.total)}</span></div>
          </div>
        </div>
      </Card>

      <div className="pb-safe sticky bottom-[72px] z-20 flex gap-2 rounded-2xl bg-white/90 p-2 shadow-lg backdrop-blur md:bottom-4">
        <button className="btn-secondary flex-1" onClick={() => nav(-1)}>Cancelar</button>
        <button className="btn-primary flex-[2]" onClick={save} disabled={saving}>
          <Save className="h-5 w-5" /> {saving ? 'Guardando…' : 'Guardar cotización'}
        </button>
      </div>
      <ClientForm open={newClient} onClose={() => setNewClient(false)} onSaved={setClientId} />
    </div>
  );
}
