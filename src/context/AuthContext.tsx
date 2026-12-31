import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Backend } from '../services/backend';
import { demoBackend } from '../services/demoBackend';
import { isSupabaseConfigured } from '../services/supabaseConfig';
import type { Role, UserProfile } from '../types';
import { nowISO } from '../utils/format';
import { loadSeedData } from '../services/operations';

type Mode = 'supabase' | 'demo';

interface AuthState {
  mode: Mode | null;
  profile: UserProfile | null;
  backend: Backend | null;
  loading: boolean;
  cloudAvailable: boolean;
  loginDemo: (role: Role) => Promise<void>;
  /** `sales`: acceso demo de Ventas; solo admite usuarios con rol `demo` */
  login: (email: string, password: string, sales?: boolean) => Promise<void>;
  logout: () => Promise<void>;
  /** solo modo demo: cambiar de rol para probar permisos */
  switchDemoRole: (role: Role) => void;
}

const AuthCtx = createContext<AuthState | null>(null);
const SESSION_KEY = 'hidrotaller-session';

const DEMO_NAMES: Record<Role, string> = {
  admin: 'Técnico Principal (Dueño)',
  operations: 'Operaciones',
  accounting: 'Contabilidad',
};

function demoProfile(role: Role): UserProfile {
  return { id: `demo-${role}`, email: `${role}@demo.local`, displayName: DEMO_NAMES[role], role, createdAt: nowISO() };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<Mode | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [backend, setBackend] = useState<Backend | null>(null);
  const [loading, setLoading] = useState(true);

  const loginDemo = useCallback(async (role: Role) => {
    if (demoBackend.isEmpty()) await loadSeedData(demoBackend, null);
    localStorage.setItem(SESSION_KEY, JSON.stringify({ mode: 'demo', role }));
    setMode('demo');
    setProfile(demoProfile(role));
    setBackend(demoBackend);
  }, []);

  /** Carga el perfil (rol) del usuario autenticado y abre la app. */
  const enter = useCallback(async (userId: string, sales = false) => {
    const [{ getSupabase, toError }, { supabaseBackend }] = await Promise.all([import('../services/supabase'), import('../services/supabaseBackend')]);
    const { data, error } = await getSupabase().from('profiles').select('*').eq('id', userId).maybeSingle();
    if (error) throw toError(error);
    if (!data || data.role === 'pending') {
      await getSupabase().auth.signOut({ scope: 'local' });
      throw new Error('Su usuario aún no tiene acceso. Pida al administrador que le asigne un rol.');
    }
    if (sales && data.role !== 'demo') {
      await getSupabase().auth.signOut({ scope: 'local' });
      throw new Error('Este acceso es solo para la demo de Ventas. Use el inicio de sesión normal.');
    }
    if (data.role === 'demo') {
      // Ventas: el servidor ya validó las credenciales; se trabaja solo con datos de ejemplo locales
      await loginDemo('admin');
      await getSupabase().auth.signOut({ scope: 'local' });
      return;
    }
    setProfile({ id: data.id, email: data.email, displayName: data.display_name, role: data.role as Role, createdAt: data.created_at });
    setMode('supabase');
    setBackend(supabaseBackend);
  }, [loginDemo]);

  // Restaurar sesión demo o sesión de Supabase
  useEffect(() => {
    let cancelled = false;
    let unsub: (() => void) | undefined;
    const saved = localStorage.getItem(SESSION_KEY);
    if (saved) {
      try {
        const s = JSON.parse(saved) as { mode: 'demo'; role: Role };
        if (s.mode === 'demo') {
          setMode('demo');
          setProfile(demoProfile(s.role));
          setBackend(demoBackend);
        }
      } catch {
        localStorage.removeItem(SESSION_KEY);
      }
    }
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }
    (async () => {
      const { getSupabase } = await import('../services/supabase');
      if (cancelled) return;
      const { auth } = getSupabase();
      // Sesión cerrada en otra pestaña, revocada o vencida
      const { data } = auth.onAuthStateChange((event) => {
        if (event !== 'SIGNED_OUT' || localStorage.getItem(SESSION_KEY)) return;
        setProfile(null);
        setMode(null);
        setBackend(null);
      });
      unsub = () => data.subscription.unsubscribe();
      if (saved) return;
      const { data: s } = await auth.getSession();
      if (s.session && !cancelled) await enter(s.session.user.id);
    })()
      .catch((e) => console.error(e))
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
      unsub?.();
    };
  }, [enter]);

  const switchDemoRole = useCallback((role: Role) => {
    localStorage.setItem(SESSION_KEY, JSON.stringify({ mode: 'demo', role }));
    setProfile(demoProfile(role));
  }, []);

  const login = useCallback(
    async (email: string, password: string, sales = false) => {
      const { getSupabase, toError } = await import('../services/supabase');
      const { data, error } = await getSupabase().auth.signInWithPassword({ email, password });
      if (error) throw error.code === 'invalid_credentials' ? new Error('Correo o contraseña incorrectos.') : toError(error);
      await enter(data.user.id, sales);
    },
    [enter],
  );

  const logout = useCallback(async () => {
    if (mode === 'supabase') {
      const { getSupabase } = await import('../services/supabase');
      await getSupabase().auth.signOut({ scope: 'local' });
    }
    localStorage.removeItem(SESSION_KEY);
    setMode(null);
    setProfile(null);
    setBackend(null);
  }, [mode]);

  const value = useMemo<AuthState>(
    () => ({ mode, profile, backend, loading, cloudAvailable: isSupabaseConfigured, loginDemo, login, logout, switchDemoRole }),
    [mode, profile, backend, loading, loginDemo, login, logout, switchDemoRole],
  );
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthCtx);
  if (!ctx) throw new Error('useAuth fuera de AuthProvider');
  return ctx;
}
