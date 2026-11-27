import { COLLECTIONS, type CollectionName, type DocOf, type NewDoc } from '../types';
import { clean, type AtomicTx, type Backend, type SeedPayload } from './backend';

/**
 * Motor de datos local (Modo Demo / Vista Previa).
 * Guarda todo en localStorage y emite cambios en tiempo real a los suscriptores,
 * imitando el comportamiento de onSnapshot de Firestore.
 */
const STORAGE_KEY = 'hidrotaller-demo-db-v1';

type Store = Record<CollectionName, Record<string, Record<string, unknown>>>;

function emptyStore(): Store {
  return COLLECTIONS.reduce((acc, c) => ({ ...acc, [c]: {} }), {} as Store);
}

function loadStore(): Store {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyStore();
    return { ...emptyStore(), ...(JSON.parse(raw) as Partial<Store>) };
  } catch {
    return emptyStore();
  }
}

class DemoBackend implements Backend {
  readonly mode = 'demo' as const;
  private store: Store = loadStore();
  private listeners = new Map<CollectionName, Set<(docs: unknown[]) => void>>();

  isEmpty(): boolean {
    return Object.keys(this.store.clients).length === 0 && Object.keys(this.store.settings).length === 0;
  }

  private persist(changed: Iterable<CollectionName>) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.store));
    } catch (e) {
      console.error(e);
      throw new Error('Almacenamiento local lleno. Elimine fotos o reinicie los datos demo.');
    } finally {
      for (const col of new Set(changed)) this.emit(col);
    }
  }

  private docs(col: CollectionName) {
    return Object.entries(this.store[col]).map(([id, d]) => ({ ...clean(d), id }));
  }

  private emit(col: CollectionName) {
    const docs = this.docs(col);
    this.listeners.get(col)?.forEach((cb) => cb(docs));
  }

  subscribe<K extends CollectionName>(col: K, cb: (docs: DocOf<K>[]) => void): () => void {
    const set = this.listeners.get(col) ?? new Set();
    const listener = cb as (docs: unknown[]) => void;
    set.add(listener);
    this.listeners.set(col, set);
    queueMicrotask(() => listener(this.docs(col)));
    return () => set.delete(listener);
  }

  newId(col: CollectionName): string {
    return `${col.slice(0, 3)}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  }

  async set<K extends CollectionName>(col: K, id: string, data: NewDoc<K>) {
    (this.store[col] as Record<string, Record<string, unknown>>)[id] = clean(data) as Record<string, unknown>;
    this.persist([col]);
  }

  async update<K extends CollectionName>(col: K, id: string, patch: Partial<NewDoc<K>>) {
    const table = this.store[col] as Record<string, Record<string, unknown>>;
    if (!table[id]) throw new Error(`Documento ${col}/${id} no existe`);
    table[id] = { ...table[id], ...clean(patch) };
    this.persist([col]);
  }

  async remove(col: CollectionName, id: string) {
    delete this.store[col][id];
    this.persist([col]);
  }

  async atomic<T>(fn: (tx: AtomicTx) => Promise<T>): Promise<T> {
    const working: Store = clean(this.store);
    const changed = new Set<CollectionName>();
    const tx: AtomicTx = {
      get: async (col, id) => {
        const d = working[col][id];
        return d ? ({ ...clean(d), id } as never) : null;
      },
      set: (col, id, data) => {
        (working[col] as Record<string, Record<string, unknown>>)[id] = clean(data) as Record<string, unknown>;
        changed.add(col);
      },
      update: (col, id, patch) => {
        const table = working[col] as Record<string, Record<string, unknown>>;
        if (!table[id]) throw new Error(`Documento ${col}/${id} no existe`);
        table[id] = { ...table[id], ...clean(patch) };
        changed.add(col);
      },
      remove: (col, id) => {
        delete working[col][id];
        changed.add(col);
      },
    };
    const result = await fn(tx);
    this.store = working;
    this.persist(changed);
    return result;
  }

  async uploadImage(path: string, dataUrl: string) {
    // En modo demo la imagen se conserva como base64 (vista previa local).
    return { url: dataUrl, path };
  }

  async deleteFile() {
    /* nada que borrar en modo demo */
  }

  async replaceCollections(payload: SeedPayload) {
    const changed: CollectionName[] = [];
    for (const col of Object.keys(payload) as CollectionName[]) {
      const docs = payload[col] ?? [];
      this.store[col] = {};
      for (const d of docs) {
        const { id, ...rest } = d as unknown as { id: string } & Record<string, unknown>;
        this.store[col][id] = clean(rest);
      }
      changed.push(col);
    }
    this.persist(changed);
  }

  resetAll() {
    this.store = emptyStore();
    localStorage.removeItem(STORAGE_KEY);
    COLLECTIONS.forEach((c) => this.emit(c));
  }
}

export const demoBackend = new DemoBackend();
