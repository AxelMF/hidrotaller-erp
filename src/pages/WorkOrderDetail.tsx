import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, FileDown, FileText, Pencil, Receipt, Trash2 } from 'lucide-react';
import { useData } from '../context/DataContext';
import { useAuth } from '../context/AuthContext';
import { errorMessage, useToast } from '../context/ToastContext';
import { Card, EmptyState, InfoRow, Modal, PageHeader } from '../components/ui';
import { UrgencyBadge, WorkOrderStatusBadge } from '../components/StatusBadges';
import { can } from '../config/permissions';
import { deleteWorkOrder, setWorkOrderStatus } from '../services/operations';
import { generateWorkOrderPdf } from '../utils/pdfGenerator';
import { fmtDate, fmtDateTime, money, num } from '../utils/format';
import type { Photo } from '../types';

export default function WorkOrderDetailPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const toast = useToast();
  const { profile } = useAuth();
  const { workOrders, clientById, equipmentById, invoices, quotes, settings, backend } = useData();
  const [pdfBusy, setPdfBusy] = useState(false);
  const [viewer, setViewer] = useState<Photo | null>(null);
  const wo = workOrders.find((w) => w.id === id);
  if (!wo) return <EmptyState title="Orden no encontrada"><Link className="btn-secondary" to="/ordenes">Volver</Link></EmptyState>;

  const client = clientById.get(wo.clientId);
  const eq = equipmentById.get(wo.equipmentId);
  const invoice = wo.invoiceId ? invoices.find((i) => i.id === wo.invoiceId) : undefined;
  const partsTotal = wo.partsUsed.reduce((s, p) => s + p.quantity * p.unitPrice, 0);
  const editable = can(profile?.role, 'editWorkOrder');

  async function pdf(includePrices: boolean) {
    if (!wo) return;
    setPdfBusy(true);
    try {
      await generateWorkOrderPdf(wo, client, eq, settings, { includePrices });
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setPdfBusy(false);
    }
  }

  async function complete() {
    if (!wo) return;
    try {
      await setWorkOrderStatus(backend, wo.id, 'Completado');
      toast('Orden marcada como completada');
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  }

  async function remove() {
    if (!wo || !confirm(`¿Eliminar la orden ${wo.orderNumber}? El stock de repuestos se devolverá al inventario.`)) return;
    try {
      await deleteWorkOrder(backend, wo, quotes);
      toast('Orden eliminada');
      nav('/ordenes');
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
        title={wo.orderNumber}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            {fmtDate(wo.date)} · {wo.technician} <WorkOrderStatusBadge status={wo.status} /> <UrgencyBadge level={wo.urgencyLevel} />
          </span>
        }
        actions={
          <>
            <button className="btn-primary" onClick={() => pdf(false)} disabled={pdfBusy}>
              <FileDown className="h-4 w-4" /> {pdfBusy ? 'Generando…' : 'Informe técnico PDF'}
            </button>
            <button className="btn-secondary" onClick={() => pdf(true)} disabled={pdfBusy}>
              <FileDown className="h-4 w-4" /> PDF con precios
            </button>
            {editable && wo.status === 'En Proceso' && (
              <button className="btn-success" onClick={complete}>
                <CheckCircle2 className="h-4 w-4" /> Completar
              </button>
            )}
            {can(profile?.role, 'editQuote') && !wo.invoiceId && (
              <Link className="btn-secondary" to={`/cotizaciones/nueva?clientId=${wo.clientId}&wo=${wo.id}`}>
                <FileText className="h-4 w-4" /> Cotizar
              </Link>
            )}
            {can(profile?.role, 'createInvoice') && !wo.invoiceId && (
              <Link className="btn-dark" to={`/facturas/nueva?clientId=${wo.clientId}&wo=${wo.id}`}>
                <Receipt className="h-4 w-4" /> Facturar
              </Link>
            )}
            {editable && (
              <Link className="btn-secondary" to={`/ordenes/${wo.id}/editar`}>
                <Pencil className="h-4 w-4" /> Editar
              </Link>
            )}
          </>
        }
      />

      <div className="grid gap-5 xl:grid-cols-3">
        <Card title="Cliente y equipo">
          <InfoRow label="Cliente">{client ? <Link className="underline" to={`/clientes/${client.id}`}>{client.name}</Link> : '—'}</InfoRow>
          <InfoRow label="Equipo">{eq ? <Link className="underline" to={`/equipos/${eq.id}`}>{eq.brand} {eq.model}</Link> : '—'}</InfoRow>
          <InfoRow label="Placa / Ficha">{eq ? `${eq.plateOrSerial}${eq.ficha ? ' · ' + eq.ficha : ''}` : '—'}</InfoRow>
          <InfoRow label="Km al servicio">{wo.recordedKm != null ? `${num(wo.recordedKm)} km` : '—'}</InfoRow>
          <InfoRow label="Horas al servicio">{wo.recordedHours != null ? `${num(wo.recordedHours)} h` : '—'}</InfoRow>
          <InfoRow label="Factura">{invoice ? <Link className="font-mono underline" to={`/facturas/${invoice.id}`}>{invoice.ncf}</Link> : 'Sin facturar'}</InfoRow>
          <InfoRow label="Actualizado">{fmtDateTime(wo.updatedAt)}</InfoRow>
        </Card>

        <Card title="Trabajo realizado" className="xl:col-span-2">
          <p className="whitespace-pre-line text-sm text-slate-800">{wo.workDescription || '—'}</p>
          <div className={`mt-4 rounded-xl border-l-4 p-3 ${wo.urgencyLevel === 'Crítica' ? 'border-red-500 bg-red-50' : wo.urgencyLevel === 'Media' ? 'border-amber-400 bg-amber-50' : 'border-emerald-500 bg-emerald-50'}`}>
            <div className="text-xs font-bold uppercase text-slate-600">Hallazgos · urgencia {wo.urgencyLevel}</div>
            <p className="whitespace-pre-line text-sm">{wo.findings || '—'}</p>
          </div>
          <div className="mt-3">
            <div className="text-xs font-bold uppercase text-slate-500">Recomendaciones</div>
            <p className="whitespace-pre-line text-sm">{wo.recommendations || '—'}</p>
          </div>
          {wo.observations && (
            <div className="mt-3">
              <div className="text-xs font-bold uppercase text-slate-500">Observaciones</div>
              <p className="whitespace-pre-line text-sm">{wo.observations}</p>
            </div>
          )}
          {eq && wo.performedRuleIds.length > 0 && (
            <div className="mt-3 rounded-xl bg-slate-50 p-3 text-sm">
              <div className="text-xs font-bold uppercase text-slate-500">Mantenimiento preventivo realizado</div>
              {eq.maintenanceRules.filter((r) => wo.performedRuleIds.includes(r.id)).map((r) => (
                <div key={r.id}>✔ {r.name}</div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <Card title="Repuestos y mano de obra">
        <div className="table-wrap">
          <table className="tbl">
            <thead>
              <tr><th>SKU</th><th>Descripción</th><th className="text-right">Cant.</th><th className="text-right">Precio</th><th className="text-right">Importe</th></tr>
            </thead>
            <tbody>
              {wo.partsUsed.map((p, i) => (
                <tr key={i}>
                  <td className="font-mono text-xs">{p.sku}</td>
                  <td>{p.name}</td>
                  <td className="text-right">{num(p.quantity)}</td>
                  <td className="text-right">{money(p.unitPrice)}</td>
                  <td className="text-right">{money(p.quantity * p.unitPrice)}</td>
                </tr>
              ))}
              <tr>
                <td />
                <td className="font-semibold">Mano de obra</td>
                <td /><td />
                <td className="text-right">{money(wo.laborCost)}</td>
              </tr>
              <tr>
                <td colSpan={4} className="text-right font-bold">Total (antes de ITBIS)</td>
                <td className="text-right font-bold">{money(partsTotal + wo.laborCost)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </Card>

      <Card title={`Fotos (${wo.photos.length})`}>
        {wo.photos.length === 0 ? (
          <EmptyState title="Sin fotos" />
        ) : (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {wo.photos.map((p) => (
              <button key={p.id} className="overflow-hidden rounded-xl border border-slate-200 text-left" onClick={() => setViewer(p)}>
                <img src={p.url} alt={p.caption} className="aspect-[4/3] w-full object-cover" loading="lazy" />
                <div className="p-2 text-xs">
                  <span className="font-bold">{p.stage}</span> {p.caption}
                </div>
              </button>
            ))}
          </div>
        )}
      </Card>

      {editable && !wo.invoiceId && (
        <button className="btn-ghost btn-sm text-red-600" onClick={remove}>
          <Trash2 className="h-4 w-4" /> Eliminar orden
        </button>
      )}

      <Modal open={!!viewer} onClose={() => setViewer(null)} title={viewer ? `${viewer.stage}${viewer.caption ? ' — ' + viewer.caption : ''}` : ''} size="xl">
        {viewer && <img src={viewer.url} alt={viewer.caption} className="mx-auto max-h-[75vh] rounded-xl" />}
      </Modal>
    </div>
  );
}
