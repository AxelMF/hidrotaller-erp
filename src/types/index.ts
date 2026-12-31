// ───────────────────────── Tipos de dominio ─────────────────────────

export type Role = 'admin' | 'operations' | 'accounting';
export type NcfType = 'B01' | 'B02' | 'B14' | 'B15';
export type Metric = 'hours' | 'km';
export type AlertLevel = 'ok' | 'warn' | 'due' | 'done';

export interface UserProfile {
  id: string;
  email: string;
  displayName: string;
  role: Role;
  createdAt: string;
}

export interface Client {
  id: string;
  name: string;
  rncOrCedula: string;
  phone: string;
  email: string;
  address: string;
  contactName: string;
  creditDays: number;
  ncfTypeDefault: NcfType;
  notes: string;
  createdAt: string;
}

export interface MaintenanceRule {
  id: string;
  name: string;
  metric: Metric;
  /** once = un solo evento a un valor fijo (ej. 1er chequeo a 250h); interval = recurrente */
  kind: 'once' | 'interval';
  /** valor fijo (once) o intervalo (interval) */
  value: number;
  /** margen de aviso (amarillo) antes de vencer */
  warnBefore: number;
  /** lectura (hrs o km) cuando se realizó por última vez */
  lastDoneAt: number | null;
  lastDoneDate: string | null;
  done: boolean;
}

export type ReadingSource = 'telefono' | 'whatsapp' | 'visita' | 'orden' | 'otro';

export interface ReadingEntry {
  date: string;
  km: number | null;
  hours: number | null;
  by: string;
  source: ReadingSource;
  note: string;
}

export interface Equipment {
  id: string;
  clientId: string;
  type: string;
  brand: string;
  model: string;
  year: number;
  plateOrSerial: string;
  ficha: string;
  currentKm: number;
  currentHours: number;
  lastUpdatedAt: string;
  maintenanceRules: MaintenanceRule[];
  readingHistory: ReadingEntry[];
  notes: string;
  createdAt: string;
}

export type WorkOrderStatus = 'En Proceso' | 'Completado' | 'Facturado';
export type Urgency = 'Baja' | 'Media' | 'Crítica';
export type PhotoStage = 'Antes' | 'Durante' | 'Después' | 'Pieza dañada';

export interface PartUsed {
  inventoryId: string | null;
  sku: string;
  name: string;
  quantity: number;
  unitPrice: number;
}

export interface Photo {
  id: string;
  url: string;
  path: string;
  caption: string;
  stage: PhotoStage;
}

export interface WorkOrder {
  id: string;
  orderNumber: string;
  clientId: string;
  equipmentId: string;
  date: string;
  technician: string;
  status: WorkOrderStatus;
  recordedKm: number | null;
  recordedHours: number | null;
  workDescription: string;
  findings: string;
  urgencyLevel: Urgency;
  recommendations: string;
  observations: string;
  partsUsed: PartUsed[];
  laborCost: number;
  photos: Photo[];
  performedRuleIds: string[];
  invoiceId: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export interface NcfSequence {
  id: string;
  type: NcfType;
  prefix: string;
  startNumber: number;
  endNumber: number;
  /** último número utilizado (startNumber - 1 si no se ha usado ninguno) */
  currentNumber: number;
  expirationDate: string;
  active: boolean;
  description: string;
  createdAt: string;
}

export interface InvoiceItem {
  description: string;
  quantity: number;
  unitPrice: number;
  taxable: boolean;
  inventoryId: string | null;
  workOrderId: string | null;
}

export interface QuoteItem extends InvoiceItem {
  code: string;
}

export type QuoteStatus = 'Pendiente' | 'Aprobada' | 'Rechazada' | 'Facturada';

export interface Quote {
  id: string;
  quoteNumber: string;
  clientId: string;
  clientName: string;
  clientRnc: string;
  clientAddress: string;
  equipmentId: string | null;
  ficha: string;
  issueDate: string;
  validUntil: string;
  workOrderIds: string[];
  items: QuoteItem[];
  discountPct: number;
  itbisRate: number;
  /** suma de renglones, antes del descuento */
  subtotal: number;
  discount: number;
  itbis: number;
  total: number;
  amountPaid: number;
  balance: number;
  payments: Payment[];
  status: QuoteStatus;
  invoiceId: string | null;
  notes: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export type PaymentMethod = 'Efectivo' | 'Transferencia' | 'Cheque' | 'Tarjeta';

export interface Payment {
  id: string;
  date: string;
  amount: number;
  method: PaymentMethod;
  reference: string;
  by: string;
}

export type InvoiceStatus = 'Pendiente' | 'Parcial' | 'Pagada' | 'Vencida' | 'Anulada';

export interface Invoice {
  id: string;
  ncf: string;
  ncfType: NcfType;
  sequenceId: string;
  clientId: string;
  clientName: string;
  clientRnc: string;
  issueDate: string;
  dueDate: string;
  creditDays: number;
  workOrderIds: string[];
  items: InvoiceItem[];
  subtotal: number;
  itbis: number;
  total: number;
  amountPaid: number;
  balance: number;
  status: InvoiceStatus;
  payments: Payment[];
  notes: string;
  /** cotización de la que proviene */
  quoteId?: string | null;
  createdAt: string;
  createdBy: string;
}

export interface InventoryItem {
  id: string;
  sku: string;
  name: string;
  category: string;
  compatibleBrands: string[];
  unit: string;
  stock: number;
  minStock: number;
  cost: number;
  price: number;
  location: string;
}

export interface CompanySettings {
  id: string;
  name: string;
  rnc: string;
  address: string;
  phone: string;
  email: string;
  logoDataUrl: string;
  logoUrl: string;
  itbisRate: number;
  reportFooter: string;
  /** una cuenta por línea; aparecen al pie de las cotizaciones */
  bankAccounts?: string;
}

export interface Counter {
  id: string;
  value: number;
}

export interface Collections {
  users: UserProfile;
  clients: Client;
  equipment: Equipment;
  workOrders: WorkOrder;
  ncfSequences: NcfSequence;
  quotes: Quote;
  invoices: Invoice;
  inventory: InventoryItem;
  settings: CompanySettings;
  counters: Counter;
}

export type CollectionName = keyof Collections;
export type DocOf<K extends CollectionName> = Collections[K];
export type NewDoc<K extends CollectionName> = Omit<Collections[K], 'id'>;

export const COLLECTIONS: CollectionName[] = [
  'users',
  'clients',
  'equipment',
  'workOrders',
  'ncfSequences',
  'quotes',
  'invoices',
  'inventory',
  'settings',
  'counters',
];

export const ROLE_LABELS: Record<Role, string> = {
  admin: 'Administrador / Dueño',
  operations: 'Operaciones / Administración',
  accounting: 'Contabilidad',
};

export const NCF_LABELS: Record<NcfType, string> = {
  B01: 'B01 · Crédito Fiscal',
  B02: 'B02 · Consumidor Final',
  B14: 'B14 · Regímenes Especiales',
  B15: 'B15 · Gubernamental',
};

export const INVENTORY_CATEGORIES = [
  'Filtros Hidráulicos',
  'Mangueras',
  'Fittings',
  'Sellos',
  'Aceites',
  'Motor',
  'Kits de Reparación',
  'Eléctrico',
  'Otros',
];

export const BRANDS = ['Altec', 'Terex', 'Socage', 'Forklift', 'Toyota', 'Hyster', 'Versalift', 'Freightliner', 'International', 'Otra'];

export const EQUIPMENT_TYPES = [
  'Camión canasta',
  'Camión grúa',
  'Digger Derrick',
  'Plataforma aérea',
  'Montacargas',
  'Camión',
  'Otro',
];
