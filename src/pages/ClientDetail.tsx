import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, FileSpreadsheet, FileText, Mail, MessageCircle, Pencil, Plus, Trash2, Truck } from 'lucide-react';
import { useData } from '../context/DataContext';
import { useAuth } from '../context/AuthContext';
import { errorMessage, useToast } from '../context/ToastContext';
import { Badge, Card, EmptyState, InfoRow, LevelBadge, PageHeader, StatCard } from '../components/ui';
import { ClientForm } from '../components/ClientForm';
import { EquipmentForm } from '../components/EquipmentForm';
import { can, canAccess } from '../config/permissions';
import { clientAccount } from '../utils/selectors';
import { equipmentStatus } from '../utils/maintenance';
import { fmtDate, money, num } from '../utils/format';
import { buildReminderMessage, mailLink, waLink } from '../utils/whatsapp';
import { daysOverdue, invoiceStatus } from '../utils/invoice';
import { exportAccountStatement } from '../utils/excel';
import { deleteClient } from '../services/operations';
import { InvoiceStatusBadge, WorkOrderStatusBadge } from '../components/StatusBadges';
import { HandCoins, AlertTriangle, Receipt } from 'lucide-react';

export default function ClientDetailPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const toast = useToast();
  const { profile } = useAuth();
  const role = profile?.role;
  const { clientById, equipment, workOrders, invoices, quotes, settings, backend } = useData();
  const [editOpen, setEditOpen] = useState(false);
  const [eqOpen, setEqOpen] = useState(false);
  const client = id ? clientById.get(id) : undefined;

  if (!client) return <EmptyState title="Cliente no encontrado"><Link className="btn-secondary" to="/clientes">Volver</Link></EmptyState>;

  const acc = clientAccount(client.id, invoices);
  const eqs = equipment.filter((e) => e.clientId === client.id);
  const orders = workOrders.filter((w) => w.clientId === client.id).sort((a, b) => b.date.localeCompare(a.date) || b.orderNumber.localeCompare(a.orderNumber));
  const invs = invoices.filter((i) => i.clientId === client.id).sort((a, b) => b.issueDate.localeCompare(a.issueDate));
  const reminder = buildReminderMessage(client, invoices, settings);

  async function remove() {
    if (!client || !confirm(`¿Eliminar el cliente ${client.name}?`)) return;
    try {
      await deleteClient(backend, client.id, { equipment: eqs.length, invoices: invs.length, workOrders: orders.length, quotes: quotes.filter((q) => q.clientId === client.id).length });
      toast('Cliente eliminado');
      nav('/clientes');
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
        title={client.name}
        subtitle={`${client.rncOrCedula || 'Sin RNC'} · ${client.creditDays === 0 ? 'Contado' : client.creditDays + ' días de crédito'} · NCF ${client.ncfTypeDefault}`}
        actions={
          <>
            {client.phone && (
              <a className="btn-success" href={waLink(client.phone, reminder)} target="_blank" rel="noreferrer">
                <MessageCircle className="h-4 w-4" /> WhatsApp cobro
              </a>
            )}
            {client.email && (
              <a className="btn-secondary" href={mailLink(client.email, `Estado de cuenta - ${client.name}`, reminder.replace(/\*/g, ''))}>
                <Mail className="h-4 w-4" /> Correo
              </a>
            )}
            <button className="btn-secondary" onClick={() => exportAccountStatement(client, invoices)}>
              <FileSpreadsheet className="h-4 w-4" /> Estado de cuenta
            </button>
            {can(role, 'editQuote') && (
              <Link className="btn-secondary" to={`/cotizaciones/nueva?clientId=${client.id}`}>
                <FileText className="h-4 w-4" /> Cotizar
              </Link>
            )}
            {can(role, 'editClient') && (
              <button className="btn-secondary" onClick={() => setEditOpen(true)}>
                <Pencil className="h-4 w-4" /> Editar
              </button>
            )}
          </>
        }
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard icon={Receipt} label="Total facturado" value={money(acc.billed)} sub={`${invs.length} facturas`} />
        <StatCard icon={HandCoins} tone="green" label="Total pagado" value={money(acc.paid)} />
        <StatCard icon={HandCoins} tone="amber" label="Saldo pendiente" value={money(acc.balance)} sub={`${acc.openCount} abiertas`} />
        <StatCard icon={AlertTriangle} tone="red" label="Vencido" value={money(acc.overdueAmount)} sub={`${acc.overdueCount} facturas vencidas`} />
      </div>

      <div className="grid gap-5 xl:grid-cols-3">
        <Card title="Datos del cliente">
          <InfoRow label="Contacto">{client.contactName}</InfoRow>
          <InfoRow label="Teléfono / WhatsApp">{client.phone}</InfoRow>
          <InfoRow label="Correo">{client.email}</InfoRow>
          <InfoRow label="Dirección">{client.address}</InfoRow>
          <InfoRow label="Crédito">{client.creditDays === 0 ? 'Contado' : `${client.creditDays} días`}</InfoRow>
          <InfoRow label="NCF por defecto">{client.ncfTypeDefault}</InfoRow>
          {client.notes && <p className="mt-3 rounded-xl bg-slate-50 p-3 text-sm text-slate-600">{client.notes}</p>}
          {can(role, 'editClient') && (
            <button className="btn-ghost btn-sm mt-3 text-red-600" onClick={remove}>
              <Trash2 className="h-4 w-4" /> Eliminar cliente
            </button>
          )}
        </Card>

        <Card
          className="xl:col-span-2"
          title={`Equipos (${eqs.length})`}
          actions={
            can(role, 'editEquipment') && (
              <button className="btn-primary btn-sm" onClick={() => setEqOpen(true)}>
                <Plus className="h-4 w-4" /> Equipo
              </button>
            )
          }
        >
          {eqs.length === 0 ? (
            <EmptyState title="Sin equipos registrados" icon={Truck} />
          ) : (
            <div className="grid gap-2 md:grid-cols-2">
              {eqs.map((e) => {
                const st = equipmentStatus(e);
                return (
                  <Link key={e.id} to={canAccess(role, 'equipment') ? `/equipos/${e.id}` : '#'} className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 p-3 hover:border-brand-500">
                    <div className="min-w-0">
                      <div className="truncate font-semibold text-navy-900">
                        {e.brand} {e.model}
                      </div>
                      <div className="text-xs text-slate-500">
                        {e.type} · {e.plateOrSerial}
                        {e.ficha ? ` · Ficha ${e.ficha}` : ''}
                      </div>
                      <div className="text-xs text-slate-500">
                        {num(e.currentKm)} km · {num(e.currentHours)} h
                      </div>
                    </div>
                    <LevelBadge level={st.level} />
                  </Link>
                );
              })}
            </div>
          )}
        </Card>
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <Card title={`Facturas (${invs.length})`} actions={can(role, 'createInvoice') && <Link className="btn-secondary btn-sm" to={`/facturas/nueva?clientId=${client.id}`}>Facturar</Link>}>
          {invs.length === 0 ? (
            <EmptyState title="Sin facturas" />
          ) : (
            <div className="table-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>NCF</th>
                    <th>Emisión</th>
                    <th>Vence</th>
                    <th className="text-right">Saldo</th>
                    <th>Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {invs.map((i) => (
                    <tr key={i.id} className="cursor-pointer" onClick={() => nav(`/facturas/${i.id}`)}>
                      <td className="font-mono text-xs font-semibold">{i.ncf}</td>
                      <td>{fmtDate(i.issueDate)}</td>
                      <td>{fmtDate(i.dueDate)}</td>
                      <td className="text-right font-semibold">{money(i.balance)}</td>
                      <td>
                        <InvoiceStatusBadge status={invoiceStatus(i)} />
                        {daysOverdue(i) > 0 && invoiceStatus(i) === 'Vencida' && <div className="text-[11px] text-red-600">{daysOverdue(i)} días</div>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        {canAccess(role, 'workOrders') && (
          <Card title={`Historial de trabajos (${orders.length})`} actions={<Link className="btn-secondary btn-sm" to={`/ordenes/nueva?clientId=${client.id}`}>Nuevo trabajo</Link>}>
            {orders.length === 0 ? (
              <EmptyState title="Sin trabajos registrados" />
            ) : (
              <ul className="divide-y divide-slate-100">
                {orders.map((w) => {
                  const e = eqs.find((x) => x.id === w.equipmentId);
                  return (
                    <li key={w.id}>
                      <Link to={`/ordenes/${w.id}`} className="flex items-center justify-between gap-2 py-2.5 hover:bg-slate-50">
                        <div className="min-w-0">
                          <div className="text-sm font-semibold">
                            {w.orderNumber} · {fmtDate(w.date)}
                          </div>
                          <div className="truncate text-xs text-slate-500">
                            {e ? `${e.brand} ${e.model} (${e.plateOrSerial})` : ''} — {w.workDescription}
                          </div>
                        </div>
                        <div className="flex shrink-0 flex-col items-end gap-1">
                          <WorkOrderStatusBadge status={w.status} />
                          {w.urgencyLevel === 'Crítica' && <Badge color="red">Crítica</Badge>}
                        </div>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        )}
      </div>

      <ClientForm open={editOpen} onClose={() => setEditOpen(false)} client={client} />
      <EquipmentForm open={eqOpen} onClose={() => setEqOpen(false)} clientId={client.id} />
    </div>
  );
}
