import type { Role } from '../types';

export type Module =
  | 'dashboard'
  | 'clients'
  | 'equipment'
  | 'maintenance'
  | 'workOrders'
  | 'quotes'
  | 'invoices'
  | 'receivables'
  | 'ncf'
  | 'inventory'
  | 'reports'
  | 'settings';

/** Módulos visibles por rol */
export const ACCESS: Record<Role, Module[]> = {
  admin: ['dashboard', 'clients', 'equipment', 'maintenance', 'workOrders', 'quotes', 'invoices', 'receivables', 'ncf', 'inventory', 'reports', 'settings'],
  operations: ['dashboard', 'clients', 'equipment', 'maintenance', 'workOrders', 'quotes', 'invoices', 'receivables', 'inventory', 'reports'],
  accounting: ['dashboard', 'clients', 'quotes', 'invoices', 'receivables', 'ncf', 'reports', 'settings'],
};

/** Acciones específicas */
export type Action =
  | 'editQuote'
  | 'createInvoice'
  | 'voidInvoice'
  | 'registerPayment'
  | 'editClient'
  | 'editEquipment'
  | 'editWorkOrder'
  | 'editInventory'
  | 'editNcf'
  | 'manageUsers'
  | 'editCompany';

const ACTIONS: Record<Role, Action[]> = {
  admin: ['editQuote', 'createInvoice', 'voidInvoice', 'registerPayment', 'editClient', 'editEquipment', 'editWorkOrder', 'editInventory', 'editNcf', 'manageUsers', 'editCompany'],
  operations: ['editQuote', 'createInvoice', 'registerPayment', 'editClient', 'editEquipment', 'editWorkOrder', 'editInventory'],
  accounting: ['createInvoice', 'voidInvoice', 'registerPayment', 'editClient', 'editNcf', 'editCompany'],
};

export function canAccess(role: Role | undefined, m: Module): boolean {
  return !!role && ACCESS[role].includes(m);
}

export function can(role: Role | undefined, a: Action): boolean {
  return !!role && ACTIONS[role].includes(a);
}
