import type { CollectionName, DocOf, NewDoc, Photo } from '../types';
import { clean, type AtomicTx, type Backend, type SeedPayload } from './backend';
import { getSupabase, toError } from './supabase';

type Row = Record<string, unknown>;

const TABLES: Record<CollectionName, string> = {
  users: 'profiles',
  clients: 'clients',
  equipment: 'equipment',
  workOrders: 'work_orders',
  ncfSequences: 'ncf_sequences',
  invoices: 'invoices',
  inventory: 'inventory',
  settings: 'settings',
  counters: 'counters',
};

const BUCKET = 'fotos';
const PAGE = 1000;
const MAX_ATTEMPTS = 5;
const SIGNED_TTL = 7 * 86_400; // segundos

const snake = (k: string) => k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
const camel = (k: string) => k.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());

/** Documento de la app → fila de la tabla (solo cambia el primer nivel; el jsonb queda igual). */
function toRow(col: CollectionName, data: object): Row {
  const row: Row = {};
  for (const [k, v] of Object.entries(clean(data))) row[snake(k)] = v;
  // Los enlaces firmados caducan: se guarda solo la ruta y el enlace se genera al leer.
  if (col === 'workOrders' && Array.isArray(row.photos)) {
    row.photos = (row.photos as Photo[]).map((p) => (p.path ? { ...p, url: '' } : p));
  }
  return row;
}

function fromRow(row: Row): Row {
  const doc: Row = {};
  for (const [k, v] of Object.entries(row)) if (k !== 'rev') doc[camel(k)] = v;
  return doc;
}

/** Motor de datos real: Supabase (Postgres + Storage + tiempo real). */
class SupabaseBackend implements Backend {
  readonly mode = 'supabase' as const;
  private refreshers = new Map<CollectionName, Set<() => Promise<void>>>();
  private signed = new Map<string, { url: string; expires: number }>();

  private async fetchAll(col: CollectionName): Promise<Row[]> {
    const rows: Row[] = [];
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await getSupabase().from(TABLES[col]).select('*').order('id').range(from, from + PAGE - 1);
      if (error) throw toError(error);
      rows.push(...(data as Row[]));
      if (data.length < PAGE) break;
    }
    const docs = rows.map(fromRow);
    if (col === 'workOrders') await this.signPhotos(docs);
    return docs;
  }

  private async signPhotos(orders: Row[]) {
    const photos = orders.flatMap((o) => (o.photos as Photo[]) ?? []).filter((p) => p.path);
    const now = Date.now();
    const missing = [...new Set(photos.map((p) => p.path))].filter((p) => (this.signed.get(p)?.expires ?? 0) < now);
    for (let i = 0; i < missing.length; i += 500) {
      const { data, error } = await getSupabase().storage.from(BUCKET).createSignedUrls(missing.slice(i, i + 500), SIGNED_TTL);
      if (error) {
        console.warn('No se pudieron generar los enlaces de las fotos', error);
        break;
      }
      for (const s of data) if (s.path && s.signedUrl) this.signed.set(s.path, { url: s.signedUrl, expires: now + (SIGNED_TTL * 1000) / 2 });
    }
    for (const p of photos) p.url = this.signed.get(p.path)?.url ?? '';
  }

  subscribe<K extends CollectionName>(col: K, cb: (docs: DocOf<K>[]) => void, onError?: (e: Error) => void) {
    const sb = getSupabase();
    let active = true;
    let latest = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const refresh = async () => {
      const n = ++latest;
      try {
        const docs = await this.fetchAll(col);
        if (active && n === latest) cb(docs as unknown as DocOf<K>[]);
      } catch (e) {
        if (active && n === latest) onError?.(e as Error);
      }
    };
    const refreshSoon = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void refresh(), 200);
    };

    const set = this.refreshers.get(col) ?? new Set();
    set.add(refresh);
    this.refreshers.set(col, set);

    void refresh();
    const channel = sb
      .channel(`${TABLES[col]}-${crypto.randomUUID()}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: TABLES[col] }, refreshSoon)
      // al (re)conectar se vuelve a leer, por si hubo cambios sin conexión
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') refreshSoon();
      });

    return () => {
      active = false;
      clearTimeout(timer);
      set.delete(refresh);
      void sb.removeChannel(channel);
    };
  }

  /** Tras guardar, relee lo cambiado sin esperar el aviso de tiempo real. */
  private async refresh(cols: Iterable<CollectionName>) {
    await Promise.all([...new Set(cols)].flatMap((c) => [...(this.refreshers.get(c) ?? [])].map((f) => f())));
  }

  newId(): string {
    return crypto.randomUUID();
  }

  async set<K extends CollectionName>(col: K, id: string, data: NewDoc<K>) {
    if (col === 'users') {
      // Los perfiles nacen con el usuario; aquí solo se cambian nombre y rol.
      const { displayName, role } = data as unknown as DocOf<'users'>;
      return this.update('users', id, { displayName, role });
    }
    await this.commit([], [{ op: 'set', t: TABLES[col], id, data: toRow(col, data) }]);
    await this.refresh([col]);
  }

  async update<K extends CollectionName>(col: K, id: string, patch: Partial<NewDoc<K>>) {
    const { data, error } = await getSupabase().from(TABLES[col]).update(toRow(col, patch)).eq('id', id).select('id');
    if (error) throw toError(error);
    if (!data.length) throw new Error('Registro inexistente o su rol no tiene permiso para modificarlo.');
    await this.refresh([col]);
  }

  async remove(col: CollectionName, id: string) {
    await this.commit([], [{ op: 'remove', t: TABLES[col], id }]);
    await this.refresh([col]);
  }

  /** true si se guardó; false si otro usuario cambió los datos leídos. */
  private async commit(reads: Row[], writes: Row[]): Promise<boolean> {
    const { error } = await getSupabase().rpc('commit_tx', { p_reads: reads, p_writes: writes });
    if (!error) return true;
    if (error.code === 'PT409') return false;
    throw toError(error);
  }

  /**
   * Lee filas con su versión, acumula las escrituras y las aplica juntas en el servidor.
   * Si alguna fila cambió entretanto, repite todo con los datos nuevos.
   */
  async atomic<T>(fn: (tx: AtomicTx) => Promise<T>): Promise<T> {
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      const reads = new Map<string, Row>();
      const writes: Row[] = [];
      const touched = new Set<CollectionName>();
      const tx: AtomicTx = {
        get: async (col, id) => {
          const { data, error } = await getSupabase().from(TABLES[col]).select('*').eq('id', id).maybeSingle();
          if (error) throw toError(error);
          reads.set(`${col}/${id}`, { t: TABLES[col], id, rev: (data as Row | null)?.rev ?? null });
          return data ? (fromRow(data as Row) as never) : null;
        },
        set: (col, id, data) => {
          writes.push({ op: 'set', t: TABLES[col], id, data: toRow(col, data) });
          touched.add(col);
        },
        update: (col, id, patch) => {
          writes.push({ op: 'update', t: TABLES[col], id, data: toRow(col, patch) });
          touched.add(col);
        },
        remove: (col, id) => {
          writes.push({ op: 'remove', t: TABLES[col], id });
          touched.add(col);
        },
      };
      const result = await fn(tx);
      if (await this.commit([...reads.values()], writes)) {
        await this.refresh(touched);
        return result;
      }
      await new Promise((r) => setTimeout(r, 100 * attempt * Math.random()));
    }
    throw new Error('Otro usuario está modificando los mismos datos. Intente de nuevo.');
  }

  async uploadImage(path: string, dataUrl: string) {
    const blob = await (await fetch(dataUrl)).blob();
    const { error } = await getSupabase().storage.from(BUCKET).upload(path, blob, { contentType: blob.type, upsert: true });
    if (error) throw toError(error);
    return { url: '', path };
  }

  async deleteFile(path: string) {
    if (!path || path.startsWith('data:')) return;
    const { error } = await getSupabase().storage.from(BUCKET).remove([path]);
    if (error) console.warn('No se pudo borrar el archivo', path, error);
  }

  async replaceCollections(payload: SeedPayload) {
    const cols = Object.keys(payload) as CollectionName[];
    const p_data = Object.fromEntries(cols.map((c) => [TABLES[c], (payload[c] ?? []).map((d) => toRow(c, d))]));
    const { error } = await getSupabase().rpc('replace_all', { p_data });
    if (error) throw toError(error);
    await this.refresh(cols);
  }
}

export const supabaseBackend = new SupabaseBackend();
