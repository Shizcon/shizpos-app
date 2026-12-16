import { useEffect, useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "./api";
import { ActionButton, EmptyNote, OrderTicket } from "./components";
import { money, TABLE_STATUS_META, useOrderStatus, type Order, type State } from "./lib";

function useNow(intervalMs = 30000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

export function KitchenView({ state }: { state: State }) {
  const now = useNow();
  const setStatus = useOrderStatus();
  const active = state.orders.filter((o) => ["new", "accepted", "preparing", "ready"].includes(o.status));
  const columns: { status: Order["status"]; title: string; next?: { label: string; to: Order["status"] } }[] = [
    { status: "new", title: "New tickets", next: { label: "Accept", to: "accepted" } },
    { status: "accepted", title: "Accepted", next: { label: "Start preparing", to: "preparing" } },
    { status: "preparing", title: "Preparing", next: { label: "Mark ready", to: "ready" } },
    { status: "ready", title: "Ready for pickup" },
  ];
  return (
    <div className="mx-auto max-w-6xl px-4 py-5">
      <h1 className="font-display text-3xl font-bold">Kitchen Display</h1>
      <p className="mt-1 text-sm text-[var(--dim)]">
        {active.length} ticket{active.length === 1 ? "" : "s"} on the rail. New orders appear here on their own.
      </p>
      <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {columns.map((col) => {
          const tickets = active.filter((o) => o.status === col.status);
          return (
            <section key={col.status} aria-label={col.title}>
              <h2 className="mb-2 flex items-center justify-between text-sm font-bold uppercase tracking-wide text-[var(--dim)]">
                {col.title}
                <span className="rounded-full bg-[var(--surface-alt)] px-2 py-0.5 text-xs">{tickets.length}</span>
              </h2>
              <div className="space-y-3">
                {tickets.map((order) => (
                  <OrderTicket key={order.id} order={order} now={now}>
                    {col.next && (
                      <ActionButton
                        onClick={() => setStatus.mutate({ orderId: order.id, status: col.next!.to })}
                        disabled={setStatus.isPending}
                      >
                        {col.next.label}
                      </ActionButton>
                    )}
                    {col.status !== "ready" && (
                      <ActionButton
                        variant="danger"
                        onClick={() => setStatus.mutate({ orderId: order.id, status: "cancelled" })}
                        disabled={setStatus.isPending}
                        ariaLabel={`Cancel ticket ${order.id}`}
                      >
                        Cancel
                      </ActionButton>
                    )}
                    {col.status === "ready" && (
                      <span className="text-xs font-semibold text-[var(--dim)]">Waiting for waiter</span>
                    )}
                  </OrderTicket>
                ))}
                {tickets.length === 0 && <EmptyNote>Nothing here.</EmptyNote>}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}

export function WaiterView({ state }: { state: State }) {
  const now = useNow();
  const setStatus = useOrderStatus();
  const ready = state.orders.filter((o) => o.status === "ready");
  const served = state.orders.filter((o) => o.status === "served");
  return (
    <div className="mx-auto max-w-6xl px-4 py-5">
      <h1 className="font-display text-3xl font-bold">Waiter</h1>
      <div className="mt-4 grid gap-6 lg:grid-cols-2">
        <section aria-label="Ready to serve">
          <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-[var(--dim)]">
            Ready to serve · {ready.length}
          </h2>
          <div className="space-y-3">
            {ready.map((order) => (
              <OrderTicket key={order.id} order={order} now={now}>
                <ActionButton
                  onClick={() => setStatus.mutate({ orderId: order.id, status: "served" })}
                  disabled={setStatus.isPending}
                >
                  Mark served
                </ActionButton>
              </OrderTicket>
            ))}
            {ready.length === 0 && <EmptyNote>No dishes waiting. The kitchen will call them out here.</EmptyNote>}
          </div>
        </section>
        <section aria-label="On the floor">
          <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-[var(--dim)]">On the floor</h2>
          <ul className="space-y-2">
            {state.tables.map((t) => {
              const open = state.orders.filter(
                (o) => o.tableId === t.id && ["new", "accepted", "preparing", "ready", "served"].includes(o.status),
              );
              return (
                <li
                  key={t.id}
                  className="flex items-center justify-between rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5"
                >
                  <span className="font-semibold">
                    {t.label} <span className="text-sm font-normal text-[var(--dim)]">· {t.code}</span>
                  </span>
                  <span className="flex items-center gap-2 text-sm text-[var(--dim)]">
                    <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${TABLE_STATUS_META[t.status].className}`}>
                      {TABLE_STATUS_META[t.status].label}
                    </span>
                    {open.length > 0 && open.map((o) => `#${o.id} ${o.status}`).join(" · ")}
                  </span>
                </li>
              );
            })}
            {state.tables.length === 0 && <EmptyNote>No tables yet — add them in Setup.</EmptyNote>}
          </ul>
          {served.length > 0 && (
            <>
              <h2 className="mb-2 mt-6 text-sm font-bold uppercase tracking-wide text-[var(--dim)]">
                Served, awaiting payment
              </h2>
              <ul className="space-y-2">
                {served.map((o) => (
                  <li
                    key={o.id}
                    className="flex items-center justify-between rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-sm"
                  >
                    <span>
                      <span className="font-semibold">
                        {o.tableLabel} · #{o.id}
                      </span>{" "}
                      <span className="text-[var(--dim)]">{o.items.map((i) => `${i.qty}× ${i.name}`).join(", ")}</span>
                    </span>
                    <span className="font-semibold">{money(o.total)}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      </div>
    </div>
  );
}

export function CounterView({ state }: { state: State }) {
  const now = useNow();
  const queryClient = useQueryClient();
  const pay = useMutation({
    mutationFn: async (tableId: number) => api.payTableBill({ tableId }),
    onError: () => {},
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["state"] }),
  });

  const today = useMemo(() => {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const paidToday = state.orders.filter(
      (o) => o.status === "paid" && new Date(o.updatedAt).getTime() >= start.getTime(),
    );
    return { count: paidToday.length, total: paidToday.reduce((s, o) => s + o.total, 0) };
  }, [state.orders]);

  const bills = state.tables
    .map((t) => ({
      table: t,
      due: state.orders.filter((o) => o.tableId === t.id && o.status === "served"),
    }))
    .filter((b) => b.due.length > 0);
  const cooking = state.orders.filter((o) => ["new", "accepted", "preparing", "ready"].includes(o.status));
  const history = state.orders.filter((o) => ["paid", "cancelled"].includes(o.status)).slice(0, 12);

  return (
    <div className="mx-auto max-w-6xl px-4 py-5">
      <h1 className="font-display text-3xl font-bold">Counter</h1>
      <div className="mt-4 grid grid-cols-3 gap-3">
        <div className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-3 text-center">
          <p className="font-display text-2xl font-bold">{money(today.total)}</p>
          <p className="text-xs text-[var(--dim)]">Collected today</p>
        </div>
        <div className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-3 text-center">
          <p className="font-display text-2xl font-bold">{today.count}</p>
          <p className="text-xs text-[var(--dim)]">Bills paid today</p>
        </div>
        <div className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-3 text-center">
          <p className="font-display text-2xl font-bold">{cooking.length}</p>
          <p className="text-xs text-[var(--dim)]">Orders in kitchen</p>
        </div>
      </div>

      <h2 className="mb-2 mt-6 text-sm font-bold uppercase tracking-wide text-[var(--dim)]">Bills to settle</h2>
      <div className="grid gap-3 md:grid-cols-2">
        {bills.map(({ table, due }) => {
          const total = due.reduce((s, o) => s + o.total, 0);
          return (
            <article
              key={table.id}
              className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-3"
            >
              <div className="flex items-center justify-between">
                <p className="font-bold">
                  {table.label} <span className="text-sm font-normal text-[var(--dim)]">· {table.code}</span>
                </p>
                <span className="font-display text-xl font-bold">{money(total)}</span>
              </div>
              <ul className="mt-2 space-y-1 text-sm text-[var(--dim)]">
                {due.map((o) => (
                  <li key={o.id} className="flex justify-between gap-2">
                    <span>
                      #{o.id} — {o.items.map((i) => `${i.qty}× ${i.name}`).join(", ")}
                    </span>
                    <span>{money(o.total)}</span>
                  </li>
                ))}
              </ul>
              <button
                type="button"
                disabled={pay.isPending}
                onClick={() => pay.mutate(table.id)}
                className="mt-3 w-full rounded-full bg-[var(--accent)] py-2.5 font-semibold text-[var(--on-accent)] disabled:opacity-50"
              >
                Mark paid · {money(total)}
              </button>
            </article>
          );
        })}
        {bills.length === 0 && <EmptyNote>No table is waiting to pay. Served orders land here.</EmptyNote>}
      </div>

      {history.length > 0 && (
        <>
          <h2 className="mb-2 mt-6 text-sm font-bold uppercase tracking-wide text-[var(--dim)]">Recent history</h2>
          <ul className="divide-y divide-[var(--border)] rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-3">
            {history.map((o) => (
              <li key={o.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                <span>
                  <span className="font-semibold">
                    {o.tableLabel} · #{o.id}
                  </span>{" "}
                  <span className="text-[var(--dim)]">{o.items.map((i) => `${i.qty}× ${i.name}`).join(", ")}</span>
                </span>
                <span className={o.status === "cancelled" ? "text-[var(--dim)] line-through" : "font-semibold"}>
                  {money(o.total)} · {o.status}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-[var(--dim)]">Board updated {new Date(now).toLocaleTimeString("en-PK")}.</p>
        </>
      )}
    </div>
  );
}
