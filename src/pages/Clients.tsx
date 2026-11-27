import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ChevronRight, MessageCircle, Plus, Users } from 'lucide-react';
import { useData } from '../context/DataContext';
import { useAuth } from '../context/AuthContext';
import { Badge, Chip, EmptyState, PageHeader, SearchInput } from '../components/ui';
import { ClientForm } from '../components/ClientForm';
import { can } from '../config/permissions';
import { clientAccount } from '../utils/selectors';
import { matches, money } from '../utils/format';
import { buildReminderMessage, waLink } from '../utils/whatsapp';

export default function ClientsPage() {
  const { clients, invoices, equipment, settings } = useData();
  const { profile } = useAuth();
  const [params] = useSearchParams();
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<'all' | 'debt' | 'overdue'>('all');
  const [formOpen, setFormOpen] = useState(false);

  const rows = useMemo(
    () =>
      clients
        .map((c) => ({ c, acc: clientAccount(c.id, invoices), eqCount: equipment.filter((e) => e.clientId === c.id).length }))
        .filter(({ c }) => matches(q, c.name, c.rncOrCedula, c.phone, c.contactName, c.email))
        .filter(({ acc }) => (filter === 'debt' ? acc.balance > 0 : filter === 'overdue' ? acc.overdueCount > 0 : true))
        .sort((a, b) => b.acc.overdueAmount - a.acc.overdueAmount || b.acc.balance - a.acc.balance || a.c.name.localeCompare(b.c.name)),
    [clients, invoices, equipment, q, filter],
  );

  return (
    <div>
      <PageHeader
        title="Clientes"
        subtitle={`${clients.length} clientes registrados`}
        icon={Users}
        actions={
          can(profile?.role, 'editClient') && (
            <button className="btn-primary" onClick={() => setFormOpen(true)}>
              <Plus className="h-5 w-5" /> Nuevo cliente
            </button>
          )
        }
      />
      <div className="mb-4 flex flex-col gap-2 md:flex-row md:items-center">
        <SearchInput value={q} onChange={setQ} placeholder="Nombre, RNC, teléfono o contacto" autoFocus={params.get('buscar') === '1'} />
        <div className="flex gap-2 overflow-x-auto">
          <Chip active={filter === 'all'} onClick={() => setFilter('all')}>Todos</Chip>
          <Chip active={filter === 'debt'} onClick={() => setFilter('debt')}>Con saldo</Chip>
          <Chip active={filter === 'overdue'} onClick={() => setFilter('overdue')}>Con vencidas</Chip>
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="card"><EmptyState title="No hay clientes que coincidan" /></div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {rows.map(({ c, acc, eqCount }) => (
            <div key={c.id} className="card flex flex-col p-4">
              <Link to={`/clientes/${c.id}`} className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate font-bold text-navy-900">{c.name}</div>
                  <div className="text-xs text-slate-500">
                    {c.rncOrCedula || 'Sin RNC'} · {c.creditDays === 0 ? 'Contado' : `${c.creditDays} días`} · {c.ncfTypeDefault}
                  </div>
                  <div className="text-xs text-slate-500">{c.phone}</div>
                </div>
                <ChevronRight className="h-5 w-5 shrink-0 text-slate-400" />
              </Link>
              <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-2 text-center">
                <div>
                  <div className="text-[10px] font-semibold uppercase text-slate-500">Saldo</div>
                  <div className={`text-sm font-bold ${acc.balance > 0 ? 'text-navy-900' : 'text-emerald-700'}`}>{money(acc.balance)}</div>
                </div>
                <div>
                  <div className="text-[10px] font-semibold uppercase text-slate-500">Abiertas</div>
                  <div className="text-sm font-bold">{acc.openCount}</div>
                </div>
                <div>
                  <div className="text-[10px] font-semibold uppercase text-slate-500">Vencidas</div>
                  <div className={`text-sm font-bold ${acc.overdueCount ? 'text-red-600' : ''}`}>{acc.overdueCount}</div>
                </div>
              </div>
              <div className="mt-3 flex items-center justify-between gap-2">
                <Badge color="navy">{eqCount} equipo(s)</Badge>
                {c.phone && acc.openCount > 0 && (
                  <a className="btn-success btn-sm" href={waLink(c.phone, buildReminderMessage(c, invoices, settings))} target="_blank" rel="noreferrer">
                    <MessageCircle className="h-4 w-4" /> Recordatorio
                  </a>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
      <ClientForm open={formOpen} onClose={() => setFormOpen(false)} />
    </div>
  );
}
