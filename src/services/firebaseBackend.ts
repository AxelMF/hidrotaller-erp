import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  runTransaction,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { deleteObject, getDownloadURL, ref, uploadString } from 'firebase/storage';
import type { CollectionName, DocOf, NewDoc } from '../types';
import { clean, type AtomicTx, type Backend, type SeedPayload } from './backend';
import { getFirebase } from './firebase';

/** Motor de datos real: Cloud Firestore + Firebase Storage. */
class FirebaseBackend implements Backend {
  readonly mode = 'firebase' as const;

  private get db() {
    return getFirebase().db;
  }

  subscribe<K extends CollectionName>(col: K, cb: (docs: DocOf<K>[]) => void, onError?: (e: Error) => void) {
    return onSnapshot(
      collection(this.db, col),
      (snap) => cb(snap.docs.map((d) => ({ ...d.data(), id: d.id }) as DocOf<K>)),
      (err) => onError?.(err),
    );
  }

  newId(col: CollectionName): string {
    return doc(collection(this.db, col)).id;
  }

  async set<K extends CollectionName>(col: K, id: string, data: NewDoc<K>) {
    await setDoc(doc(this.db, col, id), clean(data) as Record<string, unknown>);
  }

  async update<K extends CollectionName>(col: K, id: string, patch: Partial<NewDoc<K>>) {
    await updateDoc(doc(this.db, col, id), clean(patch) as Record<string, unknown>);
  }

  async remove(col: CollectionName, id: string) {
    await deleteDoc(doc(this.db, col, id));
  }

  async atomic<T>(fn: (tx: AtomicTx) => Promise<T>): Promise<T> {
    return runTransaction(this.db, async (t) => {
      const tx: AtomicTx = {
        get: async (col, id) => {
          const snap = await t.get(doc(this.db, col, id));
          return snap.exists() ? ({ ...snap.data(), id: snap.id } as never) : null;
        },
        set: (col, id, data) => {
          t.set(doc(this.db, col, id), clean(data) as Record<string, unknown>);
        },
        update: (col, id, patch) => {
          t.update(doc(this.db, col, id), clean(patch) as Record<string, unknown>);
        },
        remove: (col, id) => {
          t.delete(doc(this.db, col, id));
        },
      };
      return fn(tx);
    });
  }

  async uploadImage(path: string, dataUrl: string) {
    const r = ref(getFirebase().storage, path);
    await uploadString(r, dataUrl, 'data_url');
    return { url: await getDownloadURL(r), path };
  }

  async deleteFile(path: string) {
    if (!path || path.startsWith('data:')) return;
    try {
      await deleteObject(ref(getFirebase().storage, path));
    } catch (e) {
      console.warn('No se pudo borrar el archivo', path, e);
    }
  }

  async replaceCollections(payload: SeedPayload) {
    // 1) borrar documentos existentes de cada colección (lotes de 400)
    for (const col of Object.keys(payload) as CollectionName[]) {
      const snap = await getDocs(collection(this.db, col));
      for (let i = 0; i < snap.docs.length; i += 400) {
        const batch = writeBatch(this.db);
        snap.docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
        await batch.commit();
      }
    }
    // 2) escribir los documentos de prueba
    const writes: { col: CollectionName; id: string; data: Record<string, unknown> }[] = [];
    for (const col of Object.keys(payload) as CollectionName[]) {
      for (const d of payload[col] ?? []) {
        const { id, ...rest } = d as unknown as { id: string } & Record<string, unknown>;
        writes.push({ col, id, data: clean(rest) });
      }
    }
    for (let i = 0; i < writes.length; i += 400) {
      const batch = writeBatch(this.db);
      writes.slice(i, i + 400).forEach((w) => batch.set(doc(this.db, w.col, w.id), w.data));
      await batch.commit();
    }
  }
}

export const firebaseBackend = new FirebaseBackend();
