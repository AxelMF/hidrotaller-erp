import { useState, type FormEvent } from 'react';
import { Droplets, FlaskConical, LogIn, UserPlus, Wrench, Briefcase, Calculator, RotateCcw } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { errorMessage, useToast } from '../context/ToastContext';
import { ROLE_LABELS, type Role } from '../types';
import { demoBackend } from '../services/demoBackend';
import { loadSeedData } from '../services/operations';

const ROLE_ICONS: Record<Role, typeof Wrench> = { admin: Wrench, operations: Briefcase, accounting: Calculator };
const ROLE_DESC: Record<Role, string> = {
  admin: 'Acceso total: órdenes, diagnósticos, fotos, facturación y configuración.',
  operations: 'Clientes, órdenes, cobros, recordatorios, inventario y alertas.',
  accounting: 'Facturación NCF, secuencias DGII, cuentas por cobrar y 607.',
};

function authError(e: unknown): string {
  const msg = errorMessage(e);
  if (msg.includes('invalid-credential') || msg.includes('wrong-password') || msg.includes('user-not-found')) return 'Correo o contraseña incorrectos.';
  if (msg.includes('email-already-in-use')) return 'Ese correo ya está registrado.';
  if (msg.includes('weak-password')) return 'La contraseña debe tener al menos 6 caracteres.';
  if (msg.includes('operation-not-allowed')) return 'Active el proveedor Email/Contraseña en Firebase Authentication.';
  return msg;
}

export default function LoginPage() {
  const { firebaseAvailable, login, register, loginDemo } = useAuth();
  const toast = useToast();
  const [tab, setTab] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState<Role>('admin');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      if (tab === 'login') await login(email, password);
      else await register(email, password, name || email, role);
    } catch (err) {
      toast(authError(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function resetDemo() {
    if (!confirm('¿Restablecer los datos de prueba locales? Se perderán los cambios hechos en Modo Demo.')) return;
    demoBackend.resetAll();
    await loadSeedData(demoBackend, null);
    toast('Datos de prueba cargados nuevamente');
  }

  return (
    <div className="flex min-h-screen flex-col bg-navy-900 bg-[radial-gradient(ellipse_at_top,_#1E293B,_#0F172A_60%)] px-4 py-8 text-white">
      <div className="mx-auto w-full max-w-5xl">
        <div className="mb-8 flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-brand-500 text-navy-900">
            <Droplets className="h-7 w-7" />
          </div>
          <div>
            <h1 className="text-2xl font-extrabold">HidroTaller ERP</h1>
            <p className="text-sm text-slate-400">Servicios Hidráulicos y Mecánica · República Dominicana</p>
          </div>
        </div>

        <div className="grid gap-6 md:grid-cols-2">
          {/* ───── Firebase ───── */}
          <div className="rounded-2xl border border-navy-700 bg-navy-800/60 p-5">
            <div className="mb-4 flex gap-2">
              <button className={`btn flex-1 ${tab === 'login' ? 'bg-brand-500 text-navy-900' : 'bg-navy-700 text-slate-200'}`} onClick={() => setTab('login')}>
                <LogIn className="h-4 w-4" /> Iniciar sesión
              </button>
              <button className={`btn flex-1 ${tab === 'register' ? 'bg-brand-500 text-navy-900' : 'bg-navy-700 text-slate-200'}`} onClick={() => setTab('register')}>
                <UserPlus className="h-4 w-4" /> Crear usuario
              </button>
            </div>
            {!firebaseAvailable ? (
              <div className="rounded-xl bg-navy-900 p-4 text-sm text-slate-300">
                <p className="font-semibold text-brand-400">Firebase aún no está configurado.</p>
                <p className="mt-2">
                  Defina las variables <code className="text-brand-400">VITE_FIREBASE_*</code> en <code>.env.local</code> o en Cloudflare Pages (ver README). Mientras tanto use el{' '}
                  <b>Modo Demo</b>.
                </p>
              </div>
            ) : (
              <form onSubmit={submit} className="space-y-3 text-slate-900">
                {tab === 'register' && (
                  <>
                    <input className="input" placeholder="Nombre completo" value={name} onChange={(e) => setName(e.target.value)} required />
                    <select className="input" value={role} onChange={(e) => setRole(e.target.value as Role)}>
                      {Object.entries(ROLE_LABELS).map(([r, l]) => (
                        <option key={r} value={r}>
                          {l}
                        </option>
                      ))}
                    </select>
                  </>
                )}
                <input className="input" type="email" autoComplete="email" placeholder="correo@empresa.do" value={email} onChange={(e) => setEmail(e.target.value)} required />
                <input className="input" type="password" autoComplete={tab === 'login' ? 'current-password' : 'new-password'} placeholder="Contraseña" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={6} />
                <button className="btn-primary w-full" disabled={busy}>
                  {busy ? 'Procesando…' : tab === 'login' ? 'Entrar' : 'Crear usuario y entrar'}
                </button>
                {tab === 'register' && <p className="text-xs text-slate-400">Fase de prueba: el rol se elige al registrarse. El administrador puede cambiarlo luego en Configuración.</p>}
              </form>
            )}
          </div>

          {/* ───── Demo ───── */}
          <div className="rounded-2xl border border-brand-500/40 bg-navy-800/60 p-5">
            <div className="mb-1 flex items-center gap-2 text-brand-400">
              <FlaskConical className="h-5 w-5" />
              <h2 className="font-bold">Modo Demo / Vista Previa Local</h2>
            </div>
            <p className="mb-4 text-sm text-slate-400">Entre con datos de ejemplo precargados (clientes, camiones Altec/Terex/Socage, facturas B01, alertas 250h/500h). Todo se guarda en este navegador.</p>
            <div className="space-y-2">
              {(Object.keys(ROLE_LABELS) as Role[]).map((r) => {
                const Icon = ROLE_ICONS[r];
                return (
                  <button key={r} onClick={() => loginDemo(r)} className="flex w-full items-center gap-3 rounded-xl bg-navy-900 p-3 text-left transition hover:bg-navy-700">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-brand-500 text-navy-900">
                      <Icon className="h-5 w-5" />
                    </div>
                    <div>
                      <div className="font-semibold">{ROLE_LABELS[r]}</div>
                      <div className="text-xs text-slate-400">{ROLE_DESC[r]}</div>
                    </div>
                  </button>
                );
              })}
            </div>
            <button onClick={resetDemo} className="mt-4 flex items-center gap-2 text-xs font-semibold text-slate-400 hover:text-brand-400">
              <RotateCcw className="h-4 w-4" /> Cargar / Resetear datos de prueba locales
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
