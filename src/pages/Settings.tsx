import { useEffect, useRef, useState } from 'react';
import { Database, ImagePlus, Settings as SettingsIcon, Trash2, Users } from 'lucide-react';
import { useData } from '../context/DataContext';
import { useAuth } from '../context/AuthContext';
import { errorMessage, useToast } from '../context/ToastContext';
import { Badge, Card, Field, PageHeader } from '../components/ui';
import { can } from '../config/permissions';
import { loadSeedData, saveSettings, saveUserProfile } from '../services/operations';
import { ROLE_LABELS, type CompanySettings, type Role } from '../types';
import { compressImage } from '../utils/image';
import { isFirebaseConfigured } from '../services/firebaseConfig';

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
};

export default function SettingsPage() {
  const { settings, users, backend } = useData();
  const { profile, mode } = useAuth();
  const toast = useToast();
  const role = profile?.role;
  const [s, setS] = useState<CompanySettings>(settings ?? DEFAULT);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (settings) setS(settings);
  }, [settings]);

  async function onLogo(file?: File) {
    if (!file) return;
    try {
      // PNG para conservar transparencia; versión pequeña embebida para los PDF
      const dataUrl = await compressImage(file, 360, 0.9, 'image/png');
      let logoUrl = '';
      if (backend.mode === 'firebase') {
        const up = await backend.uploadImage(`company/logo.png`, dataUrl);
        logoUrl = up.url;
      }
      setS((p) => ({ ...p, logoDataUrl: dataUrl, logoUrl }));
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
    const where = mode === 'demo' ? 'este navegador (Modo Demo)' : 'Firestore (proyecto real)';
    if (!confirm(`¿Cargar / resetear los datos de prueba en ${where}?\n\nSe BORRARÁN y reemplazarán: clientes, equipos, órdenes, facturas, secuencias NCF, inventario y configuración.`)) return;
    setBusy(true);
    try {
      await loadSeedData(backend, mode === 'firebase' ? profile : null);
      toast('Datos de prueba cargados');
    } catch (e) {
      toast(errorMessage(e), 'error');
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
      <PageHeader title="Configuración" subtitle="Datos de la empresa, logo, usuarios y datos de prueba" icon={SettingsIcon} />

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
            <p className="text-sm text-slate-600">En Modo Demo puede cambiar de rol desde el menú lateral ("Ver como"). Con Firebase configurado, aquí se administran los usuarios registrados.</p>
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
                          {Object.entries(ROLE_LABELS).map(([r, l]) => <option key={r} value={r}>{l}</option>)}
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="mt-3 text-xs text-slate-500">Para agregar un usuario: créelo en la pantalla de inicio ("Crear usuario") o en Firebase Console → Authentication. Luego asigne su rol aquí.</p>
        </Card>
      )}

      {(can(role, 'seedData') || mode === 'demo') && (
        <Card title={<span className="flex items-center gap-2"><Database className="h-4 w-4" /> Datos de prueba</span>}>
          <p className="text-sm text-slate-600">
            Motor de datos actual: <Badge color={mode === 'firebase' ? 'green' : 'yellow'}>{mode === 'firebase' ? 'Firebase (Firestore + Storage)' : 'Modo Demo (localStorage)'}</Badge>
            {!isFirebaseConfigured && <span className="ml-2 text-xs">Firebase no configurado: defina VITE_FIREBASE_* para conectar.</span>}
          </p>
          <p className="mt-2 text-sm text-slate-600">Crea las colecciones <code>clients, equipment, workOrders, ncfSequences, invoices, inventory, settings, counters</code> con clientes dominicanos, camiones Altec/Terex/Socage, montacargas, facturas B01/B02/B14/B15 y alertas de 250 h / 500 h.</p>
          <button className="btn-dark mt-3" onClick={seed} disabled={busy}>
            <Database className="h-4 w-4" /> Cargar / Resetear datos de prueba {mode === 'firebase' ? 'en Firestore' : ''}
          </button>
        </Card>
      )}
    </div>
  );
}
