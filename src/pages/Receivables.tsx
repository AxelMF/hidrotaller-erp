import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, CalendarClock, FileSpreadsheet, HandCoins, Mail, MessageCircle } from 'lucide-react';
import { useData } from '../context/DataContext';
import { Badge, Chip, EmptyState, PageHeader, SearchInput, StatCard } from '../components/ui';
import { InvoiceStatusBadge } from '../components/StatusBadges';
import { clientAccount, receivablesSummary } from '../utils/selectors';
import { daysOverdue, invoiceStatus, isOpen } from '../utils/invoice';
import { fmtDate, matches, money } from '../utils/format';
import { buildReminderMessage, mailLink, waLink } from '../utils/whatsapp';
import { exportAccountStatement, exportReceivables } from '../utils/excel';

export default function ReceivablesPage() {
  const { clients, invoices, settings } = useData();
  const [q, setQ] = useState('');
  const [onlyOverdue, setOnlyOverdue] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const sum = useMemo(() => receivablesSummary(invoices), [invoices]);

  const rows = useMemo(
    () =>
      clients
        .map((c) => {
          const open = invoices.filter((i) => i.clientId === c.id && isOpen(i)).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
          return { c, acc: clientAccount(c.id, invoices), open, maxDays: Math.max(0, ...open.map((i) => (invoiceStatus(i) === 'Vencida' ? daysOverdue(i) : 0))) };
        })
        .filter((r) => r.open.length > 0)
        .filter((r) => !onlyOverdue || r.acc.overdueCount > 0)
        .filter((r) => matches(q, r.c.name, r.c.rncOrCedula, r.c.phone))
        .sort((a, b) => b.maxDays - a.maxDays || b.acc.balance - a.acc.balance),
    [clients, invoices, q, onlyOverdue],
  );

  return (
    <div>
      <PageHeader
        title="Cuentas por cobrar"
        subtitle="Seguimiento de cobros y recordatorios"
        icon={HandCoins}
        actions={
          <button className="btn-secondary" onClick={() => exportReceivables(invoices, clients)}>
            <FileSpreadsheet className="h-4 w-4" /> Antigüedad de saldos (Excel)
          </button>
        }
      />
      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatCard icon={HandCoins} label="Total por cobrar" value={money(sum.total)} sub={`${sum.openCount} facturas abiertas`} />
        <StatCard icon={AlertTriangle} tone="red" label="Vencido" value={money(sum.overdueAmount)} sub={`${sum.overdue.length} facturas`} onClick={() => setOnlyOverdue(true)} />
        <StatCard icon={CalendarClock} tone="amber" label="Por vencer (7 días)" value={sum.dueSoon.length} sub={`${sum.dueToday.length} vencen hoy`} />
      </div>
      <div className="mb-4 flex flex-col gap-2 md:flex-row">
        <SearchInput value={q} onChange={setQ} placeholder="Buscar cliente" />
        <div className="flex gap-2">
          <Chip active={!onlyOverdue} onClick={() => setOnlyOverdue(false)}>Todos con saldo</Chip>
          <Chip active={onlyOverdue} onClick={() => setOnlyOverdue(true)}>Solo con vencidas</Chip>
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="card"><EmptyState title="No hay saldos pendientes" /></div>
      ) : (
        <div className="space-y-3">
          {rows.map(({ c, acc, open, maxDays }) => {
            const msg = buildReminderMessage(c, invoices, settings);
            return (
              <div key={c.id} className={`card ${acc.overdueCount ? 'border-l-4 border-l-red-500' : ''}`}>
                <div className="flex flex-col gap-3 p-4 md:flex-row md:items-center md:justify-between">
                  <button className="min-w-0 text-left" onClick={() => setExpanded(expanded === c.id ? null : c.id)}>
                    <div className="font-bold text-navy-900">{c.name}</div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span>{acc.openCount} abiertas</span>
                      {acc.overdueCount > 0 && <Badge color="red">{acc.overdueCount} vencidas · hasta {maxDays} días</Badge>}
                      <span>{c.creditDays === 0 ? 'Contado' : `${c.creditDays} días crédito`}</span>
                      <span className="underline">{expanded === c.id ? 'Ocultar' : 'Ver'} facturas</span>
                    </div>
                  </button>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="mr-2 text-right">
                      <div className="text-lg font-extrabold">{money(acc.balance)}</div>
                      {acc.overdueAmount > 0 && <div className="text-xs font-semibold text-red-600">Vencido {money(acc.overdueAmount)}</div>}
                    </div>
                    {c.phone && (
                      <a className="btn-success btn-sm" href={waLink(c.phone, msg)} target="_blank" rel="noreferrer">
                        <MessageCircle className="h-4 w-4" /> WhatsApp
                      </a>
                    )}
                    {c.email && (
                      <a className="btn-secondary btn-sm" href={mailLink(c.email, `Estado de cuenta - ${c.name}`, msg.replace(/\*/g, ''))}>
                        <Mail className="h-4 w-4" /> Correo
                      </a>
                    )}
                    <button className="btn-secondary btn-sm" onClick={() => exportAccountStatement(c, invoices)}>
                      <FileSpreadsheet className="h-4 w-4" /> Estado
                    </button>
                  </div>
                </div>
                {expanded === c.id && (
                  <div className="table-wrap border-t border-slate-100">
                    <table className="tbl">
                      <thead><tr><th>NCF</th><th>Emisión</th><th>Vence</th><th className="text-right">Total</th><th className="text-right">Saldo</th><th>Estado</th></tr></thead>
                      <tbody>
                        {open.map((i) => (
                          <tr key={i.id}>
                            <td><Link className="font-mono text-xs font-semibold underline" to={`/facturas/${i.id}`}>{i.ncf}</Link></td>
                            <td>{fmtDate(i.issueDate)}</td>
                            <td>{fmtDate(i.dueDate)}</td>
                            <td className="text-right">{money(i.total)}</td>
                            <td className="text-right font-bold">{money(i.balance)}</td>
                            <td>
                              <InvoiceStatusBadge status={invoiceStatus(i)} />
                              {invoiceStatus(i) === 'Vencida' && <span className="ml-1 text-xs text-red-600">{daysOverdue(i)} d</span>}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
