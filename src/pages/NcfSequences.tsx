import { useState } from 'react';
import { Pencil, Plus, ShieldCheck } from 'lucide-react';
import { useData } from '../context/DataContext';
import { useAuth } from '../context/AuthContext';
import { errorMessage, useToast } from '../context/ToastContext';
import { Badge, EmptyState, Field, Modal, NumberInput, PageHeader } from '../components/ui';
import { can } from '../config/permissions';
import { saveSequence } from '../services/operations';
import { NCF_LABELS, type NcfSequence, type NcfType } from '../types';
import { addDays, fmtDate, num, todayISO } from '../utils/format';
import { formatNcf, sequenceStatus } from '../utils/invoice';

type Draft = Omit<NcfSequence, 'id' | 'createdAt'> & { id?: string; createdAt?: string };
const EMPTY: Draft = { type: 'B01', prefix: 'B01', startNumber: 1, endNumber: 100, currentNumber: 0, expirationDate: addDays(todayISO(), 365), active: true, description: '' };

export default function NcfPage() {
  const { ncfSequences, invoices, backend } = useData();
  const { profile } = useAuth();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [d, setD] = useState<Draft>(EMPTY);
  const editable = can(profile?.role, 'editNcf');

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((p) => ({ ...p, [k]: v }));

  function edit(s?: NcfSequence) {
    setD(s ? { ...s } : EMPTY);
    setOpen(true);
  }

  async function save() {
    try {
      await saveSequence(backend, d);
      toast('Secuencia guardada');
      setOpen(false);
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  }

  async function toggle(s: NcfSequence) {
    try {
      await backend.update('ncfSequences', s.id, { active: !s.active });
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  }

  const sorted = [...ncfSequences].sort((a, b) => a.type.localeCompare(b.type) || a.expirationDate.localeCompare(b.expirationDate));

  return (
    <div>
      <PageHeader
        title="Secuencias de NCF"
        subtitle="Rangos de comprobantes autorizados por la DGII"
        icon={ShieldCheck}
        actions={editable && <button className="btn-primary" onClick={() => edit()}><Plus className="h-5 w-5" /> Nueva secuencia</button>}
      />
      {sorted.length === 0 ? (
        <div className="card"><EmptyState title="No hay secuencias registradas" /></div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {sorted.map((s) => {
            const st = sequenceStatus(s);
            const pct = st.total ? (st.used / st.total) * 100 : 0;
            const issued = invoices.filter((i) => i.sequenceId === s.id).length;
            return (
              <div key={s.id} className={`card p-4 ${!s.active ? 'opacity-60' : ''}`}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-lg font-extrabold text-navy-900">{NCF_LABELS[s.type]}</div>
                    <div className="font-mono text-xs text-slate-500">{formatNcf(s.prefix, s.startNumber)} → {formatNcf(s.prefix, s.endNumber)}</div>
                    {s.description && <div className="text-xs text-slate-500">{s.description}</div>}
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <Badge color={!s.active ? 'gray' : st.level === 'due' ? 'red' : st.level === 'warn' ? 'yellow' : 'green'}>{!s.active ? 'Inactiva' : st.level === 'ok' ? 'Disponible' : st.messages[0]}</Badge>
                    {st.messages.slice(1).map((m) => <Badge key={m} color="yellow">{m}</Badge>)}
                  </div>
                </div>
                <div className="mt-3 h-3 overflow-hidden rounded-full bg-slate-100">
                  <div className={`h-full ${pct > 90 ? 'bg-red-500' : pct > 75 ? 'bg-amber-400' : 'bg-emerald-500'}`} style={{ width: `${pct}%` }} />
                </div>
                <div className="mt-2 grid grid-cols-3 gap-2 text-center text-xs">
                  <div><div className="text-slate-500">Usados</div><div className="text-base font-bold">{num(st.used)}</div></div>
                  <div><div className="text-slate-500">Disponibles</div><div className="text-base font-bold">{num(st.remaining)}</div></div>
                  <div><div className="text-slate-500">Vence</div><div className="text-sm font-bold">{fmtDate(s.expirationDate)}</div></div>
                </div>
                <div className="mt-2 text-xs text-slate-500">Próximo: <span className="font-mono font-bold text-navy-900">{st.nextNcf ?? '—'}</span> · {issued} facturas emitidas en el sistema</div>
                {editable && (
                  <div className="mt-3 flex gap-2">
                    <button className="btn-secondary btn-sm" onClick={() => edit(s)}><Pencil className="h-4 w-4" /> Editar</button>
                    <button className="btn-ghost btn-sm" onClick={() => toggle(s)}>{s.active ? 'Desactivar' : 'Activar'}</button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={d.id ? 'Editar secuencia' : 'Nueva secuencia NCF'}
        footer={<><button className="btn-secondary" onClick={() => setOpen(false)}>Cancelar</button><button className="btn-primary" onClick={save}>Guardar</button></>}
      >
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Tipo">
            <select className="input" value={d.type} onChange={(e) => setD((p) => ({ ...p, type: e.target.value as NcfType, prefix: e.target.value }))}>
              {Object.entries(NCF_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </Field>
          <Field label="Prefijo"><input className="input font-mono" value={d.prefix} onChange={(e) => set('prefix', e.target.value.toUpperCase())} /></Field>
          <Field label="Número inicial"><NumberInput value={d.startNumber} onChange={(v) => set('startNumber', v ?? 1)} min={1} /></Field>
          <Field label="Número final"><NumberInput value={d.endNumber} onChange={(v) => set('endNumber', v ?? 1)} min={1} /></Field>
          <Field label="Último número utilizado" hint="Use (inicial − 1) si aún no se ha emitido ninguno"><NumberInput value={d.currentNumber} onChange={(v) => set('currentNumber', v ?? 0)} min={0} /></Field>
          <Field label="Fecha de vencimiento"><input type="date" className="input" value={d.expirationDate} onChange={(e) => set('expirationDate', e.target.value)} /></Field>
          <Field label="Descripción / N.º de autorización" className="md:col-span-2"><input className="input" value={d.description} onChange={(e) => set('description', e.target.value)} /></Field>
          <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" className="h-5 w-5" checked={d.active} onChange={(e) => set('active', e.target.checked)} /> Activa</label>
        </div>
        <p className="mt-3 rounded-xl bg-slate-50 p-3 text-xs text-slate-600">Vista previa: {formatNcf(d.prefix, d.startNumber)} … {formatNcf(d.prefix, d.endNumber)} · próximo {formatNcf(d.prefix, d.currentNumber + 1)}</p>
      </Modal>
    </div>
  );
}
