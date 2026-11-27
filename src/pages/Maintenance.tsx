import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ClipboardPlus, Gauge, MessageCircle } from 'lucide-react';
import { useData } from '../context/DataContext';
import { Chip, EmptyState, LevelBadge, Light, PageHeader, StatCard } from '../components/ui';
import { ReadingModal } from '../components/ReadingModal';
import { maintenanceAlerts } from '../utils/selectors';
import { daysBetween, fmtDate, matches, num, todayISO } from '../utils/format';
import { metricUnit } from '../utils/maintenance';
import { buildReadingRequestMessage, waLink } from '../utils/whatsapp';
import { AlertTriangle, CheckCircle2, Clock } from 'lucide-react';
import { SearchInput } from '../components/ui';

export default function MaintenancePage() {
  const { equipment, clientById, settings } = useData();
  const [filter, setFilter] = useState<'alerts' | 'due' | 'warn' | 'stale' | 'all'>('alerts');
  const [q, setQ] = useState('');
  const [readingFor, setReadingFor] = useState<string | null>(null);

  const all = useMemo(() => maintenanceAlerts(equipment, clientById, true), [equipment, clientById]);
  const today = todayISO();
  const staleDays = (iso: string) => daysBetween(iso.slice(0, 10), today);

  const rows = all
    .filter((a) => {
      if (filter === 'alerts') return a.status.level === 'due' || a.status.level === 'warn';
      if (filter === 'due') return a.status.level === 'due';
      if (filter === 'warn') return a.status.level === 'warn';
      if (filter === 'stale') return staleDays(a.equipment.lastUpdatedAt) > 14 && a.status.level !== 'done';
      return true;
    })
    .filter((a) => matches(q, a.equipment.brand, a.equipment.model, a.equipment.plateOrSerial, a.equipment.ficha, a.client?.name, a.status.rule.name));

  const due = all.filter((a) => a.status.level === 'due').length;
  const warn = all.filter((a) => a.status.level === 'warn').length;
  const stale = equipment.filter((e) => staleDays(e.lastUpdatedAt) > 14).length;

  return (
    <div>
      <PageHeader title="Mantenimiento preventivo" subtitle="Semáforo por horas (hidráulico/PTO) y kilometraje (motor)" icon={Gauge} />
      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatCard icon={AlertTriangle} tone="red" label="Servicios vencidos" value={due} onClick={() => setFilter('due')} />
        <StatCard icon={Clock} tone="amber" label="Próximos a vencer" value={warn} onClick={() => setFilter('warn')} />
        <StatCard icon={CheckCircle2} tone="blue" label="Lecturas desactualizadas (+14 días)" value={stale} sub="pedir horas/km al cliente" onClick={() => setFilter('stale')} />
      </div>
      <div className="mb-4 space-y-2">
        <SearchInput value={q} onChange={setQ} placeholder="Buscar equipo, cliente o servicio" />
        <div className="flex gap-2 overflow-x-auto pb-1">
          <Chip active={filter === 'alerts'} onClick={() => setFilter('alerts')}>Alertas</Chip>
          <Chip active={filter === 'due'} onClick={() => setFilter('due')}><Light level="due" /> Vencidos</Chip>
          <Chip active={filter === 'warn'} onClick={() => setFilter('warn')}><Light level="warn" /> Próximos</Chip>
          <Chip active={filter === 'stale'} onClick={() => setFilter('stale')}>Lectura vieja</Chip>
          <Chip active={filter === 'all'} onClick={() => setFilter('all')}>Todo el plan</Chip>
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="card"><EmptyState title="Nada pendiente en este filtro" /></div>
      ) : (
        <div className="space-y-2">
          {rows.map((a) => {
            const { equipment: e, client, status } = a;
            const old = staleDays(e.lastUpdatedAt);
            return (
              <div key={e.id + status.rule.id} className={`card flex flex-col gap-3 p-4 md:flex-row md:items-center md:justify-between ${status.level === 'due' ? 'border-l-4 border-l-red-500' : status.level === 'warn' ? 'border-l-4 border-l-amber-400' : ''}`}>
                <Link to={`/equipos/${e.id}`} className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-navy-900">{status.rule.name}</span>
                    <LevelBadge level={status.level} />
                  </div>
                  <div className="text-sm text-slate-700">
                    {e.brand} {e.model} · {e.plateOrSerial}{e.ficha ? ` · Ficha ${e.ficha}` : ''} — <span className="font-semibold">{client?.name}</span>
                  </div>
                  <div className="text-xs text-slate-500">
                    Actual: {num(status.current)} {metricUnit(status.rule.metric)} · {status.label} · lectura del {fmtDate(e.lastUpdatedAt)}
                    {old > 14 && <span className="ml-1 font-semibold text-amber-700">({old} días sin actualizar)</span>}
                  </div>
                </Link>
                <div className="flex flex-wrap gap-2">
                  {client?.phone && (
                    <a className="btn-success btn-sm" href={waLink(client.phone, buildReadingRequestMessage(client, e, settings))} target="_blank" rel="noreferrer">
                      <MessageCircle className="h-4 w-4" /> Pedir lectura
                    </a>
                  )}
                  <button className="btn-secondary btn-sm" onClick={() => setReadingFor(e.id)}>
                    <Gauge className="h-4 w-4" /> Actualizar
                  </button>
                  <Link className="btn-dark btn-sm" to={`/ordenes/nueva?clientId=${e.clientId}&equipmentId=${e.id}&rule=${status.rule.id}`}>
                    <ClipboardPlus className="h-4 w-4" /> Agendar servicio
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}
      <ReadingModal open={readingFor !== null} onClose={() => setReadingFor(null)} equipmentId={readingFor || undefined} />
    </div>
  );
}
