import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { FilePlus2, FileText } from 'lucide-react';
import { useData } from '../context/DataContext';
import { useAuth } from '../context/AuthContext';
import { Chip, EmptyState, PageHeader, SearchInput } from '../components/ui';
import { QuoteStatusBadge } from '../components/StatusBadges';
import { can } from '../config/permissions';
import { quoteState, type QuoteState } from '../utils/quote';
import { fmtDate, matches, money } from '../utils/format';

type F = 'todas' | 'abiertas' | 'pagadas' | 'facturadas' | 'cerradas';
const GROUPS: Record<Exclude<F, 'todas'>, QuoteState[]> = {
  abiertas: ['Pendiente', 'Aprobada', 'Abonada'],
  pagadas: ['Pagada'],
  facturadas: ['Facturada'],
  cerradas: ['Rechazada', 'Vencida'],
};

export default function QuotesPage() {
  const { quotes } = useData();
  const { profile } = useAuth();
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const [f, setF] = useState<F>('todas');

  const rows = useMemo(
    () =>
      quotes
        .map((x) => ({ x, st: quoteState(x) }))
        .filter(({ st }) => f === 'todas' || GROUPS[f].includes(st))
        .filter(({ x }) => matches(q, x.quoteNumber, x.clientName, x.clientRnc, x.ficha))
        .sort((a, b) => b.x.quoteNumber.localeCompare(a.x.quoteNumber)),
    [quotes, f, q],
  );

  return (
    <div>
      <PageHeader
        title="Cotizaciones"
        subtitle={`${rows.length} cotizaciones`}
        icon={FileText}
        actions={
          can(profile?.role, 'editQuote') && (
            <Link className="btn-primary" to="/cotizaciones/nueva">
              <FilePlus2 className="h-5 w-5" /> Nueva cotización
            </Link>
          )
        }
      />
      <div className="mb-4 space-y-2">
        <SearchInput value={q} onChange={setQ} placeholder="Número, cliente, RNC o ficha" />
        <div className="flex gap-2 overflow-x-auto pb-1">
          {(
            [
              ['todas', 'Todas'],
              ['abiertas', 'Abiertas'],
              ['pagadas', 'Pagadas por facturar'],
              ['facturadas', 'Facturadas'],
              ['cerradas', 'Vencidas / rechazadas'],
            ] as [F, string][]
          ).map(([k, l]) => (
            <Chip key={k} active={f === k} onClick={() => setF(k)}>{l}</Chip>
          ))}
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="card"><EmptyState title="Sin cotizaciones en este filtro" icon={FileText} /></div>
      ) : (
        <>
          <div className="space-y-2 md:hidden">
            {rows.map(({ x, st }) => (
              <Link key={x.id} to={`/cotizaciones/${x.id}`} className="card block p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-mono text-sm font-bold">{x.quoteNumber}</div>
                    <div className="truncate text-sm font-semibold">{x.clientName}</div>
                    <div className="text-xs text-slate-500">{fmtDate(x.issueDate)} · válida hasta {fmtDate(x.validUntil)}</div>
                  </div>
                  <QuoteStatusBadge status={st} />
                </div>
                <div className="mt-2 text-right text-lg font-bold">{money(x.total)}</div>
              </Link>
            ))}
          </div>
          <div className="card hidden md:block">
            <div className="table-wrap">
              <table className="tbl">
                <thead>
                  <tr><th>N.º</th><th>Cliente</th><th>Ficha</th><th>Fecha</th><th>Válida hasta</th><th className="text-right">Total</th><th className="text-right">Pagado</th><th>Estado</th></tr>
                </thead>
                <tbody>
                  {rows.map(({ x, st }) => (
                    <tr key={x.id} className="cursor-pointer" onClick={() => nav(`/cotizaciones/${x.id}`)}>
                      <td className="font-mono text-xs font-semibold">{x.quoteNumber}</td>
                      <td className="max-w-[240px] truncate">{x.clientName}</td>
                      <td>{x.ficha || '—'}</td>
                      <td>{fmtDate(x.issueDate)}</td>
                      <td>{fmtDate(x.validUntil)}</td>
                      <td className="text-right font-bold">{money(x.total)}</td>
                      <td className="text-right">{money(x.amountPaid)}</td>
                      <td><QuoteStatusBadge status={st} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
