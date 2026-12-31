import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Boxes,
  CalendarClock,
  ClipboardList,
  Database,
  FilePlus2,
  Gauge,
  HandCoins,
  LayoutDashboard,
  PlusCircle,
  Search,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import { useData } from '../context/DataContext';
import { useAuth } from '../context/AuthContext';
import { errorMessage, useToast } from '../context/ToastContext';
import { Badge, Card, EmptyState, LevelBadge, PageHeader, StatCard } from '../components/ui';
import { ReadingModal } from '../components/ReadingModal';
import { can, canAccess } from '../config/permissions';
import { fmtDate, money, num, weekRange, todayISO } from '../utils/format';
import { lowStock, maintenanceAlerts, receivablesSummary } from '../utils/selectors';
import { daysOverdue, sequenceStatus } from '../utils/invoice';
import { metricUnit } from '../utils/maintenance';
import { loadSeedData } from '../services/operations';

export default function Dashboard() {
  const { invoices, equipment, workOrders, inventory, ncfSequences, clientById, clients, backend, settings } = useData();
  const { profile, mode } = useAuth();
  const role = profile?.role;
  const nav = useNavigate();
  const toast = useToast();
  const [readingOpen, setReadingOpen] = useState(false);
  const [seeding, setSeeding] = useState(false);

  const rec = useMemo(() => receivablesSummary(invoices), [invoices]);
  const alerts = useMemo(() => maintenanceAlerts(equipment, clientById), [equipment, clientById]);
  const low = useMemo(() => lowStock(inventory), [inventory]);
  const week = weekRange();
  const weekOrders = workOrders.filter((w) => w.date >= week.start && w.date <= week.end);
  const inProgress = workOrders.filter((w) => w.status === 'En Proceso');
  const completedWeek = weekOrders.filter((w) => w.status !== 'En Proceso');
  const ncfAlerts = ncfSequences.filter((s) => s.active).map((s) => ({ s, st: sequenceStatus(s) })).filter((x) => x.st.level !== 'ok');
  const dueEq = new Set(alerts.filter((a) => a.status.level === 'due').map((a) => a.equipment.id)).size;
  const warnEq = new Set(alerts.filter((a) => a.status.level === 'warn').map((a) => a.equipment.id)).size;

  const isEmpty = clients.length === 0 && !settings;

  async function seed() {
    if (!confirm('¿Cargar los datos de prueba en la base de datos? Se reemplazarán clientes, equipos, órdenes, facturas, NCF e inventario.')) return;
    setSeeding(true);
    try {
      await loadSeedData(backend, profile);
      toast('Datos de prueba cargados');
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setSeeding(false);
    }
  }

  const quick = [
    { show: canAccess(role, 'workOrders'), label: 'Nuevo Trabajo', icon: PlusCircle, onClick: () => nav('/ordenes/nueva'), primary: true },
    { show: can(role, 'createInvoice'), label: 'Nueva Factura', icon: FilePlus2, onClick: () => nav('/facturas/nueva') },
    { show: canAccess(role, 'equipment'), label: 'Actualizar Horas/Km', icon: Gauge, onClick: () => setReadingOpen(true) },
    { show: canAccess(role, 'clients'), label: 'Buscar Cliente', icon: Search, onClick: () => nav('/clientes?buscar=1') },
  ].filter((q) => q.show);

  return (
    <div className="space-y-5">
      <PageHeader title={`Hola, ${profile?.displayName.split(' ')[0] ?? ''}`} subtitle={`Resumen al ${fmtDate(todayISO())}`} icon={LayoutDashboard} />

      {isEmpty && (
        <div className="card flex flex-col gap-3 border-brand-500 bg-amber-50 p-4 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-3">
            <Database className="h-8 w-8 text-brand-600" />
            <div>
              <div className="font-bold text-navy-900">La base de datos está vacía</div>
              <div className="text-sm text-slate-600">Para empezar: complete los datos de la empresa en Configuración, registre sus secuencias NCF y luego sus clientes.</div>
            </div>
          </div>
          {mode === 'demo' && (
            <button className="btn-primary" onClick={seed} disabled={seeding}>
              {seeding ? 'Cargando…' : 'Cargar datos de prueba'}
            </button>
          )}
        </div>
      )}

      {/* Accesos rápidos */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {quick.map((q) => (
          <button key={q.label} onClick={q.onClick} className={`flex min-h-[72px] flex-col items-center justify-center gap-1 rounded-2xl p-3 text-sm font-bold shadow-sm transition active:scale-[0.98] md:flex-row md:gap-3 ${q.primary ? 'bg-brand-500 text-navy-900 hover:bg-brand-400' : 'bg-navy-900 text-white hover:bg-navy-800'}`}>
            <q.icon className="h-6 w-6" />
            {q.label}
          </button>
        ))}
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {canAccess(role, 'receivables') && (
          <StatCard icon={HandCoins} label="Total por cobrar" value={money(rec.total)} sub={`${rec.openCount} facturas abiertas`} onClick={() => nav('/cobros')} />
        )}
        {canAccess(role, 'invoices') && (
          <StatCard
            icon={AlertTriangle}
            tone="red"
            label="Facturas vencidas"
            value={rec.overdue.length}
            sub={`${money(rec.overdueAmount)} · ${rec.dueToday.length} vencen hoy`}
            onClick={() => nav('/facturas?f=vencidas')}
          />
        )}
        {canAccess(role, 'maintenance') && (
          <StatCard icon={Gauge} tone="amber" label="Equipos a mantenimiento" value={dueEq + warnEq} sub={`${dueEq} vencidos · ${warnEq} próximos`} onClick={() => nav('/mantenimiento')} />
        )}
        {canAccess(role, 'workOrders') && (
          <StatCard icon={Wrench} tone="blue" label="Trabajos esta semana" value={`${inProgress.length} / ${completedWeek.length}`} sub="En curso / completados" onClick={() => nav('/ordenes')} />
        )}
        {canAccess(role, 'inventory') && <StatCard icon={Boxes} tone={low.length ? 'red' : 'green'} label="Stock bajo" value={low.length} sub="artículos por reponer" onClick={() => nav('/inventario?f=bajo')} />}
        {canAccess(role, 'ncf') && (
          <StatCard icon={ShieldCheck} tone={ncfAlerts.length ? 'amber' : 'green'} label="Alertas NCF" value={ncfAlerts.length} sub="secuencias por agotarse/vencer" onClick={() => nav('/ncf')} />
        )}
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        {canAccess(role, 'maintenance') && (
          <Card title="Próximos mantenimientos" actions={<Link to="/mantenimiento" className="btn-ghost btn-sm">Ver todos</Link>}>
            {alerts.length === 0 ? (
              <EmptyState title="Toda la flota al día" />
            ) : (
              <ul className="divide-y divide-slate-100">
                {alerts.slice(0, 6).map((a) => (
                  <li key={a.equipment.id + a.status.rule.id}>
                    <Link to={`/equipos/${a.equipment.id}`} className="flex items-center justify-between gap-3 py-2.5 hover:bg-slate-50">
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold text-navy-900">
                          {a.equipment.brand} {a.equipment.model} · {a.equipment.plateOrSerial}
                        </div>
                        <div className="truncate text-xs text-slate-500">
                          {a.client?.name} · {a.status.rule.name}
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <LevelBadge level={a.status.level} />
                        <div className="mt-0.5 text-xs text-slate-500">
                          {num(a.status.current)} {metricUnit(a.status.rule.metric)}
                        </div>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}

        {canAccess(role, 'invoices') && (
          <Card title="Cobros: vencidas y por vencer" actions={<Link to="/cobros" className="btn-ghost btn-sm">Ir a cobros</Link>}>
            {rec.overdue.length + rec.dueSoon.length === 0 ? (
              <EmptyState title="Sin facturas vencidas ni por vencer" />
            ) : (
              <ul className="divide-y divide-slate-100">
                {[...rec.overdue, ...rec.dueSoon.filter((i) => !rec.overdue.includes(i))].slice(0, 7).map((i) => (
                  <li key={i.id}>
                    <Link to={`/facturas/${i.id}`} className="flex items-center justify-between gap-3 py-2.5 hover:bg-slate-50">
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold text-navy-900">{i.clientName}</div>
                        <div className="text-xs text-slate-500">
                          {i.ncf} · vence {fmtDate(i.dueDate)}
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <div className="text-sm font-bold">{money(i.balance)}</div>
                        {daysOverdue(i) > 0 ? <Badge color="red">{daysOverdue(i)} días atraso</Badge> : i.dueDate === todayISO() ? <Badge color="orange">Vence hoy</Badge> : <Badge color="yellow">Por vencer</Badge>}
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}

        {canAccess(role, 'workOrders') && (
          <Card title="Trabajos en curso" actions={<Link to="/ordenes" className="btn-ghost btn-sm">Ver órdenes</Link>}>
            {inProgress.length === 0 ? (
              <EmptyState title="No hay trabajos en curso" icon={ClipboardList} />
            ) : (
              <ul className="divide-y divide-slate-100">
                {inProgress.slice(0, 6).map((w) => {
                  const eq = equipment.find((e) => e.id === w.equipmentId);
                  return (
                    <li key={w.id}>
                      <Link to={`/ordenes/${w.id}`} className="flex items-center justify-between gap-3 py-2.5 hover:bg-slate-50">
                        <div className="min-w-0">
                          <div className="truncate text-sm font-semibold text-navy-900">
                            {w.orderNumber} · {clientById.get(w.clientId)?.name}
                          </div>
                          <div className="truncate text-xs text-slate-500">
                            {eq ? `${eq.brand} ${eq.model} · ${eq.plateOrSerial}` : ''} — {w.workDescription}
                          </div>
                        </div>
                        <Badge color={w.urgencyLevel === 'Crítica' ? 'red' : w.urgencyLevel === 'Media' ? 'yellow' : 'gray'}>{w.urgencyLevel}</Badge>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        )}

        {(canAccess(role, 'inventory') || canAccess(role, 'ncf')) && (
          <Card title="Alertas de inventario y comprobantes">
            <ul className="divide-y divide-slate-100">
              {canAccess(role, 'ncf') &&
                ncfAlerts.map(({ s, st }) => (
                  <li key={s.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="flex items-center gap-2 text-sm">
                      <CalendarClock className="h-4 w-4 text-amber-600" />
                      <span className="font-semibold">Secuencia {s.prefix}</span>
                    </div>
                    <Badge color={st.level === 'due' ? 'red' : 'yellow'}>{st.messages.join(' · ')}</Badge>
                  </li>
                ))}
              {canAccess(role, 'inventory') &&
                low.slice(0, 8).map((i) => (
                  <li key={i.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0 text-sm">
                      <div className="truncate font-semibold">{i.name}</div>
                      <div className="text-xs text-slate-500">{i.sku}</div>
                    </div>
                    <Badge color={i.stock === 0 ? 'red' : 'yellow'}>
                      {num(i.stock)} / mín {num(i.minStock)} {i.unit}
                    </Badge>
                  </li>
                ))}
              {low.length === 0 && ncfAlerts.length === 0 && <EmptyState title="Sin alertas" />}
            </ul>
          </Card>
        )}
      </div>

      <ReadingModal open={readingOpen} onClose={() => setReadingOpen(false)} />
    </div>
  );
}
