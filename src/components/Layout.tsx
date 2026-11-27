import { useMemo, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { Droplets, LogOut, Menu, X, FlaskConical } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { NAV } from '../config/navigation';
import { canAccess } from '../config/permissions';
import { ROLE_LABELS, type Role } from '../types';
import { Spinner } from './ui';

function Brand({ compact = false }: { compact?: boolean }) {
  const { settings } = useData();
  return (
    <div className="flex items-center gap-3">
      {settings?.logoDataUrl || settings?.logoUrl ? (
        <img src={settings.logoDataUrl || settings.logoUrl} alt="Logo" className="h-10 w-10 rounded-lg bg-white object-contain p-0.5" />
      ) : (
        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-500 text-navy-900">
          <Droplets className="h-6 w-6" />
        </div>
      )}
      {!compact && (
        <div className="min-w-0 leading-tight">
          <div className="truncate text-sm font-extrabold text-white">{settings?.name?.split(' ').slice(0, 2).join(' ') || 'HidroTaller'}</div>
          <div className="text-[11px] font-medium uppercase tracking-wider text-brand-400">ERP Hidráulica & Mecánica</div>
        </div>
      )}
    </div>
  );
}

function UserBox() {
  const { profile, mode, logout, switchDemoRole } = useAuth();
  if (!profile) return null;
  return (
    <div className="space-y-2 rounded-xl bg-navy-800 p-3 text-xs text-slate-300">
      <div className="font-semibold text-white">{profile.displayName}</div>
      <div>{ROLE_LABELS[profile.role]}</div>
      {mode === 'demo' && (
        <select className="input min-h-[36px] bg-navy-900 py-1 text-xs text-white" value={profile.role} onChange={(e) => switchDemoRole(e.target.value as Role)} title="Cambiar rol (modo demo)">
          {Object.entries(ROLE_LABELS).map(([r, l]) => (
            <option key={r} value={r}>
              Ver como: {l}
            </option>
          ))}
        </select>
      )}
      <button onClick={logout} className="flex w-full items-center justify-center gap-2 rounded-lg border border-navy-700 py-2 font-semibold text-slate-200 hover:bg-navy-700">
        <LogOut className="h-4 w-4" /> Salir
      </button>
    </div>
  );
}

export function Layout() {
  const { profile, mode } = useAuth();
  const { loading, error } = useData();
  const [moreOpen, setMoreOpen] = useState(false);
  const location = useLocation();

  const items = useMemo(() => NAV.filter((n) => canAccess(profile?.role, n.module)), [profile?.role]);
  const bottom = useMemo(
    () => [...items].filter((i) => i.mobile).sort((a, b) => (a.mobile ?? 9) - (b.mobile ?? 9)).slice(0, 4),
    [items],
  );

  const linkCls = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition ${
      isActive ? 'bg-brand-500 text-navy-900 shadow' : 'text-slate-300 hover:bg-navy-800 hover:text-white'
    }`;

  return (
    <div className="min-h-screen md:flex">
      {/* ───── Sidebar escritorio ───── */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col gap-4 bg-navy-900 p-4 md:flex">
        <Brand />
        {mode === 'demo' && (
          <div className="flex items-center gap-2 rounded-lg bg-brand-500/15 px-3 py-2 text-xs font-semibold text-brand-400">
            <FlaskConical className="h-4 w-4" /> Modo Demo · datos locales
          </div>
        )}
        <nav className="flex-1 space-y-1 overflow-y-auto">
          {items.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.to === '/'} className={linkCls}>
              <n.icon className="h-5 w-5" />
              {n.label}
            </NavLink>
          ))}
        </nav>
        <UserBox />
      </aside>

      {/* ───── Barra superior móvil ───── */}
      <header className="sticky top-0 z-30 flex items-center justify-between bg-navy-900 px-4 py-3 md:hidden">
        <Brand />
        {mode === 'demo' && <span className="rounded-full bg-brand-500 px-2 py-0.5 text-[10px] font-bold uppercase text-navy-900">Demo</span>}
      </header>

      <main className="min-w-0 flex-1 px-3 pb-28 pt-4 md:px-8 md:pb-10 md:pt-8">
        {error && <div className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
        {loading ? <Spinner label="Sincronizando datos…" /> : <Outlet key={location.pathname} />}
      </main>

      {/* ───── Navegación inferior móvil ───── */}
      <nav className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-navy-800 bg-navy-900 md:hidden">
        <div className="grid grid-cols-5">
          {bottom.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              end={n.to === '/'}
              onClick={() => setMoreOpen(false)}
              className={({ isActive }) => `flex flex-col items-center gap-1 py-2.5 text-[11px] font-semibold ${isActive ? 'text-brand-500' : 'text-slate-400'}`}
            >
              <n.icon className="h-6 w-6" />
              {n.label.split(' ')[0]}
            </NavLink>
          ))}
          <button onClick={() => setMoreOpen((o) => !o)} className={`flex flex-col items-center gap-1 py-2.5 text-[11px] font-semibold ${moreOpen ? 'text-brand-500' : 'text-slate-400'}`}>
            {moreOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
            Más
          </button>
        </div>
      </nav>

      {moreOpen && (
        <div className="fixed inset-0 z-30 bg-navy-950/60 md:hidden" onClick={() => setMoreOpen(false)}>
          <div className="absolute inset-x-0 bottom-[68px] space-y-3 rounded-t-3xl bg-navy-900 p-4" onClick={(e) => e.stopPropagation()}>
            <div className="grid grid-cols-3 gap-2">
              {items.map((n) => (
                <NavLink
                  key={n.to}
                  to={n.to}
                  end={n.to === '/'}
                  onClick={() => setMoreOpen(false)}
                  className={({ isActive }) => `flex flex-col items-center gap-1 rounded-xl p-3 text-center text-xs font-semibold ${isActive ? 'bg-brand-500 text-navy-900' : 'bg-navy-800 text-slate-200'}`}
                >
                  <n.icon className="h-6 w-6" />
                  {n.label}
                </NavLink>
              ))}
            </div>
            <UserBox />
          </div>
        </div>
      )}
    </div>
  );
}
