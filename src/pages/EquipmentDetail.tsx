import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ClipboardPlus, Gauge, MessageCircle, Pencil, Trash2 } from 'lucide-react';
import { useData } from '../context/DataContext';
import { useAuth } from '../context/AuthContext';
import { errorMessage, useToast } from '../context/ToastContext';
import { Card, EmptyState, InfoRow, LevelBadge, PageHeader } from '../components/ui';
import { EquipmentForm } from '../components/EquipmentForm';
import { ReadingModal } from '../components/ReadingModal';
import { UrgencyBadge, WorkOrderStatusBadge } from '../components/StatusBadges';
import { can, canAccess } from '../config/permissions';
import { equipmentStatus, metricUnit } from '../utils/maintenance';
import { fmtDate, fmtDateTime, num } from '../utils/format';
import { buildReadingRequestMessage, waLink } from '../utils/whatsapp';
import { deleteEquipment } from '../services/operations';

const SOURCE_LABEL: Record<string, string> = { whatsapp: 'WhatsApp', telefono: 'Teléfono', visita: 'Visita', orden: 'Orden de trabajo', otro: 'Otro' };

export default function EquipmentDetailPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const toast = useToast();
  const { profile } = useAuth();
  const { equipmentById, clientById, workOrders, settings, backend } = useData();
  const [editOpen, setEditOpen] = useState(false);
  const [readingOpen, setReadingOpen] = useState(false);
  const eq = id ? equipmentById.get(id) : undefined;
  if (!eq) return <EmptyState title="Equipo no encontrado"><Link className="btn-secondary" to="/equipos">Volver</Link></EmptyState>;

  const client = clientById.get(eq.clientId);
  const st = equipmentStatus(eq);
  const orders = workOrders.filter((w) => w.equipmentId === eq.id).sort((a, b) => b.date.localeCompare(a.date));

  async function remove() {
    if (!eq || !confirm('¿Eliminar este equipo?')) return;
    try {
      await deleteEquipment(backend, eq.id, orders.length);
      toast('Equipo eliminado');
      nav('/equipos');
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
        title={`${eq.brand} ${eq.model}`}
        subtitle={
          <>
            {eq.type} · {eq.year} · {eq.plateOrSerial}
            {eq.ficha ? ` · Ficha ${eq.ficha}` : ''} ·{' '}
            {client && <Link className="font-semibold text-navy-800 underline" to={`/clientes/${client.id}`}>{client.name}</Link>}
          </>
        }
        actions={
          <>
            <button className="btn-primary" onClick={() => setReadingOpen(true)}>
              <Gauge className="h-4 w-4" /> Actualizar Horas/Km
            </button>
            {client?.phone && (
              <a className="btn-success" href={waLink(client.phone, buildReadingRequestMessage(client, eq, settings))} target="_blank" rel="noreferrer">
                <MessageCircle className="h-4 w-4" /> Pedir lectura
              </a>
            )}
            {canAccess(profile?.role, 'workOrders') && (
              <Link className="btn-dark" to={`/ordenes/nueva?clientId=${eq.clientId}&equipmentId=${eq.id}`}>
                <ClipboardPlus className="h-4 w-4" /> Nuevo trabajo
              </Link>
            )}
            {can(profile?.role, 'editEquipment') && (
              <button className="btn-secondary" onClick={() => setEditOpen(true)}>
                <Pencil className="h-4 w-4" /> Editar
              </button>
            )}
          </>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="card flex items-center justify-between p-4">
          <div>
            <div className="text-xs font-semibold uppercase text-slate-500">Kilometraje · motor</div>
            <div className="text-3xl font-extrabold text-navy-900">{num(eq.currentKm)} <span className="text-base">km</span></div>
          </div>
          <LevelBadge level={st.km} />
        </div>
        <div className="card flex items-center justify-between p-4">
          <div>
            <div className="text-xs font-semibold uppercase text-slate-500">Horómetro · hidráulico / PTO</div>
            <div className="text-3xl font-extrabold text-navy-900">{num(eq.currentHours)} <span className="text-base">h</span></div>
          </div>
          <LevelBadge level={st.hours} />
        </div>
      </div>
      <p className="-mt-3 text-xs text-slate-500">Última lectura: {fmtDateTime(eq.lastUpdatedAt)}</p>

      <Card title="Plan de mantenimiento preventivo">
        {st.rules.length === 0 ? (
          <EmptyState title="Sin reglas configuradas" />
        ) : (
          <div className="space-y-2">
            {st.rules.map((r) => {
              const pct = r.nextAt ? Math.min(100, Math.max(0, (r.current / r.nextAt) * 100)) : 100;
              const base = r.rule.kind === 'interval' ? Number(r.rule.lastDoneAt) || 0 : 0;
              const progress = r.nextAt ? Math.min(100, Math.max(0, ((r.current - base) / (r.nextAt - base || 1)) * 100)) : 100;
              return (
                <div key={r.rule.id} className="rounded-xl border border-slate-200 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-semibold text-navy-900">{r.rule.name}</div>
                      <div className="text-xs text-slate-500">
                        {r.rule.kind === 'once' ? `Única vez a las ${num(r.rule.value)} ${metricUnit(r.rule.metric)}` : `Cada ${num(r.rule.value)} ${metricUnit(r.rule.metric)}`}
                        {r.rule.lastDoneDate ? ` · último: ${fmtDate(r.rule.lastDoneDate)}${r.rule.lastDoneAt != null ? ` a ${num(r.rule.lastDoneAt)} ${metricUnit(r.rule.metric)}` : ''}` : ''}
                      </div>
                    </div>
                    <LevelBadge level={r.level}>{r.label}</LevelBadge>
                  </div>
                  {r.level !== 'done' && (
                    <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100" title={`${Math.round(pct)}%`}>
                      <div className={`h-full ${r.level === 'due' ? 'bg-red-500' : r.level === 'warn' ? 'bg-amber-400' : 'bg-emerald-500'}`} style={{ width: `${progress}%` }} />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <div className="grid gap-5 xl:grid-cols-2">
        <Card title={`Historial de lecturas (${eq.readingHistory?.length ?? 0})`}>
          {!eq.readingHistory?.length ? (
            <EmptyState title="Sin lecturas" />
          ) : (
            <div className="table-wrap max-h-96 overflow-y-auto">
              <table className="tbl">
                <thead>
                  <tr><th>Fecha</th><th className="text-right">Km</th><th className="text-right">Horas</th><th>Fuente</th><th>Registró</th></tr>
                </thead>
                <tbody>
                  {eq.readingHistory.map((h, i) => (
                    <tr key={i}>
                      <td className="whitespace-nowrap">{fmtDateTime(h.date)}</td>
                      <td className="text-right">{h.km != null ? num(h.km) : '—'}</td>
                      <td className="text-right">{h.hours != null ? num(h.hours) : '—'}</td>
                      <td>{SOURCE_LABEL[h.source] ?? h.source}{h.note ? <div className="text-[11px] text-slate-500">{h.note}</div> : null}</td>
                      <td className="text-xs">{h.by}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card title={`Órdenes de trabajo (${orders.length})`}>
          {orders.length === 0 ? (
            <EmptyState title="Sin trabajos" />
          ) : (
            <ul className="divide-y divide-slate-100">
              {orders.map((w) => (
                <li key={w.id}>
                  <Link to={`/ordenes/${w.id}`} className="flex items-center justify-between gap-2 py-2.5 hover:bg-slate-50">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold">{w.orderNumber} · {fmtDate(w.date)}</div>
                      <div className="truncate text-xs text-slate-500">{w.workDescription}</div>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <WorkOrderStatusBadge status={w.status} />
                      <UrgencyBadge level={w.urgencyLevel} />
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card title="Información">
        <InfoRow label="Tipo">{eq.type}</InfoRow>
        <InfoRow label="Marca / Modelo">{eq.brand} {eq.model}</InfoRow>
        <InfoRow label="Año">{eq.year}</InfoRow>
        <InfoRow label="Placa / Serie">{eq.plateOrSerial}</InfoRow>
        <InfoRow label="Ficha">{eq.ficha}</InfoRow>
        <InfoRow label="Notas">{eq.notes}</InfoRow>
        {can(profile?.role, 'editEquipment') && (
          <button className="btn-ghost btn-sm mt-2 text-red-600" onClick={remove}>
            <Trash2 className="h-4 w-4" /> Eliminar equipo
          </button>
        )}
      </Card>

      <EquipmentForm open={editOpen} onClose={() => setEditOpen(false)} equipment={eq} />
      <ReadingModal open={readingOpen} onClose={() => setReadingOpen(false)} equipmentId={eq.id} />
    </div>
  );
}
