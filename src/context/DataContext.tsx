import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useAuth } from './AuthContext';
import type { Backend } from '../services/backend';
import type {
  Client,
  CollectionName,
  CompanySettings,
  Equipment,
  InventoryItem,
  Invoice,
  NcfSequence,
  Quote,
  UserProfile,
  WorkOrder,
} from '../types';
import { refreshOverdueStatuses } from '../services/operations';

export interface AppData {
  users: UserProfile[];
  clients: Client[];
  equipment: Equipment[];
  workOrders: WorkOrder[];
  ncfSequences: NcfSequence[];
  quotes: Quote[];
  invoices: Invoice[];
  inventory: InventoryItem[];
  settings: CompanySettings | null;
}

interface DataState extends AppData {
  backend: Backend;
  loading: boolean;
  error: string | null;
  clientById: Map<string, Client>;
  equipmentById: Map<string, Equipment>;
  inventoryById: Map<string, InventoryItem>;
  /** nombre visible del usuario actual (para auditoría) */
  by: string;
}

const DataCtx = createContext<DataState | null>(null);

const LIVE: CollectionName[] = ['users', 'clients', 'equipment', 'workOrders', 'ncfSequences', 'quotes', 'invoices', 'inventory', 'settings'];

const EMPTY: AppData = {
  users: [],
  clients: [],
  equipment: [],
  workOrders: [],
  ncfSequences: [],
  quotes: [],
  invoices: [],
  inventory: [],
  settings: null,
};

export function DataProvider({ children }: { children: ReactNode }) {
  const { backend, profile } = useAuth();
  const [data, setData] = useState<AppData>(EMPTY);
  const [loaded, setLoaded] = useState<Set<CollectionName>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const refreshed = useRef(false);

  useEffect(() => {
    if (!backend || !profile) return;
    setData(EMPTY);
    setLoaded(new Set());
    refreshed.current = false;
    const unsubs = LIVE.map((col) =>
      backend.subscribe(
        col,
        (docs) => {
          setData((prev) => {
            if (col === 'settings') {
              const s = (docs as CompanySettings[]).find((d) => d.id === 'company') ?? null;
              return { ...prev, settings: s };
            }
            return { ...prev, [col]: docs };
          });
          setLoaded((prev) => (prev.has(col) ? prev : new Set(prev).add(col)));
        },
        (e) => {
          console.error(col, e);
          setError(`No se pudo leer "${col}": ${e.message}`);
          setLoaded((prev) => new Set(prev).add(col));
        },
      ),
    );
    return () => unsubs.forEach((u) => u());
  }, [backend, profile?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const loading = !!backend && loaded.size < LIVE.length;

  // Al cargar, marcar como "Vencida" las facturas cuyo vencimiento pasó.
  useEffect(() => {
    if (loading || !backend || refreshed.current || profile?.role === undefined) return;
    refreshed.current = true;
    refreshOverdueStatuses(backend, data.invoices).catch((e) => console.warn('No se pudo actualizar estados', e));
  }, [loading, backend, data.invoices, profile?.role]);

  const value = useMemo<DataState | null>(() => {
    if (!backend) return null;
    return {
      ...data,
      backend,
      loading,
      error,
      clientById: new Map(data.clients.map((c) => [c.id, c])),
      equipmentById: new Map(data.equipment.map((e) => [e.id, e])),
      inventoryById: new Map(data.inventory.map((i) => [i.id, i])),
      by: profile?.displayName || profile?.email || 'Usuario',
    };
  }, [data, backend, loading, error, profile]);

  if (!value) return <>{children}</>;
  return <DataCtx.Provider value={value}>{children}</DataCtx.Provider>;
}

export function useData(): DataState {
  const ctx = useContext(DataCtx);
  if (!ctx) throw new Error('useData requiere una sesión activa');
  return ctx;
}
