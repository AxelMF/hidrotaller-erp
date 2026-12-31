import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, FileDown, HandCoins, MessageCircle, Pencil, Receipt, Trash2, XCircle } from 'lucide-react';
import { useData } from '../context/DataContext';
import { useAuth } from '../context/AuthContext';
import { errorMessage, useToast } from '../context/ToastContext';
import { Card, EmptyState, Field, InfoRow, Modal, NumberInput, PageHeader } from '../components/ui';
import { PaymentModal } from '../components/PaymentModal';
import { QuoteStatusBadge } from '../components/StatusBadges';
import { can } from '../config/permissions';
import { changeQuotePayment, createInvoice, deleteQuote, setQuoteStatus } from '../services/operations';
import { NCF_LABELS, type NcfType } from '../types';
import { addDays, fmtDate, money, num, todayISO } from '../utils/format';
import { pickSequence, sequenceStatus } from '../utils/invoice';
import { generateQuotePdf } from '../utils/pdfGenerator';
import { quoteState } from '../utils/quote';
import { buildQuoteMessage, waLink } from '../utils/whatsapp';

const NCF_CHOICES: [NcfType, string, string][] = [
  ['B01', 'Con comprobante', 'Crédito fiscal (B01)'],
  ['B02', 'Consumidor final', 'Consumo (B02)'],
  ['B14', 'Régimen especial', 'Zona franca y otros (B14)'],
  ['B15', 'Gubernamental', 'Instituciones del Estado (B15)'],
];

export default function QuoteDetailPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const toast = useToast();
  const { profile } = useAuth();
  const role = profile?.role;
  const { quotes, invoices, clientById, equipmentById, workOrders, ncfSequences, settings, backend, by } = useData();
  const [payOpen, setPayOpen] = useState(false);
  const [invOpen, setInvOpen] = useState(false);
  const [ncfType, setNcfType] = useState<NcfType>('B01');
  const [issueDate, setIssueDate] = useState(todayISO());
  const [creditDays, setCreditDays] = useState(0);
  const [busy, setBusy] = useState(false);

  const q = quotes.find((x) => x.id === id);
  if (!q) return <EmptyState title="Cotización no encontrada"><Link className="btn-secondary" to="/cotizaciones">Volver</Link></EmptyState>;
  const client = clientById.get(q.clientId);
  const eq = q.equipmentId ? equipmentById.get(q.equipmentId) : undefined;
  const st = quoteState(q);
  const invoice = q.invoiceId ? invoices.find((i) => i.id === q.invoiceId) : undefined;
  const open = !q.invoiceId && q.status !== 'Rechazada';
  const paid = q.balance <= 0.009;

  const seq = pickSequence(ncfSequences, ncfType, issueDate);
  const nextNcf = seq ? sequenceStatus(seq, issueDate).nextNcf : null;
  const rncOk = ncfType === 'B02' || [9, 11].includes((client?.rncOrCedula ?? '').replace(/\D/g, '').length);

  async function run(fn: () => Promise<unknown>, ok: string) {
    setBusy(true);
    try {
      await fn();
      toast(ok);
      return true;
    } catch (e) {
      toast(errorMessage(e), 'error');
      return false;
    } finally {
      setBusy(false);
    }
  }

  function openInvoice() {
    setNcfType(client?.ncfTypeDefault ?? 'B02');
    setCreditDays(paid ? 0 : client?.creditDays ?? 0);
    setIssueDate(todayISO());
    setInvOpen(true);
  }

  async function toInvoice() {
    if (!q || !seq || !nextNcf) return;
    let invId = '';
    const ok = await run(async () => {
      invId = await createInvoice(
        backend,
        { clientId: q.clientId, ncfType, sequenceId: seq.id, issueDate, creditDays, workOrderIds: [], items: [], notes: [`Cotización N.º ${q.quoteNumber}`, q.ficha && `Ficha: ${q.ficha}`, q.notes].filter(Boolean).join('\n'), itbisRate: q.itbisRate },
        by,
        q.id,
      );
    }, 'Factura emitida');
    if (ok) nav(`/facturas/${invId}`);
  }

  async function remove() {
    if (!q || !confirm(`¿Eliminar la cotización ${q.quoteNumber}?`)) return;
    if (await run(() => deleteQuote(backend, q), 'Cotización eliminada')) nav('/cotizaciones');
  }

  return (
    <div className="space-y-5">
      <button className="btn-ghost btn-sm -ml-2" onClick={() => nav(-1)}>
        <ArrowLeft className="h-4 w-4" /> Volver
      </button>
      <PageHeader
        title={`Cotización ${q.quoteNumber}`}
        subtitle={<span className="flex flex-wrap items-center gap-2">{q.clientName} <QuoteStatusBadge status={st} /></span>}
        actions={
          <>
            <button className="btn-primary" onClick={() => generateQuotePdf(q, settings).catch((e) => toast(errorMessage(e), 'error'))}>
              <FileDown className="h-4 w-4" /> Descargar PDF
            </button>
            {client?.phone && open && (
              <a className="btn-success" href={waLink(client.phone, buildQuoteMessage(client, q, settings))} target="_blank" rel="noreferrer" title="Abre el mensaje; adjunte el PDF descargado">
                <MessageCircle className="h-4 w-4" /> WhatsApp
              </a>
            )}
            {open && q.status === 'Pendiente' && can(role, 'editQuote') && (
              <button className="btn-secondary" disabled={busy} onClick={() => run(() => setQuoteStatus(backend, q.id, 'Aprobada'), 'Cotización aprobada')}>
                <CheckCircle2 className="h-4 w-4" /> Aprobada por el cliente
              </button>
            )}
            {open && !paid && can(role, 'registerPayment') && (
              <button className="btn-dark" onClick={() => setPayOpen(true)}>
                <HandCoins className="h-4 w-4" /> Registrar pago
              </button>
            )}
            {open && can(role, 'createInvoice') && (
              <button className={paid ? 'btn-success' : 'btn-secondary'} onClick={openInvoice}>
                <Receipt className="h-4 w-4" /> Pasar a factura
              </button>
            )}
            {open && can(role, 'editQuote') && (
              <Link className="btn-secondary" to={`/cotizaciones/${q.id}/editar`}><Pencil className="h-4 w-4" /> Editar</Link>
            )}
          </>
        }
      />

      {open && paid && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm font-semibold text-emerald-900">Cotización pagada. Ya puede pasarla a factura con comprobante o como consumidor final.</div>
      )}

      <div className="grid gap-5 xl:grid-cols-3">
        <Card title="Datos">
          <InfoRow label="Cliente">{client ? <Link className="underline" to={`/clientes/${client.id}`}>{q.clientName}</Link> : q.clientName}</InfoRow>
          <InfoRow label="RNC / Cédula">{q.clientRnc}</InfoRow>
          <InfoRow label="Equipo">{eq ? `${eq.brand} ${eq.model}` : ''}</InfoRow>
          <InfoRow label="Ficha">{q.ficha}</InfoRow>
          <InfoRow label="Fecha">{fmtDate(q.issueDate)}</InfoRow>
          <InfoRow label="Válida hasta">{fmtDate(q.validUntil)}</InfoRow>
          <InfoRow label="Hecha por">{q.createdBy}</InfoRow>
          {q.workOrderIds.length > 0 && (
            <InfoRow label="Órdenes">
              {workOrders.filter((w) => q.workOrderIds.includes(w.id)).map((w) => <Link key={w.id} to={`/ordenes/${w.id}`} className="block font-mono text-xs underline">{w.orderNumber}</Link>)}
            </InfoRow>
          )}
          {invoice && <InfoRow label="Factura"><Link className="font-mono underline" to={`/facturas/${invoice.id}`}>{invoice.ncf}</Link></InfoRow>}
          {q.notes && <p className="mt-2 whitespace-pre-line rounded-xl bg-slate-50 p-3 text-xs">{q.notes}</p>}
        </Card>

        <Card title="Detalle" className="xl:col-span-2">
          <div className="table-wrap">
            <table className="tbl">
              <thead><tr><th>Código</th><th>Descripción</th><th className="text-right">Cant.</th><th className="text-right">Precio</th><th className="text-right">Importe</th></tr></thead>
              <tbody>
                {q.items.map((it, i) => (
                  <tr key={i}>
                    <td className="font-mono text-xs">{it.code}</td>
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
            <div className="flex justify-between"><span className="text-slate-500">Subtotal</span><span>{money(q.subtotal)}</span></div>
            {q.discount > 0 && <div className="flex justify-between"><span className="text-slate-500">Descuento ({q.discountPct}%)</span><span>-{money(q.discount)}</span></div>}
            <div className="flex justify-between"><span className="text-slate-500">ITBIS</span><span>{money(q.itbis)}</span></div>
            <div className="flex justify-between border-t pt-1 text-lg font-bold"><span>Total</span><span>{money(q.total)}</span></div>
            <div className="flex justify-between text-emerald-700"><span>Pagado</span><span>{money(q.amountPaid)}</span></div>
            <div className="flex justify-between font-bold"><span>Pendiente</span><span>{money(q.balance)}</span></div>
          </div>
        </Card>
      </div>

      {q.payments.length > 0 && (
        <Card title={`Pagos (${q.payments.length})`}>
          <div className="table-wrap">
            <table className="tbl">
              <thead><tr><th>Fecha</th><th>Método</th><th>Referencia</th><th>Registró</th><th className="text-right">Monto</th><th /></tr></thead>
              <tbody>
                {q.payments.map((p) => (
                  <tr key={p.id}>
                    <td>{fmtDate(p.date)}</td>
                    <td>{p.method}</td>
                    <td>{p.reference || '—'}</td>
                    <td className="text-xs">{p.by}</td>
                    <td className="text-right font-semibold">{money(p.amount)}</td>
                    <td className="text-right">
                      {open && can(role, 'voidInvoice') && (
                        <button className="btn-ghost btn-sm text-red-600" aria-label="Eliminar pago" onClick={() => confirm('¿Eliminar este pago?') && run(() => changeQuotePayment(backend, q.id, { removeId: p.id }, by), 'Pago eliminado')}>
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {can(role, 'editQuote') && !q.invoiceId && (
        <div className="flex flex-wrap gap-2">
          {q.status === 'Rechazada' ? (
            <button className="btn-ghost btn-sm" disabled={busy} onClick={() => run(() => setQuoteStatus(backend, q.id, 'Pendiente'), 'Cotización reabierta')}>Reabrir cotización</button>
          ) : (
            q.amountPaid === 0 && (
              <button className="btn-ghost btn-sm" disabled={busy} onClick={() => run(() => setQuoteStatus(backend, q.id, 'Rechazada'), 'Cotización marcada como rechazada')}>
                <XCircle className="h-4 w-4" /> Rechazada por el cliente
              </button>
            )
          )}
          {q.amountPaid === 0 && <button className="btn-ghost btn-sm text-red-600" onClick={remove}><Trash2 className="h-4 w-4" /> Eliminar</button>}
        </div>
      )}

      <PaymentModal open={payOpen} onClose={() => setPayOpen(false)} balance={q.balance} onPay={(p) => changeQuotePayment(backend, q.id, { add: p }, by)} />

      <Modal
        open={invOpen}
        onClose={() => setInvOpen(false)}
        title="Pasar a factura"
        footer={
          <>
            <button className="btn-secondary" onClick={() => setInvOpen(false)}>Cancelar</button>
            <button className="btn-primary" onClick={toInvoice} disabled={busy || !nextNcf || !rncOk}>{busy ? 'Emitiendo…' : `Emitir factura ${money(q.total)}`}</button>
          </>
        }
      >
        <div className="space-y-4">
          {!paid && (
            <div className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">Esta cotización <b>aún no está pagada</b>. La factura saldrá con {money(q.balance)} por cobrar.</div>
          )}
          <div>
            <span className="label">Tipo de factura</span>
            <div className="grid grid-cols-2 gap-2">
              {NCF_CHOICES.map(([t, l, sub]) => (
                <button key={t} type="button" title={NCF_LABELS[t]} onClick={() => setNcfType(t)} className={`rounded-xl border p-3 text-left ${ncfType === t ? 'border-navy-900 bg-navy-900 text-white' : 'border-slate-300 bg-white'}`}>
                  <span className="block text-sm font-bold">{l}</span>
                  <span className={`block text-xs ${ncfType === t ? 'text-slate-300' : 'text-slate-500'}`}>{sub}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Fecha de emisión"><input type="date" className="input" value={issueDate} onChange={(e) => setIssueDate(e.target.value)} /></Field>
            {!paid && <Field label="Días de crédito" hint={`Vence: ${fmtDate(addDays(issueDate, creditDays))}`}><NumberInput value={creditDays} onChange={(v) => setCreditDays(v ?? 0)} min={0} /></Field>}
          </div>
          <div className="rounded-xl bg-slate-50 p-3 text-sm">NCF a asignar: <b className="font-mono">{nextNcf ?? '—'}</b></div>
          {!nextNcf && <div className="rounded-xl bg-red-50 p-3 text-sm text-red-800">No hay secuencia {ncfType} activa y disponible. Regístrela en Secuencias NCF.</div>}
          {!rncOk && <div className="rounded-xl bg-red-50 p-3 text-sm text-red-800">El cliente no tiene RNC/Cédula válido, requerido para {ncfType}.</div>}
        </div>
      </Modal>
    </div>
  );
}
