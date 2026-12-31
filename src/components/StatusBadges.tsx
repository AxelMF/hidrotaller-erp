import { Badge } from './ui';
import type { QuoteState } from '../utils/quote';
import type { InvoiceStatus, Urgency, WorkOrderStatus } from '../types';

export function InvoiceStatusBadge({ status }: { status: InvoiceStatus }) {
  const color = { Pendiente: 'blue', Parcial: 'yellow', Pagada: 'green', Vencida: 'red', Anulada: 'gray' }[status];
  return <Badge color={color}>{status}</Badge>;
}

export function QuoteStatusBadge({ status }: { status: QuoteState }) {
  const color = { Pendiente: 'blue', Aprobada: 'orange', Abonada: 'yellow', Pagada: 'green', Facturada: 'navy', Rechazada: 'gray', Vencida: 'red' }[status];
  return <Badge color={color}>{status}</Badge>;
}

export function WorkOrderStatusBadge({ status }: { status: WorkOrderStatus }) {
  const color = { 'En Proceso': 'yellow', Completado: 'green', Facturado: 'navy' }[status];
  return <Badge color={color}>{status}</Badge>;
}

export function UrgencyBadge({ level }: { level: Urgency }) {
  const color = { Baja: 'green', Media: 'yellow', Crítica: 'red' }[level];
  return <Badge color={color}>{level}</Badge>;
}
