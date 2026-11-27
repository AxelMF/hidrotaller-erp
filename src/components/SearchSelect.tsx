import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, X } from 'lucide-react';
import { matches } from '../utils/format';

export interface Option {
  value: string;
  label: string;
  sub?: string;
  disabled?: boolean;
}

/** Combobox con autocompletado, pensado para uso táctil con una mano. */
export function SearchSelect({
  options,
  value,
  onChange,
  placeholder = 'Buscar…',
  disabled,
  clearable = true,
}: {
  options: Option[];
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  disabled?: boolean;
  clearable?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const box = useRef<HTMLDivElement>(null);
  const selected = options.find((o) => o.value === value);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  const filtered = useMemo(() => options.filter((o) => matches(q, o.label, o.sub)).slice(0, 60), [options, q]);

  return (
    <div className="relative" ref={box}>
      <div className="relative">
        <input
          className="input pr-16"
          disabled={disabled}
          placeholder={selected ? selected.label : placeholder}
          value={open ? q : selected?.label ?? ''}
          onFocus={() => {
            setOpen(true);
            setQ('');
          }}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
          }}
        />
        <div className="absolute inset-y-0 right-2 flex items-center gap-1">
          {clearable && value && !disabled && (
            <button type="button" className="rounded p-1 text-slate-400 hover:text-slate-700" onClick={() => onChange('')} aria-label="Limpiar">
              <X className="h-4 w-4" />
            </button>
          )}
          <ChevronDown className="h-4 w-4 text-slate-400" />
        </div>
      </div>
      {open && !disabled && (
        <ul className="absolute z-30 mt-1 max-h-72 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white py-1 shadow-xl">
          {filtered.length === 0 && <li className="px-3 py-3 text-sm text-slate-500">Sin resultados</li>}
          {filtered.map((o) => (
            <li key={o.value}>
              <button
                type="button"
                disabled={o.disabled}
                className={`flex w-full flex-col items-start px-3 py-2.5 text-left hover:bg-amber-50 disabled:opacity-40 ${o.value === value ? 'bg-amber-50' : ''}`}
                onClick={() => {
                  onChange(o.value);
                  setOpen(false);
                  setQ('');
                }}
              >
                <span className="text-sm font-semibold text-slate-900">{o.label}</span>
                {o.sub && <span className="text-xs text-slate-500">{o.sub}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
