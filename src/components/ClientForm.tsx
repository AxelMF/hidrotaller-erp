import { useEffect, useState } from 'react';
import { Field, Modal } from './ui';
import { useData } from '../context/DataContext';
import { errorMessage, useToast } from '../context/ToastContext';
import { saveClient } from '../services/operations';
import { NCF_LABELS, type Client, type NcfType } from '../types';

type Draft = Omit<Client, 'id' | 'createdAt'> & { id?: string; createdAt?: string };

const EMPTY: Draft = { name: '', rncOrCedula: '', phone: '', email: '', address: '', contactName: '', creditDays: 30, ncfTypeDefault: 'B01', notes: '' };

export function ClientForm({ open, onClose, client, onSaved }: { open: boolean; onClose: () => void; client?: Client | null; onSaved?: (id: string) => void }) {
  const { backend } = useData();
  const toast = useToast();
  const [d, setD] = useState<Draft>(EMPTY);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) setD(client ? { ...client } : EMPTY);
  }, [open, client]);

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((p) => ({ ...p, [k]: v }));

  async function save() {
    if (!d.name.trim()) return toast('El nombre o razón social es obligatorio', 'error');
    const digits = d.rncOrCedula.replace(/\D/g, '');
    if (d.ncfTypeDefault === 'B01' && ![9, 11].includes(digits.length)) return toast('Para crédito fiscal (B01) indique un RNC (9 dígitos) o cédula (11 dígitos) válido', 'error');
    setSaving(true);
    try {
      const id = await saveClient(backend, d);
      toast(client ? 'Cliente actualizado' : 'Cliente creado');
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
      title={client ? 'Editar cliente' : 'Nuevo cliente'}
      size="lg"
      footer={
        <>
          <button className="btn-secondary" onClick={onClose}>
            Cancelar
          </button>
          <button className="btn-primary" onClick={save} disabled={saving}>
            {saving ? 'Guardando…' : 'Guardar'}
          </button>
        </>
      }
    >
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Nombre / Razón social" className="md:col-span-2">
          <input className="input" value={d.name} onChange={(e) => set('name', e.target.value)} autoFocus />
        </Field>
        <Field label="RNC o Cédula">
          <input className="input" value={d.rncOrCedula} onChange={(e) => set('rncOrCedula', e.target.value)} placeholder="1-31-22334-5 / 001-1234567-8" inputMode="numeric" />
        </Field>
        <Field label="Persona de contacto">
          <input className="input" value={d.contactName} onChange={(e) => set('contactName', e.target.value)} />
        </Field>
        <Field label="Teléfono / WhatsApp">
          <input className="input" value={d.phone} onChange={(e) => set('phone', e.target.value)} placeholder="(809) 555-0000" inputMode="tel" />
        </Field>
        <Field label="Correo">
          <input className="input" type="email" value={d.email} onChange={(e) => set('email', e.target.value)} />
        </Field>
        <Field label="Dirección" className="md:col-span-2">
          <input className="input" value={d.address} onChange={(e) => set('address', e.target.value)} />
        </Field>
        <Field label="Días de crédito">
          <div className="grid grid-cols-5 gap-1">
            {[0, 15, 30, 45, 60].map((n) => (
              <button type="button" key={n} onClick={() => set('creditDays', n)} className={`chip justify-center ${d.creditDays === n ? 'border-navy-900 bg-navy-900 text-white' : 'border-slate-300 bg-white'}`}>
                {n === 0 ? 'Contado' : n}
              </button>
            ))}
          </div>
        </Field>
        <Field label="Tipo de NCF por defecto">
          <select className="input" value={d.ncfTypeDefault} onChange={(e) => set('ncfTypeDefault', e.target.value as NcfType)}>
            {Object.entries(NCF_LABELS).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Notas" className="md:col-span-2">
          <textarea className="input min-h-[80px]" value={d.notes} onChange={(e) => set('notes', e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}
