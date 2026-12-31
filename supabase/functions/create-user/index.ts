// Crea usuarios del sistema. Solo un administrador puede llamarla.
import { createClient } from 'npm:@supabase/supabase-js@2.121.0';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const ROLES = ['admin', 'operations', 'accounting', 'demo'];

function reply(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return reply(405, { error: 'Método no permitido' });

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // 1) Quién llama y si es administrador
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: caller } = await admin.auth.getUser(token);
  if (!caller?.user) return reply(401, { error: 'Sesión no válida' });
  const { data: me } = await admin.from('profiles').select('role').eq('id', caller.user.id).maybeSingle();
  if (me?.role !== 'admin') return reply(403, { error: 'Solo el administrador puede crear usuarios' });

  // 2) Validar datos
  const body = await req.json().catch(() => null);
  const email = String(body?.email ?? '').trim().toLowerCase();
  const password = String(body?.password ?? '');
  const displayName = String(body?.displayName ?? '').trim();
  const role = String(body?.role ?? '');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return reply(400, { error: 'Correo no válido' });
  if (password.length < 8) return reply(400, { error: 'La contraseña debe tener al menos 8 caracteres' });
  if (!displayName) return reply(400, { error: 'Escriba el nombre' });
  if (!ROLES.includes(role)) return reply(400, { error: 'Rol no válido' });

  // 3) Crear y asignar rol (el trigger crea el perfil como "pending")
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { display_name: displayName },
  });
  if (error || !data.user) {
    const exists = error?.code === 'email_exists';
    return reply(400, { error: exists ? 'Ese correo ya está registrado' : (error?.message ?? 'No se pudo crear el usuario') });
  }
  const { error: roleError } = await admin.from('profiles').update({ role, display_name: displayName }).eq('id', data.user.id);
  if (roleError) {
    await admin.auth.admin.deleteUser(data.user.id);
    return reply(500, { error: 'No se pudo asignar el rol' });
  }
  return reply(200, { id: data.user.id });
});
