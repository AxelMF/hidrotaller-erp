import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Camera, ImagePlus, Plus, Save, Trash2 } from 'lucide-react';
import { useData } from '../context/DataContext';
import { errorMessage, useToast } from '../context/ToastContext';
import { Card, Field, NumberInput, PageHeader } from '../components/ui';
import { SearchSelect } from '../components/SearchSelect';
import { saveWorkOrder, type WorkOrderInput } from '../services/operations';
import type { PartUsed, Photo, PhotoStage, Urgency, WorkOrderStatus } from '../types';
import { money, num, todayISO, uid } from '../utils/format';
import { compressImage } from '../utils/image';
import { ruleStatus, metricUnit } from '../utils/maintenance';
import { LevelBadge } from '../components/ui';

const EMPTY: WorkOrderInput = {
  clientId: '',
  equipmentId: '',
  date: todayISO(),
  technician: '',
  status: 'En Proceso',
  recordedKm: null,
  recordedHours: null,
  workDescription: '',
  findings: '',
  urgencyLevel: 'Baja',
  recommendations: '',
  observations: '',
  partsUsed: [],
  laborCost: 0,
  photos: [],
  performedRuleIds: [],
};

const STAGES: PhotoStage[] = ['Antes', 'Durante', 'Después', 'Pieza dañada'];

export default function WorkOrderFormPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const nav = useNavigate();
  const toast = useToast();
  const { workOrders, clients, equipment, inventory, inventoryById, backend, by } = useData();
  const existing = id ? workOrders.find((w) => w.id === id) : undefined;
  const [d, setD] = useState<WorkOrderInput>(() => ({ ...EMPTY, technician: by }));
  const [saving, setSaving] = useState(false);
  const [stage, setStage] = useState<PhotoStage>('Antes');
  const [partPick, setPartPick] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const removedPhotos = useRef<string[]>([]);
  const initialized = useRef(false);

  // Inicializar (edición o parámetros de URL)
  useEffect(() => {
    if (initialized.current) return;
    if (existing) {
      const { id: _i, orderNumber: _o, createdAt: _c, updatedAt: _u, createdBy: _b, invoiceId: _inv, ...rest } = existing;
      void [_i, _o, _c, _u, _b, _inv];
      setD(rest);
      initialized.current = true;
    } else if (!id) {
      const clientId = params.get('clientId') ?? '';
      const equipmentId = params.get('equipmentId') ?? '';
      const rule = params.get('rule');
      const eq = equipment.find((e) => e.id === equipmentId);
      setD((p) => ({
        ...p,
        clientId: eq?.clientId ?? clientId,
        equipmentId,
        recordedKm: eq ? eq.currentKm : null,
        recordedHours: eq ? eq.currentHours : null,
        performedRuleIds: rule ? [rule] : [],
        workDescription: rule && eq ? `Servicio preventivo: ${eq.maintenanceRules.find((r) => r.id === rule)?.name ?? ''}` : '',
      }));
      initialized.current = true;
    }
  }, [existing, id, params, equipment]);

  const set = <K extends keyof WorkOrderInput>(k: K, v: WorkOrderInput[K]) => setD((p) => ({ ...p, [k]: v }));

  const clientOptions = useMemo(() => clients.map((c) => ({ value: c.id, label: c.name, sub: `${c.rncOrCedula} · ${equipment.filter((e) => e.clientId === c.id).length} equipos` })), [clients, equipment]);
  const clientEquipment = equipment.filter((e) => e.clientId === d.clientId);
  const eq = equipment.find((e) => e.id === d.equipmentId);
  const invOptions = useMemo(
    () => inventory.map((i) => ({ value: i.id, label: `${i.name}`, sub: `${i.sku} · stock ${num(i.stock)} ${i.unit} · ${money(i.price)} · ${i.compatibleBrands.join(', ')}` })),
    [inventory],
  );

  const partsTotal = d.partsUsed.reduce((s, p) => s + p.quantity * p.unitPrice, 0);
  const sameWeek = d.clientId
    ? workOrders.filter((w) => w.clientId === d.clientId && w.id !== id && Math.abs(new Date(w.date).getTime() - new Date(d.date).getTime()) < 7 * 86_400_000)
    : [];

  function pickEquipment(eqId: string) {
    const e = equipment.find((x) => x.id === eqId);
    setD((p) => ({ ...p, equipmentId: eqId, recordedKm: e?.currentKm ?? null, recordedHours: e?.currentHours ?? null, performedRuleIds: [] }));
  }

  function addPart(itemId: string) {
    const it = inventoryById.get(itemId);
    if (!it) return;
    const exists = d.partsUsed.find((p) => p.inventoryId === itemId);
    if (exists) set('partsUsed', d.partsUsed.map((p) => (p.inventoryId === itemId ? { ...p, quantity: p.quantity + 1 } : p)));
    else set('partsUsed', [...d.partsUsed, { inventoryId: it.id, sku: it.sku, name: it.name, quantity: 1, unitPrice: it.price }]);
    setPartPick('');
  }

  const setPart = (idx: number, patch: Partial<PartUsed>) => set('partsUsed', d.partsUsed.map((p, i) => (i === idx ? { ...p, ...patch } : p)));

  async function onFiles(files: FileList | null) {
    if (!files?.length) return;
    try {
      const added: Photo[] = [];
      for (const f of Array.from(files)) {
        const dataUrl = await compressImage(f, backend.mode === 'demo' ? 900 : 1400, backend.mode === 'demo' ? 0.6 : 0.75);
        added.push({ id: uid('ph'), url: dataUrl, path: '', caption: '', stage });
      }
      setD((p) => ({ ...p, photos: [...p.photos, ...added] }));
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
    if (fileRef.current) fileRef.current.value = '';
    if (cameraRef.current) cameraRef.current.value = '';
  }

  // Stock disponible considerando lo que ya tenía la orden (edición)
  function available(itemId: string | null): number | null {
    if (!itemId) return null;
    const it = inventoryById.get(itemId);
    if (!it) return null;
    const prev = existing?.partsUsed.filter((p) => p.inventoryId === itemId).reduce((s, p) => s + p.quantity, 0) ?? 0;
    return it.stock + prev;
  }

  async function save() {
    if (!d.clientId || !d.equipmentId) return toast('Seleccione cliente y equipo', 'error');
    if (!d.workDescription.trim()) return toast('Describa el trabajo realizado', 'error');
    for (const p of d.partsUsed) {
      const av = available(p.inventoryId);
      if (!(p.quantity > 0)) return toast(`Cantidad inválida para ${p.name}`, 'error');
      if (av != null && p.quantity > av) return toast(`Stock insuficiente de ${p.name}: disponible ${num(av)}`, 'error');
    }
    setSaving(true);
    try {
      const newId = await saveWorkOrder(backend, d, by, existing?.id);
      for (const path of removedPhotos.current) await backend.deleteFile(path);
      toast(existing ? 'Orden actualizada' : 'Orden creada. Stock descontado del inventario.');
      nav(`/ordenes/${newId}`, { replace: true });
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setSaving(false);
    }
  }

  if (id && !existing) return <div className="p-6 text-slate-500">Orden no encontrada.</div>;

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <button className="btn-ghost btn-sm -ml-2" onClick={() => nav(-1)}>
        <ArrowLeft className="h-4 w-4" /> Volver
      </button>
      <PageHeader title={existing ? `Editar ${existing.orderNumber}` : 'Nuevo trabajo'} subtitle="Registro de servicio, hallazgos, repuestos y fotos" />

      <Card title="1 · Cliente y equipo">
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Cliente">
            <SearchSelect options={clientOptions} value={d.clientId} onChange={(v) => setD((p) => ({ ...p, clientId: v, equipmentId: '', performedRuleIds: [] }))} placeholder="Buscar cliente…" disabled={!!existing} />
          </Field>
          <Field label="Equipo">
            <select className="input" value={d.equipmentId} onChange={(e) => pickEquipment(e.target.value)} disabled={!d.clientId || !!existing}>
              <option value="">{d.clientId ? 'Seleccione equipo…' : 'Primero elija el cliente'}</option>
              {clientEquipment.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.brand} {e.model} · {e.plateOrSerial}
                  {e.ficha ? ` · ${e.ficha}` : ''}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Fecha">
            <input className="input" type="date" value={d.date} onChange={(e) => set('date', e.target.value)} />
          </Field>
          <Field label="Técnico asignado">
            <input className="input" value={d.technician} onChange={(e) => set('technician', e.target.value)} />
          </Field>
          <Field label="Km al momento del servicio" hint={eq ? `Registrado: ${num(eq.currentKm)} km` : undefined}>
            <NumberInput value={d.recordedKm} onChange={(v) => set('recordedKm', v)} min={0} />
          </Field>
          <Field label="Horas al momento del servicio" hint={eq ? `Registrado: ${num(eq.currentHours)} h` : undefined}>
            <NumberInput value={d.recordedHours} onChange={(v) => set('recordedHours', v)} min={0} />
          </Field>
        </div>
        {sameWeek.length > 0 && (
          <div className="mt-3 rounded-xl bg-sky-50 p-3 text-xs text-sky-900">
            Este cliente tiene {sameWeek.length} trabajo(s) más en los últimos/próximos 7 días: {sameWeek.map((w) => w.orderNumber).join(', ')}.
          </div>
        )}
      </Card>

      <Card title="2 · Trabajo y diagnóstico">
        <div className="space-y-4">
          <Field label="Descripción del trabajo realizado">
            <textarea className="input min-h-[100px]" value={d.workDescription} onChange={(e) => set('workDescription', e.target.value)} placeholder="Ej. Cambio de manguera de alta presión del cilindro de pluma…" />
          </Field>
          <Field label="Hallazgos encontrados (diagnóstico técnico)">
            <textarea className="input min-h-[80px]" value={d.findings} onChange={(e) => set('findings', e.target.value)} />
          </Field>
          <Field label="Nivel de urgencia">
            <div className="grid grid-cols-3 gap-2">
              {(['Baja', 'Media', 'Crítica'] as Urgency[]).map((u) => {
                const colors = { Baja: 'bg-emerald-600', Media: 'bg-amber-500', Crítica: 'bg-red-600' };
                return (
                  <button key={u} type="button" onClick={() => set('urgencyLevel', u)} className={`btn ${d.urgencyLevel === u ? `${colors[u]} text-white` : 'border border-slate-300 bg-white text-slate-700'}`}>
                    {u}
                  </button>
                );
              })}
            </div>
          </Field>
          <Field label="Recomendaciones">
            <textarea className="input min-h-[70px]" value={d.recommendations} onChange={(e) => set('recommendations', e.target.value)} />
          </Field>
          <Field label="Observaciones">
            <textarea className="input min-h-[60px]" value={d.observations} onChange={(e) => set('observations', e.target.value)} />
          </Field>
        </div>
      </Card>

      {eq && eq.maintenanceRules.length > 0 && (
        <Card title="3 · Mantenimiento preventivo realizado">
          <p className="mb-2 text-xs text-slate-500">Marque los servicios del plan que se realizaron en esta orden. Se reinicia el contador con la lectura registrada.</p>
          <div className="space-y-2">
            {eq.maintenanceRules.map((r) => {
              const st = ruleStatus(r, eq);
              const checked = d.performedRuleIds.includes(r.id);
              return (
                <label key={r.id} className={`flex cursor-pointer items-center justify-between gap-3 rounded-xl border p-3 ${checked ? 'border-brand-500 bg-amber-50' : 'border-slate-200'}`}>
                  <span className="flex items-center gap-3">
                    <input
                      type="checkbox"
                      className="h-5 w-5 accent-amber-500"
                      checked={checked}
                      onChange={(e) => set('performedRuleIds', e.target.checked ? [...d.performedRuleIds, r.id] : d.performedRuleIds.filter((x) => x !== r.id))}
                    />
                    <span>
                      <span className="block text-sm font-semibold">{r.name}</span>
                      <span className="text-xs text-slate-500">{r.kind === 'once' ? `A las ${num(r.value)}` : `Cada ${num(r.value)}`} {metricUnit(r.metric)}</span>
                    </span>
                  </span>
                  <LevelBadge level={st.level}>{st.label}</LevelBadge>
                </label>
              );
            })}
          </div>
        </Card>
      )}

      <Card title="4 · Repuestos e insumos (se descuentan del inventario)">
        <div className="space-y-3">
          <SearchSelect options={invOptions} value={partPick} onChange={(v) => v && addPart(v)} placeholder="Agregar repuesto: buscar por nombre, SKU o marca…" />
          {d.partsUsed.map((p, idx) => {
            const av = available(p.inventoryId);
            return (
              <div key={idx} className="grid grid-cols-12 items-end gap-2 rounded-xl border border-slate-200 p-3">
                <div className="col-span-12 md:col-span-6">
                  <div className="text-sm font-semibold">{p.name}</div>
                  <div className="text-xs text-slate-500">
                    {p.sku}
                    {av != null && <span className={p.quantity > av ? 'font-bold text-red-600' : ''}> · disponible {num(av)}</span>}
                  </div>
                </div>
                <Field label="Cant." className="col-span-4 md:col-span-2">
                  <NumberInput value={p.quantity} onChange={(v) => setPart(idx, { quantity: v ?? 0 })} min={0} />
                </Field>
                <Field label="Precio" className="col-span-5 md:col-span-3">
                  <NumberInput value={p.unitPrice} onChange={(v) => setPart(idx, { unitPrice: v ?? 0 })} min={0} />
                </Field>
                <div className="col-span-3 flex justify-end md:col-span-1">
                  <button type="button" className="btn-ghost text-red-600" onClick={() => set('partsUsed', d.partsUsed.filter((_, i) => i !== idx))} aria-label="Quitar">
                    <Trash2 className="h-5 w-5" />
                  </button>
                </div>
              </div>
            );
          })}
          <button
            type="button"
            className="btn-secondary btn-sm"
            onClick={() => set('partsUsed', [...d.partsUsed, { inventoryId: null, sku: 'EXT', name: 'Repuesto externo', quantity: 1, unitPrice: 0 }])}
          >
            <Plus className="h-4 w-4" /> Repuesto no inventariado
          </button>
          {d.partsUsed.some((p) => !p.inventoryId) && (
            <div className="space-y-2">
              {d.partsUsed.map((p, idx) =>
                p.inventoryId ? null : (
                  <input key={idx} className="input" value={p.name} onChange={(e) => setPart(idx, { name: e.target.value })} placeholder="Descripción del repuesto externo" />
                ),
              )}
            </div>
          )}
          <div className="grid gap-3 md:grid-cols-2">
            <Field label="Mano de obra (RD$)">
              <NumberInput value={d.laborCost} onChange={(v) => set('laborCost', v ?? 0)} min={0} />
            </Field>
            <div className="rounded-xl bg-navy-900 p-3 text-white">
              <div className="text-xs text-slate-300">Repuestos {money(partsTotal)} + Mano de obra {money(d.laborCost)}</div>
              <div className="text-xl font-bold text-brand-400">{money(partsTotal + d.laborCost)}</div>
              <div className="text-[11px] text-slate-400">Antes de ITBIS</div>
            </div>
          </div>
        </div>
      </Card>

      <Card title={`5 · Evidencia fotográfica (${d.photos.length})`}>
        <div className="mb-3 flex flex-wrap gap-2">
          {STAGES.map((s) => (
            <button key={s} type="button" onClick={() => setStage(s)} className={`chip ${stage === s ? 'border-navy-900 bg-navy-900 text-white' : 'border-slate-300 bg-white'}`}>
              {s}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className="btn-primary min-h-[56px]" onClick={() => cameraRef.current?.click()}>
            <Camera className="h-5 w-5" /> Tomar foto
          </button>
          <button type="button" className="btn-secondary min-h-[56px]" onClick={() => fileRef.current?.click()}>
            <ImagePlus className="h-5 w-5" /> Galería
          </button>
        </div>
        <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => onFiles(e.target.files)} />
        <input ref={fileRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => onFiles(e.target.files)} />
        {d.photos.length > 0 && (
          <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-3">
            {d.photos.map((p) => (
              <div key={p.id} className="overflow-hidden rounded-xl border border-slate-200">
                <img src={p.url} alt={p.caption} className="aspect-[4/3] w-full object-cover" />
                <div className="space-y-1 p-2">
                  <select className="input min-h-[36px] py-1 text-xs" value={p.stage} onChange={(e) => set('photos', d.photos.map((x) => (x.id === p.id ? { ...x, stage: e.target.value as PhotoStage } : x)))}>
                    {STAGES.map((s) => <option key={s}>{s}</option>)}
                  </select>
                  <input className="input min-h-[36px] py-1 text-xs" placeholder="Descripción" value={p.caption} onChange={(e) => set('photos', d.photos.map((x) => (x.id === p.id ? { ...x, caption: e.target.value } : x)))} />
                  <button
                    type="button"
                    className="btn-ghost btn-sm w-full text-red-600"
                    onClick={() => {
                      if (p.path) removedPhotos.current.push(p.path);
                      set('photos', d.photos.filter((x) => x.id !== p.id));
                    }}
                  >
                    <Trash2 className="h-4 w-4" /> Quitar
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card title="6 · Estado">
        <div className="grid grid-cols-2 gap-2">
          {(['En Proceso', 'Completado'] as WorkOrderStatus[]).map((s) => (
            <button key={s} type="button" disabled={existing?.status === 'Facturado'} onClick={() => set('status', s)} className={`btn ${d.status === s ? 'bg-navy-900 text-white' : 'border border-slate-300 bg-white text-slate-700'}`}>
              {s}
            </button>
          ))}
        </div>
        {existing?.status === 'Facturado' && <p className="mt-2 text-xs text-slate-500">Orden facturada: el estado no se puede cambiar.</p>}
      </Card>

      <div className="pb-safe sticky bottom-[72px] z-20 flex gap-2 rounded-2xl bg-white/90 p-2 shadow-lg backdrop-blur md:bottom-4">
        <button className="btn-secondary flex-1" onClick={() => nav(-1)}>Cancelar</button>
        <button className="btn-primary flex-[2]" onClick={save} disabled={saving}>
          <Save className="h-5 w-5" /> {saving ? 'Guardando…' : 'Guardar orden'}
        </button>
      </div>
    </div>
  );
}
