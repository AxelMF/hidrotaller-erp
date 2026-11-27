import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Gauge, Plus, Truck } from 'lucide-react';
import { useData } from '../context/DataContext';
import { useAuth } from '../context/AuthContext';
import { Chip, EmptyState, Light, PageHeader, SearchInput } from '../components/ui';
import { EquipmentForm } from '../components/EquipmentForm';
import { ReadingModal } from '../components/ReadingModal';
import { can } from '../config/permissions';
import { equipmentStatus, levelRank } from '../utils/maintenance';
import { fmtDate, matches, num } from '../utils/format';
import type { AlertLevel } from '../types';

export default function EquipmentPage() {
  const { equipment, clientById } = useData();
  const { profile } = useAuth();
  const [q, setQ] = useState('');
  const [level, setLevel] = useState<'all' | AlertLevel>('all');
  const [brand, setBrand] = useState('all');
  const [formOpen, setFormOpen] = useState(false);
  const [readingFor, setReadingFor] = useState<string | null>(null);

  const brands = useMemo(() => Array.from(new Set(equipment.map((e) => e.brand))).sort(), [equipment]);
  const rows = useMemo(
    () =>
      equipment
        .map((e) => ({ e, st: equipmentStatus(e), client: clientById.get(e.clientId) }))
        .filter(({ e, client }) => matches(q, e.brand, e.model, e.plateOrSerial, e.ficha, e.type, client?.name))
        .filter(({ st }) => level === 'all' || st.level === level)
        .filter(({ e }) => brand === 'all' || e.brand === brand)
        .sort((a, b) => levelRank(b.st.level) - levelRank(a.st.level) || (a.client?.name ?? '').localeCompare(b.client?.name ?? '')),
    [equipment, clientById, q, level, brand],
  );

  return (
    <div>
      <PageHeader
        title="Flota y equipos"
        subtitle={`${equipment.length} equipos · medición dual Km (motor) / Horas (hidráulico)`}
        icon={Truck}
        actions={
          <>
            <button className="btn-dark" onClick={() => setReadingFor('')}>
              <Gauge className="h-5 w-5" /> Actualizar Horas/Km
            </button>
            {can(profile?.role, 'editEquipment') && (
              <button className="btn-primary" onClick={() => setFormOpen(true)}>
                <Plus className="h-5 w-5" /> Nuevo equipo
              </button>
            )}
          </>
        }
      />
      <div className="mb-4 space-y-2">
        <SearchInput value={q} onChange={setQ} placeholder="Placa, ficha, marca, modelo o cliente" />
        <div className="flex gap-2 overflow-x-auto pb-1">
          <Chip active={level === 'all'} onClick={() => setLevel('all')}>Todos</Chip>
          <Chip active={level === 'due'} onClick={() => setLevel('due')}><Light level="due" /> Vencidos</Chip>
          <Chip active={level === 'warn'} onClick={() => setLevel('warn')}><Light level="warn" /> Próximos</Chip>
          <Chip active={level === 'ok'} onClick={() => setLevel('ok')}><Light level="ok" /> Al día</Chip>
          <select className="input min-h-[36px] w-auto rounded-full py-1 text-xs" value={brand} onChange={(e) => setBrand(e.target.value)}>
            <option value="all">Todas las marcas</option>
            {brands.map((b) => <option key={b}>{b}</option>)}
          </select>
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="card"><EmptyState title="Sin equipos" icon={Truck} /></div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {rows.map(({ e, st, client }) => (
            <div key={e.id} className={`card overflow-hidden ${st.level === 'due' ? 'border-red-300' : st.level === 'warn' ? 'border-amber-300' : ''}`}>
              <Link to={`/equipos/${e.id}`} className="block p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate font-bold text-navy-900">{e.brand} {e.model}</div>
                    <div className="truncate text-xs text-slate-500">{e.type} · {e.year} · {e.plateOrSerial}{e.ficha ? ` · Ficha ${e.ficha}` : ''}</div>
                    <div className="truncate text-xs font-semibold text-slate-600">{client?.name}</div>
                  </div>
                  <Light level={st.level} />
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <div className="rounded-xl bg-slate-50 p-2">
                    <div className="flex items-center justify-between text-[10px] font-semibold uppercase text-slate-500">Motor (Km) <Light level={st.km} /></div>
                    <div className="text-lg font-bold">{num(e.currentKm)}</div>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-2">
                    <div className="flex items-center justify-between text-[10px] font-semibold uppercase text-slate-500">Hidráulico (h) <Light level={st.hours} /></div>
                    <div className="text-lg font-bold">{num(e.currentHours)}</div>
                  </div>
                </div>
                {st.rules.filter((r) => r.level === 'due' || r.level === 'warn').slice(0, 2).map((r) => (
                  <div key={r.rule.id} className={`mt-2 rounded-lg px-2 py-1 text-xs font-semibold ${r.level === 'due' ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-800'}`}>
                    {r.rule.name}: {r.label}
                  </div>
                ))}
              </Link>
              <div className="flex items-center justify-between border-t border-slate-100 px-4 py-2 text-xs text-slate-500">
                <span>Lectura: {fmtDate(e.lastUpdatedAt)}</span>
                <button className="btn-ghost btn-sm" onClick={() => setReadingFor(e.id)}>
                  <Gauge className="h-4 w-4" /> Actualizar
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      <EquipmentForm open={formOpen} onClose={() => setFormOpen(false)} />
      <ReadingModal open={readingFor !== null} onClose={() => setReadingFor(null)} equipmentId={readingFor || undefined} />
    </div>
  );
}
