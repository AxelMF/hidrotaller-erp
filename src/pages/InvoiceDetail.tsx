import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Ban, FileDown, HandCoins, MessageCircle, Trash2 } from 'lucide-react';
import { useData } from '../context/DataContext';
import { useAuth } from '../context/AuthContext';
import { errorMessage, useToast } from '../context/ToastContext';
import { Card, EmptyState, Field, InfoRow, Modal, NumberInput, PageHeader } from '../components/ui';
import { InvoiceStatusBadge } from '../components/StatusBadges';
import { can } from '../config/permissions';
import { deletePayment, registerPayment, voidInvoice } from '../services/operations';
import { NCF_LABELS, type PaymentMethod } from '../types';
import { daysOverdue, invoiceStatus } from '../utils/invoice';
import { fmtDate, money, num, todayISO } from '../utils/format';
import { generateInvoicePdf } from '../utils/pdfGenerator';
import { buildReminderMessage, waLink } from '../utils/whatsapp';

export default function InvoiceDetailPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const toast = useToast();
  const { profile } = useAuth();
  const { invoices, clientById, workOrders, settings, backend, by } = useData();
  const [payOpen, setPayOpen] = useState(false);
  const [amount, setAmount] = useState<number | null>(null);
  const [method, setMethod] = useState<PaymentMethod>('Transferencia');
  const [reference, setReference] = useState('');
  const [date, setDate] = useState(todayISO());
  const [busy, setBusy] = useState(false);

  const inv = invoices.find((i) => i.id === id);
  if (!inv) return <EmptyState title="Factura no encontrada"><Link className="btn-secondary" to="/facturas">Volver</Link></EmptyState>;
  const client = clientById.get(inv.clientId);
  const st = invoiceStatus(inv);
  const orders = workOrders.filter((w) => inv.workOrderIds.includes(w.id));

  function openPay() {
    setAmount(inv!.balance);
    setReference('');
    setDate(todayISO());
    setPayOpen(true);
  }

  async function pay() {
    if (!inv) return;
    setBusy(true);
    try {
      await registerPayment(backend, inv.id, { amount: amount ?? 0, method, reference, date }, by);
      toast('Pago registrado');
      setPayOpen(false);
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function removePayment(pid: string) {
    if (!inv || !confirm('¿Eliminar este pago?')) return;
    try {
      await deletePayment(backend, inv.id, pid);
      toast('Pago eliminado');
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  }

  async function annul() {
    if (!inv) return;
    const reason = prompt('Motivo de la anulación (se reporta en el formato 608):');
    if (!reason) return;
    try {
      await voidInvoice(backend, inv.id, reason);
      toast('Factura anulada. Las órdenes vuelven a estar disponibles para facturar.');
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  }

  return (
    <div className="space-y-5">
      <button className="btn-ghost btn-sm -ml-2" onClick={() => nav(-1)}>
        <ArrowLeft className="h-4 w-4" /> Volver
      </button>
      <PageHeader
        title={<span className="font-mono">{inv.ncf}</span>}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            {NCF_LABELS[inv.ncfType]} · {inv.clientName} <InvoiceStatusBadge status={st} />
            {st === 'Vencida' && <span className="font-semibold text-red-600">{daysOverdue(inv)} días de atraso</span>}
          </span>
        }
        actions={
          <>
            <button className="btn-primary" onClick={() => generateInvoicePdf(inv, client, settings).catch((e) => toast(errorMessage(e), 'error'))}>
              <FileDown className="h-4 w-4" /> Descargar PDF
            </button>
            {client?.phone && st !== 'Pagada' && st !== 'Anulada' && (
              <a className="btn-success" href={waLink(client.phone, buildReminderMessage(client, invoices, settings))} target="_blank" rel="noreferrer">
                <MessageCircle className="h-4 w-4" /> Recordatorio WhatsApp
              </a>
            )}
            {can(profile?.role, 'registerPayment') && inv.balance > 0 && st !== 'Anulada' && (
              <button className="btn-dark" onClick={openPay}>
                <HandCoins className="h-4 w-4" /> Registrar pago
              </button>
            )}
          </>
        }
      />

      <div className="grid gap-5 xl:grid-cols-3">
        <Card title="Datos">
          <InfoRow label="Cliente">{client ? <Link className="underline" to={`/clientes/${client.id}`}>{inv.clientName}</Link> : inv.clientName}</InfoRow>
          <InfoRow label="RNC / Cédula">{inv.clientRnc}</InfoRow>
          <InfoRow label="Emisión">{fmtDate(inv.issueDate)}</InfoRow>
          <InfoRow label="Vencimiento">{fmtDate(inv.dueDate)}</InfoRow>
          <InfoRow label="Condición">{inv.creditDays === 0 ? 'Contado' : `${inv.creditDays} días`}</InfoRow>
          <InfoRow label="Emitida por">{inv.createdBy}</InfoRow>
          {orders.length > 0 && (
            <InfoRow label="Órdenes">
              {orders.map((o) => (
                <Link key={o.id} to={`/ordenes/${o.id}`} className="block font-mono text-xs underline">{o.orderNumber}</Link>
              ))}
            </InfoRow>
          )}
          {inv.notes && <p className="mt-2 whitespace-pre-line rounded-xl bg-slate-50 p-3 text-xs">{inv.notes}</p>}
        </Card>

        <Card title="Detalle" className="xl:col-span-2">
          <div className="table-wrap">
            <table className="tbl">
              <thead>
                <tr><th>Descripción</th><th className="text-right">Cant.</th><th className="text-right">Precio</th><th className="text-right">Importe</th></tr>
              </thead>
              <tbody>
                {inv.items.map((it, i) => (
                  <tr key={i}>
                    <td>{it.description}{!it.taxable && <span className="ml-1 text-[11px] text-slate-500">(exento)</span>}</td>
                    <td className="text-right">{num(it.quantity)}</td>
                    <td className="text-right">{money(it.unitPrice)}</td>
                    <td className="text-right">{money(it.quantity * it.unitPrice)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="ml-auto mt-4 max-w-xs space-y-1 text-sm">
            <div className="flex justify-between"><span className="text-slate-500">Subtotal</span><span>{money(inv.subtotal)}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">ITBIS</span><span>{money(inv.itbis)}</span></div>
            <div className="flex justify-between border-t pt-1 text-lg font-bold"><span>Total</span><span>{money(inv.total)}</span></div>
            <div className="flex justify-between text-emerald-700"><span>Pagado</span><span>{money(inv.amountPaid)}</span></div>
            <div className="flex justify-between text-lg font-bold text-navy-900"><span>Saldo</span><span>{money(inv.balance)}</span></div>
          </div>
        </Card>
      </div>

      <Card title={`Pagos / abonos (${inv.payments.length})`}>
        {inv.payments.length === 0 ? (
          <EmptyState title="Sin pagos registrados" />
        ) : (
          <div className="table-wrap">
            <table className="tbl">
              <thead><tr><th>Fecha</th><th>Método</th><th>Referencia</th><th>Registró</th><th className="text-right">Monto</th><th /></tr></thead>
              <tbody>
                {inv.payments.map((p) => (
                  <tr key={p.id}>
                    <td>{fmtDate(p.date)}</td>
                    <td>{p.method}</td>
                    <td>{p.reference || '—'}</td>
                    <td className="text-xs">{p.by}</td>
                    <td className="text-right font-semibold">{money(p.amount)}</td>
                    <td className="text-right">
                      {can(profile?.role, 'voidInvoice') && (
                        <button className="btn-ghost btn-sm text-red-600" onClick={() => removePayment(p.id)} aria-label="Eliminar pago"><Trash2 className="h-4 w-4" /></button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {can(profile?.role, 'voidInvoice') && st !== 'Anulada' && (
        <button className="btn-ghost btn-sm text-red-600" onClick={annul}>
          <Ban className="h-4 w-4" /> Anular factura
        </button>
      )}

      <Modal
        open={payOpen}
        onClose={() => setPayOpen(false)}
        title="Registrar pago / abono"
        size="sm"
        footer={
          <>
            <button className="btn-secondary" onClick={() => setPayOpen(false)}>Cancelar</button>
            <button className="btn-primary" onClick={pay} disabled={busy}>{busy ? 'Guardando…' : 'Registrar'}</button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="rounded-xl bg-slate-50 p-3 text-sm">Saldo pendiente: <b>{money(inv.balance)}</b></div>
          <Field label="Monto (RD$)">
            <NumberInput value={amount} onChange={setAmount} min={0} />
          </Field>
          <div className="flex gap-2">
            <button type="button" className="chip border-slate-300" onClick={() => setAmount(inv.balance)}>Total</button>
            <button type="button" className="chip border-slate-300" onClick={() => setAmount(Math.round(inv.balance * 50) / 100)}>50%</button>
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
    </div>
  );
}
