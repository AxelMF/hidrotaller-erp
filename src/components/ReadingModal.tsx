import { useEffect, useMemo, useState } from 'react';
import { Gauge, MessageCircle } from 'lucide-react';
import { Field, Modal, NumberInput } from './ui';
import { SearchSelect } from './SearchSelect';
import { useData } from '../context/DataContext';
import { errorMessage, useToast } from '../context/ToastContext';
import { recordReading } from '../services/operations';
import type { ReadingSource } from '../types';
import { fmtDateTime, num } from '../utils/format';
import { buildReadingRequestMessage, waLink } from '../utils/whatsapp';

/** Modal rápido para actualizar Km / Horas cuando el cliente envía el dato. */
export function ReadingModal({ open, onClose, equipmentId }: { open: boolean; onClose: () => void; equipmentId?: string }) {
  const { equipment, clientById, backend, by, settings } = useData();
  const toast = useToast();
  const [eqId, setEqId] = useState(equipmentId ?? '');
  const [km, setKm] = useState<number | null>(null);
  const [hours, setHours] = useState<number | null>(null);
  const [source, setSource] = useState<ReadingSource>('whatsapp');
  const [note, setNote] = useState('');
  const [correction, setCorrection] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setEqId(equipmentId ?? '');
      setKm(null);
      setHours(null);
      setNote('');
      setCorrection(false);
    }
  }, [open, equipmentId]);

  const eq = equipment.find((e) => e.id === eqId);
  const client = eq ? clientById.get(eq.clientId) : undefined;
  const options = useMemo(
    () =>
      equipment.map((e) => ({
        value: e.id,
        label: `${e.brand} ${e.model} · ${e.plateOrSerial}`,
        sub: `${clientById.get(e.clientId)?.name ?? ''}${e.ficha ? ' · Ficha ' + e.ficha : ''}`,
      })),
    [equipment, clientById],
  );

  const lower = eq && ((km != null && km < eq.currentKm) || (hours != null && hours < eq.currentHours));

  async function save() {
    if (!eq) return toast('Seleccione un equipo', 'error');
    if (km == null && hours == null) return toast('Indique kilometraje u horas', 'error');
    if (lower && !correction) return toast('La lectura es menor que la actual. Marque "Es una corrección" si es correcto.', 'error');
    setSaving(true);
    try {
      await recordReading(backend, eq.id, { km, hours, source, note: correction ? `Corrección. ${note}` : note }, by);
      toast('Lectura actualizada');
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
      title={
        <span className="flex items-center gap-2">
          <Gauge className="h-5 w-5 text-brand-600" /> Actualizar Horas / Km
        </span>
      }
      footer={
        <>
          <button className="btn-secondary" onClick={onClose}>
            Cancelar
          </button>
          <button className="btn-primary" onClick={save} disabled={saving}>
            {saving ? 'Guardando…' : 'Guardar lectura'}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        {!equipmentId && (
          <Field label="Equipo">
            <SearchSelect options={options} value={eqId} onChange={setEqId} placeholder="Buscar por placa, ficha, marca o cliente" />
          </Field>
        )}
        {eq && (
          <div className="rounded-xl bg-slate-50 p-3 text-sm">
            <div className="font-semibold text-navy-900">
              {eq.brand} {eq.model} · {eq.plateOrSerial}
            </div>
            <div className="text-slate-500">{client?.name}</div>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <div>
                <span className="text-xs text-slate-500">Km actual</span>
                <div className="text-lg font-bold">{num(eq.currentKm)} km</div>
              </div>
              <div>
                <span className="text-xs text-slate-500">Horas actuales</span>
                <div className="text-lg font-bold">{num(eq.currentHours)} h</div>
              </div>
            </div>
            <div className="mt-1 text-xs text-slate-500">Última actualización: {fmtDateTime(eq.lastUpdatedAt)}</div>
            {client?.phone && (
              <a className="btn-success btn-sm mt-3 w-full" href={waLink(client.phone, buildReadingRequestMessage(client, eq, settings))} target="_blank" rel="noreferrer">
                <MessageCircle className="h-4 w-4" /> Pedir lectura por WhatsApp
              </a>
            )}
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Nuevo Kilometraje (km)">
            <NumberInput value={km} onChange={setKm} placeholder={eq ? String(eq.currentKm) : ''} min={0} />
          </Field>
          <Field label="Nuevas Horas (h)">
            <NumberInput value={hours} onChange={setHours} placeholder={eq ? String(eq.currentHours) : ''} min={0} />
          </Field>
        </div>
        <Field label="¿Cómo se obtuvo el dato?">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {(['whatsapp', 'telefono', 'visita', 'otro'] as ReadingSource[]).map((s) => (
              <button key={s} type="button" onClick={() => setSource(s)} className={`chip justify-center ${source === s ? 'border-navy-900 bg-navy-900 text-white' : 'border-slate-300 bg-white'}`}>
                {{ whatsapp: 'WhatsApp', telefono: 'Teléfono', visita: 'Visita', otro: 'Otro', orden: 'Orden' }[s]}
              </button>
            ))}
          </div>
        </Field>
        <Field label="Nota (opcional)">
          <input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ej. foto del horómetro enviada por el chofer" />
        </Field>
        {lower && (
          <label className="flex items-center gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
            <input type="checkbox" className="h-5 w-5" checked={correction} onChange={(e) => setCorrection(e.target.checked)} />
            La lectura es menor que la registrada. Es una corrección.
          </label>
        )}
      </div>
    </Modal>
  );
}
