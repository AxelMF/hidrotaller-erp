import { useMemo, useState } from 'react';
import { FileSpreadsheet } from 'lucide-react';
import { useData } from '../context/DataContext';
import { Card, PageHeader, StatCard } from '../components/ui';
import { InvoiceStatusBadge } from '../components/StatusBadges';
import { export607, exportInventory, exportInvoices, exportReceivables } from '../utils/excel';
import { fmtDate, money, monthLabel, round2, todayISO } from '../utils/format';
import { invoiceStatus } from '../utils/invoice';
import { Receipt, Percent, Wallet, Ban } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { canAccess } from '../config/permissions';

export default function ReportsPage() {
  const { invoices, clients, inventory, settings } = useData();
  const { profile } = useAuth();
  const [period, setPeriod] = useState(todayISO().slice(0, 7));
  const list = useMemo(() => invoices.filter((i) => i.issueDate.startsWith(period)).sort((a, b) => a.ncf.localeCompare(b.ncf)), [invoices, period]);
  const valid = list.filter((i) => i.status !== 'Anulada');
  const voided = list.filter((i) => i.status === 'Anulada');
  const collected = round2(
    invoices.flatMap((i) => i.payments).filter((p) => p.date.startsWith(period)).reduce((s, p) => s + p.amount, 0),
  );

  return (
    <div>
      <PageHeader title="Reportes contables" subtitle="Formato 607 DGII y exportaciones a Excel" icon={FileSpreadsheet} />
      <Card className="mb-4">
        <div className="flex flex-col gap-3 md:flex-row md:items-end">
          <label className="block">
            <span className="label">Período fiscal</span>
            <input type="month" className="input md:w-56" value={period} onChange={(e) => setPeriod(e.target.value)} />
          </label>
          <button className="btn-primary" onClick={() => export607(invoices, period, settings)}>
            <FileSpreadsheet className="h-5 w-5" /> Exportar Reporte 607 ({monthLabel(period)})
          </button>
          <button className="btn-secondary" onClick={() => exportInvoices(list, `facturas_${period}.xlsx`)}>
            <FileSpreadsheet className="h-4 w-4" /> Facturas del mes
          </button>
          <button className="btn-secondary" onClick={() => exportReceivables(invoices, clients)}>
            <FileSpreadsheet className="h-4 w-4" /> Cuentas por cobrar
          </button>
          {canAccess(profile?.role, 'inventory') && (
            <button className="btn-secondary" onClick={() => exportInventory(inventory)}>
              <FileSpreadsheet className="h-4 w-4" /> Inventario
            </button>
          )}
        </div>
      </Card>

      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard icon={Receipt} label="Monto facturado (sin ITBIS)" value={money(valid.reduce((s, i) => s + i.subtotal, 0))} sub={`${valid.length} comprobantes`} />
        <StatCard icon={Percent} tone="amber" label="ITBIS facturado" value={money(valid.reduce((s, i) => s + i.itbis, 0))} />
        <StatCard icon={Wallet} tone="green" label="Cobrado en el período" value={money(collected)} />
        <StatCard icon={Ban} tone="red" label="Anulados (608)" value={voided.length} sub={voided.map((v) => v.ncf).join(', ')} />
      </div>

      <Card title={`Vista previa 607 · ${monthLabel(period)}`}>
        <div className="table-wrap">
          <table className="tbl">
            <thead>
              <tr><th>RNC/Cédula</th><th>NCF</th><th>Fecha</th><th>Cliente</th><th className="text-right">Monto facturado</th><th className="text-right">ITBIS</th><th className="text-right">Total</th><th>Estado</th></tr>
            </thead>
            <tbody>
              {list.length === 0 && (
                <tr><td colSpan={8} className="py-6 text-center text-slate-500">Sin comprobantes en el período</td></tr>
              )}
              {list.map((i) => (
                <tr key={i.id} className={i.status === 'Anulada' ? 'line-through opacity-60' : ''}>
                  <td className="font-mono text-xs">{i.clientRnc}</td>
                  <td className="font-mono text-xs font-semibold">{i.ncf}</td>
                  <td>{fmtDate(i.issueDate)}</td>
                  <td className="max-w-[220px] truncate">{i.clientName}</td>
                  <td className="text-right">{money(i.subtotal)}</td>
                  <td className="text-right">{money(i.itbis)}</td>
                  <td className="text-right font-semibold">{money(i.total)}</td>
                  <td><InvoiceStatusBadge status={invoiceStatus(i)} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
