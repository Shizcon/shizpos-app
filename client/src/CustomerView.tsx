import { useMemo, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Check, Clock, Minus, Phone, Plus, ShoppingBag, X } from "lucide-react";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { api } from "./api";
import { EmptyNote, StatusPill } from "./components";
import { money, newIdempotencyKey, OPEN_STATUSES, type State } from "./lib";

const FIELDS = actionFields<typeof Actions>();

interface CartLine {
  qty: number;
  note: string;
}
type Cart = Record<number, CartLine>;

export function CustomerView({
  state,
  initialTableId,
  onGoSetup,
}: {
  state: State;
  initialTableId: number | null;
  onGoSetup: () => void;
}) {
  const queryClient = useQueryClient();
  const { profile, tables, categories, menuItems, orders } = state;
  const [tableId, setTableId] = useState<number | null>(
    initialTableId ?? tables[0]?.id ?? null,
  );
  const [activeCat, setActiveCat] = useState<number | "all">("all");
  const [cart, setCart] = useState<Cart>({});
  const [note, setNote] = useState("");
  const [sheetOpen, setSheetOpen] = useState(false);
  const [placedId, setPlacedId] = useState<number | null>(null);
  const [cartError, setCartError] = useState("");

  const available = menuItems.filter((d) => d.available);
  const cartEntries = useMemo(
    () =>
      Object.entries(cart)
        .map(([id, line]) => ({ dish: menuItems.find((d) => d.id === Number(id)), qty: line.qty, note: line.note }))
        .filter((e): e is { dish: NonNullable<typeof e.dish>; qty: number; note: string } => !!e.dish && e.qty > 0),
    [cart, menuItems],
  );
  const cartCount = cartEntries.reduce((s, e) => s + e.qty, 0);
  const cartTotal = cartEntries.reduce((s, e) => s + e.dish.price * e.qty, 0);
  // Same tax the POS charges: the restaurant's configured rate on the
  // subtotal. The server recomputes it identically when the order lands.
  const cartTax = Math.round((cartTotal * profile.taxRate) / 100);
  const cartGrandTotal = cartTotal + cartTax;

  // One idempotency key per checkout attempt: if the request is retried or
  // the button double-fires, the server returns this same order instead of
  // creating a duplicate. A fresh key is minted once the order is placed.
  const idemKeyRef = useRef<string>(newIdempotencyKey());

  const place = useMutation({
    mutationFn: async () => {
      if (!tableId) throw new Error("Pick your table first.");
      return api.placeOrder({
        tableId,
        note: note.trim(),
        idempotencyKey: idemKeyRef.current,
        items: cartEntries.map((e) => ({ menuItemId: e.dish.id, qty: e.qty, note: e.note.trim() })),
      });
    },
    onSuccess: ({ orderId }) => {
      setPlacedId(orderId);
      setCart({});
      setNote("");
      setCartError("");
      idemKeyRef.current = newIdempotencyKey();
    },
    onError: (error) => setCartError(error instanceof Error ? error.message : "Could not place the order."),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["state"] }),
  });

  const myOrders = tableId
    ? orders.filter((o) => o.tableId === tableId && OPEN_STATUSES.includes(o.status))
    : [];

  const groups = useMemo(() => {
    const list: { id: number | null; name: string; dishes: typeof available }[] = [];
    for (const cat of categories) {
      const dishes = available.filter((d) => d.categoryId === cat.id);
      if (dishes.length && (activeCat === "all" || activeCat === cat.id)) list.push({ id: cat.id, name: cat.name, dishes });
    }
    const loose = available.filter((d) => !d.categoryId || !categories.some((c) => c.id === d.categoryId));
    if (loose.length && activeCat === "all") list.push({ id: null, name: "More", dishes: loose });
    return list;
  }, [available, categories, activeCat]);

  const setQty = (dishId: number, qty: number) =>
    setCart((prev) => {
      const next = { ...prev };
      if (qty <= 0) delete next[dishId];
      else next[dishId] = { qty: Math.min(qty, 50), note: prev[dishId]?.note ?? "" };
      return next;
    });

  const toggleModifier = (dishId: number, modifier: string) =>
    setCart((prev) => {
      const line = prev[dishId];
      if (!line) return prev;
      const parts = line.note.split(",").map((x) => x.trim()).filter(Boolean);
      const note = parts.includes(modifier)
        ? parts.filter((x) => x !== modifier).join(", ")
        : [...parts, modifier].join(", ");
      return { ...prev, [dishId]: { ...line, note } };
    });

  if (tables.length === 0) {
    return (
      <div className="mx-auto max-w-xl px-4 py-10">
        <EmptyNote>
          <p className="font-semibold text-[var(--text)]">The restaurant is still being set up.</p>
          <p className="mt-1">Add your tables and dishes in Setup, then this menu opens for customers.</p>
          <button
            type="button"
            onClick={onGoSetup}
            className="mt-4 rounded-full bg-[var(--accent)] px-4 py-2 font-semibold text-[var(--on-accent)]"
          >
            Go to Setup
          </button>
        </EmptyNote>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-4 pb-32">
      {/* Restaurant masthead */}
      <header className="pb-2 pt-6 text-center">
        {profile.logoUrl && (
          <img src={profile.logoUrl} alt="" className="mx-auto mb-2 h-16 w-16 rounded-2xl bg-white object-cover" />
        )}
        <h1 className="font-display text-4xl font-bold leading-tight">
          {profile.name || "Our Restaurant"}
        </h1>
        {profile.tagline && <p className="mt-1 text-[var(--dim)]">{profile.tagline}</p>}
        {(profile.phone || profile.hours) && (
          <p className="mt-2 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-sm text-[var(--dim)]">
            {profile.phone && (
              <span className="inline-flex items-center gap-1">
                <Phone size={14} aria-hidden /> {profile.phone}
              </span>
            )}
            {profile.hours && (
              <span className="inline-flex items-center gap-1">
                <Clock size={14} aria-hidden /> {profile.hours}
              </span>
            )}
          </p>
        )}
      </header>

      {/* Table picker */}
      <section aria-label="Your table" className="mt-2">
        <p className="text-sm font-semibold text-[var(--dim)]">Your table</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {tables.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTableId(t.id)}
              aria-pressed={tableId === t.id}
              className={`rounded-full border px-3 py-1.5 text-sm font-semibold ${
                tableId === t.id
                  ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--on-accent)]"
                  : "border-[var(--border)] bg-[var(--surface)]"
              }`}
            >
              {t.label} · {t.code}
            </button>
          ))}
        </div>
        {tables.find((t) => t.id === tableId && !t.qrActive) && (
          <p role="alert" className="mt-3 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-medium text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
            QR ordering is switched off for this table right now. You can browse the menu — please ask the staff
            to place your order.
          </p>
        )}
      </section>

      {/* Live orders for this table */}
      {myOrders.length > 0 && (
        <section aria-label="Your orders" className="mt-5">
          <h2 className="text-sm font-semibold text-[var(--dim)]">Your orders</h2>
          <ul className="mt-2 space-y-2">
            {myOrders.map((o) => (
              <li
                key={o.id}
                className="flex items-center justify-between gap-2 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-3 py-2"
              >
                <span className="text-sm">
                  <span className="font-semibold">Ticket #{o.id}</span>{" "}
                  <span className="text-[var(--dim)]">
                    {o.items.map((i) => `${i.qty}× ${i.name}`).join(", ")} · {money(o.total)}
                  </span>
                </span>
                <StatusPill status={o.status} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Category rail */}
      {categories.length > 0 && (
        <nav aria-label="Menu categories" className="sticky top-[97px] z-10 -mx-4 mt-5 bg-[var(--bg)] px-4 py-2">
          <div className="flex gap-2 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setActiveCat("all")}
              aria-pressed={activeCat === "all"}
              className={`shrink-0 rounded-full px-3 py-1.5 text-sm font-semibold ${
                activeCat === "all" ? "bg-[var(--text)] text-[var(--bg)]" : "bg-[var(--surface-alt)]"
              }`}
            >
              All
            </button>
            {categories.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setActiveCat(c.id)}
                aria-pressed={activeCat === c.id}
                className={`shrink-0 rounded-full px-3 py-1.5 text-sm font-semibold ${
                  activeCat === c.id ? "bg-[var(--text)] text-[var(--bg)]" : "bg-[var(--surface-alt)]"
                }`}
              >
                {c.name}
              </button>
            ))}
          </div>
        </nav>
      )}

      {/* Dishes */}
      {available.length === 0 ? (
        <div className="mt-6">
          <EmptyNote>
            No dishes are on the menu yet. The restaurant adds them in Setup — photos, prices, and
            categories all live there.
          </EmptyNote>
        </div>
      ) : (
        groups.map((group) => (
          <section key={group.id ?? "more"} aria-label={group.name} className="mt-5">
            <h2 className="font-display text-2xl font-semibold">{group.name}</h2>
            <ul className="mt-3 space-y-3">
              {group.dishes.map((dish) => {
                const qty = cart[dish.id]?.qty ?? 0;
                const mods = dish.modifiers.split(",").map((m) => m.trim()).filter(Boolean);
                return (
                  <li
                    key={dish.id}
                    className="flex gap-3 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-3"
                  >
                    {dish.imageUrl ? (
                      <img
                        src={dish.imageUrl}
                        alt={dish.name}
                        className="h-20 w-20 shrink-0 rounded-lg object-cover"
                      />
                    ) : (
                      <div
                        aria-hidden
                        className="flex h-20 w-20 shrink-0 items-center justify-center rounded-lg bg-[var(--surface-alt)] font-display text-3xl font-bold text-[var(--accent)]"
                      >
                        {dish.name.charAt(0)}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold leading-snug">{dish.name}</p>
                      {dish.description && (
                        <p className="mt-0.5 line-clamp-2 text-sm text-[var(--dim)]">{dish.description}</p>
                      )}
                      {mods.length > 0 && (
                        <p className="mt-0.5 text-xs text-[var(--dim)]">Options: {mods.join(" · ")} — pick them in your cart</p>
                      )}
                      <div className="mt-2 flex items-center justify-between">
                        <span className="font-bold text-[var(--saffron)]">{money(dish.price)} <span className="text-xs font-semibold text-[var(--dim)]">· Qty {dish.quantity} available</span></span>
                        {qty === 0 ? (
                          <button
                            type="button"
                            onClick={() => setQty(dish.id, 1)}
                            aria-label={`Add ${dish.name} to order`}
                            className="inline-flex items-center gap-1 rounded-full bg-[var(--accent)] px-3 py-1.5 text-sm font-semibold text-[var(--on-accent)]"
                          >
                            <Plus size={16} aria-hidden /> Add
                          </button>
                        ) : (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setQty(dish.id, qty - 1)}
                              aria-label={`Remove one ${dish.name}`}
                              className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--surface-alt)]"
                            >
                              <Minus size={16} aria-hidden />
                            </button>
                            <span className="w-6 text-center font-bold" aria-label={`${dish.name} quantity`}>
                              {qty}
                            </span>
                            <button
                              type="button"
                              onClick={() => setQty(dish.id, qty + 1)}
                              aria-label={`Add one more ${dish.name}`}
                              className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--on-accent)]"
                            >
                              <Plus size={16} aria-hidden />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ))
      )}

      {/* Cart bar */}
      {cartCount > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-20 pb-safe">
          <div className="mx-auto max-w-3xl px-4 pb-3">
            <button
              type="button"
              onClick={() => {
                setPlacedId(null);
                setSheetOpen(true);
              }}
              className="flex w-full items-center justify-between rounded-full bg-[var(--accent)] px-5 py-3.5 font-semibold text-[var(--on-accent)] shadow-lg"
            >
              <span className="inline-flex items-center gap-2">
                <ShoppingBag size={18} aria-hidden /> {cartCount} item{cartCount > 1 ? "s" : ""}
              </span>
              <span>Review order · {money(cartGrandTotal)}{cartTax > 0 ? " incl. tax" : ""}</span>
            </button>
          </div>
        </div>
      )}

      {/* Cart sheet */}
      {sheetOpen && (
        <div className="fixed inset-0 z-30 flex items-end justify-center bg-black/50" role="dialog" aria-label="Your order">
          <div className="max-h-[88vh] w-full max-w-xl overflow-y-auto rounded-t-2xl bg-[var(--surface)] p-4 pb-safe">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl font-semibold">
                {placedId ? "Order sent" : "Your order"}
              </h2>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setSheetOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--surface-alt)]"
              >
                <X size={18} aria-hidden />
              </button>
            </div>
            {placedId ? (
              <div className="py-6 text-center">
                <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--on-accent)]">
                  <Check size={28} aria-hidden />
                </span>
                <p className="mt-3 font-semibold">Ticket #{placedId} is with the kitchen.</p>
                <p className="mt-1 text-sm text-[var(--dim)]">
                  Watch its status under “Your orders” — pay at the counter when you are done.
                </p>
                <button
                  type="button"
                  onClick={() => setSheetOpen(false)}
                  className="mt-5 rounded-full bg-[var(--accent)] px-5 py-2.5 font-semibold text-[var(--on-accent)]"
                >
                  Back to menu
                </button>
              </div>
            ) : (
              <>
                <ul className="mt-3 divide-y divide-[var(--border)]">
                  {cartEntries.map(({ dish, qty, note: lineNote }) => {
                    const mods = dish.modifiers.split(",").map((m) => m.trim()).filter(Boolean);
                    const chosen = lineNote.split(",").map((x) => x.trim()).filter(Boolean);
                    return (
                      <li key={dish.id} className="py-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="min-w-0">
                            <span className="block truncate font-medium">{dish.name}</span>
                            <span className="text-sm text-[var(--dim)]">{money(dish.price)} each · {dish.quantity} in stock</span>
                          </span>
                          <span className="flex items-center gap-1">
                            <button
                              type="button"
                              aria-label={`Remove one ${dish.name}`}
                              onClick={() => setQty(dish.id, qty - 1)}
                              className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--surface-alt)]"
                            >
                              <Minus size={16} aria-hidden />
                            </button>
                            <span className="w-6 text-center font-bold">{qty}</span>
                            <button
                              type="button"
                              aria-label={`Add one more ${dish.name}`}
                              onClick={() => setQty(dish.id, qty + 1)}
                              className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--surface-alt)]"
                            >
                              <Plus size={16} aria-hidden />
                            </button>
                          </span>
                          <span className="w-20 text-right font-semibold">{money(dish.price * qty)}</span>
                        </div>
                        {mods.length > 0 && (
                          <div className="mt-1.5 flex flex-wrap gap-1" role="group" aria-label={`Options for ${dish.name}`}>
                            {mods.map((m) => (
                              <button
                                key={m}
                                type="button"
                                aria-pressed={chosen.includes(m)}
                                onClick={() => toggleModifier(dish.id, m)}
                                className={`rounded-full px-2.5 py-1 text-xs font-semibold ${chosen.includes(m) ? "bg-[var(--accent)] text-[var(--on-accent)]" : "bg-[var(--surface-alt)]"}`}
                              >
                                {m}
                              </button>
                            ))}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
                <dl className="mt-3 space-y-1 border-t border-dashed border-[var(--border)] pt-3 text-sm">
                  <div className="flex justify-between"><dt className="text-[var(--dim)]">Subtotal</dt><dd className="font-semibold">{money(cartTotal)}</dd></div>
                  <div className="flex justify-between"><dt className="text-[var(--dim)]">Tax ({profile.taxRate}%)</dt><dd className="font-semibold">{money(cartTax)}</dd></div>
                  <div className="flex justify-between text-base"><dt className="font-bold">Total</dt><dd className="font-extrabold">{money(cartGrandTotal)}</dd></div>
                </dl>
                <label className="mt-3 block text-sm font-semibold" htmlFor="order-note">
                  Note for the kitchen (optional)
                </label>
                <input
                  {...FIELDS.placeOrder.note}
                  id="order-note"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="e.g. less spicy, no onion"
                  className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2"
                />
                {cartError && (
                  <p role="alert" className="mt-2 text-sm font-medium text-[var(--chili)]">
                    {cartError}
                  </p>
                )}
                <button
                  type="button"
                  disabled={place.isPending || cartEntries.length === 0}
                  onClick={() => place.mutate()}
                  className="mt-4 w-full rounded-full bg-[var(--accent)] py-3.5 font-semibold text-[var(--on-accent)] disabled:opacity-50"
                >
                  {place.isPending ? "Sending…" : `Place order · ${money(cartGrandTotal)}`}
                </button>
                <p className="mt-2 text-center text-xs text-[var(--dim)]">
                  Ordering for {tables.find((t) => t.id === tableId)?.label ?? "your table"} — pay at the counter.
                </p>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
