import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { CheckCircle2, AlertTriangle, Info, X } from 'lucide-react';

type ToastType = 'success' | 'error' | 'info';
interface Toast {
  id: number;
  message: string;
  type: ToastType;
}

const ToastCtx = createContext<(message: string, type?: ToastType) => void>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((message: string, type: ToastType = 'success') => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, message, type }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), type === 'error' ? 6000 : 3500);
  }, []);

  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 top-3 z-[100] flex flex-col items-center gap-2 px-3 md:items-end md:pr-6">
        {toasts.map((t) => {
          const Icon = t.type === 'success' ? CheckCircle2 : t.type === 'error' ? AlertTriangle : Info;
          const color = t.type === 'success' ? 'border-emerald-500' : t.type === 'error' ? 'border-red-500' : 'border-brand-500';
          return (
            <div key={t.id} className={`pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-xl border-l-4 ${color} bg-navy-900 px-4 py-3 text-sm text-white shadow-xl`}>
              <Icon className="mt-0.5 h-5 w-5 shrink-0" />
              <span className="flex-1 whitespace-pre-line">{t.message}</span>
              <button onClick={() => setToasts((x) => x.filter((y) => y.id !== t.id))} aria-label="Cerrar">
                <X className="h-4 w-4 opacity-70" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastCtx.Provider>
  );
}

export const useToast = () => useContext(ToastCtx);

export function errorMessage(e: unknown): string {
  if (e instanceof Error) {
    if (e.message.includes('permission-denied') || e.message.includes('Missing or insufficient permissions')) {
      return 'Permiso denegado por las reglas de Firestore para su rol.';
    }
    return e.message;
  }
  return String(e);
}
