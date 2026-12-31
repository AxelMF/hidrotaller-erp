import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Database, ImagePlus, Settings as SettingsIcon, Trash2, Users } from 'lucide-react';
import { useData } from '../context/DataContext';
import { useAuth } from '../context/AuthContext';
import { errorMessage, useToast } from '../context/ToastContext';
import { Badge, Card, Field, PageHeader } from '../components/ui';
import { can } from '../config/permissions';
import { loadSeedData, saveSettings, saveUserProfile } from '../services/operations';
import { ROLE_LABELS, type CompanySettings, type Role } from '../types';
import { compressImage } from '../utils/image';
import { isSupabaseConfigured } from '../services/supabaseConfig';

const DEFAULT: CompanySettings = {
  id: 'company',
  name: '',
  rnc: '',
  address: '',
  phone: '',
  email: '',
  logoDataUrl: '',
  logoUrl: '',
  itbisRate: 0.18,
  reportFooter: '',
  bankAccounts: '',
};

const NEW_USER = { displayName: '', email: '', password: '', role: 'operations' as Role };

export default function SettingsPage() {
  const { settings, users, backend } = useData();
  const { profile, mode } = useAuth();
  const toast = useToast();
  const role = profile?.role;
  const [s, setS] = useState<CompanySettings>(settings ?? DEFAULT);
  const [busy, setBusy] = useState(false);
  const [nu, setNu] = useState(NEW_USER);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (settings) setS(settings);
  }, [settings]);

  async function onLogo(file?: File) {
    if (!file) return;
    try {
      // PNG para conservar transparencia; versión pequeña embebida para los PDF
      const dataUrl = await compressImage(file, 360, 0.9, 'image/png');
      setS((p) => ({ ...p, logoDataUrl: dataUrl, logoUrl: '' }));
      toast('Logo cargado. Pulse "Guardar" para conservarlo.', 'info');
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  }

  async function save() {
    setBusy(true);
    try {
      await saveSettings(backend, s);
      toast('Configuración guardada');
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function seed() {
    const what = 'Se BORRARÁN y reemplazarán: clientes, equipos, órdenes, facturas, secuencias NCF, inventario y configuración.';
    if (mode !== 'demo' || !confirm(`¿Cargar / resetear los datos de prueba en este navegador (Modo Demo)?\n\n${what}`)) return;
    setBusy(true);
    try {
      await loadSeedData(backend, null);
      toast('Datos de prueba cargados');
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function addUser(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const { createUser } = await import('../services/supabase');
      await createUser(nu);
      toast(`Usuario ${nu.email} creado`);
      setNu(NEW_USER);
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function changeRole(uid: string, r: Role) {
    const u = users.find((x) => x.id === uid);
    if (!u) return;
    if (uid === profile?.id && r !== 'admin' && !confirm('Está quitándose el rol de administrador. ¿Continuar?')) return;
    try {
      await saveUserProfile(backend, { ...u, role: r });
      toast('Rol actualizado');
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader title="Configuración" subtitle="Datos de la empresa, logo y usuarios" icon={SettingsIcon} />

      <Card title="Empresa (aparece en informes y facturas)">
        <div className="grid gap-4 md:grid-cols-3">
          <div className="md:row-span-3">
            <span className="label">Logo</span>
            <div className="flex aspect-square w-full max-w-[200px] items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50">
              {s.logoDataUrl || s.logoUrl ? <img src={s.logoDataUrl || s.logoUrl} alt="Logo" className="max-h-full max-w-full object-contain p-2" /> : <ImagePlus className="h-10 w-10 text-slate-300" />}
            </div>
            {can(role, 'editCompany') && (
              <div className="mt-2 flex gap-2">
                <button className="btn-secondary btn-sm" onClick={() => fileRef.current?.click()}><ImagePlus className="h-4 w-4" /> Subir logo</button>
                {(s.logoDataUrl || s.logoUrl) && (
                  <button className="btn-ghost btn-sm text-red-600" onClick={() => setS({ ...s, logoDataUrl: '', logoUrl: '' })}><Trash2 className="h-4 w-4" /></button>
                )}
              </div>
            )}
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => onLogo(e.target.files?.[0])} />
          </div>
          <Field label="Razón social" className="md:col-span-2"><input className="input" value={s.name} onChange={(e) => setS({ ...s, name: e.target.value })} /></Field>
          <Field label="RNC"><input className="input" value={s.rnc} onChange={(e) => setS({ ...s, rnc: e.target.value })} /></Field>
          <Field label="Teléfono"><input className="input" value={s.phone} onChange={(e) => setS({ ...s, phone: e.target.value })} /></Field>
          <Field label="Correo"><input className="input" value={s.email} onChange={(e) => setS({ ...s, email: e.target.value })} /></Field>
          <Field label="Tasa ITBIS" hint="0.18 = 18%"><input className="input" type="number" step="0.01" value={s.itbisRate} onChange={(e) => setS({ ...s, itbisRate: Number(e.target.value) || 0 })} /></Field>
          <Field label="Dirección" className="md:col-span-2"><input className="input" value={s.address} onChange={(e) => setS({ ...s, address: e.target.value })} /></Field>
          <Field label="Pie de página de informes (garantía, condiciones)" className="md:col-span-3"><input className="input" value={s.reportFooter} onChange={(e) => setS({ ...s, reportFooter: e.target.value })} /></Field>
          <Field label="Cuentas bancarias (al pie de las cotizaciones)" hint="Una cuenta por línea. Lo que sigue a “Banco:” sale en negrita." className="md:col-span-3"><textarea className="input min-h-[110px]" value={s.bankAccounts ?? ''} onChange={(e) => setS({ ...s, bankAccounts: e.target.value })} placeholder="Titular RNC o cédula Banco: … Cuenta de ahorros No. …" /></Field>
        </div>
        {can(role, 'editCompany') && (
          <div className="mt-4 flex justify-end">
            <button className="btn-primary" onClick={save} disabled={busy}>Guardar</button>
          </div>
        )}
      </Card>

      {can(role, 'manageUsers') && (
        <Card title={<span className="flex items-center gap-2"><Users className="h-4 w-4" /> Usuarios y roles</span>}>
          {mode === 'demo' ? (
            <p className="text-sm text-slate-600">En Modo Demo puede cambiar de rol desde el menú lateral ("Ver como"). Al iniciar sesión con Supabase, aquí se crean y administran los usuarios.</p>
          ) : users.length === 0 ? (
            <p className="text-sm text-slate-500">No hay usuarios registrados.</p>
          ) : (
            <div className="table-wrap">
              <table className="tbl">
                <thead><tr><th>Nombre</th><th>Correo</th><th>Rol</th></tr></thead>
                <tbody>
                  {users.map((u) => (
                    <tr key={u.id}>
                      <td className="font-semibold">{u.displayName} {u.id === profile?.id && <Badge color="navy">Usted</Badge>}</td>
                      <td>{u.email}</td>
                      <td>
                        <select className="input min-h-[36px] py-1" value={u.role} onChange={(e) => changeRole(u.id, e.target.value as Role)}>
                          <option value="pending">Sin acceso</option>
                          {Object.entries(ROLE_LABELS).map(([r, l]) => <option key={r} value={r}>{l}</option>)}
                          <option value="demo">Ventas (solo demo)</option>
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {mode === 'supabase' && (
            <form onSubmit={addUser} className="mt-4 grid gap-3 border-t border-slate-200 pt-4 md:grid-cols-4">
              <Field label="Nombre"><input className="input" value={nu.displayName} onChange={(e) => setNu({ ...nu, displayName: e.target.value })} required /></Field>
              <Field label="Correo"><input className="input" type="email" autoComplete="off" value={nu.email} onChange={(e) => setNu({ ...nu, email: e.target.value })} required /></Field>
              <Field label="Contraseña" hint="Mínimo 8 caracteres"><input className="input" type="password" autoComplete="new-password" minLength={8} value={nu.password} onChange={(e) => setNu({ ...nu, password: e.target.value })} required /></Field>
              <Field label="Rol">
                <select className="input" value={nu.role} onChange={(e) => setNu({ ...nu, role: e.target.value as Role })}>
                  {Object.entries(ROLE_LABELS).map(([r, l]) => <option key={r} value={r}>{l}</option>)}
                          <option value="demo">Ventas (solo demo)</option>
                </select>
              </Field>
              <div className="flex justify-end md:col-span-4"><button className="btn-primary" disabled={busy}>Crear usuario</button></div>
            </form>
          )}
        </Card>
      )}

      {mode === 'demo' && (
        <Card title={<span className="flex items-center gap-2"><Database className="h-4 w-4" /> Datos de prueba</span>}>
          <p className="text-sm text-slate-600">
            Motor de datos actual: <Badge color="yellow">Modo Demo (localStorage)</Badge>
            {!isSupabaseConfigured && <span className="ml-2 text-xs">Supabase no configurado: defina VITE_SUPABASE_* para conectar.</span>}
          </p>
          <p className="mt-2 text-sm text-slate-600">Reemplaza todos los datos por ejemplos: clientes dominicanos, camiones Altec/Terex/Socage, montacargas, facturas B01/B02/B14/B15 y alertas de 250 h / 500 h.</p>
          <button className="btn-dark mt-3" onClick={seed} disabled={busy}>
            <Database className="h-4 w-4" /> Cargar / Resetear datos de prueba
          </button>
        </Card>
      )}
    </div>
  );
}
