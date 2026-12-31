import { useEffect, useState } from 'react';
import { errorMessage, useToast } from '../context/ToastContext';
import type { Payment, PaymentMethod } from '../types';
import { money, todayISO } from '../utils/format';
import { Field, Modal, NumberInput } from './ui';

/** Registro de pago / abono; lo usan facturas y cotizaciones. */
export function PaymentModal({ open, onClose, balance, onPay }: { open: boolean; onClose: () => void; balance: number; onPay: (p: Omit<Payment, 'id' | 'by'>) => Promise<void> }) {
  const toast = useToast();
  const [amount, setAmount] = useState<number | null>(null);
  const [method, setMethod] = useState<PaymentMethod>('Transferencia');
  const [reference, setReference] = useState('');
  const [date, setDate] = useState(todayISO());
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setAmount(balance);
    setReference('');
    setDate(todayISO());
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  async function pay() {
    setBusy(true);
    try {
      await onPay({ amount: amount ?? 0, method, reference, date });
      toast('Pago registrado');
      onClose();
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Registrar pago / abono"
      size="sm"
      footer={
        <>
          <button className="btn-secondary" onClick={onClose}>Cancelar</button>
          <button className="btn-primary" onClick={pay} disabled={busy}>{busy ? 'Guardando…' : 'Registrar'}</button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="rounded-xl bg-slate-50 p-3 text-sm">Saldo pendiente: <b>{money(balance)}</b></div>
        <Field label="Monto (RD$)">
          <NumberInput value={amount} onChange={setAmount} min={0} />
        </Field>
        <div className="flex gap-2">
          <button type="button" className="chip border-slate-300" onClick={() => setAmount(balance)}>Total</button>
          <button type="button" className="chip border-slate-300" onClick={() => setAmount(Math.round(balance * 50) / 100)}>50%</button>
        </div>
        <Field label="Método">
          <div className="grid grid-cols-2 gap-2">
            {(['Transferencia', 'Efectivo', 'Cheque', 'Tarjeta'] as PaymentMethod[]).map((m) => (
              <button key={m} type="button" onClick={() => setMethod(m)} className={`chip justify-center ${method === m ? 'border-navy-900 bg-navy-900 text-white' : 'border-slate-300 bg-white'}`}>{m}</button>
            ))}
          </div>
        </Field>
        <Field label="Referencia / N.º de cheque o transferencia">
          <input className="input" value={reference} onChange={(e) => setReference(e.target.value)} />
        </Field>
        <Field label="Fecha del pago">
          <input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}
