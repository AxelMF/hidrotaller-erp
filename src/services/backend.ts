import type { CollectionName, DocOf, NewDoc } from '../types';

/**
 * Transacción atómica independiente del motor de datos.
 * Regla (igual que Firestore): primero todas las lecturas (get), luego las escrituras.
 */
export interface AtomicTx {
  get<K extends CollectionName>(col: K, id: string): Promise<DocOf<K> | null>;
  set<K extends CollectionName>(col: K, id: string, data: NewDoc<K>): void;
  update<K extends CollectionName>(col: K, id: string, patch: Partial<NewDoc<K>>): void;
  remove(col: CollectionName, id: string): void;
}

export type SeedPayload = { [K in CollectionName]?: DocOf<K>[] };

export interface Backend {
  readonly mode: 'firebase' | 'demo';
  subscribe<K extends CollectionName>(col: K, cb: (docs: DocOf<K>[]) => void, onError?: (e: Error) => void): () => void;
  newId(col: CollectionName): string;
  set<K extends CollectionName>(col: K, id: string, data: NewDoc<K>): Promise<void>;
  update<K extends CollectionName>(col: K, id: string, patch: Partial<NewDoc<K>>): Promise<void>;
  remove(col: CollectionName, id: string): Promise<void>;
  atomic<T>(fn: (tx: AtomicTx) => Promise<T>): Promise<T>;
  /** Sube una imagen (dataURL). Devuelve URL pública y ruta de almacenamiento. */
  uploadImage(path: string, dataUrl: string): Promise<{ url: string; path: string }>;
  deleteFile(path: string): Promise<void>;
  /** Borra las colecciones indicadas y escribe los documentos de prueba. */
  replaceCollections(payload: SeedPayload): Promise<void>;
}

/** Elimina `undefined` (Firestore no los acepta) y clona profundamente. */
export function clean<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function stripId<T extends { id: string }>(doc: T): Omit<T, 'id'> {
  const rest: Partial<T> = { ...doc };
  delete rest.id;
  return rest as Omit<T, 'id'>;
}
