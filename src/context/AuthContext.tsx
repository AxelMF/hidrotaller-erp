import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Backend } from '../services/backend';
import { demoBackend } from '../services/demoBackend';
import { isFirebaseConfigured } from '../services/firebaseConfig';
import type { Role, UserProfile } from '../types';
import { nowISO } from '../utils/format';
import { loadSeedData } from '../services/operations';

type Mode = 'firebase' | 'demo';

interface AuthState {
  mode: Mode | null;
  profile: UserProfile | null;
  backend: Backend | null;
  loading: boolean;
  firebaseAvailable: boolean;
  loginDemo: (role: Role) => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string, displayName: string, role: Role) => Promise<void>;
  logout: () => Promise<void>;
  /** solo modo demo: cambiar de rol para probar permisos */
  switchDemoRole: (role: Role) => void;
}

const AuthCtx = createContext<AuthState | null>(null);
const SESSION_KEY = 'hidrotaller-session';
/** Datos del registro en curso (evita carrera con onAuthStateChanged). */
let pendingRegistration: { email: string; displayName: string; role: Role } | null = null;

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

  // Restaurar sesión demo o escuchar sesión de Firebase
  useEffect(() => {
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
    if (!isFirebaseConfigured || saved) {
      setLoading(false);
      return;
    }
    (async () => {
      const [{ onAuthStateChanged }, { getFirebase }, { firebaseBackend }, { doc, getDoc, setDoc }] = await Promise.all([
        import('firebase/auth'),
        import('../services/firebase'),
        import('../services/firebaseBackend'),
        import('firebase/firestore'),
      ]);
      const { auth, db } = getFirebase();
      unsub = onAuthStateChanged(auth, async (user) => {
        try {
          if (!user) {
            setProfile(null);
            setMode(null);
            setBackend(null);
            return;
          }
          const ref = doc(db, 'users', user.uid);
          const snap = await getDoc(ref);
          let p: UserProfile;
          if (snap.exists()) {
            p = { ...(snap.data() as Omit<UserProfile, 'id'>), id: user.uid };
          } else {
            // Registro nuevo → rol elegido. Usuario creado en consola sin perfil → administrador (fase de prueba).
            const pending = pendingRegistration && pendingRegistration.email.toLowerCase() === (user.email ?? '').toLowerCase() ? pendingRegistration : null;
            p = {
              id: user.uid,
              email: user.email ?? '',
              displayName: pending?.displayName || user.displayName || user.email || 'Usuario',
              role: pending?.role ?? 'admin',
              createdAt: nowISO(),
            };
            pendingRegistration = null;
            const { id: _omit, ...rest } = p;
            void _omit;
            await setDoc(ref, rest);
          }
          setProfile(p);
          setMode('firebase');
          setBackend(firebaseBackend);
        } catch (e) {
          console.error(e);
          setProfile(null);
        } finally {
          setLoading(false);
        }
      });
      if (!auth.currentUser) setLoading(false);
    })().catch((e) => {
      console.error(e);
      setLoading(false);
    });
    return () => unsub?.();
  }, []);

  const loginDemo = useCallback(async (role: Role) => {
    if (demoBackend.isEmpty()) await loadSeedData(demoBackend, null);
    localStorage.setItem(SESSION_KEY, JSON.stringify({ mode: 'demo', role }));
    setMode('demo');
    setProfile(demoProfile(role));
    setBackend(demoBackend);
  }, []);

  const switchDemoRole = useCallback((role: Role) => {
    localStorage.setItem(SESSION_KEY, JSON.stringify({ mode: 'demo', role }));
    setProfile(demoProfile(role));
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const [{ signInWithEmailAndPassword }, { getFirebase }] = await Promise.all([import('firebase/auth'), import('../services/firebase')]);
    setLoading(true);
    try {
      await signInWithEmailAndPassword(getFirebase().auth, email, password);
    } catch (e) {
      setLoading(false);
      throw e;
    }
  }, []);

  const register = useCallback(async (email: string, password: string, displayName: string, role: Role) => {
    const [{ createUserWithEmailAndPassword, updateProfile }, { getFirebase }] = await Promise.all([
      import('firebase/auth'),
      import('../services/firebase'),
    ]);
    const { auth } = getFirebase();
    setLoading(true);
    pendingRegistration = { email, displayName, role };
    try {
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      await updateProfile(cred.user, { displayName });
    } catch (e) {
      pendingRegistration = null;
      setLoading(false);
      throw e;
    }
  }, []);

  const logout = useCallback(async () => {
    if (mode === 'firebase') {
      const [{ signOut }, { getFirebase }] = await Promise.all([import('firebase/auth'), import('../services/firebase')]);
      await signOut(getFirebase().auth);
    }
    localStorage.removeItem(SESSION_KEY);
    setMode(null);
    setProfile(null);
    setBackend(null);
  }, [mode]);

  const value = useMemo<AuthState>(
    () => ({ mode, profile, backend, loading, firebaseAvailable: isFirebaseConfigured, loginDemo, login, register, logout, switchDemoRole }),
    [mode, profile, backend, loading, loginDemo, login, register, logout, switchDemoRole],
  );
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthCtx);
  if (!ctx) throw new Error('useAuth fuera de AuthProvider');
  return ctx;
}
