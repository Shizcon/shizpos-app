import { useState, type FormEvent, type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Pencil, Plus, Trash2 } from "lucide-react";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { api } from "./api";
import { Card } from "./DashboardViews";
import { EmptyNote } from "./components";
import { money, type Branch, type Customer, type InventoryItem, type Promotion, type StaffMember, type State, type Supplier } from "./lib";

const FIELDS = actionFields<typeof Actions>();

export const inputCls = "w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-base";
export const labelCls = "block text-sm font-semibold";

export function useInvalidate() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: ["state"] });
}

export function PageHead({ title, sub }: { title: string; sub?: string }) {
  return (
    <>
      <h1 className="text-2xl font-extrabold tracking-tight">{title}</h1>
      {sub && <p className="mt-1 text-sm text-[var(--dim)]">{sub}</p>}
    </>
  );
}

function FormShell({ title, onSubmit, children, submitLabel, pending, error }: {
  title: string;
  onSubmit: (e: FormEvent) => void;
  children: ReactNode;
  submitLabel: string;
  pending: boolean;
  error: string;
}) {
  return (
    <form onSubmit={onSubmit} className="grid gap-3 rounded-2xl border border-[var(--accent)] bg-[var(--surface)] p-4 shadow-sm sm:grid-cols-2">
      <h2 className="font-bold sm:col-span-2">{title}</h2>
      {children}
      {error && <p role="alert" className="text-sm font-medium text-[var(--chili)] sm:col-span-2">{error}</p>}
      <div className="sm:col-span-2">
        <button type="submit" disabled={pending} className="rounded-full bg-[var(--accent)] px-5 py-2.5 font-semibold text-[var(--on-accent)] disabled:opacity-50">
          {pending ? "Saving…" : submitLabel}
        </button>
      </div>
    </form>
  );
}

function RowActions({ onEdit, onDelete, label }: { onEdit: () => void; onDelete: () => void; label: string }) {
  return (
    <span className="flex shrink-0 gap-1.5">
      <button type="button" aria-label={`Edit ${label}`} onClick={onEdit} className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--surface-alt)]">
        <Pencil size={15} aria-hidden />
      </button>
      <button type="button" aria-label={`Delete ${label}`} onClick={onDelete} className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--surface-alt)] text-[var(--chili)]">
        <Trash2 size={15} aria-hidden />
      </button>
    </span>
  );
}

/* ---------------- Inventory ---------------- */

export function InventoryView({ state }: { state: State }) {
  const invalidate = useInvalidate();
  const [editing, setEditing] = useState<InventoryItem | null>(null);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState("");
  const [name, setName] = useState("");
  const [kind, setKind] = useState<"ingredient" | "product">("ingredient");
  const [unit, setUnit] = useState("kg");
  const [quantity, setQuantity] = useState("");
  const [reorder, setReorder] = useState("");
  const [cost, setCost] = useState("");
  const [supplierId, setSupplierId] = useState("");
  const [adjItem, setAdjItem] = useState("");
  const [adjType, setAdjType] = useState<"adjustment" | "waste" | "purchase">("adjustment");
  const [adjQty, setAdjQty] = useState("");
  const [adjReason, setAdjReason] = useState("");
  const [adjMsg, setAdjMsg] = useState("");

  const low = state.inventoryItems.filter((i) => i.lowStock);
  const stockValue = state.inventoryItems.reduce((s, i) => s + i.quantity * i.costPrice, 0);

  const openForm = (item: InventoryItem | null) => {
    setEditing(item);
    setAdding(!item);
    setName(item?.name ?? "");
    setKind(item?.kind === "product" ? "product" : "ingredient");
    setUnit(item?.unit ?? "kg");
    setQuantity(item ? String(item.quantity) : "");
    setReorder(item ? String(item.reorderLevel) : "");
    setCost(item ? String(item.costPrice) : "");
    setSupplierId(item?.supplierId ? String(item.supplierId) : "");
    setError("");
  };

  const save = useMutation({
    mutationFn: async () =>
      api.saveInventoryItem({
        id: editing?.id ?? null,
        name: name.trim(),
        kind,
        unit: unit.trim() || "kg",
        quantity: Math.max(0, Number(quantity) || 0),
        reorderLevel: Math.max(0, Number(reorder) || 0),
        costPrice: Math.max(0, parseInt(cost, 10) || 0),
        supplierId: supplierId ? Number(supplierId) : null,
      }),
    onSuccess: () => {
      setAdding(false);
      setEditing(null);
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Could not save the item."),
    onSettled: invalidate,
  });
  const remove = useMutation({
    mutationFn: async (id: number) => api.deleteInventoryItem({ id }),
    onError: (e) => setError(e instanceof Error ? e.message : "Could not delete."),
    onSettled: invalidate,
  });
  const adjust = useMutation({
    mutationFn: async () =>
      api.adjustInventory({
        itemId: Number(adjItem),
        type: adjType,
        quantityChange: Number(adjQty) || 0,
        reason: adjReason.trim(),
      }),
    onSuccess: () => {
      setAdjQty("");
      setAdjReason("");
      setAdjMsg("Stock updated and logged.");
    },
    onError: (e) => setAdjMsg(e instanceof Error ? e.message : "Could not adjust stock."),
    onSettled: invalidate,
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError("Give the item a name.");
      return;
    }
    save.mutate();
  };
  const submitAdj = (e: FormEvent) => {
    e.preventDefault();
    setAdjMsg("");
    if (!adjItem) {
      setAdjMsg("Pick an item first.");
      return;
    }
    if (!adjQty || Number(adjQty) === 0) {
      setAdjMsg("Enter a quantity change, e.g. -2 for waste or 10 for a delivery.");
      return;
    }
    adjust.mutate();
  };

  const waste = state.inventoryLogs.filter((l) => l.type === "waste");
  const adjustments = state.inventoryLogs.filter((l) => l.type !== "waste");

  return (
    <div className="mx-auto max-w-6xl px-4 py-5">
      <PageHead title="Inventory" sub="Ingredients and products, stock levels, adjustments and waste — all from your records." />
      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm">
          <p className="text-sm text-[var(--dim)]">Items tracked</p>
          <p className="mt-1 text-2xl font-extrabold">{state.inventoryItems.length}</p>
        </div>
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm">
          <p className="text-sm text-[var(--dim)]">Stock value (at cost)</p>
          <p className="mt-1 text-2xl font-extrabold">{money(Math.round(stockValue))}</p>
        </div>
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm">
          <p className="text-sm text-[var(--dim)]">Low stock</p>
          <p className="mt-1 text-2xl font-extrabold text-[var(--chili)]">{low.length}</p>
        </div>
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm">
          <p className="text-sm text-[var(--dim)]">Waste records</p>
          <p className="mt-1 text-2xl font-extrabold">{waste.length}</p>
        </div>
      </div>

      {low.length > 0 && (
        <p role="alert" className="mt-4 flex items-start gap-2 rounded-2xl border border-red-300 bg-red-50 px-4 py-3 text-sm font-medium text-red-800 dark:bg-red-950/40 dark:text-red-200">
          <AlertTriangle size={18} aria-hidden className="mt-0.5 shrink-0" />
          Low stock: {low.map((i) => `${i.name} (${i.quantity} ${i.unit} left)`).join(", ")}. Order from Suppliers before you run out.
        </p>
      )}

      <div className="mt-5">
        {!adding && !editing ? (
          <button type="button" onClick={() => openForm(null)} className="inline-flex items-center gap-1 rounded-full bg-[var(--accent)] px-4 py-2.5 font-semibold text-[var(--on-accent)]">
            <Plus size={16} aria-hidden /> Add stock item
          </button>
        ) : (
          <FormShell title={editing ? `Edit ${editing.name}` : "Add stock item"} onSubmit={submit} submitLabel={editing ? "Save changes" : "Add item"} pending={save.isPending} error={error}>
            <div>
              <label className={labelCls} htmlFor="inv-name">Item name</label>
              <input {...FIELDS.saveInventoryItem.name} id="inv-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Chicken (broiler)" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="inv-kind">Type</label>
              <select id="inv-kind" value={kind} onChange={(e) => setKind(e.target.value as "ingredient" | "product")} className={inputCls}>
                <option value="ingredient">Ingredient</option>
                <option value="product">Product</option>
              </select>
            </div>
            <div>
              <label className={labelCls} htmlFor="inv-qty">Quantity in stock</label>
              <input {...FIELDS.saveInventoryItem.quantity} id="inv-qty" value={quantity} onChange={(e) => setQuantity(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="inv-unit">Unit</label>
              <input {...FIELDS.saveInventoryItem.unit} id="inv-unit" value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="kg, litre, pcs" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="inv-reorder">Low-stock level</label>
              <input {...FIELDS.saveInventoryItem.reorderLevel} id="inv-reorder" value={reorder} onChange={(e) => setReorder(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="inv-cost">Cost price (Rs per unit)</label>
              <input {...FIELDS.saveInventoryItem.costPrice} id="inv-cost" value={cost} onChange={(e) => setCost(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="inv-supplier">Supplier</label>
              <select id="inv-supplier" value={supplierId} onChange={(e) => setSupplierId(e.target.value)} className={inputCls}>
                <option value="">No supplier</option>
                {state.suppliers.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>
            <div className="flex items-end">
              <button type="button" onClick={() => { setAdding(false); setEditing(null); }} className="rounded-full bg-[var(--surface-alt)] px-4 py-2 font-semibold">Cancel</button>
            </div>
          </FormShell>
        )}
      </div>
      {error && !adding && !editing && <p role="alert" className="mt-2 text-sm font-medium text-[var(--chili)]">{error}</p>}

      <div className="mt-4 overflow-x-auto rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-sm">
        <table className="w-full min-w-[560px] text-left text-sm">
          <thead>
            <tr className="border-b border-[var(--border)] bg-[var(--surface-alt)]">
              <th className="px-3 py-2.5 font-bold">Item</th>
              <th className="px-3 py-2.5 font-bold">Type</th>
              <th className="px-3 py-2.5 font-bold">In stock</th>
              <th className="px-3 py-2.5 font-bold">Cost</th>
              <th className="px-3 py-2.5 font-bold">Supplier</th>
              <th className="px-3 py-2.5 font-bold"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {state.inventoryItems.map((i) => (
              <tr key={i.id} className="border-b border-[var(--border)] last:border-0">
                <td className="px-3 py-2 font-medium">
                  {i.name}
                  {i.lowStock && <span className="ml-2 rounded-full bg-red-100 px-2 py-0.5 text-xs font-bold text-red-700">LOW</span>}
                </td>
                <td className="px-3 py-2 capitalize">{i.kind}</td>
                <td className="px-3 py-2">{i.quantity} {i.unit} <span className="text-[var(--dim)]">(alert ≤ {i.reorderLevel})</span></td>
                <td className="px-3 py-2">{money(i.costPrice)}</td>
                <td className="px-3 py-2">{state.suppliers.find((s) => s.id === i.supplierId)?.name ?? "—"}</td>
                <td className="px-3 py-2"><RowActions label={i.name} onEdit={() => openForm(i)} onDelete={() => remove.mutate(i.id)} /></td>
              </tr>
            ))}
            {state.inventoryItems.length === 0 && (
              <tr><td colSpan={6} className="px-3 py-8 text-center text-[var(--dim)]">No stock items yet. Add your first ingredient or product above.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        <Card title="Stock adjustment / waste">
          <form onSubmit={submitAdj} className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className={labelCls} htmlFor="adj-item">Item</label>
              <select id="adj-item" value={adjItem} onChange={(e) => setAdjItem(e.target.value)} className={inputCls}>
                <option value="">Choose item…</option>
                {state.inventoryItems.map((i) => (
                  <option key={i.id} value={i.id}>{i.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls} htmlFor="adj-type">Record as</label>
              <select id="adj-type" value={adjType} onChange={(e) => setAdjType(e.target.value as "adjustment" | "waste" | "purchase")} className={inputCls}>
                <option value="adjustment">Adjustment</option>
                <option value="waste">Waste</option>
                <option value="purchase">Purchase (stock in)</option>
              </select>
            </div>
            <div>
              <label className={labelCls} htmlFor="adj-qty">Quantity change (+ in / − out)</label>
              <input {...FIELDS.adjustInventory.quantityChange} id="adj-qty" value={adjQty} onChange={(e) => setAdjQty(e.target.value)} placeholder="e.g. -2 or 10" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="adj-reason">Reason</label>
              <input {...FIELDS.adjustInventory.reason} id="adj-reason" value={adjReason} onChange={(e) => setAdjReason(e.target.value)} placeholder="e.g. spoiled, stock count fix" className={inputCls} />
            </div>
            {adjMsg && <p role="status" className="text-sm font-medium sm:col-span-2">{adjMsg}</p>}
            <div className="sm:col-span-2">
              <button type="submit" disabled={adjust.isPending} className="rounded-full bg-[var(--accent)] px-5 py-2.5 font-semibold text-[var(--on-accent)] disabled:opacity-50">
                {adjust.isPending ? "Saving…" : "Record movement"}
              </button>
            </div>
          </form>
        </Card>
        <Card title="Movement log">
          <ul className="max-h-72 divide-y divide-[var(--border)] overflow-y-auto">
            {[...waste, ...adjustments].slice(0, 20).map((l) => (
              <li key={l.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                <span>
                  <span className="font-medium">{l.itemName}</span>{" "}
                  <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${l.type === "waste" ? "bg-red-100 text-red-700" : "bg-[var(--surface-alt)]"}`}>{l.type}</span>{" "}
                  <span className="text-[var(--dim)]">{l.reason}</span>
                </span>
                <span className="font-semibold">{l.quantityChange > 0 ? "+" : ""}{l.quantityChange}</span>
              </li>
            ))}
            {state.inventoryLogs.length === 0 && <li className="py-4 text-center text-sm text-[var(--dim)]">No movements recorded yet.</li>}
          </ul>
        </Card>
      </div>
    </div>
  );
}

/* ---------------- Suppliers + purchase orders ---------------- */

export function SuppliersView({ state }: { state: State }) {
  const invalidate = useInvalidate();
  const [editing, setEditing] = useState<Supplier | null>(null);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState("");
  const [name, setName] = useState("");
  const [contact, setContact] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [address, setAddress] = useState("");
  const [poSupplier, setPoSupplier] = useState("");
  const [poItem, setPoItem] = useState("");
  const [poQty, setPoQty] = useState("");
  const [poUnit, setPoUnit] = useState("kg");
  const [poCost, setPoCost] = useState("");
  const [poMsg, setPoMsg] = useState("");

  const openForm = (s: Supplier | null) => {
    setEditing(s);
    setAdding(!s);
    setName(s?.name ?? "");
    setContact(s?.contactPerson ?? "");
    setPhone(s?.phone ?? "");
    setEmail(s?.email ?? "");
    setAddress(s?.address ?? "");
    setError("");
  };
  const save = useMutation({
    mutationFn: async () => api.saveSupplier({ id: editing?.id ?? null, name: name.trim(), contactPerson: contact.trim(), phone: phone.trim(), email: email.trim(), address: address.trim() }),
    onSuccess: () => { setAdding(false); setEditing(null); },
    onError: (e) => setError(e instanceof Error ? e.message : "Could not save the supplier."),
    onSettled: invalidate,
  });
  const remove = useMutation({
    mutationFn: async (id: number) => api.deleteSupplier({ id }),
    onError: (e) => setError(e instanceof Error ? e.message : "Could not delete."),
    onSettled: invalidate,
  });
  const createPo = useMutation({
    mutationFn: async () =>
      api.savePurchaseOrder({
        id: null,
        supplierId: poSupplier ? Number(poSupplier) : null,
        itemName: poItem.trim(),
        quantity: Math.max(0, Number(poQty) || 0),
        unit: poUnit.trim() || "kg",
        unitCost: Math.max(0, parseInt(poCost, 10) || 0),
        status: "pending",
      }),
    onSuccess: () => { setPoItem(""); setPoQty(""); setPoCost(""); setPoMsg("Purchase order created."); },
    onError: (e) => setPoMsg(e instanceof Error ? e.message : "Could not create the purchase order."),
    onSettled: invalidate,
  });
  const setPoStatus = useMutation({
    mutationFn: async (args: { id: number; status: "pending" | "received" | "cancelled" }) => {
      const po = state.purchaseOrders.find((p) => p.id === args.id);
      if (!po) throw new Error("Purchase order not found.");
      return api.savePurchaseOrder({ id: po.id, supplierId: po.supplierId, itemName: po.itemName, quantity: po.quantity, unit: po.unit, unitCost: po.unitCost, status: args.status });
    },
    onError: () => {},
    onSettled: invalidate,
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) { setError("Give the supplier a name."); return; }
    save.mutate();
  };
  const submitPo = (e: FormEvent) => {
    e.preventDefault();
    setPoMsg("");
    if (!poItem.trim()) { setPoMsg("Name the item you are ordering."); return; }
    createPo.mutate();
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-5">
      <PageHead title="Suppliers" sub="Your vendors and the purchase orders you place with them. Marking an order received adds its quantity to the matching stock item." />
      <div className="mt-4">
        {!adding && !editing ? (
          <button type="button" onClick={() => openForm(null)} className="inline-flex items-center gap-1 rounded-full bg-[var(--accent)] px-4 py-2.5 font-semibold text-[var(--on-accent)]">
            <Plus size={16} aria-hidden /> Add supplier
          </button>
        ) : (
          <FormShell title={editing ? `Edit ${editing.name}` : "Add supplier"} onSubmit={submit} submitLabel={editing ? "Save changes" : "Add supplier"} pending={save.isPending} error={error}>
            <div>
              <label className={labelCls} htmlFor="sup-name">Supplier name</label>
              <input {...FIELDS.saveSupplier.name} id="sup-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Punjab Meat Co." className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="sup-contact">Contact person</label>
              <input {...FIELDS.saveSupplier.contactPerson} id="sup-contact" value={contact} onChange={(e) => setContact(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="sup-phone">Phone</label>
              <input {...FIELDS.saveSupplier.phone} id="sup-phone" value={phone} onChange={(e) => setPhone(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="sup-email">Email</label>
              <input {...FIELDS.saveSupplier.email} id="sup-email" value={email} onChange={(e) => setEmail(e.target.value)} className={inputCls} />
            </div>
            <div className="sm:col-span-2">
              <label className={labelCls} htmlFor="sup-address">Address</label>
              <input {...FIELDS.saveSupplier.address} id="sup-address" value={address} onChange={(e) => setAddress(e.target.value)} className={inputCls} />
            </div>
            <div className="sm:col-span-2">
              <button type="button" onClick={() => { setAdding(false); setEditing(null); }} className="rounded-full bg-[var(--surface-alt)] px-4 py-2 font-semibold">Cancel</button>
            </div>
          </FormShell>
        )}
      </div>
      {error && !adding && !editing && <p role="alert" className="mt-2 text-sm font-medium text-[var(--chili)]">{error}</p>}
      <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {state.suppliers.map((s) => (
          <li key={s.id} className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm">
            <div className="flex items-start justify-between gap-2">
              <p className="font-bold">{s.name}</p>
              <RowActions label={s.name} onEdit={() => openForm(s)} onDelete={() => remove.mutate(s.id)} />
            </div>
            <p className="mt-1 text-sm text-[var(--dim)]">
              {s.contactPerson && <>{s.contactPerson} · </>}
              {s.phone || "No phone"}
              {s.email && <><br />{s.email}</>}
              {s.address && <><br />{s.address}</>}
            </p>
            <p className="mt-2 text-xs font-semibold text-[var(--dim)]">
              Supplies {state.inventoryItems.filter((i) => i.supplierId === s.id).length} stock item(s) · {state.purchaseOrders.filter((p) => p.supplierId === s.id).length} purchase order(s)
            </p>
          </li>
        ))}
        {state.suppliers.length === 0 && <li className="sm:col-span-2 lg:col-span-3"><EmptyNote>No suppliers yet. Add the first one above.</EmptyNote></li>}
      </ul>

      <div className="mt-6 grid gap-4 lg:grid-cols-[380px_1fr]">
        <Card title="New purchase order">
          <form onSubmit={submitPo} className="grid gap-3">
            <div>
              <label className={labelCls} htmlFor="po-supplier">Supplier</label>
              <select id="po-supplier" value={poSupplier} onChange={(e) => setPoSupplier(e.target.value)} className={inputCls}>
                <option value="">Choose supplier…</option>
                {state.suppliers.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls} htmlFor="po-item">Item (match the stock item name to auto-add on receive)</label>
              <input {...FIELDS.savePurchaseOrder.itemName} id="po-item" value={poItem} onChange={(e) => setPoItem(e.target.value)} className={inputCls} />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className={labelCls} htmlFor="po-qty">Qty</label>
                <input {...FIELDS.savePurchaseOrder.quantity} id="po-qty" value={poQty} onChange={(e) => setPoQty(e.target.value)} className={inputCls} />
              </div>
              <div>
                <label className={labelCls} htmlFor="po-unit">Unit</label>
                <input {...FIELDS.savePurchaseOrder.unit} id="po-unit" value={poUnit} onChange={(e) => setPoUnit(e.target.value)} className={inputCls} />
              </div>
              <div>
                <label className={labelCls} htmlFor="po-cost">Cost / unit</label>
                <input {...FIELDS.savePurchaseOrder.unitCost} id="po-cost" value={poCost} onChange={(e) => setPoCost(e.target.value)} className={inputCls} />
              </div>
            </div>
            {poMsg && <p role="status" className="text-sm font-medium">{poMsg}</p>}
            <button type="submit" disabled={createPo.isPending} className="rounded-full bg-[var(--accent)] py-2.5 font-semibold text-[var(--on-accent)] disabled:opacity-50">
              {createPo.isPending ? "Creating…" : "Create purchase order"}
            </button>
          </form>
        </Card>
        <Card title="Purchase orders">
          <ul className="divide-y divide-[var(--border)]">
            {state.purchaseOrders.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                <span>
                  <span className="font-semibold">PO #{p.id} · {p.itemName}</span>{" "}
                  <span className="text-[var(--dim)]">{p.quantity} {p.unit} × {money(p.unitCost)} = {money(Math.round(p.quantity * p.unitCost))} · {p.supplierName || "No supplier"} · {new Date(p.createdAt).toLocaleDateString("en-PK")}</span>
                </span>
                <span className="flex items-center gap-2">
                  <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${p.status === "received" ? "bg-green-100 text-green-800" : p.status === "cancelled" ? "bg-[var(--surface-alt)] text-[var(--dim)]" : "bg-amber-100 text-amber-800"}`}>{p.status}</span>
                  {p.status === "pending" && (
                    <>
                      <button type="button" onClick={() => setPoStatus.mutate({ id: p.id, status: "received" })} className="rounded-full bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-[var(--on-accent)]">Mark received</button>
                      <button type="button" onClick={() => setPoStatus.mutate({ id: p.id, status: "cancelled" })} className="rounded-full bg-[var(--surface-alt)] px-3 py-1.5 text-xs font-semibold">Cancel</button>
                    </>
                  )}
                </span>
              </li>
            ))}
            {state.purchaseOrders.length === 0 && <li className="py-4 text-center text-sm text-[var(--dim)]">No purchase orders yet.</li>}
          </ul>
        </Card>
      </div>
    </div>
  );
}

/* ---------------- Staff ---------------- */

const STAFF_ROLES = [
  "Super Admin",
  "Restaurant Owner",
  "Branch Manager",
  "Cashier",
  "Waiter",
  "Kitchen Staff",
  "Inventory Manager",
  "Chef",
  "Staff",
];
const SHIFTS = ["Morning", "Evening", "Night", "Full day"];

export function StaffView({ state }: { state: State }) {
  const invalidate = useInvalidate();
  const [editing, setEditing] = useState<StaffMember | null>(null);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState("Staff");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [pin, setPin] = useState("");
  const [branchId, setBranchId] = useState("");
  const [shift, setShift] = useState("Morning");
  const [status, setStatus] = useState<"active" | "inactive">("active");

  const openForm = (s: StaffMember | null) => {
    setEditing(s);
    setAdding(!s);
    setName(s?.name ?? "");
    setRole(s?.role ?? "Staff");
    setEmail(s?.email ?? "");
    setPhone(s?.phone ?? "");
    setPin(s?.pin ?? "");
    setBranchId(s?.branchId ? String(s.branchId) : "");
    setShift(s?.shift ?? "Morning");
    setStatus(s?.status === "inactive" ? "inactive" : "active");
    setError("");
  };
  const save = useMutation({
    mutationFn: async () => api.saveStaff({ id: editing?.id ?? null, name: name.trim(), role, email: email.trim(), phone: phone.trim(), pin: pin.trim(), branchId: branchId ? Number(branchId) : null, shift, status }),
    onSuccess: () => { setAdding(false); setEditing(null); },
    onError: (e) => setError(e instanceof Error ? e.message : "Could not save."),
    onSettled: invalidate,
  });
  const remove = useMutation({
    mutationFn: async (id: number) => api.deleteStaff({ id }),
    onError: (e) => setError(e instanceof Error ? e.message : "Could not delete."),
    onSettled: invalidate,
  });
  const attendance = useMutation({
    mutationFn: async (args: { id: number; present: boolean }) => api.setStaffAttendance(args),
    onError: () => {},
    onSettled: invalidate,
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) { setError("Give the staff member a name."); return; }
    save.mutate();
  };
  const present = state.staff.filter((s) => s.presentToday).length;

  return (
    <div className="mx-auto max-w-6xl px-4 py-5">
      <PageHead title="Staff Management" sub={`${state.staff.length} staff profiles · ${present} present today. The PIN on each profile is that person's sign-in on the Staff PIN tab — the server checks it and opens only their role's modules.`} />
      <div className="mt-4">
        {!adding && !editing ? (
          <button type="button" onClick={() => openForm(null)} className="inline-flex items-center gap-1 rounded-full bg-[var(--accent)] px-4 py-2.5 font-semibold text-[var(--on-accent)]">
            <Plus size={16} aria-hidden /> Add staff member
          </button>
        ) : (
          <FormShell title={editing ? `Edit ${editing.name}` : "Add staff member"} onSubmit={submit} submitLabel={editing ? "Save changes" : "Add staff member"} pending={save.isPending} error={error}>
            <div>
              <label className={labelCls} htmlFor="st-name">Full name</label>
              <input {...FIELDS.saveStaff.name} id="st-name" value={name} onChange={(e) => setName(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="st-role">Role / permissions</label>
              <select id="st-role" value={role} onChange={(e) => setRole(e.target.value)} className={inputCls}>
                {STAFF_ROLES.map((r) => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls} htmlFor="st-email">Email</label>
              <input {...FIELDS.saveStaff.email} id="st-email" value={email} onChange={(e) => setEmail(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="st-phone">Phone</label>
              <input {...FIELDS.saveStaff.phone} id="st-phone" value={phone} onChange={(e) => setPhone(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="st-pin">PIN (till / device login)</label>
              <input {...FIELDS.saveStaff.pin} id="st-pin" value={pin} onChange={(e) => setPin(e.target.value)} inputMode="numeric" placeholder="4 digits" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="st-branch">Branch assignment</label>
              <select id="st-branch" value={branchId} onChange={(e) => setBranchId(e.target.value)} className={inputCls}>
                <option value="">Main restaurant</option>
                {state.branches.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls} htmlFor="st-shift">Shift</label>
              <select id="st-shift" value={shift} onChange={(e) => setShift(e.target.value)} className={inputCls}>
                {SHIFTS.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls} htmlFor="st-status">Status</label>
              <select id="st-status" value={status} onChange={(e) => setStatus(e.target.value as "active" | "inactive")} className={inputCls}>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
            <div className="flex items-end">
              <button type="button" onClick={() => { setAdding(false); setEditing(null); }} className="rounded-full bg-[var(--surface-alt)] px-4 py-2 font-semibold">Cancel</button>
            </div>
          </FormShell>
        )}
      </div>
      {error && !adding && !editing && <p role="alert" className="mt-2 text-sm font-medium text-[var(--chili)]">{error}</p>}
      <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {state.staff.map((s) => (
          <li key={s.id} className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm">
            <div className="flex items-start justify-between gap-2">
              <p className="font-bold">{s.name}</p>
              <RowActions label={s.name} onEdit={() => openForm(s)} onDelete={() => remove.mutate(s.id)} />
            </div>
            <p className="mt-1 text-sm text-[var(--dim)]">
              {s.role} · {s.shift} shift · {s.status}
              <br />{s.branchId ? (state.branches.find((b) => b.id === s.branchId)?.name ?? "Branch") : "Main restaurant"}
              {s.pin && <><br />PIN: {"•".repeat(Math.min(s.pin.length, 8))} ({s.pin.length} digits)</>}
              {s.phone && <><br />{s.phone}</>}
              {s.email && <><br />{s.email}</>}
              {s.lastActivity && <><br />Last activity: {s.lastActivity}</>}
            </p>
            <button
              type="button"
              onClick={() => attendance.mutate({ id: s.id, present: !s.presentToday })}
              aria-pressed={s.presentToday}
              className={`mt-3 w-full rounded-full py-2 text-sm font-semibold ${s.presentToday ? "bg-[var(--accent)] text-[var(--on-accent)]" : "bg-[var(--surface-alt)]"}`}
            >
              {s.presentToday ? "Present today ✓ — tap to mark absent" : "Mark present today"}
            </button>
          </li>
        ))}
        {state.staff.length === 0 && <li className="sm:col-span-2 lg:col-span-3"><EmptyNote>No staff profiles yet. Add your team above.</EmptyNote></li>}
      </ul>
    </div>
  );
}

/* ---------------- Customers ---------------- */

export function CustomersView({ state }: { state: State }) {
  const invalidate = useInvalidate();
  const [editing, setEditing] = useState<Customer | null>(null);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [notes, setNotes] = useState("");

  const openForm = (c: Customer | null) => {
    setEditing(c && c.id > 0 ? c : null);
    setAdding(true);
    setName(c?.name ?? "");
    setPhone(c?.phone ?? "");
    setEmail(c?.email ?? "");
    setNotes(c?.notes ?? "");
    setError("");
  };
  const save = useMutation({
    mutationFn: async () => api.saveCustomer({ id: editing?.id ?? null, name: name.trim(), phone: phone.trim(), email: email.trim(), notes: notes.trim() }),
    onSuccess: () => { setAdding(false); setEditing(null); },
    onError: (e) => setError(e instanceof Error ? e.message : "Could not save."),
    onSettled: invalidate,
  });
  const remove = useMutation({
    mutationFn: async (id: number) => api.deleteCustomer({ id }),
    onError: (e) => setError(e instanceof Error ? e.message : "Could not delete."),
    onSettled: invalidate,
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) { setError("Give the customer a name."); return; }
    save.mutate();
  };
  const visible = state.customers.filter((c) => c.name.toLowerCase().includes(search.toLowerCase()) || c.phone.includes(search));
  const guestNames = [...new Set(state.orders.map((o) => o.customerName).filter(Boolean))].filter(
    (n) => !state.customers.some((c) => c.name.toLowerCase() === n.toLowerCase()),
  );

  return (
    <div className="mx-auto max-w-6xl px-4 py-5">
      <PageHead title="Customers" sub="Saved customer records, with their real order counts and spend. Names typed at the POS appear below until you save them." />
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => openForm(null)} className="inline-flex items-center gap-1 rounded-full bg-[var(--accent)] px-4 py-2.5 font-semibold text-[var(--on-accent)]">
          <Plus size={16} aria-hidden /> Add customer
        </button>
        <label className="min-w-52 flex-1 sm:max-w-xs">
          <span className="sr-only">Search customers</span>
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name or phone…" className={inputCls} />
        </label>
      </div>
      {(adding || editing) && (
        <div className="mt-4">
          <FormShell title={editing ? `Edit ${editing.name}` : "Add customer"} onSubmit={submit} submitLabel={editing ? "Save changes" : "Add customer"} pending={save.isPending} error={error}>
            <div>
              <label className={labelCls} htmlFor="cu-name">Name</label>
              <input {...FIELDS.saveCustomer.name} id="cu-name" value={name} onChange={(e) => setName(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="cu-phone">Phone</label>
              <input {...FIELDS.saveCustomer.phone} id="cu-phone" value={phone} onChange={(e) => setPhone(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="cu-email">Email</label>
              <input {...FIELDS.saveCustomer.email} id="cu-email" value={email} onChange={(e) => setEmail(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="cu-notes">Notes</label>
              <input {...FIELDS.saveCustomer.notes} id="cu-notes" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. regular, likes window seat" className={inputCls} />
            </div>
            <div className="sm:col-span-2">
              <button type="button" onClick={() => { setAdding(false); setEditing(null); }} className="rounded-full bg-[var(--surface-alt)] px-4 py-2 font-semibold">Cancel</button>
            </div>
          </FormShell>
        </div>
      )}
      {error && !adding && !editing && <p role="alert" className="mt-2 text-sm font-medium text-[var(--chili)]">{error}</p>}
      <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {visible.map((c) => (
          <li key={c.id} className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm">
            <div className="flex items-start justify-between gap-2">
              <p className="font-bold">{c.name}</p>
              <RowActions label={c.name} onEdit={() => openForm(c)} onDelete={() => remove.mutate(c.id)} />
            </div>
            <p className="mt-1 text-sm text-[var(--dim)]">
              {c.phone || "No phone"}{c.email && <><br />{c.email}</>}
              {c.notes && <><br />{c.notes}</>}
            </p>
            <p className="mt-2 text-sm">
              <span className="font-bold">{c.orderCount}</span> orders · <span className="font-bold">{money(c.totalSpent)}</span> spent
            </p>
          </li>
        ))}
        {visible.length === 0 && <li className="sm:col-span-2 lg:col-span-3"><EmptyNote>No saved customers match. Add one above, or save a POS guest name below.</EmptyNote></li>}
      </ul>
      {guestNames.length > 0 && (
        <div className="mt-6">
          <Card title="Guest names from orders (not saved yet)">
            <div className="flex flex-wrap gap-2">
              {guestNames.map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => openForm({ id: 0, name: n, phone: "", email: "", notes: "", orderCount: 0, totalSpent: 0 } as Customer)}
                  className="rounded-full bg-[var(--surface-alt)] px-3 py-1.5 text-sm font-semibold"
                >
                  + Save “{n}”
                </button>
              ))}
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}

/* ---------------- Branches ---------------- */

export function BranchesView({ state }: { state: State }) {
  const invalidate = useInvalidate();
  const [editing, setEditing] = useState<Branch | null>(null);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState("");
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [phone, setPhone] = useState("");
  const [managerName, setManagerName] = useState("");
  const [managerEmail, setManagerEmail] = useState("");
  const [active, setActive] = useState(true);

  const openForm = (b: Branch | null) => {
    setEditing(b);
    setAdding(!b);
    setName(b?.name ?? "");
    setAddress(b?.address ?? "");
    setPhone(b?.phone ?? "");
    setManagerName(b?.managerName ?? "");
    setManagerEmail(b?.managerEmail ?? "");
    setActive(b?.active ?? true);
    setError("");
  };
  const save = useMutation({
    mutationFn: async () => api.saveBranch({ id: editing?.id ?? null, name: name.trim(), address: address.trim(), phone: phone.trim(), managerName: managerName.trim(), managerEmail: managerEmail.trim(), active }),
    onSuccess: () => { setAdding(false); setEditing(null); },
    onError: (e) => setError(e instanceof Error ? e.message : "Could not save the branch."),
    onSettled: invalidate,
  });
  const remove = useMutation({
    mutationFn: async (id: number) => api.deleteBranch({ id }),
    onError: (e) => setError(e instanceof Error ? e.message : "Could not delete."),
    onSettled: invalidate,
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) { setError("Give the branch a name."); return; }
    save.mutate();
  };

  const stats = (branchId: number | null) => {
    const os = state.orders.filter((o) => (o.branchId ?? null) === branchId);
    return {
      tables: state.tables.filter((t) => (t.branchId ?? null) === branchId).length,
      orders: os.length,
      revenue: os.filter((o) => o.status === "paid").reduce((s, o) => s + o.total, 0),
    };
  };
  const main = stats(null);

  return (
    <div className="mx-auto max-w-6xl px-4 py-5">
      <PageHead title="Branch Management" sub="Each branch keeps its own tables and orders: assign tables to a branch in Table Management, and its revenue stays separate here." />
      <div className="mt-4">
        {!adding && !editing ? (
          <button type="button" onClick={() => openForm(null)} className="inline-flex items-center gap-1 rounded-full bg-[var(--accent)] px-4 py-2.5 font-semibold text-[var(--on-accent)]">
            <Plus size={16} aria-hidden /> Add branch
          </button>
        ) : (
          <FormShell title={editing ? `Edit ${editing.name}` : "Add branch"} onSubmit={submit} submitLabel={editing ? "Save changes" : "Add branch"} pending={save.isPending} error={error}>
            <div>
              <label className={labelCls} htmlFor="br-name">Branch name</label>
              <input {...FIELDS.saveBranch.name} id="br-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Gulberg Branch" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="br-phone">Phone</label>
              <input {...FIELDS.saveBranch.phone} id="br-phone" value={phone} onChange={(e) => setPhone(e.target.value)} className={inputCls} />
            </div>
            <div className="sm:col-span-2">
              <label className={labelCls} htmlFor="br-address">Address</label>
              <input {...FIELDS.saveBranch.address} id="br-address" value={address} onChange={(e) => setAddress(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="br-manager">Manager name</label>
              <input {...FIELDS.saveBranch.managerName} id="br-manager" value={managerName} onChange={(e) => setManagerName(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="br-memail">Manager email</label>
              <input {...FIELDS.saveBranch.managerEmail} id="br-memail" value={managerEmail} onChange={(e) => setManagerEmail(e.target.value)} className={inputCls} />
            </div>
            <label className="flex cursor-pointer items-center gap-2 font-medium">
              <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} className="h-5 w-5 accent-[var(--accent)]" />
              Branch active
            </label>
            <div className="flex items-end">
              <button type="button" onClick={() => { setAdding(false); setEditing(null); }} className="rounded-full bg-[var(--surface-alt)] px-4 py-2 font-semibold">Cancel</button>
            </div>
          </FormShell>
        )}
      </div>
      {error && !adding && !editing && <p role="alert" className="mt-2 text-sm font-medium text-[var(--chili)]">{error}</p>}
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <article className="rounded-2xl border-2 border-[var(--accent)] bg-[var(--surface)] p-4 shadow-sm">
          <p className="font-bold">{state.profile.name || "Main restaurant"}</p>
          <p className="mt-1 text-sm text-[var(--dim)]">Main location · tables not assigned to a branch</p>
          <p className="mt-3 text-sm"><span className="font-bold">{main.tables}</span> tables · <span className="font-bold">{main.orders}</span> orders</p>
          <p className="text-xl font-extrabold">{money(main.revenue)} <span className="text-sm font-medium text-[var(--dim)]">revenue</span></p>
        </article>
        {state.branches.map((b) => {
          const s = stats(b.id);
          return (
            <article key={b.id} className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm">
              <div className="flex items-start justify-between gap-2">
                <p className="font-bold">{b.name}</p>
                <RowActions label={b.name} onEdit={() => openForm(b)} onDelete={() => remove.mutate(b.id)} />
              </div>
              <p className="mt-1 text-sm text-[var(--dim)]">
                {b.active ? "Active" : "Inactive"}
                {b.managerName && <> · Manager: {b.managerName}</>}
                {b.address && <><br />{b.address}</>}
                {b.phone && <><br />{b.phone}</>}
              </p>
              <p className="mt-3 text-sm"><span className="font-bold">{s.tables}</span> tables · <span className="font-bold">{s.orders}</span> orders</p>
              <p className="text-xl font-extrabold">{money(s.revenue)} <span className="text-sm font-medium text-[var(--dim)]">revenue</span></p>
            </article>
          );
        })}
        {state.branches.length === 0 && (
          <div className="sm:col-span-2 lg:col-span-3"><EmptyNote>Only the main restaurant so far. Add a branch and assign its tables in Table Management.</EmptyNote></div>
        )}
      </div>
    </div>
  );
}

/* ---------------- Promotions ---------------- */

export function PromotionsView({ state }: { state: State }) {
  const invalidate = useInvalidate();
  const [editing, setEditing] = useState<Promotion | null>(null);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState("");
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [type, setType] = useState<"percent" | "fixed">("percent");
  const [value, setValue] = useState("");
  const [minOrder, setMinOrder] = useState("");
  const [active, setActive] = useState(true);

  const openForm = (p: Promotion | null) => {
    setEditing(p);
    setAdding(!p);
    setName(p?.name ?? "");
    setCode(p?.code ?? "");
    setType(p?.type === "fixed" ? "fixed" : "percent");
    setValue(p ? String(p.value) : "");
    setMinOrder(p ? String(p.minOrder) : "");
    setActive(p?.active ?? true);
    setError("");
  };
  const save = useMutation({
    mutationFn: async () => api.savePromotion({ id: editing?.id ?? null, name: name.trim(), code: code.trim(), type, value: Math.max(0, parseInt(value, 10) || 0), minOrder: Math.max(0, parseInt(minOrder, 10) || 0), active }),
    onSuccess: () => { setAdding(false); setEditing(null); },
    onError: (e) => setError(e instanceof Error ? e.message : "Could not save."),
    onSettled: invalidate,
  });
  const remove = useMutation({
    mutationFn: async (id: number) => api.deletePromotion({ id }),
    onError: (e) => setError(e instanceof Error ? e.message : "Could not delete."),
    onSettled: invalidate,
  });
  const toggle = useMutation({
    mutationFn: async (p: Promotion) => api.savePromotion({ id: p.id, name: p.name, code: p.code, type: p.type === "fixed" ? "fixed" : "percent", value: p.value, minOrder: p.minOrder, active: !p.active }),
    onError: () => {},
    onSettled: invalidate,
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) { setError("Give the promotion a name."); return; }
    save.mutate();
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-5">
      <PageHead title="Promotions & Discounts" sub="Active promo codes apply automatically in POS Billing when the cashier types the code." />
      <div className="mt-4">
        {!adding && !editing ? (
          <button type="button" onClick={() => openForm(null)} className="inline-flex items-center gap-1 rounded-full bg-[var(--accent)] px-4 py-2.5 font-semibold text-[var(--on-accent)]">
            <Plus size={16} aria-hidden /> Add promotion
          </button>
        ) : (
          <FormShell title={editing ? `Edit ${editing.name}` : "Add promotion"} onSubmit={submit} submitLabel={editing ? "Save changes" : "Add promotion"} pending={save.isPending} error={error}>
            <div>
              <label className={labelCls} htmlFor="pr-name">Promotion name</label>
              <input {...FIELDS.savePromotion.name} id="pr-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Weekend Deal" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="pr-code">Promo code</label>
              <input {...FIELDS.savePromotion.code} id="pr-code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="e.g. WELCOME10" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="pr-type">Discount type</label>
              <select id="pr-type" value={type} onChange={(e) => setType(e.target.value as "percent" | "fixed")} className={inputCls}>
                <option value="percent">Percent off</option>
                <option value="fixed">Fixed amount off (Rs)</option>
              </select>
            </div>
            <div>
              <label className={labelCls} htmlFor="pr-value">{type === "percent" ? "Percent (%)" : "Amount (Rs)"}</label>
              <input {...FIELDS.savePromotion.value} id="pr-value" value={value} onChange={(e) => setValue(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="pr-min">Minimum order (Rs)</label>
              <input {...FIELDS.savePromotion.minOrder} id="pr-min" value={minOrder} onChange={(e) => setMinOrder(e.target.value)} className={inputCls} />
            </div>
            <label className="flex cursor-pointer items-center gap-2 self-end font-medium">
              <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} className="h-5 w-5 accent-[var(--accent)]" />
              Active
            </label>
            <div className="sm:col-span-2">
              <button type="button" onClick={() => { setAdding(false); setEditing(null); }} className="rounded-full bg-[var(--surface-alt)] px-4 py-2 font-semibold">Cancel</button>
            </div>
          </FormShell>
        )}
      </div>
      {error && !adding && !editing && <p role="alert" className="mt-2 text-sm font-medium text-[var(--chili)]">{error}</p>}
      <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {state.promotions.map((p) => (
          <li key={p.id} className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm">
            <div className="flex items-start justify-between gap-2">
              <p className="font-bold">{p.name}</p>
              <RowActions label={p.name} onEdit={() => openForm(p)} onDelete={() => remove.mutate(p.id)} />
            </div>
            <p className="mt-1 text-sm text-[var(--dim)]">
              {p.type === "percent" ? `${p.value}% off` : `${money(p.value)} off`}
              {p.minOrder > 0 && <> · min order {money(p.minOrder)}</>}
              {p.code && <><br />Code: <span className="font-bold text-[var(--text)]">{p.code}</span></>}
            </p>
            <button
              type="button"
              onClick={() => toggle.mutate(p)}
              aria-pressed={p.active}
              aria-label={`${p.active ? "Deactivate" : "Activate"} promotion ${p.name}`}
              className={`relative mt-3 h-7 w-12 rounded-full transition-colors ${p.active ? "bg-[var(--accent)]" : "bg-[var(--border)]"}`}
            >
              <span className={`absolute top-1 h-5 w-5 rounded-full bg-white transition-all ${p.active ? "left-6" : "left-1"}`} />
            </button>
            <span className="ml-2 text-sm font-medium">{p.active ? "Active" : "Off"}</span>
          </li>
        ))}
        {state.promotions.length === 0 && <li className="sm:col-span-2 lg:col-span-3"><EmptyNote>No promotions yet. Create your first discount above.</EmptyNote></li>}
      </ul>
    </div>
  );
}
