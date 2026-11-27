import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { FilePlus2, FileSpreadsheet, Receipt } from 'lucide-react';
import { useData } from '../context/DataContext';
import { useAuth } from '../context/AuthContext';
import { Chip, EmptyState, PageHeader, SearchInput } from '../components/ui';
import { InvoiceStatusBadge } from '../components/StatusBadges';
import { can } from '../config/permissions';
import { daysOverdue, invoiceStatus, isDueSoon } from '../utils/invoice';
import { fmtDate, matches, money, round2 } from '../utils/format';
import { exportInvoices } from '../utils/excel';

type F = 'todas' | 'pendientes' | 'vencidas' | 'porvencer' | 'pagadas' | 'anuladas';

export default function InvoicesPage() {
  const { invoices } = useData();
  const { profile } = useAuth();
  const [params] = useSearchParams();
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const [f, setF] = useState<F>((params.get('f') as F) || 'todas');
  const [month, setMonth] = useState('');

  const rows = useMemo(
    () =>
      invoices
        .filter((i) => {
          const st = invoiceStatus(i);
          if (f === 'pendientes') return st === 'Pendiente' || st === 'Parcial' || st === 'Vencida';
          if (f === 'vencidas') return st === 'Vencida';
          if (f === 'porvencer') return isDueSoon(i, 7);
          if (f === 'pagadas') return st === 'Pagada';
          if (f === 'anuladas') return st === 'Anulada';
          return true;
        })
        .filter((i) => !month || i.issueDate.startsWith(month))
        .filter((i) => matches(q, i.ncf, i.clientName, i.clientRnc))
        .sort((a, b) => b.issueDate.localeCompare(a.issueDate) || b.ncf.localeCompare(a.ncf)),
    [invoices, f, q, month],
  );
  const totalBalance = round2(rows.reduce((s, i) => s + (i.status === 'Anulada' ? 0 : i.balance), 0));

  return (
    <div>
      <PageHeader
        title="Facturación fiscal"
        subtitle={`${rows.length} facturas · saldo ${money(totalBalance)}`}
        icon={Receipt}
        actions={
          <>
            <button className="btn-secondary" onClick={() => exportInvoices(rows)}>
              <FileSpreadsheet className="h-4 w-4" /> Excel
            </button>
            {can(profile?.role, 'createInvoice') && (
              <Link className="btn-primary" to="/facturas/nueva">
                <FilePlus2 className="h-5 w-5" /> Nueva factura
              </Link>
            )}
          </>
        }
      />
      <div className="mb-4 space-y-2">
        <div className="flex flex-col gap-2 md:flex-row">
          <SearchInput value={q} onChange={setQ} placeholder="NCF, cliente o RNC" />
          <input type="month" className="input md:w-48" value={month} onChange={(e) => setMonth(e.target.value)} />
        </div>
        <div className="flex gap-2 overflow-x-auto pb-1">
          {(
            [
              ['todas', 'Todas'],
              ['pendientes', 'Abiertas'],
              ['vencidas', 'Vencidas'],
              ['porvencer', 'Por vencer (7 días)'],
              ['pagadas', 'Pagadas'],
              ['anuladas', 'Anuladas'],
            ] as [F, string][]
          ).map(([k, l]) => (
            <Chip key={k} active={f === k} onClick={() => setF(k)}>{l}</Chip>
          ))}
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="card"><EmptyState title="Sin facturas en este filtro" icon={Receipt} /></div>
      ) : (
        <>
          {/* móvil: tarjetas */}
          <div className="space-y-2 md:hidden">
            {rows.map((i) => {
              const st = invoiceStatus(i);
              return (
                <Link key={i.id} to={`/facturas/${i.id}`} className="card block p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-mono text-sm font-bold">{i.ncf}</div>
                      <div className="truncate text-sm font-semibold">{i.clientName}</div>
                      <div className="text-xs text-slate-500">Emitida {fmtDate(i.issueDate)} · vence {fmtDate(i.dueDate)}</div>
                    </div>
                    <InvoiceStatusBadge status={st} />
                  </div>
                  <div className="mt-2 flex items-end justify-between">
                    <span className="text-xs text-slate-500">Total {money(i.total)}</span>
                    <span className="text-right">
                      <span className="block text-lg font-bold">{money(i.balance)}</span>
                      {st === 'Vencida' && <span className="text-xs font-semibold text-red-600">{daysOverdue(i)} días de atraso</span>}
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
          {/* escritorio: tabla */}
          <div className="card hidden md:block">
            <div className="table-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>NCF</th><th>Cliente</th><th>Emisión</th><th>Vencimiento</th><th className="text-right">Total</th><th className="text-right">Pagado</th><th className="text-right">Saldo</th><th>Estado</th><th className="text-right">Atraso</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((i) => {
                    const st = invoiceStatus(i);
                    return (
                      <tr key={i.id} className="cursor-pointer" onClick={() => nav(`/facturas/${i.id}`)}>
                        <td className="font-mono text-xs font-semibold">{i.ncf}</td>
                        <td className="max-w-[240px] truncate">{i.clientName}</td>
                        <td>{fmtDate(i.issueDate)}</td>
                        <td>{fmtDate(i.dueDate)}</td>
                        <td className="text-right">{money(i.total)}</td>
                        <td className="text-right">{money(i.amountPaid)}</td>
                        <td className="text-right font-bold">{money(i.balance)}</td>
                        <td><InvoiceStatusBadge status={st} /></td>
                        <td className={`text-right ${st === 'Vencida' ? 'font-bold text-red-600' : 'text-slate-400'}`}>{st === 'Vencida' ? `${daysOverdue(i)} d` : '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
