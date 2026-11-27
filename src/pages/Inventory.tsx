import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowDownToLine, ArrowUpFromLine, Boxes, FileSpreadsheet, Pencil, Plus, Trash2 } from 'lucide-react';
import { useData } from '../context/DataContext';
import { useAuth } from '../context/AuthContext';
import { errorMessage, useToast } from '../context/ToastContext';
import { Badge, Chip, EmptyState, Field, Modal, NumberInput, PageHeader, SearchInput, StatCard } from '../components/ui';
import { can } from '../config/permissions';
import { adjustStock, saveInventoryItem } from '../services/operations';
import { BRANDS, INVENTORY_CATEGORIES, type InventoryItem } from '../types';
import { matches, money, num, round2 } from '../utils/format';
import { exportInventory } from '../utils/excel';
import { AlertTriangle, Wallet } from 'lucide-react';

type Draft = Omit<InventoryItem, 'id'> & { id?: string };
const EMPTY: Draft = { sku: '', name: '', category: 'Filtros Hidráulicos', compatibleBrands: ['Universal'], unit: 'und', stock: 0, minStock: 1, cost: 0, price: 0, location: '' };
const BRAND_OPTS = ['Universal', ...BRANDS.filter((b) => b !== 'Otra')];

export default function InventoryPage() {
  const { inventory, workOrders, backend } = useData();
  const { profile } = useAuth();
  const toast = useToast();
  const [params] = useSearchParams();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('all');
  const [onlyLow, setOnlyLow] = useState(params.get('f') === 'bajo');
  const [form, setForm] = useState<Draft | null>(null);
  const [adjust, setAdjust] = useState<{ item: InventoryItem; dir: 1 | -1 } | null>(null);
  const [adjQty, setAdjQty] = useState<number | null>(null);
  const editable = can(profile?.role, 'editInventory');

  const rows = useMemo(
    () =>
      inventory
        .filter((i) => cat === 'all' || i.category === cat)
        .filter((i) => !onlyLow || i.stock <= i.minStock)
        .filter((i) => matches(q, i.sku, i.name, i.category, i.compatibleBrands.join(' '), i.location))
        .sort((a, b) => Number(b.stock <= b.minStock) - Number(a.stock <= a.minStock) || a.category.localeCompare(b.category) || a.name.localeCompare(b.name)),
    [inventory, cat, onlyLow, q],
  );
  const low = inventory.filter((i) => i.stock <= i.minStock).length;
  const value = round2(inventory.reduce((s, i) => s + i.stock * i.cost, 0));
  const usedInOrders = (id: string) => workOrders.some((w) => w.partsUsed.some((p) => p.inventoryId === id));

  async function save() {
    if (!form) return;
    if (!form.sku.trim() || !form.name.trim()) return toast('SKU y nombre son obligatorios', 'error');
    if (inventory.some((i) => i.sku.toLowerCase() === form.sku.trim().toLowerCase() && i.id !== form.id)) return toast('Ya existe un artículo con ese SKU', 'error');
    try {
      await saveInventoryItem(backend, { ...form, sku: form.sku.trim().toUpperCase() });
      toast('Artículo guardado');
      setForm(null);
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  }

  async function doAdjust() {
    if (!adjust || !adjQty || adjQty <= 0) return toast('Indique una cantidad', 'error');
    try {
      await adjustStock(backend, adjust.item.id, adjust.dir * adjQty);
      toast(adjust.dir > 0 ? 'Entrada registrada' : 'Salida registrada');
      setAdjust(null);
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  }

  async function remove(i: InventoryItem) {
    if (usedInOrders(i.id)) return toast('El artículo está usado en órdenes de trabajo; no se puede eliminar.', 'error');
    if (!confirm(`¿Eliminar ${i.name}?`)) return;
    try {
      await backend.remove('inventory', i.id);
      toast('Artículo eliminado');
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  }

  return (
    <div>
      <PageHeader
        title="Inventario de repuestos"
        subtitle={`${inventory.length} artículos`}
        icon={Boxes}
        actions={
          <>
            <button className="btn-secondary" onClick={() => exportInventory(rows)}><FileSpreadsheet className="h-4 w-4" /> Excel</button>
            {editable && <button className="btn-primary" onClick={() => setForm(EMPTY)}><Plus className="h-5 w-5" /> Nuevo artículo</button>}
          </>
        }
      />
      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <StatCard icon={AlertTriangle} tone={low ? 'red' : 'green'} label="Stock bajo / agotado" value={low} onClick={() => setOnlyLow(true)} />
        <StatCard icon={Wallet} label="Valor del inventario (costo)" value={money(value)} />
      </div>
      <div className="mb-4 space-y-2">
        <SearchInput value={q} onChange={setQ} placeholder="SKU, nombre, marca compatible o ubicación" />
        <div className="flex gap-2 overflow-x-auto pb-1">
          <Chip active={onlyLow} onClick={() => setOnlyLow(!onlyLow)}>Solo stock bajo</Chip>
          <Chip active={cat === 'all'} onClick={() => setCat('all')}>Todas</Chip>
          {INVENTORY_CATEGORIES.filter((c) => inventory.some((i) => i.category === c)).map((c) => (
            <Chip key={c} active={cat === c} onClick={() => setCat(c)}>{c}</Chip>
          ))}
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="card"><EmptyState title="Sin artículos" icon={Boxes} /></div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {rows.map((i) => {
            const isLow = i.stock <= i.minStock;
            return (
              <div key={i.id} className={`card p-4 ${isLow ? 'border-red-300 bg-red-50/30' : ''}`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-mono text-xs text-slate-500">{i.sku}</div>
                    <div className="font-bold text-navy-900">{i.name}</div>
                    <div className="text-xs text-slate-500">{i.category} · {i.compatibleBrands.join(', ')}{i.location ? ` · ${i.location}` : ''}</div>
                  </div>
                  {isLow && <Badge color={i.stock <= 0 ? 'red' : 'yellow'}>{i.stock <= 0 ? 'Agotado' : 'Reponer'}</Badge>}
                </div>
                <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-2 text-center">
                  <div><div className="text-[10px] font-semibold uppercase text-slate-500">Stock</div><div className={`text-lg font-extrabold ${isLow ? 'text-red-600' : ''}`}>{num(i.stock)} <span className="text-xs font-normal">{i.unit}</span></div></div>
                  <div><div className="text-[10px] font-semibold uppercase text-slate-500">Mínimo</div><div className="text-lg font-bold">{num(i.minStock)}</div></div>
                  <div><div className="text-[10px] font-semibold uppercase text-slate-500">Precio</div><div className="text-sm font-bold">{money(i.price)}</div><div className="text-[10px] text-slate-500">costo {money(i.cost)}</div></div>
                </div>
                {editable && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button className="btn-success btn-sm" onClick={() => { setAdjust({ item: i, dir: 1 }); setAdjQty(null); }}><ArrowDownToLine className="h-4 w-4" /> Entrada</button>
                    <button className="btn-secondary btn-sm" onClick={() => { setAdjust({ item: i, dir: -1 }); setAdjQty(null); }}><ArrowUpFromLine className="h-4 w-4" /> Salida</button>
                    <button className="btn-ghost btn-sm" onClick={() => setForm({ ...i })}><Pencil className="h-4 w-4" /></button>
                    <button className="btn-ghost btn-sm text-red-600" onClick={() => remove(i)} aria-label="Eliminar"><Trash2 className="h-4 w-4" /></button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <Modal
        open={!!form}
        onClose={() => setForm(null)}
        title={form?.id ? 'Editar artículo' : 'Nuevo artículo'}
        size="lg"
        footer={<><button className="btn-secondary" onClick={() => setForm(null)}>Cancelar</button><button className="btn-primary" onClick={save}>Guardar</button></>}
      >
        {form && (
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Código / SKU"><input className="input font-mono" value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} /></Field>
            <Field label="Categoría">
              <select className="input" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                {INVENTORY_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
              </select>
            </Field>
            <Field label="Nombre" className="md:col-span-2"><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
            <Field label="Marcas compatibles" className="md:col-span-2">
              <div className="flex flex-wrap gap-2">
                {BRAND_OPTS.map((b) => {
                  const on = form.compatibleBrands.includes(b);
                  return (
                    <button key={b} type="button" className={`chip ${on ? 'border-navy-900 bg-navy-900 text-white' : 'border-slate-300 bg-white'}`} onClick={() => setForm({ ...form, compatibleBrands: on ? form.compatibleBrands.filter((x) => x !== b) : [...form.compatibleBrands, b] })}>
                      {b}
                    </button>
                  );
                })}
              </div>
            </Field>
            <Field label="Unidad"><input className="input" value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} placeholder="und, pie, gal, kit" /></Field>
            <Field label="Ubicación"><input className="input" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} /></Field>
            <Field label="Stock actual"><NumberInput value={form.stock} onChange={(v) => setForm({ ...form, stock: v ?? 0 })} min={0} /></Field>
            <Field label="Stock mínimo (alerta)"><NumberInput value={form.minStock} onChange={(v) => setForm({ ...form, minStock: v ?? 0 })} min={0} /></Field>
            <Field label="Costo (RD$)"><NumberInput value={form.cost} onChange={(v) => setForm({ ...form, cost: v ?? 0 })} min={0} /></Field>
            <Field label="Precio de venta (RD$)" hint={form.cost > 0 ? `Margen ${Math.round(((form.price - form.cost) / form.cost) * 100)}%` : undefined}><NumberInput value={form.price} onChange={(v) => setForm({ ...form, price: v ?? 0 })} min={0} /></Field>
          </div>
        )}
      </Modal>

      <Modal
        open={!!adjust}
        onClose={() => setAdjust(null)}
        title={adjust?.dir === 1 ? 'Entrada de stock (compra)' : 'Salida de stock (ajuste)'}
        size="sm"
        footer={<><button className="btn-secondary" onClick={() => setAdjust(null)}>Cancelar</button><button className="btn-primary" onClick={doAdjust}>Confirmar</button></>}
      >
        {adjust && (
          <div className="space-y-3">
            <div className="rounded-xl bg-slate-50 p-3 text-sm"><b>{adjust.item.name}</b><div>Stock actual: {num(adjust.item.stock)} {adjust.item.unit}</div></div>
            <Field label="Cantidad"><NumberInput value={adjQty} onChange={setAdjQty} min={0} /></Field>
          </div>
        )}
      </Modal>
    </div>
  );
}
