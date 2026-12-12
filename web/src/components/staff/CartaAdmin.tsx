"use client";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { CategoryInput, ProductInput } from "@/lib/api-types";
import { friendlyError } from "@/lib/errors";
import { centsToInput, money, parseEuros } from "@/lib/format";
import type { Allergen, Category, Product } from "@/lib/types";
import { ErrorBox, Loading, Modal, PageHeader, Spinner, Toggle } from "@/components/ui";
import { isManager, useStaff } from "./StaffShell";

export default function CartaAdmin() {
  const staff = useStaff();
  const manager = isManager(staff.role);
  const [cats, setCats] = useState<Category[] | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [allergens, setAllergens] = useState<Allergen[]>([]);
  const [error, setError] = useState("");
  const [editProduct, setEditProduct] = useState<ProductInput | null>(null);
  const [editCat, setEditCat] = useState<CategoryInput | null>(null);
  const [q, setQ] = useState("");

  const load = useCallback(async () => {
    try {
      const [c, p, a] = await Promise.all([api.listCategories(), api.listProducts(), api.getAllergens()]);
      setCats(c);
      setProducts(p);
      setAllergens(a);
    } catch (e) {
      setError(friendlyError(e));
    }
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial
    load();
  }, [load]);

  async function run(fn: () => Promise<unknown>) {
    setError("");
    try {
      await fn();
      await load();
    } catch (e) {
      setError(friendlyError(e));
    }
  }

  if (!cats) return <Loading />;
  const match = (p: Product) => !q || `${p.name_es} ${p.name_en ?? ""}`.toLowerCase().includes(q.toLowerCase());
  const nextSort = (xs: { sort_order: number }[]) => (xs.length ? Math.max(...xs.map((x) => x.sort_order)) + 1 : 1);

  return (
    <div>
      <PageHeader
        title="Carta"
        subtitle={manager ? "Productos, precios, alérgenos y disponibilidad. Los cambios se ven al momento en los móviles." : "Marca los productos agotados para que no se puedan pedir."}
        actions={
          manager && (
            <>
              <button className="btn-secondary" onClick={() => setEditCat({ name_es: "", name_en: "", description_es: null, description_en: null, sort_order: nextSort(cats), active: true })}>
                + Categoría
              </button>
              <button
                className="btn-primary"
                disabled={!cats.length}
                onClick={() => setEditProduct({ category_id: cats[0]?.id ?? "", name_es: "", name_en: "", description_es: "", description_en: "", price_cents: 0, image_url: null, available: true, active: true, sort_order: nextSort(products), allergens: [] })}
              >
                + Producto
              </button>
            </>
          )
        }
      />
      <ErrorBox>{error}</ErrorBox>
      <input className="input mb-4 max-w-xs" placeholder="Buscar producto…" value={q} onChange={(e) => setQ(e.target.value)} />

      <div className="space-y-6">
        {cats.map((c) => {
          const items = products.filter((p) => p.category_id === c.id && match(p));
          if (q && !items.length) return null;
          return (
            <section key={c.id} className="card overflow-hidden">
              <header className="flex flex-wrap items-center gap-3 border-b border-line bg-cream/60 px-4 py-3">
                <h2 className="font-display text-lg font-semibold">{c.name_es}</h2>
                {c.name_en && <span className="text-sm text-muted">{c.name_en}</span>}
                {!c.active && <span className="chip bg-black/5 text-muted">Oculta</span>}
                {manager && (
                  <div className="ml-auto flex gap-1">
                    <button className="btn-ghost px-2 py-1 text-xs" onClick={() => setEditCat(c)}>Editar</button>
                    <button
                      className="btn-ghost px-2 py-1 text-xs"
                      onClick={() => setEditProduct({ category_id: c.id, name_es: "", name_en: "", description_es: "", description_en: "", price_cents: 0, image_url: null, available: true, active: true, sort_order: nextSort(products), allergens: [] })}
                    >
                      + Producto aquí
                    </button>
                  </div>
                )}
              </header>
              <ul className="divide-y divide-line">
                {items.map((p) => (
                  <li key={p.id} className={`flex flex-wrap items-center gap-3 px-4 py-3 ${p.active ? "" : "opacity-50"}`}>
                    {p.image_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={p.image_url} alt="" className="size-12 rounded-lg object-cover" />
                    ) : (
                      <div className="grid size-12 place-items-center rounded-lg bg-cream text-lg">🍽️</div>
                    )}
                    <div className="min-w-40 flex-1">
                      <div className="font-semibold">{p.name_es} {!p.active && <span className="chip bg-black/5 text-muted">Oculto</span>}</div>
                      <div className="text-xs text-muted">
                        {p.allergens.length ? p.allergens.map((a) => allergens.find((x) => x.code === a)?.name_es ?? a).join(", ") : "Sin alérgenos declarados"}
                      </div>
                    </div>
                    <div className="w-20 text-right font-semibold">{money(p.price_cents)}</div>
                    <label className="flex items-center gap-2 text-sm">
                      <Toggle checked={p.available} onChange={(v) => run(() => api.setProductAvailable(p.id, v))} label="Disponible" />
                      <span className={`w-16 ${p.available ? "text-ok" : "text-red-700"}`}>{p.available ? "Disponible" : "Agotado"}</span>
                    </label>
                    {manager && <button className="btn-secondary px-3 py-1.5 text-xs" onClick={() => setEditProduct(p)}>Editar</button>}
                  </li>
                ))}
                {!items.length && <li className="px-4 py-6 text-center text-sm text-muted">Sin productos</li>}
              </ul>
            </section>
          );
        })}
        {!cats.length && <p className="text-muted">Crea la primera categoría (p. ej. «Bebidas»).</p>}
      </div>

      {editCat && (
        <CategoryForm
          value={editCat}
          onClose={() => setEditCat(null)}
          onSave={(c) => run(async () => { await api.saveCategory(c); setEditCat(null); })}
          onDelete={editCat.id ? () => run(async () => { await api.deleteCategory(editCat.id!); setEditCat(null); }) : undefined}
        />
      )}
      {editProduct && (
        <ProductForm
          value={editProduct}
          cats={cats}
          allergens={allergens}
          onClose={() => setEditProduct(null)}
          onSave={(p) => run(async () => { await api.saveProduct(p); setEditProduct(null); })}
          onDelete={editProduct.id ? () => run(async () => { await api.deleteProduct(editProduct.id!); setEditProduct(null); }) : undefined}
        />
      )}
    </div>
  );
}

function CategoryForm({ value, onClose, onSave, onDelete }: { value: CategoryInput; onClose: () => void; onSave: (c: CategoryInput) => void; onDelete?: () => void }) {
  const [c, setC] = useState(value);
  return (
    <Modal open onClose={onClose} title={value.id ? "Editar categoría" : "Nueva categoría"}>
      <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); onSave({ ...c, name_en: c.name_en || null }); }}>
        <div className="grid grid-cols-2 gap-3">
          <div><label className="label">Nombre (ES)</label><input required className="input" value={c.name_es} onChange={(e) => setC({ ...c, name_es: e.target.value })} /></div>
          <div><label className="label">Nombre (EN)</label><input className="input" value={c.name_en ?? ""} onChange={(e) => setC({ ...c, name_en: e.target.value })} /></div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div><label className="label">Orden</label><input type="number" className="input" value={c.sort_order} onChange={(e) => setC({ ...c, sort_order: Number(e.target.value) })} /></div>
          <label className="flex items-end gap-2 pb-2 text-sm"><Toggle checked={c.active} onChange={(v) => setC({ ...c, active: v })} /> Visible en la carta</label>
        </div>
        <div className="mt-2 flex justify-between gap-2">
          {onDelete ? <button type="button" className="btn-danger" onClick={() => confirm("¿Borrar la categoría?") && onDelete()}>Borrar</button> : <span />}
          <div className="flex gap-2"><button type="button" className="btn-ghost" onClick={onClose}>Cancelar</button><button className="btn-primary">Guardar</button></div>
        </div>
      </form>
    </Modal>
  );
}

function ProductForm({ value, cats, allergens, onClose, onSave, onDelete }: {
  value: ProductInput; cats: Category[]; allergens: Allergen[]; onClose: () => void; onSave: (p: ProductInput) => void; onDelete?: () => void;
}) {
  const [p, setP] = useState(value);
  const [price, setPrice] = useState(centsToInput(value.price_cents));
  const [uploading, setUploading] = useState(false);
  const [err, setErr] = useState("");
  const set = (patch: Partial<ProductInput>) => setP({ ...p, ...patch });

  return (
    <Modal open onClose={onClose} title={value.id ? "Editar producto" : "Nuevo producto"} wide>
      <form
        className="grid gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          const cents = parseEuros(price);
          if (cents === null) return setErr("Precio no válido");
          onSave({ ...p, price_cents: cents, name_en: p.name_en || null, description_es: p.description_es || null, description_en: p.description_en || null });
        }}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label className="label">Nombre (ES)</label><input required className="input" value={p.name_es} onChange={(e) => set({ name_es: e.target.value })} /></div>
          <div><label className="label">Nombre (EN)</label><input className="input" value={p.name_en ?? ""} onChange={(e) => set({ name_en: e.target.value })} /></div>
          <div><label className="label">Descripción (ES)</label><textarea rows={2} className="input" value={p.description_es ?? ""} onChange={(e) => set({ description_es: e.target.value })} /></div>
          <div><label className="label">Descripción (EN)</label><textarea rows={2} className="input" value={p.description_en ?? ""} onChange={(e) => set({ description_en: e.target.value })} /></div>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <div><label className="label">Precio € (IVA incl.)</label><input required inputMode="decimal" className="input" value={price} onChange={(e) => setPrice(e.target.value)} /></div>
          <div>
            <label className="label">Categoría</label>
            <select className="input" value={p.category_id} onChange={(e) => set({ category_id: e.target.value })}>
              {cats.map((c) => <option key={c.id} value={c.id}>{c.name_es}</option>)}
            </select>
          </div>
          <div><label className="label">Orden</label><input type="number" className="input" value={p.sort_order} onChange={(e) => set({ sort_order: Number(e.target.value) })} /></div>
        </div>
        <div>
          <label className="label">Alérgenos</label>
          <div className="flex flex-wrap gap-1.5">
            {allergens.map((a) => {
              const on = p.allergens.includes(a.code);
              return (
                <button
                  type="button"
                  key={a.code}
                  onClick={() => set({ allergens: on ? p.allergens.filter((x) => x !== a.code) : [...p.allergens, a.code] })}
                  className={`chip px-2.5 py-1 text-sm ${on ? "bg-brand text-white" : "bg-cream ring-1 ring-line"}`}
                >
                  {a.name_es}
                </button>
              );
            })}
          </div>
        </div>
        <div>
          <label className="label">Foto</label>
          <div className="flex items-center gap-3">
            {p.image_url && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={p.image_url} alt="" className="size-16 rounded-lg object-cover" />
            )}
            <input
              type="file"
              accept="image/*"
              className="text-sm"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                setUploading(true);
                setErr("");
                try {
                  set({ image_url: await api.uploadImage(f) });
                } catch (x) {
                  setErr((x as Error).message);
                }
                setUploading(false);
              }}
            />
            {uploading && <Spinner />}
            {p.image_url && <button type="button" className="btn-ghost text-xs" onClick={() => set({ image_url: null })}>Quitar</button>}
          </div>
        </div>
        <div className="flex flex-wrap gap-6 text-sm">
          <label className="flex items-center gap-2"><Toggle checked={p.active} onChange={(v) => set({ active: v })} /> Visible en la carta</label>
          <label className="flex items-center gap-2"><Toggle checked={p.available} onChange={(v) => set({ available: v })} /> Disponible (no agotado)</label>
        </div>
        <ErrorBox>{err}</ErrorBox>
        <div className="mt-2 flex justify-between gap-2">
          {onDelete ? <button type="button" className="btn-danger" onClick={() => confirm("¿Borrar el producto? Si sólo quieres quitarlo de la carta, desactiva «Visible».") && onDelete()}>Borrar</button> : <span />}
          <div className="flex gap-2"><button type="button" className="btn-ghost" onClick={onClose}>Cancelar</button><button className="btn-primary" disabled={uploading}>Guardar</button></div>
        </div>
      </form>
    </Modal>
  );
}
