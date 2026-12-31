import type {
  Client,
  CompanySettings,
  Counter,
  Equipment,
  InventoryItem,
  Invoice,
  InvoiceItem,
  MaintenanceRule,
  NcfSequence,
  PartUsed,
  Quote,
  QuoteItem,
  ReadingEntry,
  WorkOrder,
} from '../types';
import type { SeedPayload } from '../services/backend';
import { addDays } from '../utils/format';
import { computeTotals, formatNcf, storedStatus } from '../utils/invoice';
import { quoteTotals } from '../utils/quote';

/**
 * Datos de prueba realistas (República Dominicana).
 * Todas las fechas son relativas a `today` para que las alertas
 * (vencimientos, mantenimientos 250h/500h) siempre se vean activas.
 */
export function buildSeed(today: string): SeedPayload {
  const d = (offset: number) => addDays(today, offset);
  const ts = (offset: number) => `${d(offset)}T10:00:00.000Z`;

  // ───────── Configuración de empresa ─────────
  const settings: CompanySettings[] = [
    {
      id: 'company',
      name: 'H&M Soluciones Hidraulicas (Demo)',
      rnc: '1-32-45678-9',
      address: 'Av. Charles de Gaulle #45, Santo Domingo Este, República Dominicana',
      phone: '(809) 555-0142',
      email: 'demo@example.com',
      logoDataUrl: '',
      logoUrl: '',
      itbisRate: 0.18,
      bankAccounts: 'Empresa Demo RNC: 1-32-45678-9 Banco: Ejemplo Cuenta de ahorros No. 0000000001',
      reportFooter: 'Garantía de 30 días en mano de obra. Repuestos según garantía del fabricante.',
    },
  ];

  // ───────── Clientes ─────────
  const clients: Client[] = [
    { id: 'cli-001', name: 'Electro Redes del Este SRL', rncOrCedula: '1-31-22334-5', phone: '(809) 555-0101', email: 'flota@electroredes.do', address: 'Calle Mella #12, San Pedro de Macorís', contactName: 'Ing. Ramón Castillo', creditDays: 30, ncfTypeDefault: 'B01', notes: 'Cliente habitual. Flota de camiones canasta Altec y Terex. Varios trabajos por semana.', createdAt: ts(-240) },
    { id: 'cli-002', name: 'Grúas y Montajes del Cibao SRL', rncOrCedula: '1-30-98765-4', phone: '(809) 555-0123', email: 'operaciones@gruascibao.do', address: 'Autopista Duarte Km 3, Santiago de los Caballeros', contactName: 'Lic. Patricia Gómez', creditDays: 15, ncfTypeDefault: 'B01', notes: 'Grúas Socage y digger derrick.', createdAt: ts(-200) },
    { id: 'cli-003', name: 'Almacenes Logísticos Caribe SRL', rncOrCedula: '1-01-55667-8', phone: '(829) 555-0177', email: 'mantenimiento@alcaribe.do', address: 'Zona Franca Las Américas, Nave 7, Santo Domingo Este', contactName: 'Sr. Luis Peña', creditDays: 30, ncfTypeDefault: 'B14', notes: 'Régimen especial (zona franca). Montacargas.', createdAt: ts(-180) },
    { id: 'cli-004', name: 'Dirección Municipal de Obras (Demo)', rncOrCedula: '4-01-00012-3', phone: '(809) 555-0190', email: 'compras@obrasmunicipales.gob.do', address: 'Av. Independencia #300, Distrito Nacional', contactName: 'Arq. Miguel Rosario', creditDays: 45, ncfTypeDefault: 'B15', notes: 'Entidad gubernamental. Requiere B15 y orden de compra.', createdAt: ts(-150) },
    { id: 'cli-005', name: 'Construcciones Hermanos Peña SRL', rncOrCedula: '1-32-11223-4', phone: '(849) 555-0155', email: 'administracion@hnospena.do', address: 'Calle Duarte #88, La Romana', contactName: 'Sr. Andrés Peña', creditDays: 15, ncfTypeDefault: 'B01', notes: '', createdAt: ts(-120) },
    { id: 'cli-006', name: 'Juan Carlos Rosario', rncOrCedula: '001-1234567-8', phone: '(829) 555-0166', email: 'jcrosario@correo.do', address: 'Los Mina, Santo Domingo Este', contactName: '', creditDays: 0, ncfTypeDefault: 'B02', notes: 'Particular. Pago de contado.', createdAt: ts(-60) },
  ];

  // ───────── Equipos ─────────
  const rule = (id: string, name: string, metric: 'hours' | 'km', kind: 'once' | 'interval', value: number, warnBefore: number, lastDoneAt: number | null, done = false, lastDoneDate: string | null = null): MaintenanceRule => ({
    id, name, metric, kind, value, warnBefore, lastDoneAt, done, lastDoneDate,
  });
  const hist = (entries: [number, number | null, number | null, ReadingEntry['source']][]): ReadingEntry[] =>
    entries.map(([off, km, hours, source]) => ({ date: ts(off), km, hours, by: 'Operaciones', source, note: '' }));

  const equipment: Equipment[] = [
    {
      id: 'eq-001', clientId: 'cli-001', type: 'Camión canasta', brand: 'Altec', model: 'AT37G', year: 2021, plateOrSerial: 'L-412578', ficha: 'ER-14',
      currentKm: 48250, currentHours: 238, lastUpdatedAt: ts(-2),
      maintenanceRules: [
        rule('r-001a', '1er chequeo sistema hidráulico', 'hours', 'once', 250, 50, null),
        rule('r-001b', 'Cambio de filtros de retorno', 'hours', 'interval', 500, 50, 0),
        rule('r-001c', 'Mantenimiento básico de motor', 'km', 'interval', 5000, 500, 45000, false, d(-40)),
      ],
      readingHistory: hist([[-2, 48250, 238, 'whatsapp'], [-16, 47600, 221, 'telefono'], [-40, 45000, 190, 'orden']]),
      notes: 'Canasta aislada 46 ft. PTO accionada por transmisión.', createdAt: ts(-240),
    },
    {
      id: 'eq-002', clientId: 'cli-001', type: 'Camión canasta', brand: 'Terex', model: 'Hi-Ranger TL38', year: 2019, plateOrSerial: 'L-398112', ficha: 'ER-09',
      currentKm: 91320, currentHours: 1012, lastUpdatedAt: ts(-5),
      maintenanceRules: [
        rule('r-002a', '1er chequeo sistema hidráulico', 'hours', 'once', 250, 50, 251, true, d(-300)),
        rule('r-002b', 'Cambio de filtros de retorno', 'hours', 'interval', 500, 50, 498),
        rule('r-002c', 'Mantenimiento básico de motor', 'km', 'interval', 10000, 1000, 82000),
      ],
      readingHistory: hist([[-5, 91320, 1012, 'telefono'], [-30, 89900, 975, 'whatsapp'], [-70, 86500, 905, 'visita']]),
      notes: '', createdAt: ts(-240),
    },
    {
      id: 'eq-003', clientId: 'cli-001', type: 'Digger Derrick', brand: 'Altec', model: 'DM47', year: 2020, plateOrSerial: 'L-401236', ficha: 'ER-11',
      currentKm: 62100, currentHours: 262, lastUpdatedAt: ts(-1),
      maintenanceRules: [
        rule('r-003a', '1er chequeo sistema hidráulico', 'hours', 'once', 250, 50, null),
        rule('r-003b', 'Cambio de filtros de retorno', 'hours', 'interval', 500, 50, 0),
        rule('r-003c', 'Mantenimiento básico de motor', 'km', 'interval', 5000, 500, 60000),
      ],
      readingHistory: hist([[-1, 62100, 262, 'whatsapp'], [-20, 61200, 236, 'telefono']]),
      notes: 'Barrena hidráulica para hoyos de postes.', createdAt: ts(-230),
    },
    {
      id: 'eq-004', clientId: 'cli-002', type: 'Camión grúa', brand: 'Socage', model: 'DA328', year: 2018, plateOrSerial: 'SOC-28-77421', ficha: 'GC-03',
      currentKm: 120450, currentHours: 1480, lastUpdatedAt: ts(-9),
      maintenanceRules: [
        rule('r-004a', '1er chequeo sistema hidráulico', 'hours', 'once', 250, 50, 250, true, d(-500)),
        rule('r-004b', 'Cambio de filtros de retorno', 'hours', 'interval', 500, 50, 1000),
        rule('r-004c', 'Mantenimiento básico de motor', 'km', 'interval', 10000, 1000, 112000),
      ],
      readingHistory: hist([[-9, 120450, 1480, 'telefono'], [-45, 118000, 1402, 'visita']]),
      notes: 'Plataforma Socage montada sobre Isuzu NQR.', createdAt: ts(-200),
    },
    {
      id: 'eq-005', clientId: 'cli-002', type: 'Digger Derrick', brand: 'Terex', model: 'Commander 4047', year: 2017, plateOrSerial: 'TX-4047-55190', ficha: 'GC-01',
      currentKm: 154800, currentHours: 2210, lastUpdatedAt: ts(-12),
      maintenanceRules: [
        rule('r-005a', '1er chequeo sistema hidráulico', 'hours', 'once', 250, 50, 250, true, d(-900)),
        rule('r-005b', 'Cambio de filtros de retorno', 'hours', 'interval', 500, 50, 2000),
        rule('r-005c', 'Mantenimiento básico de motor', 'km', 'interval', 10000, 1000, 145500),
      ],
      readingHistory: hist([[-12, 154800, 2210, 'whatsapp'], [-60, 151000, 2120, 'telefono']]),
      notes: '', createdAt: ts(-200),
    },
    {
      id: 'eq-006', clientId: 'cli-003', type: 'Montacargas', brand: 'Forklift', model: 'Toyota 8FGU25', year: 2022, plateOrSerial: '8FGU25-61234', ficha: 'MC-02',
      currentKm: 0, currentHours: 735, lastUpdatedAt: ts(-3),
      maintenanceRules: [
        rule('r-006a', '1er chequeo sistema hidráulico', 'hours', 'once', 250, 50, 248, true, d(-200)),
        rule('r-006b', 'Cambio de filtros de retorno', 'hours', 'interval', 500, 50, 248),
        rule('r-006c', 'Mantenimiento de motor (horas)', 'hours', 'interval', 250, 25, 500),
      ],
      readingHistory: hist([[-3, null, 735, 'whatsapp'], [-25, null, 690, 'telefono']]),
      notes: 'Montacargas a gas (LPG). Mástil triple.', createdAt: ts(-180),
    },
    {
      id: 'eq-007', clientId: 'cli-003', type: 'Montacargas', brand: 'Hyster', model: 'H50FT', year: 2020, plateOrSerial: 'H50FT-A177B', ficha: 'MC-01',
      currentKm: 0, currentHours: 1890, lastUpdatedAt: ts(-3),
      maintenanceRules: [
        rule('r-007a', '1er chequeo sistema hidráulico', 'hours', 'once', 250, 50, 250, true, d(-700)),
        rule('r-007b', 'Cambio de filtros de retorno', 'hours', 'interval', 500, 50, 1500),
        rule('r-007c', 'Mantenimiento de motor (horas)', 'hours', 'interval', 250, 25, 1750),
      ],
      readingHistory: hist([[-3, null, 1890, 'whatsapp']]),
      notes: '', createdAt: ts(-180),
    },
    {
      id: 'eq-008', clientId: 'cli-004', type: 'Camión canasta', brand: 'Versalift', model: 'SST-40-EIH', year: 2016, plateOrSerial: 'EG-02145', ficha: 'OBR-22',
      currentKm: 203400, currentHours: 3150, lastUpdatedAt: ts(-35),
      maintenanceRules: [
        rule('r-008a', '1er chequeo sistema hidráulico', 'hours', 'once', 250, 50, 250, true, d(-1500)),
        rule('r-008b', 'Cambio de filtros de retorno', 'hours', 'interval', 500, 50, 2700),
        rule('r-008c', 'Mantenimiento básico de motor', 'km', 'interval', 5000, 500, 199000),
      ],
      readingHistory: hist([[-35, 203400, 3150, 'visita']]),
      notes: 'Lectura desactualizada: solicitar horas/km al cliente.', createdAt: ts(-150),
    },
    {
      id: 'eq-009', clientId: 'cli-005', type: 'Camión grúa', brand: 'Socage', model: 'T318', year: 2023, plateOrSerial: 'L-455901', ficha: 'HP-05',
      currentKm: 18200, currentHours: 140, lastUpdatedAt: ts(-6),
      maintenanceRules: [
        rule('r-009a', '1er chequeo sistema hidráulico', 'hours', 'once', 250, 50, null),
        rule('r-009b', 'Cambio de filtros de retorno', 'hours', 'interval', 500, 50, 0),
        rule('r-009c', 'Mantenimiento básico de motor', 'km', 'interval', 10000, 1000, 10000),
      ],
      readingHistory: hist([[-6, 18200, 140, 'telefono']]),
      notes: '', createdAt: ts(-120),
    },
    {
      id: 'eq-010', clientId: 'cli-006', type: 'Camión', brand: 'International', model: '4300 con grúa articulada', year: 2012, plateOrSerial: 'L-210044', ficha: '',
      currentKm: 312500, currentHours: 4105, lastUpdatedAt: ts(-15),
      maintenanceRules: [
        rule('r-010a', '1er chequeo sistema hidráulico', 'hours', 'once', 250, 50, 250, true, d(-2500)),
        rule('r-010b', 'Cambio de filtros de retorno', 'hours', 'interval', 500, 50, 3700),
        rule('r-010c', 'Mantenimiento básico de motor', 'km', 'interval', 5000, 500, 309000),
      ],
      readingHistory: hist([[-15, 312500, 4105, 'visita']]),
      notes: '', createdAt: ts(-60),
    },
  ];

  // ───────── Inventario ─────────
  const inv = (id: string, sku: string, name: string, category: string, brands: string[], unit: string, stock: number, minStock: number, cost: number, price: number, location = 'Almacén A'): InventoryItem => ({
    id, sku, name, category, compatibleBrands: brands, unit, stock, minStock, cost, price, location,
  });
  const inventory: InventoryItem[] = [
    inv('inv-001', 'FH-RET-10M', 'Filtro hidráulico de retorno 10 micras', 'Filtros Hidráulicos', ['Altec', 'Terex'], 'und', 12, 6, 1850, 3200, 'Estante 1'),
    inv('inv-002', 'FH-PRES-HP', 'Filtro hidráulico de presión alta', 'Filtros Hidráulicos', ['Altec', 'Socage'], 'und', 3, 4, 2950, 4900, 'Estante 1'),
    inv('inv-003', 'FH-SUC-TX', 'Filtro de succión Terex', 'Filtros Hidráulicos', ['Terex'], 'und', 5, 3, 1400, 2500, 'Estante 1'),
    inv('inv-004', 'FH-FL-25', 'Filtro hidráulico montacargas', 'Filtros Hidráulicos', ['Forklift', 'Toyota', 'Hyster'], 'und', 8, 4, 950, 1750, 'Estante 2'),
    inv('inv-005', 'MG-R2-1/2', 'Manguera hidráulica R2 1/2" (pie)', 'Mangueras', ['Universal'], 'pie', 85, 40, 210, 420, 'Rack mangueras'),
    inv('inv-006', 'MG-R2-3/8', 'Manguera hidráulica R2 3/8" (pie)', 'Mangueras', ['Universal'], 'pie', 30, 40, 165, 330, 'Rack mangueras'),
    inv('inv-007', 'MG-NC-AIS', 'Manguera no conductiva canasta (pie)', 'Mangueras', ['Altec', 'Terex', 'Versalift'], 'pie', 22, 20, 680, 1250, 'Rack mangueras'),
    inv('inv-008', 'FT-JIC-08', 'Fitting JIC hembra 1/2"', 'Fittings', ['Universal'], 'und', 60, 25, 145, 320, 'Gaveta F1'),
    inv('inv-009', 'FT-ORB-06', 'Adaptador ORB 3/8"', 'Fittings', ['Universal'], 'und', 18, 20, 120, 260, 'Gaveta F2'),
    inv('inv-010', 'SL-CIL-AT', 'Kit de sellos cilindro pluma Altec', 'Sellos', ['Altec'], 'kit', 2, 2, 6800, 11500, 'Gaveta S1'),
    inv('inv-011', 'SL-CIL-SOC', 'Kit de sellos cilindro estabilizador Socage', 'Sellos', ['Socage'], 'kit', 3, 2, 5200, 8900, 'Gaveta S1'),
    inv('inv-012', 'SL-ORING', "Surtido O-rings (caja)", 'Sellos', ['Universal'], 'caja', 4, 2, 1900, 3400, 'Gaveta S2'),
    inv('inv-013', 'AC-HID-46', 'Aceite hidráulico ISO 46 (galón)', 'Aceites', ['Universal'], 'gal', 38, 20, 520, 850, 'Bodega aceites'),
    inv('inv-014', 'AC-HID-AW32', 'Aceite hidráulico AW32 baja temp. (galón)', 'Aceites', ['Altec', 'Terex'], 'gal', 9, 15, 610, 980, 'Bodega aceites'),
    inv('inv-015', 'AC-MOT-1540', 'Aceite de motor 15W-40 (galón)', 'Aceites', ['Universal'], 'gal', 26, 12, 780, 1250, 'Bodega aceites'),
    inv('inv-016', 'MT-FIL-ACE', 'Filtro de aceite de motor diésel', 'Motor', ['Freightliner', 'International', 'Universal'], 'und', 10, 5, 690, 1200, 'Estante 3'),
    inv('inv-017', 'MT-FIL-AIR', 'Filtro de aire motor', 'Motor', ['Universal'], 'und', 6, 4, 1350, 2300, 'Estante 3'),
    inv('inv-018', 'KT-PTO-REP', 'Kit reparación toma de fuerza (PTO)', 'Kits de Reparación', ['Altec', 'Terex', 'Socage'], 'kit', 1, 1, 14500, 23800, 'Gaveta K1'),
    inv('inv-019', 'KT-BOMBA-GR', 'Kit reparación bomba de engranes', 'Kits de Reparación', ['Universal'], 'kit', 2, 1, 9800, 16500, 'Gaveta K1'),
  ];

  // ───────── Órdenes de trabajo ─────────
  const part = (inventoryId: string, quantity: number): PartUsed => {
    const it = inventory.find((i) => i.id === inventoryId)!;
    return { inventoryId, sku: it.sku, name: it.name, quantity, unitPrice: it.price };
  };
  const wo = (o: Partial<WorkOrder> & Pick<WorkOrder, 'id' | 'orderNumber' | 'clientId' | 'equipmentId' | 'date' | 'status'>): WorkOrder => ({
    technician: 'Técnico Principal',
    recordedKm: null,
    recordedHours: null,
    workDescription: '',
    findings: '',
    urgencyLevel: 'Baja',
    recommendations: '',
    observations: '',
    partsUsed: [],
    laborCost: 0,
    photos: [],
    performedRuleIds: [],
    invoiceId: null,
    createdAt: `${o.date}T09:00:00.000Z`,
    updatedAt: `${o.date}T17:00:00.000Z`,
    createdBy: 'Técnico Principal',
    ...o,
  });
  const y = today.slice(0, 4);
  const workOrders: WorkOrder[] = [
    wo({ id: 'wo-001', orderNumber: `OT-${y}-0001`, clientId: 'cli-001', equipmentId: 'eq-002', date: d(-70), status: 'Facturado', invoiceId: 'invc-001', recordedKm: 86500, recordedHours: 905,
      workDescription: 'Reemplazo de manguera de alta presión del cilindro de pluma superior. Prueba de fugas y funcionamiento.', findings: 'Manguera con desgaste por roce contra la estructura.', urgencyLevel: 'Media',
      recommendations: 'Instalar protector espiral en zona de roce.', partsUsed: [part('inv-007', 8), part('inv-008', 2)], laborCost: 6500 }),
    wo({ id: 'wo-002', orderNumber: `OT-${y}-0002`, clientId: 'cli-002', equipmentId: 'eq-004', date: d(-45), status: 'Facturado', invoiceId: 'invc-002', recordedKm: 118000, recordedHours: 1402,
      workDescription: 'Cambio de filtros de retorno y presión. Cambio de aceite hidráulico (15 gal). Ajuste de válvula de alivio.', findings: 'Aceite contaminado con partículas metálicas finas.', urgencyLevel: 'Media',
      recommendations: 'Análisis de aceite en el próximo servicio.', partsUsed: [part('inv-001', 1), part('inv-002', 1), part('inv-013', 15)], laborCost: 8500 }),
    wo({ id: 'wo-003', orderNumber: `OT-${y}-0003`, clientId: 'cli-001', equipmentId: 'eq-001', date: d(-40), status: 'Facturado', invoiceId: 'invc-003', recordedKm: 45000, recordedHours: 190,
      workDescription: 'Mantenimiento básico de motor: cambio de aceite 15W-40 y filtros.', findings: 'Sin novedad.', urgencyLevel: 'Baja', recommendations: 'Próximo servicio de motor a los 50,000 km.',
      partsUsed: [part('inv-015', 4), part('inv-016', 1), part('inv-017', 1)], laborCost: 3500, performedRuleIds: ['r-001c'] }),
    wo({ id: 'wo-004', orderNumber: `OT-${y}-0004`, clientId: 'cli-003', equipmentId: 'eq-006', date: d(-25), status: 'Facturado', invoiceId: 'invc-004', recordedHours: 690,
      workDescription: 'Reparación de fuga en cilindro de inclinación del mástil. Cambio de sellos.', findings: 'Vástago con rayadura leve.', urgencyLevel: 'Media',
      recommendations: 'Monitorear vástago; considerar cromado si reaparece la fuga.', partsUsed: [part('inv-012', 1), part('inv-013', 3)], laborCost: 5200 }),
    wo({ id: 'wo-005', orderNumber: `OT-${y}-0005`, clientId: 'cli-004', equipmentId: 'eq-008', date: d(-35), status: 'Facturado', invoiceId: 'invc-005', recordedKm: 203400, recordedHours: 3150,
      workDescription: 'Inspección dieléctrica y reparación de rotador de canasta. Reemplazo de mangueras no conductivas.', findings: 'Rotador con juego excesivo. Manguera agrietada en sección aislada.', urgencyLevel: 'Crítica',
      recommendations: 'No operar en línea energizada hasta completar prueba dieléctrica anual.', partsUsed: [part('inv-007', 12), part('inv-008', 4)], laborCost: 18500 }),
    wo({ id: 'wo-006', orderNumber: `OT-${y}-0006`, clientId: 'cli-006', equipmentId: 'eq-010', date: d(-15), status: 'Facturado', invoiceId: 'invc-006', recordedKm: 312500, recordedHours: 4105,
      workDescription: 'Cambio de manguera de retorno de grúa articulada.', findings: 'Fitting con rosca dañada.', urgencyLevel: 'Baja', recommendations: '',
      partsUsed: [part('inv-005', 6), part('inv-008', 2)], laborCost: 2500 }),
    wo({ id: 'wo-007', orderNumber: `OT-${y}-0007`, clientId: 'cli-002', equipmentId: 'eq-005', date: d(-12), status: 'Facturado', invoiceId: 'invc-007', recordedKm: 154800, recordedHours: 2210,
      workDescription: 'Diagnóstico de pérdida de potencia hidráulica. Reparación de bomba de engranes.', findings: 'Desgaste en placas de presión de la bomba.', urgencyLevel: 'Crítica',
      recommendations: 'Cambio de filtro de retorno al llegar a 2,500 h.', partsUsed: [part('inv-019', 1), part('inv-013', 12), part('inv-003', 1)], laborCost: 15000 }),
    wo({ id: 'wo-008', orderNumber: `OT-${y}-0008`, clientId: 'cli-001', equipmentId: 'eq-003', date: d(-2), status: 'Completado', recordedKm: 62100, recordedHours: 262,
      workDescription: 'Reparación de fuga en motor hidráulico de barrena. Ajuste de conexiones.', findings: 'El equipo superó las 250 h sin el primer chequeo hidráulico.', urgencyLevel: 'Media',
      recommendations: 'Programar 1er chequeo del sistema hidráulico (250 h) a la mayor brevedad.', partsUsed: [part('inv-012', 1), part('inv-009', 2)], laborCost: 4500 }),
    wo({ id: 'wo-009', orderNumber: `OT-${y}-0009`, clientId: 'cli-001', equipmentId: 'eq-001', date: d(-1), status: 'Completado', recordedKm: 48250, recordedHours: 238,
      workDescription: 'Revisión de controles de canasta. Limpieza y lubricación de rotador.', findings: 'Joystick de canasta con respuesta intermitente.', urgencyLevel: 'Media',
      recommendations: 'Cotizar reemplazo de joystick. Próximo: 1er chequeo hidráulico a las 250 h.', partsUsed: [part('inv-014', 2)], laborCost: 3800 }),
    wo({ id: 'wo-010', orderNumber: `OT-${y}-0010`, clientId: 'cli-001', equipmentId: 'eq-002', date: d(0), status: 'En Proceso', recordedKm: 91320, recordedHours: 1012,
      workDescription: 'Cambio de filtros de retorno (servicio 1,000 h). En espera de filtro de presión.', findings: 'Filtro de retorno saturado, indicador en rojo.', urgencyLevel: 'Media',
      recommendations: '', partsUsed: [part('inv-001', 1)], laborCost: 3000 }),
    wo({ id: 'wo-011', orderNumber: `OT-${y}-0011`, clientId: 'cli-005', equipmentId: 'eq-009', date: d(0), status: 'En Proceso', recordedKm: 18200, recordedHours: 140,
      workDescription: 'Ajuste de estabilizadores y revisión general.', findings: '', urgencyLevel: 'Baja', recommendations: '', partsUsed: [], laborCost: 2500 }),
  ];

  // ───────── Secuencias NCF ─────────
  const ncfSequences: NcfSequence[] = [
    { id: 'ncf-b01', type: 'B01', prefix: 'B01', startNumber: 1, endNumber: 500, currentNumber: 145, expirationDate: d(400), active: true, description: 'Crédito Fiscal — autorización DGII', createdAt: ts(-300) },
    { id: 'ncf-b02', type: 'B02', prefix: 'B02', startNumber: 1, endNumber: 200, currentNumber: 191, expirationDate: d(400), active: true, description: 'Consumidor Final', createdAt: ts(-300) },
    { id: 'ncf-b14', type: 'B14', prefix: 'B14', startNumber: 1, endNumber: 50, currentNumber: 12, expirationDate: d(20), active: true, description: 'Regímenes Especiales (Zona Franca)', createdAt: ts(-300) },
    { id: 'ncf-b15', type: 'B15', prefix: 'B15', startNumber: 1, endNumber: 50, currentNumber: 3, expirationDate: d(400), active: true, description: 'Gubernamental', createdAt: ts(-300) },
  ];

  // ───────── Facturas ─────────
  const woItems = (w: WorkOrder): InvoiceItem[] => [
    ...w.partsUsed.map((p) => ({ description: `${p.name} (${p.sku})`, quantity: p.quantity, unitPrice: p.unitPrice, taxable: true, inventoryId: p.inventoryId, workOrderId: w.id })),
    { description: `Mano de obra ${w.orderNumber}: ${w.workDescription.slice(0, 70)}`, quantity: 1, unitPrice: w.laborCost, taxable: true, inventoryId: null, workOrderId: w.id },
  ];
  const mkInvoice = (id: string, seqId: string, number: number, clientId: string, woIds: string[], issueOffset: number, paid: number[]): Invoice => {
    const client = clients.find((c) => c.id === clientId)!;
    const seq = ncfSequences.find((s) => s.id === seqId)!;
    const items = woIds.flatMap((wid) => woItems(workOrders.find((w) => w.id === wid)!));
    const totals = computeTotals(items, 0.18);
    const issueDate = d(issueOffset);
    const dueDate = addDays(issueDate, client.creditDays);
    const payments = paid.map((frac, i) => ({
      id: `pay-${id}-${i}`,
      date: d(Math.min(0, issueOffset + 10 * (i + 1))),
      amount: Math.round(totals.total * frac * 100) / 100,
      method: (i % 2 ? 'Cheque' : 'Transferencia') as 'Cheque' | 'Transferencia',
      reference: `REF-${1000 + number + i}`,
      by: 'Contabilidad',
    }));
    const amountPaid = Math.round(payments.reduce((s, p) => s + p.amount, 0) * 100) / 100;
    const balance = Math.round((totals.total - amountPaid) * 100) / 100;
    return {
      id, ncf: formatNcf(seq.prefix, number), ncfType: seq.type, sequenceId: seq.id, clientId, clientName: client.name, clientRnc: client.rncOrCedula,
      issueDate, dueDate, creditDays: client.creditDays, workOrderIds: woIds, items, ...totals, amountPaid, balance,
      status: storedStatus(balance, amountPaid, dueDate, today), payments, notes: '', createdAt: `${issueDate}T15:00:00.000Z`, createdBy: 'Contabilidad',
    };
  };
  const invoices: Invoice[] = [
    mkInvoice('invc-001', 'ncf-b01', 140, 'cli-001', ['wo-001'], -68, [1]), // pagada
    mkInvoice('invc-002', 'ncf-b01', 142, 'cli-002', ['wo-002'], -44, [0.5]), // vencida con abono
    mkInvoice('invc-003', 'ncf-b01', 143, 'cli-001', ['wo-003'], -38, []), // vencida (30 días)
    mkInvoice('invc-004', 'ncf-b14', 12, 'cli-003', ['wo-004'], -24, []), // por vencer
    mkInvoice('invc-005', 'ncf-b15', 3, 'cli-004', ['wo-005'], -33, []), // pendiente gobierno 45 días
    mkInvoice('invc-006', 'ncf-b02', 191, 'cli-006', ['wo-006'], -15, [1]), // contado pagada
    mkInvoice('invc-007', 'ncf-b01', 145, 'cli-002', ['wo-007'], -15, []), // vence hoy (15 días)
  ];
  // Factura sin orden (venta de mostrador) — B01 144
  const counterItems: InvoiceItem[] = [
    { description: 'Aceite hidráulico ISO 46 (galón)', quantity: 10, unitPrice: 850, taxable: true, inventoryId: 'inv-013', workOrderId: null },
    { description: 'Filtro hidráulico de retorno 10 micras', quantity: 2, unitPrice: 3200, taxable: true, inventoryId: 'inv-001', workOrderId: null },
  ];
  const ct = computeTotals(counterItems, 0.18);
  invoices.push({
    id: 'invc-008', ncf: formatNcf('B01', 144), ncfType: 'B01', sequenceId: 'ncf-b01', clientId: 'cli-005', clientName: clients[4].name, clientRnc: clients[4].rncOrCedula,
    issueDate: d(-20), dueDate: d(-5), creditDays: 15, workOrderIds: [], items: counterItems, ...ct, amountPaid: 5000, balance: Math.round((ct.total - 5000) * 100) / 100,
    status: storedStatus(ct.total - 5000, 5000, d(-5), today),
    payments: [{ id: 'pay-invc-008-0', date: d(-18), amount: 5000, method: 'Efectivo', reference: 'Recibo 0087', by: 'Operaciones' }],
    notes: 'Venta de mostrador', createdAt: `${d(-20)}T11:00:00.000Z`, createdBy: 'Operaciones',
  });

  // ───────── Cotizaciones ─────────
  const qItem = (code: string, description: string, quantity: number, unitPrice: number): QuoteItem => ({ code, description, quantity, unitPrice, taxable: true, inventoryId: null, workOrderId: null });
  const mkQuote = (n: number, client: Client, ficha: string, day: number, items: QuoteItem[], discountPct: number, paid: boolean): Quote => {
    const t = quoteTotals(items, discountPct, 0.18);
    return {
      id: `quo-${n}`, quoteNumber: String(n).padStart(5, '0'), clientId: client.id, clientName: client.name, clientRnc: client.rncOrCedula, clientAddress: client.address,
      equipmentId: null, ficha, issueDate: d(day), validUntil: d(day + 30), workOrderIds: [], items, discountPct, itbisRate: 0.18, ...t,
      amountPaid: paid ? t.total : 0, balance: paid ? 0 : t.total,
      payments: paid ? [{ id: `pay-quo-${n}`, date: d(day + 2), amount: t.total, method: 'Transferencia', reference: 'TRF-55021', by: 'Operaciones' }] : [],
      status: paid ? 'Aprobada' : 'Pendiente', invoiceId: null, notes: '', createdAt: ts(day), updatedAt: ts(day), createdBy: 'Operaciones',
    };
  };
  const quotes: Quote[] = [
    mkQuote(1, clients[0], 'ER-14', -6, [qItem('', 'Traslado del técnico', 1, 7000), qItem('SERV-02', 'Reconstrucción del sistema eléctrico', 1, 7000), qItem('', 'Servicios de reparación', 1, 9000)], 0, true),
    mkQuote(2, clients[1], 'GC-03', -2, [qItem('', 'Cambio de sellos del cilindro de pluma', 1, 18500), qItem('', 'Manguera hidráulica R2 1/2" (pie)', 12, 380)], 5, false),
  ];

  const counters: Counter[] = [{ id: 'workOrders', value: workOrders.length }, { id: 'quotes', value: quotes.length }];

  return { settings, clients, equipment, inventory, workOrders, ncfSequences, quotes, invoices, counters };
}
