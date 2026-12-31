import { useState, type FormEvent } from 'react';
import { FlaskConical, LogIn, Wrench, Briefcase, Calculator, RotateCcw } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { errorMessage, useToast } from '../context/ToastContext';
import { ROLE_LABELS, type Role } from '../types';
import { BRAND } from '../config/brand';
import { demoBackend } from '../services/demoBackend';
import { loadSeedData } from '../services/operations';

const ROLE_ICONS: Record<Role, typeof Wrench> = { admin: Wrench, operations: Briefcase, accounting: Calculator };
const ROLE_DESC: Record<Role, string> = {
  admin: 'Acceso total: órdenes, diagnósticos, fotos, facturación y configuración.',
  operations: 'Clientes, órdenes, cobros, recordatorios, inventario y alertas.',
  accounting: 'Facturación NCF, secuencias DGII, cuentas por cobrar y 607.',
};

export default function LoginPage() {
  const { cloudAvailable, login, loginDemo } = useAuth();
  const toast = useToast();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [sales, setSales] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await login(email.trim(), password, sales);
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  function toggleSales() {
    setSales((v) => !v);
    setEmail('');
    setPassword('');
  }

  async function resetDemo() {
    if (!confirm('¿Restablecer los datos de prueba locales? Se perderán los cambios hechos en Modo Demo.')) return;
    demoBackend.resetAll();
    await loadSeedData(demoBackend, null);
    toast('Datos de prueba cargados nuevamente');
  }

  return (
    <div className="flex min-h-screen flex-col bg-navy-900 bg-[radial-gradient(ellipse_at_top,_#1E293B,_#0F172A_60%)] px-4 py-8 text-white">
      <div className={`mx-auto w-full ${cloudAvailable ? 'max-w-md' : 'max-w-5xl'}`}>
        <div className="mb-8 flex flex-col items-center gap-4 text-center">
          <div className="rounded-3xl bg-white p-4 shadow-lg">
            <img src={BRAND.logo} alt={`Logo de ${BRAND.name}`} className="h-28 w-auto" />
          </div>
          <h1 className="text-2xl font-extrabold">{BRAND.name}</h1>
        </div>

        <div className={cloudAvailable ? '' : 'grid gap-6 md:grid-cols-2'}>
          {/* ───── Supabase ───── */}
          <div className="rounded-2xl border border-navy-700 bg-navy-800/60 p-5">
            <h2 className="mb-4 flex items-center gap-2 font-bold">
              {sales ? <FlaskConical className="h-5 w-5 text-brand-400" /> : <LogIn className="h-5 w-5 text-brand-400" />}
              {sales ? 'Demo · Área de Ventas' : 'Iniciar sesión'}
            </h2>
            {!cloudAvailable ? (
              <div className="rounded-xl bg-navy-900 p-4 text-sm text-slate-300">
                <p className="font-semibold text-brand-400">Supabase aún no está configurado.</p>
                <p className="mt-2">
                  Defina las variables <code className="text-brand-400">VITE_SUPABASE_*</code> (ver README). Mientras tanto use el <b>Modo Demo</b>.
                </p>
              </div>
            ) : (
              <form onSubmit={submit} className="space-y-3 text-slate-900">
                <input className="input" type="email" autoComplete="email" placeholder="correo@empresa.do" value={email} onChange={(e) => setEmail(e.target.value)} required />
                <input className="input" type="password" autoComplete="current-password" placeholder="Contraseña" value={password} onChange={(e) => setPassword(e.target.value)} required />
                <button className="btn-primary w-full" disabled={busy}>
                  {busy ? 'Entrando…' : sales ? 'Entrar a la demo' : 'Entrar'}
                </button>
                <p className="text-xs text-slate-400">
                  {sales ? 'Use las credenciales de Ventas. Solo muestra datos de ejemplo.' : '¿No tiene usuario? El administrador lo crea en Configuración → Usuarios y roles.'}
                </p>
              </form>
            )}
            {cloudAvailable && (
              <div className="mt-4 flex justify-end border-t border-navy-700 pt-3">
                <button type="button" onClick={toggleSales} className="flex items-center gap-1.5 py-1 text-xs font-semibold text-slate-400 hover:text-brand-400">
                  {sales ? 'Volver al inicio de sesión' : <><FlaskConical className="h-3.5 w-3.5" /> Demo Ventas</>}
                </button>
              </div>
            )}
          </div>

          {/* ───── Demo sin servidor (desarrollo) ───── */}
          {!cloudAvailable && (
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
          )}
        </div>
      </div>
    </div>
  );
}
