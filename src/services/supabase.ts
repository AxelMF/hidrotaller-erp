import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabaseConfig } from './supabaseConfig';

let client: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient {
  if (!isSupabaseConfigured) throw new Error('Supabase no está configurado. Defina las variables VITE_SUPABASE_* (ver .env.example).');
  client ??= createClient(supabaseConfig.url, supabaseConfig.key);
  return client;
}

/** Convierte errores de Supabase en mensajes entendibles. */
export function toError(e: { message?: string; code?: string }): Error {
  const msg = e.message ?? 'Error desconocido';
  if (msg.includes('row-level security') || msg.includes('permission denied')) return new Error('Su rol no tiene permiso para esta operación.');
  if (e.code === '23503') return new Error('No se puede completar: el registro está relacionado con otros datos.');
  if (e.code === '23505') return new Error(msg.includes('ncf') ? 'Ese NCF ya fue utilizado en otra factura. Revise la secuencia.' : 'Ya existe un registro con ese número.');
  if (e.code === '22007') return new Error('Hay una fecha vacía o no válida.');
  if (msg.includes('Failed to fetch')) return new Error('Sin conexión con el servidor. Revise su internet e intente de nuevo.');
  return new Error(msg);
}

/** Crea un usuario con rol (solo admin; lo valida la función `create-user` en el servidor). */
export async function createUser(input: { email: string; password: string; displayName: string; role: string }) {
  const { error } = await getSupabase().functions.invoke('create-user', { body: input });
  if (!error) return;
  const res = (error as { context?: unknown }).context;
  if (res instanceof Response) {
    const body = (await res.json().catch(() => null)) as { error?: string } | null;
    if (body?.error) throw new Error(body.error);
  }
  throw toError(error);
}
