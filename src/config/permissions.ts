import type { Role } from '../types';

export type Module =
  | 'dashboard'
  | 'clients'
  | 'equipment'
  | 'maintenance'
  | 'workOrders'
  | 'invoices'
  | 'receivables'
  | 'ncf'
  | 'inventory'
  | 'reports'
  | 'settings';

/** Módulos visibles por rol */
export const ACCESS: Record<Role, Module[]> = {
  admin: ['dashboard', 'clients', 'equipment', 'maintenance', 'workOrders', 'invoices', 'receivables', 'ncf', 'inventory', 'reports', 'settings'],
  operations: ['dashboard', 'clients', 'equipment', 'maintenance', 'workOrders', 'invoices', 'receivables', 'inventory', 'reports'],
  accounting: ['dashboard', 'clients', 'invoices', 'receivables', 'ncf', 'reports', 'settings'],
};

/** Acciones específicas */
export type Action =
  | 'createInvoice'
  | 'voidInvoice'
  | 'registerPayment'
  | 'editClient'
  | 'editEquipment'
  | 'editWorkOrder'
  | 'editInventory'
  | 'editNcf'
  | 'manageUsers'
  | 'seedData'
  | 'editCompany';

const ACTIONS: Record<Role, Action[]> = {
  admin: ['createInvoice', 'voidInvoice', 'registerPayment', 'editClient', 'editEquipment', 'editWorkOrder', 'editInventory', 'editNcf', 'manageUsers', 'seedData', 'editCompany'],
  operations: ['createInvoice', 'registerPayment', 'editClient', 'editEquipment', 'editWorkOrder', 'editInventory'],
  accounting: ['createInvoice', 'voidInvoice', 'registerPayment', 'editClient', 'editNcf', 'editCompany'],
};

export function canAccess(role: Role | undefined, m: Module): boolean {
  return !!role && ACCESS[role].includes(m);
}

export function can(role: Role | undefined, a: Action): boolean {
  return !!role && ACTIONS[role].includes(a);
}
