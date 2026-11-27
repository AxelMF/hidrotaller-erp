import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Camera, ClipboardList, Plus } from 'lucide-react';
import { useData } from '../context/DataContext';
import { useAuth } from '../context/AuthContext';
import { Chip, EmptyState, PageHeader, SearchInput } from '../components/ui';
import { UrgencyBadge, WorkOrderStatusBadge } from '../components/StatusBadges';
import { can } from '../config/permissions';
import { fmtDate, matches, money, weekRange } from '../utils/format';
import type { WorkOrderStatus } from '../types';

export default function WorkOrdersPage() {
  const { workOrders, clientById, equipmentById } = useData();
  const { profile } = useAuth();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<'all' | WorkOrderStatus>('all');
  const [period, setPeriod] = useState<'all' | 'week'>('all');
  const week = weekRange();

  const rows = useMemo(
    () =>
      workOrders
        .filter((w) => status === 'all' || w.status === status)
        .filter((w) => period === 'all' || (w.date >= week.start && w.date <= week.end))
        .filter((w) => {
          const c = clientById.get(w.clientId);
          const e = equipmentById.get(w.equipmentId);
          return matches(q, w.orderNumber, c?.name, e?.plateOrSerial, e?.ficha, e?.brand, e?.model, w.workDescription, w.technician);
        })
        .sort((a, b) => b.date.localeCompare(a.date) || b.orderNumber.localeCompare(a.orderNumber)),
    [workOrders, status, period, q, clientById, equipmentById, week.start, week.end],
  );

  // Agrupar por fecha para ver varios trabajos del mismo cliente en la semana
  const groups = useMemo(() => {
    const m = new Map<string, typeof rows>();
    rows.forEach((r) => m.set(r.date, [...(m.get(r.date) ?? []), r]));
    return Array.from(m.entries());
  }, [rows]);

  return (
    <div>
      <PageHeader
        title="Órdenes de trabajo"
        subtitle={`${workOrders.filter((w) => w.status === 'En Proceso').length} en proceso · ${workOrders.filter((w) => w.status === 'Completado').length} por facturar`}
        icon={ClipboardList}
        actions={
          can(profile?.role, 'editWorkOrder') && (
            <Link className="btn-primary" to="/ordenes/nueva">
              <Plus className="h-5 w-5" /> Nuevo trabajo
            </Link>
          )
        }
      />
      <div className="mb-4 space-y-2">
        <SearchInput value={q} onChange={setQ} placeholder="N.º orden, cliente, placa, ficha o descripción" />
        <div className="flex gap-2 overflow-x-auto pb-1">
          <Chip active={period === 'week'} onClick={() => setPeriod(period === 'week' ? 'all' : 'week')}>Esta semana</Chip>
          <span className="mx-1 w-px bg-slate-300" />
          {(['all', 'En Proceso', 'Completado', 'Facturado'] as const).map((s) => (
            <Chip key={s} active={status === s} onClick={() => setStatus(s)}>
              {s === 'all' ? 'Todas' : s}
            </Chip>
          ))}
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="card"><EmptyState title="No hay órdenes en este filtro" icon={ClipboardList} /></div>
      ) : (
        <div className="space-y-4">
          {groups.map(([date, list]) => (
            <div key={date}>
              <div className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">{fmtDate(date)}</div>
              <div className="space-y-2">
                {list.map((w) => {
                  const c = clientById.get(w.clientId);
                  const e = equipmentById.get(w.equipmentId);
                  const total = w.partsUsed.reduce((s, p) => s + p.quantity * p.unitPrice, 0) + w.laborCost;
                  return (
                    <Link key={w.id} to={`/ordenes/${w.id}`} className="card flex flex-col gap-2 p-4 transition hover:border-brand-500 md:flex-row md:items-center md:justify-between">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-sm font-bold text-navy-900">{w.orderNumber}</span>
                          <WorkOrderStatusBadge status={w.status} />
                          <UrgencyBadge level={w.urgencyLevel} />
                          {w.photos.length > 0 && (
                            <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                              <Camera className="h-3.5 w-3.5" /> {w.photos.length}
                            </span>
                          )}
                        </div>
                        <div className="truncate text-sm font-semibold text-slate-800">{c?.name}</div>
                        <div className="truncate text-xs text-slate-500">
                          {e ? `${e.brand} ${e.model} · ${e.plateOrSerial}${e.ficha ? ' · Ficha ' + e.ficha : ''}` : 'Equipo no encontrado'} — {w.workDescription}
                        </div>
                      </div>
                      <div className="shrink-0 text-right text-sm font-bold text-navy-900">{money(total)}<div className="text-[11px] font-normal text-slate-500">sin ITBIS</div></div>
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
