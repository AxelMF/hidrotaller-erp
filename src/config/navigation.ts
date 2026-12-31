import {
  Boxes,
  ClipboardList,
  FileSpreadsheet,
  FileText,
  Gauge,
  HandCoins,
  LayoutDashboard,
  type LucideIcon,
  Receipt,
  Settings,
  ShieldCheck,
  Truck,
  Users,
} from 'lucide-react';
import type { Module } from './permissions';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  module: Module;
  /** prioridad en la barra inferior móvil (menor = primero) */
  mobile?: number;
}

export const NAV: NavItem[] = [
  { to: '/', label: 'Inicio', icon: LayoutDashboard, module: 'dashboard', mobile: 1 },
  { to: '/ordenes', label: 'Órdenes', icon: ClipboardList, module: 'workOrders', mobile: 2 },
  { to: '/clientes', label: 'Clientes', icon: Users, module: 'clients', mobile: 4 },
  { to: '/equipos', label: 'Flota / Equipos', icon: Truck, module: 'equipment', mobile: 5 },
  { to: '/mantenimiento', label: 'Mantenimiento', icon: Gauge, module: 'maintenance', mobile: 3 },
  { to: '/cotizaciones', label: 'Cotizaciones', icon: FileText, module: 'quotes' },
  { to: '/facturas', label: 'Facturas', icon: Receipt, module: 'invoices', mobile: 2 },
  { to: '/cobros', label: 'Cobros', icon: HandCoins, module: 'receivables', mobile: 3 },
  { to: '/ncf', label: 'Secuencias NCF', icon: ShieldCheck, module: 'ncf' },
  { to: '/inventario', label: 'Inventario', icon: Boxes, module: 'inventory' },
  { to: '/reportes', label: 'Reportes / 607', icon: FileSpreadsheet, module: 'reports' },
  { to: '/configuracion', label: 'Configuración', icon: Settings, module: 'settings' },
];
