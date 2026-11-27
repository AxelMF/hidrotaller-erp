import { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Field, Modal, NumberInput } from './ui';
import { SearchSelect } from './SearchSelect';
import { useData } from '../context/DataContext';
import { errorMessage, useToast } from '../context/ToastContext';
import { saveEquipment } from '../services/operations';
import { BRANDS, EQUIPMENT_TYPES, type Equipment, type MaintenanceRule } from '../types';
import { defaultRules } from '../utils/maintenance';
import { nowISO, uid } from '../utils/format';

type Draft = Omit<Equipment, 'id'> & { id?: string };

function emptyDraft(clientId = ''): Draft {
  return {
    clientId,
    type: 'Camión canasta',
    brand: 'Altec',
    model: '',
    year: new Date().getFullYear(),
    plateOrSerial: '',
    ficha: '',
    currentKm: 0,
    currentHours: 0,
    lastUpdatedAt: nowISO(),
    maintenanceRules: defaultRules('hydraulic'),
    readingHistory: [],
    notes: '',
    createdAt: nowISO(),
  };
}

export function EquipmentForm({ open, onClose, equipment, clientId, onSaved }: { open: boolean; onClose: () => void; equipment?: Equipment | null; clientId?: string; onSaved?: (id: string) => void }) {
  const { backend, clients, by } = useData();
  const toast = useToast();
  const [d, setD] = useState<Draft>(emptyDraft(clientId));
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) setD(equipment ? { ...equipment } : emptyDraft(clientId));
  }, [open, equipment, clientId]);

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((p) => ({ ...p, [k]: v }));
  const setRule = (id: string, patch: Partial<MaintenanceRule>) => set('maintenanceRules', d.maintenanceRules.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const clientOptions = useMemo(() => clients.map((c) => ({ value: c.id, label: c.name, sub: c.rncOrCedula })), [clients]);

  function applyTemplate(kind: 'hydraulic' | 'forklift' | 'hydraulic10k') {
    const rules = kind === 'hydraulic10k' ? defaultRules('hydraulic', 10000) : defaultRules(kind);
    // Base de intervalos = lectura actual para no generar alertas falsas en equipos usados
    set(
      'maintenanceRules',
      rules.map((r) => (r.kind === 'interval' ? { ...r, lastDoneAt: r.metric === 'hours' ? d.currentHours : d.currentKm } : r)),
    );
  }

  async function save() {
    if (!d.clientId) return toast('Seleccione el cliente', 'error');
    if (!d.plateOrSerial.trim()) return toast('Indique placa, ficha o serie', 'error');
    setSaving(true);
    try {
      const doc: Draft = { ...d };
      if (!equipment) {
        doc.readingHistory = [{ date: nowISO(), km: d.currentKm, hours: d.currentHours, by, source: 'otro', note: 'Lectura inicial al registrar el equipo' }];
        doc.lastUpdatedAt = nowISO();
      }
      const id = await saveEquipment(backend, doc);
      toast(equipment ? 'Equipo actualizado' : 'Equipo registrado');
      onSaved?.(id);
      onClose();
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="xl"
      title={equipment ? 'Editar equipo' : 'Registrar equipo'}
      footer={
        <>
          <button className="btn-secondary" onClick={onClose}>Cancelar</button>
          <button className="btn-primary" onClick={save} disabled={saving}>{saving ? 'Guardando…' : 'Guardar'}</button>
        </>
      }
    >
      <div className="grid gap-4 md:grid-cols-3">
        <Field label="Cliente" className="md:col-span-3">
          <SearchSelect options={clientOptions} value={d.clientId} onChange={(v) => set('clientId', v)} placeholder="Buscar cliente" />
        </Field>
        <Field label="Tipo">
          <select className="input" value={d.type} onChange={(e) => set('type', e.target.value)}>
            {EQUIPMENT_TYPES.map((t) => <option key={t}>{t}</option>)}
          </select>
        </Field>
        <Field label="Marca">
          <input className="input" list="brands" value={d.brand} onChange={(e) => set('brand', e.target.value)} />
          <datalist id="brands">{BRANDS.map((b) => <option key={b} value={b} />)}</datalist>
        </Field>
        <Field label="Modelo">
          <input className="input" value={d.model} onChange={(e) => set('model', e.target.value)} placeholder="AT37G, TL38, DA328…" />
        </Field>
        <Field label="Año">
          <NumberInput value={d.year} onChange={(v) => set('year', v ?? 0)} />
        </Field>
        <Field label="Placa / Serie">
          <input className="input" value={d.plateOrSerial} onChange={(e) => set('plateOrSerial', e.target.value)} />
        </Field>
        <Field label="Ficha interna del cliente">
          <input className="input" value={d.ficha} onChange={(e) => set('ficha', e.target.value)} />
        </Field>
        <Field label="Kilometraje actual (motor)">
          <NumberInput value={d.currentKm} onChange={(v) => set('currentKm', v ?? 0)} min={0} />
        </Field>
        <Field label="Horas actuales (hidráulico / PTO)">
          <NumberInput value={d.currentHours} onChange={(v) => set('currentHours', v ?? 0)} min={0} />
        </Field>
        <Field label="Notas">
          <input className="input" value={d.notes} onChange={(e) => set('notes', e.target.value)} />
        </Field>
      </div>

      <div className="mt-6">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-bold uppercase tracking-wide text-navy-800">Reglas de mantenimiento preventivo</h4>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-secondary btn-sm" onClick={() => applyTemplate('hydraulic')}>Plantilla camión (5,000 km)</button>
            <button type="button" className="btn-secondary btn-sm" onClick={() => applyTemplate('hydraulic10k')}>Plantilla camión (10,000 km)</button>
            <button type="button" className="btn-secondary btn-sm" onClick={() => applyTemplate('forklift')}>Plantilla montacargas</button>
          </div>
        </div>
        <div className="space-y-3">
          {d.maintenanceRules.map((r) => (
            <div key={r.id} className="grid grid-cols-2 gap-2 rounded-xl border border-slate-200 p-3 md:grid-cols-12 md:items-end">
              <Field label="Servicio" className="col-span-2 md:col-span-4">
                <input className="input" value={r.name} onChange={(e) => setRule(r.id, { name: e.target.value })} />
              </Field>
              <Field label="Medición" className="md:col-span-2">
                <select className="input" value={r.metric} onChange={(e) => setRule(r.id, { metric: e.target.value as 'hours' | 'km' })}>
                  <option value="hours">Horas</option>
                  <option value="km">Km</option>
                </select>
              </Field>
              <Field label="Tipo" className="md:col-span-2">
                <select className="input" value={r.kind} onChange={(e) => setRule(r.id, { kind: e.target.value as 'once' | 'interval' })}>
                  <option value="once">Única vez a las</option>
                  <option value="interval">Cada</option>
                </select>
              </Field>
              <Field label={r.kind === 'once' ? 'Valor' : 'Intervalo'} className="md:col-span-1">
                <NumberInput value={r.value} onChange={(v) => setRule(r.id, { value: v ?? 0 })} />
              </Field>
              <Field label="Aviso antes" className="md:col-span-1">
                <NumberInput value={r.warnBefore} onChange={(v) => setRule(r.id, { warnBefore: v ?? 0 })} />
              </Field>
              {r.kind === 'interval' ? (
                <Field label="Últ. realizado a" className="md:col-span-1">
                  <NumberInput value={r.lastDoneAt} onChange={(v) => setRule(r.id, { lastDoneAt: v })} />
                </Field>
              ) : (
                <label className="flex min-h-[44px] items-center gap-2 text-xs font-semibold md:col-span-1">
                  <input type="checkbox" className="h-5 w-5" checked={r.done} onChange={(e) => setRule(r.id, { done: e.target.checked })} /> Hecho
                </label>
              )}
              <div className="flex justify-end md:col-span-1">
                <button type="button" className="btn-ghost btn-sm text-red-600" onClick={() => set('maintenanceRules', d.maintenanceRules.filter((x) => x.id !== r.id))} aria-label="Eliminar regla">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
          <button
            type="button"
            className="btn-secondary btn-sm"
            onClick={() =>
              set('maintenanceRules', [
                ...d.maintenanceRules,
                { id: uid('r'), name: 'Nuevo servicio', metric: 'hours', kind: 'interval', value: 500, warnBefore: 50, lastDoneAt: d.currentHours, lastDoneDate: null, done: false },
              ])
            }
          >
            <Plus className="h-4 w-4" /> Agregar regla
          </button>
          <p className="text-xs text-slate-500">Las reglas se basan en el manual del fabricante. Amarillo = dentro del margen de aviso; Rojo = vencido.</p>
        </div>
      </div>
    </Modal>
  );
}
