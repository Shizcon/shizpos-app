import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
AlertTriangle,
Banknote,
ChefHat,
Clock,
CreditCard,
Download,
History,
Landmark,
LayoutGrid,
Minus,
Pause,
Play,
Plus,
Printer,
Receipt,
Search,
ShoppingBag,
Trash2,
TrendingUp,
Users,
Wallet,
X,
} from "lucide-react";
import {
Bar,
BarChart,
CartesianGrid,
Cell,
Line,
LineChart,
Pie,
PieChart,
ResponsiveContainer,
Tooltip,
XAxis,
YAxis,
} from "recharts";
import { toDataURL } from "qrcode";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { api } from "./api";
import { QrCard } from "./AdminView";
import { EmptyNote, StatusPill } from "./components";
import {
buildPdf,
downloadBlob,
downloadText,
money,
newIdempotencyKey,
ORDER_TYPES,
orderTypeLabel,
PAYMENT_METHODS,
qrPayload,
qrPayloadIsUrl,
TABLE_AREAS,
TABLE_STATUS_META,
TABLE_STATUSES,
toCsv,
useOrderStatus,
type Order,
type OrderTypeKey,
type State,
} from "./lib";

export const NAVY = "#0a2540";
export const GREEN = "#0e9f4e";

const FIELDS = actionFields<typeof Actions>();

export function StatCard({
  label,
  value,
  sub,
  icon: Icon,
  tone = "green",
}: {
  label: string;
  value: string;
  sub?: string;
  icon: typeof Wallet;
  tone?: "green" | "amber" | "red" | "navy";
}) {
  const tones: Record<string, string> = {
    green: "bg-[#e7f6ec] text-[#0e9f4e]",
    amber: "bg-amber-100 text-amber-700",
    red: "bg-red-100 text-red-700",
    navy: "bg-[#e8eef5] text-[#0a2540]",
  };
  return (
    <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm">
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-medium text-[var(--dim)]">{label}</p>
        <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${tones[tone]}`}>
          <Icon size={18} aria-hidden />
        </span>
      </div>
      <p className="mt-1 text-2xl font-extrabold tracking-tight">{value}</p>
      {sub && <p className="mt-0.5 text-xs text-[var(--dim)]">{sub}</p>}
    </div>
  );
}

export function Card({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="font-bold">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/* ---------------- Overview + analytics ---------------- */

type RangeKey = "today" | "yesterday" | "7d" | "30d" | "custom";

function rangeBounds(range: RangeKey, from: string, to: string): { start: number; end: number } {
  const now = new Date();
  const dayStart = (d: Date) => {
    const c = new Date(d);
    c.setHours(0, 0, 0, 0);
    return c.getTime();
  };
  if (range === "today") return { start: dayStart(now), end: now.getTime() + 1 };
  if (range === "yesterday") {
    const y = new Date(now);
    y.setDate(y.getDate() - 1);
    return { start: dayStart(y), end: dayStart(now) };
  }
  if (range === "7d") return { start: dayStart(now) - 6 * 86400000, end: now.getTime() + 1 };
  if (range === "30d") return { start: dayStart(now) - 29 * 86400000, end: now.getTime() + 1 };
  const start = from ? new Date(`${from}T00:00:00`).getTime() : 0;
  const end = to ? new Date(`${to}T23:59:59`).getTime() : now.getTime();
  return { start, end };
}

export function OverviewView({ state }: { state: State }) {
  const [range, setRange] = useState<RangeKey>("7d");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const { orders, tables, inventoryItems, customers } = state;

  const todayStart = useMemo(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }, []);
  const paidToday = orders.filter((o) => o.status === "paid" && new Date(o.createdAt).getTime() >= todayStart);
  const revenueToday = paidToday.reduce((s, o) => s + o.total, 0);
  const activeTables = tables.filter((t) => t.openOrders > 0).length;
  const pending = orders.filter((o) => o.status === "new" || o.status === "accepted").length;
  const kitchen = orders.filter((o) => ["new", "accepted", "preparing", "ready"].includes(o.status)).length;
  const paidAll = orders.filter((o) => o.status === "paid");
  const aov = paidAll.length ? Math.round(paidAll.reduce((s, o) => s + o.total, 0) / paidAll.length) : 0;
  const lowStock = inventoryItems.filter((i) => i.lowStock);

  const { start, end } = rangeBounds(range, from, to);
  const inRange = orders.filter((o) => {
    const t = new Date(o.createdAt).getTime();
    return t >= start && t <= end && o.status !== "cancelled";
  });
  const paidInRange = inRange.filter((o) => o.status === "paid");

  const daily = useMemo(() => {
    const days: { label: string; sales: number; orders: number }[] = [];
    const span = Math.max(1, Math.min(31, Math.ceil((end - start) / 86400000)));
    for (let i = 0; i < span; i++) {
      const d0 = start + i * 86400000;
      const d1 = d0 + 86400000;
      const dayOrders = inRange.filter((o) => {
        const t = new Date(o.createdAt).getTime();
        return t >= d0 && t < d1;
      });
      days.push({
        label: new Date(d0).toLocaleDateString("en-PK", { day: "numeric", month: "short" }),
        sales: dayOrders.filter((o) => o.status === "paid").reduce((s, o) => s + o.total, 0),
        orders: dayOrders.length,
      });
    }
    return days;
  }, [inRange, start, end]);

  const weekly = useMemo(() => {
    const out: { label: string; sales: number }[] = [];
    for (let w = 3; w >= 0; w--) {
      const wEnd = Date.now() - w * 7 * 86400000;
      const wStart = wEnd - 7 * 86400000;
      const sales = orders
        .filter((o) => o.status === "paid" && new Date(o.createdAt).getTime() >= wStart && new Date(o.createdAt).getTime() < wEnd)
        .reduce((s, o) => s + o.total, 0);
      out.push({ label: w === 0 ? "This week" : `${w}w ago`, sales });
    }
    return out;
  }, [orders]);

  const monthly = useMemo(() => {
    const out: { label: string; sales: number }[] = [];
    const now = new Date();
    for (let m = 5; m >= 0; m--) {
      const d = new Date(now.getFullYear(), now.getMonth() - m, 1);
      const next = new Date(now.getFullYear(), now.getMonth() - m + 1, 1);
      const sales = orders
        .filter((o) => o.status === "paid" && new Date(o.createdAt).getTime() >= d.getTime() && new Date(o.createdAt).getTime() < next.getTime())
        .reduce((s, o) => s + o.total, 0);
      out.push({ label: d.toLocaleDateString("en-PK", { month: "short" }), sales });
    }
    return out;
  }, [orders]);

  const payments = useMemo(() => {
    const map = new Map<string, number>();
    for (const o of paidInRange) {
      const key = o.paymentMethod || "Unrecorded";
      map.set(key, (map.get(key) ?? 0) + o.total);
    }
    return [...map.entries()].map(([name, value]) => ({ name, value }));
  }, [paidInRange]);

  const bestSellers = useMemo(() => {
    const map = new Map<string, number>();
    for (const o of inRange) for (const i of o.items) map.set(i.name, (map.get(i.name) ?? 0) + i.qty);
    return [...map.entries()].map(([name, qty]) => ({ name, qty })).sort((a, b) => b.qty - a.qty).slice(0, 6);
  }, [inRange]);

  const categoryPerf = useMemo(() => {
    const catName = new Map(state.categories.map((c) => [c.id, c.name]));
    const dishCat = new Map(state.menuItems.map((d) => [d.name, d.categoryId ? (catName.get(d.categoryId) ?? "More") : "More"]));
    const map = new Map<string, number>();
    for (const o of inRange) {
      for (const i of o.items) {
        const cat = dishCat.get(i.name) ?? "More";
        map.set(cat, (map.get(cat) ?? 0) + i.unitPrice * i.qty);
      }
    }
    return [...map.entries()].map(([name, sales]) => ({ name, sales })).sort((a, b) => b.sales - a.sales);
  }, [inRange, state.categories, state.menuItems]);

  const PIE_COLORS = ["#0e9f4e", "#0a2540", "#d97706", "#6366f1", "#b91c1c"];
  const rangeButtons: { key: RangeKey; label: string }[] = [
    { key: "today", label: "Today" },
    { key: "yesterday", label: "Yesterday" },
    { key: "7d", label: "Last 7 Days" },
    { key: "30d", label: "Last 30 Days" },
    { key: "custom", label: "Custom Range" },
  ];

  return (
    <div className="mx-auto max-w-6xl px-4 py-5">
      <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">
        Welcome back, Restaurant Owner!
      </h1>
      <p className="mt-1 text-[var(--dim)]">
        {state.profile.name || "Your restaurant"}
        {state.branches.length > 0 && <> · {state.branches.filter((b) => b.active).length} active branch{state.branches.filter((b) => b.active).length === 1 ? "" : "es"}</>}
        {" "}· Live figures from your orders, tables, stock and customers.
      </p>

      <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Today's Revenue" value={money(revenueToday)} sub={`${paidToday.length} paid bills today`} icon={Wallet} />
        <StatCard label="Total Orders" value={String(orders.length)} sub="All orders on record" icon={ShoppingBag} tone="navy" />
        <StatCard label="Active Tables" value={`${activeTables}/${tables.length}`} sub="Tables with open orders" icon={LayoutGrid} />
        <StatCard label="Pending Orders" value={String(pending)} sub="New or accepted, waiting" icon={Clock} tone="amber" />
        <StatCard label="Kitchen Orders" value={String(kitchen)} sub="On the kitchen rail now" icon={ChefHat} tone="navy" />
        <StatCard label="Average Order Value" value={money(aov)} sub={`Across ${paidAll.length} paid orders`} icon={TrendingUp} />
        <StatCard label="Low Stock Alerts" value={String(lowStock.length)} sub={lowStock.length ? lowStock.map((i) => i.name).slice(0, 2).join(", ") : "Stock levels healthy"} icon={AlertTriangle} tone={lowStock.length ? "red" : "green"} />
        <StatCard label="Total Customers" value={String(customers.length)} sub="Customer records saved" icon={Users} />
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-2">
        <span className="text-sm font-semibold text-[var(--dim)]">Sales analytics</span>
        {rangeButtons.map((b) => (
          <button
            key={b.key}
            type="button"
            onClick={() => setRange(b.key)}
            aria-pressed={range === b.key}
            className={`rounded-full px-3 py-1.5 text-sm font-semibold ${range === b.key ? "bg-[var(--accent)] text-[var(--on-accent)]" : "bg-[var(--surface-alt)]"}`}
          >
            {b.label}
          </button>
        ))}
        {range === "custom" && (
          <span className="flex items-center gap-2">
            <input type="date" aria-label="From date" value={from} onChange={(e) => setFrom(e.target.value)} className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 text-sm" />
            <input type="date" aria-label="To date" value={to} onChange={(e) => setTo(e.target.value)} className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 text-sm" />
          </span>
        )}
      </div>

      {orders.length === 0 ? (
        <div className="mt-4">
          <EmptyNote>No orders yet — charts fill in from real orders as customers and the POS place them.</EmptyNote>
        </div>
      ) : (
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <Card title="Daily Sales">
            <div className="h-56" role="img" aria-label="Bar chart of daily sales in the selected range">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={daily}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#d9e0d7" />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(v) => money(Number(v))} />
                  <Bar dataKey="sales" fill={GREEN} radius={[4, 4, 0, 0]} name="Sales" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
          <Card title="Order Trends">
            <div className="h-56" role="img" aria-label="Line chart of order counts in the selected range">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={daily}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#d9e0d7" />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                  <Tooltip />
                  <Line type="monotone" dataKey="orders" stroke={NAVY} strokeWidth={2} name="Orders" />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </Card>
          <Card title="Weekly Sales">
            <div className="h-48" role="img" aria-label="Bar chart of sales for the last four weeks">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={weekly}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#d9e0d7" />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(v) => money(Number(v))} />
                  <Bar dataKey="sales" fill={NAVY} radius={[4, 4, 0, 0]} name="Sales" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
          <Card title="Monthly Revenue (last 6 months)">
            <div className="h-48" role="img" aria-label="Bar chart of monthly revenue for the last six months">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthly}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#d9e0d7" />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(v) => money(Number(v))} />
                  <Bar dataKey="sales" fill={GREEN} radius={[4, 4, 0, 0]} name="Revenue" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
          <Card title="Payment Method Breakdown">
            {payments.length === 0 ? (
              <EmptyNote>No paid orders in this range yet.</EmptyNote>
            ) : (
              <div className="flex flex-wrap items-center gap-4">
                <div className="h-48 w-48" role="img" aria-label="Pie chart of revenue by payment method">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={payments} dataKey="value" nameKey="name" innerRadius={45} outerRadius={75}>
                        {payments.map((p, i) => (
                          <Cell key={p.name} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(v) => money(Number(v))} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <ul className="space-y-1 text-sm">
                  {payments.map((p, i) => (
                    <li key={p.name} className="flex items-center gap-2">
                      <span className="h-3 w-3 rounded-sm" style={{ backgroundColor: PIE_COLORS[i % PIE_COLORS.length] }} aria-hidden />
                      {p.name} · <span className="font-semibold">{money(p.value)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Card>
          <Card title="Best-Selling Items">
            {bestSellers.length === 0 ? (
              <EmptyNote>No items sold in this range yet.</EmptyNote>
            ) : (
              <ul className="space-y-2">
                {bestSellers.map((b) => (
                  <li key={b.name}>
                    <div className="flex justify-between text-sm">
                      <span className="font-medium">{b.name}</span>
                      <span className="font-semibold">{b.qty} sold</span>
                    </div>
                    <div className="mt-1 h-2 rounded-full bg-[var(--surface-alt)]">
                      <div className="h-2 rounded-full" style={{ width: `${Math.round((b.qty / (bestSellers[0]?.qty || 1)) * 100)}%`, backgroundColor: GREEN }} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="Category Performance">
            {categoryPerf.length === 0 ? (
              <EmptyNote>No category sales in this range yet.</EmptyNote>
            ) : (
              <div className="h-48" role="img" aria-label="Bar chart of sales by menu category">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={categoryPerf} layout="vertical">
                    <CartesianGrid strokeDasharray="3 3" stroke="#d9e0d7" />
                    <XAxis type="number" tick={{ fontSize: 11 }} />
                    <YAxis type="category" dataKey="name" tick={{ fontSize: 11 }} width={90} />
                    <Tooltip formatter={(v) => money(Number(v))} />
                    <Bar dataKey="sales" fill={GREEN} radius={[0, 4, 4, 0]} name="Sales" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>
          <Card title="Recent orders">
            <ul className="divide-y divide-[var(--border)]">
              {orders.slice(0, 5).map((o) => (
                <li key={o.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                  <span>
                    <span className="font-semibold">#{o.id} · {o.tableLabel}</span>{" "}
                    <span className="text-[var(--dim)]">{o.items.map((i) => `${i.qty}× ${i.name}`).join(", ")}</span>
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="font-semibold">{money(o.total)}</span>
                    <StatusPill status={o.status} />
                  </span>
                </li>
              ))}
              {orders.length === 0 && <li className="py-2 text-sm text-[var(--dim)]">No orders yet.</li>}
            </ul>
          </Card>
        </div>
      )}
    </div>
  );
}

/* ---------------- Live order monitor ---------------- */

const NEXT_ACTION: Partial<Record<Order["status"], { label: string; to: Order["status"] }>> = {
  held: { label: "Resume (to kitchen)", to: "new" },
  new: { label: "Accept", to: "accepted" },
  accepted: { label: "Start preparing", to: "preparing" },
  preparing: { label: "Mark ready", to: "ready" },
  ready: { label: "Mark served", to: "served" },
  served: { label: "Complete (paid)", to: "paid" },
};

export function OrdersView({ state }: { state: State }) {
  const setStatus = useOrderStatus();
  const queryClient = useQueryClient();
  const setPayment = useMutation({
    mutationFn: async (args: { orderId: number; paymentMethod: string; paymentStatus: "paid" | "unpaid" }) =>
      api.setOrderPayment(args),
    onError: () => {},
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["state"] }),
  });
  const groups: { status: Order["status"]; title: string }[] = [
    { status: "held", title: "On hold" },
    { status: "new", title: "New" },
    { status: "accepted", title: "Accepted" },
    { status: "preparing", title: "Preparing" },
    { status: "ready", title: "Ready" },
    { status: "served", title: "Served" },
    { status: "paid", title: "Completed" },
    { status: "cancelled", title: "Cancelled" },
  ];
  return (
    <div className="mx-auto max-w-6xl px-4 py-5">
      <h1 className="text-2xl font-extrabold tracking-tight">Live Order Monitor</h1>
      <p className="mt-1 text-sm text-[var(--dim)]">Updates on its own every few seconds. Move each order along, or record its payment.</p>
      <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {groups.map((g) => {
          const list = state.orders.filter((o) => o.status === g.status);
          return (
            <section key={g.status} aria-label={`${g.title} orders`} className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3 shadow-sm">
              <h2 className="mb-2 flex items-center justify-between text-sm font-bold uppercase tracking-wide text-[var(--dim)]">
                {g.title}
                <span className="rounded-full bg-[var(--surface-alt)] px-2 py-0.5 text-xs">{list.length}</span>
              </h2>
              <div className="space-y-2">
                {list.slice(0, 8).map((o) => {
                  const next = NEXT_ACTION[o.status];
                  return (
                    <article key={o.id} className="rounded-xl border border-[var(--border)] p-3">
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-bold">#{o.id} · {o.tableLabel} <span className="text-xs font-normal text-[var(--dim)]">{o.tableCode}</span></p>
                        <span className="font-bold">{money(o.total)}</span>
                      </div>
                      <p className="mt-0.5 text-xs text-[var(--dim)]">
                        {o.customerName ? `${o.customerName} · ` : ""}
                        {new Date(o.createdAt).toLocaleString("en-PK", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}
                        {" "}· {o.source === "pos" ? "POS" : "QR"} · {orderTypeLabel(o.orderType)}{o.cashierName ? ` · ${o.cashierName}` : ""} · Payment: {o.paymentStatus === "paid" ? `Paid${o.paymentMethod ? ` (${o.paymentMethod})` : ""}` : o.paymentStatus === "partial" ? `Part-paid ${money(o.amountPaid)} of ${money(o.total)}` : "Unpaid"}
                      </p>
                      <p className="mt-1 text-sm text-[var(--dim)]">{o.items.map((i) => `${i.qty}× ${i.name}`).join(", ")}</p>
                      {(o.discount > 0 || o.taxAmount > 0) && (
                        <p className="text-xs text-[var(--dim)]">
                          Subtotal {money(o.subtotal)}{o.discount > 0 ? ` · Discount −${money(o.discount)}` : ""}{o.taxAmount > 0 ? ` · Tax +${money(o.taxAmount)}` : ""}
                        </p>
                      )}
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        {next && (
                          <button
                            type="button"
                            disabled={setStatus.isPending}
                            onClick={() => setStatus.mutate({ orderId: o.id, status: next.to })}
                            className="rounded-full bg-[var(--accent)] px-3 py-1.5 text-sm font-semibold text-[var(--on-accent)] disabled:opacity-50"
                          >
                            {next.label}
                          </button>
                        )}
                        {o.status !== "paid" && o.status !== "cancelled" && (
                          <button
                            type="button"
                            disabled={setStatus.isPending}
                            onClick={() => setStatus.mutate({ orderId: o.id, status: "cancelled" })}
                            className="rounded-full border border-[var(--chili)] px-3 py-1.5 text-sm font-semibold text-[var(--chili)] disabled:opacity-50"
                          >
                            Cancel
                          </button>
                        )}
                        {o.paymentStatus !== "paid" && o.status !== "cancelled" && (
                          <label className="flex items-center gap-1 text-xs font-semibold text-[var(--dim)]">
                            Pay by
                            <select
                              aria-label={`Payment method for order ${o.id}`}
                              defaultValue="Cash"
                              onChange={(e) => setPayment.mutate({ orderId: o.id, paymentMethod: e.target.value, paymentStatus: "paid" })}
                              className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 py-1.5 text-sm text-[var(--text)]"
                            >
                              <option value="" disabled>Choose…</option>
                              {PAYMENT_METHODS.map((m) => (
                                <option key={m} value={m}>{m}</option>
                              ))}
                            </select>
                          </label>
                        )}
                      </div>
                    </article>
                  );
                })}
                {list.length === 0 && <p className="py-3 text-center text-sm text-[var(--dim)]">No orders here.</p>}
                {list.length > 8 && <p className="text-center text-xs text-[var(--dim)]">+ {list.length - 8} more in Reports</p>}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}

/* ---------------- QR tables ---------------- */

export function QrTablesView({ state }: { state: State }) {
  const queryClient = useQueryClient();
  const [area, setArea] = useState<string>("All");
  const [previewId, setPreviewId] = useState<number | null>(null);
  const areas = ["All", ...TABLE_AREAS];
  const visible = state.tables.filter((t) => area === "All" || t.area === area);
  const previewTable = state.tables.find((t) => t.id === previewId) ?? null;
  const menuLinked = qrPayloadIsUrl(state.profile);
  const setTableStatus = useMutation({
    mutationFn: async (args: { id: number; status: State["tables"][number]["status"] }) => api.setTableStatus(args),
    onError: () => {},
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["state"] }),
  });
  return (
    <div className="mx-auto max-w-6xl px-4 py-5">
      <h1 className="text-2xl font-extrabold tracking-tight">QR Tables</h1>
      <p className="mt-1 text-sm text-[var(--dim)]">Floor map by area. Each table carries its live status — it follows its orders from Ordered to Preparing to Billing, and staff can override it (for example Reserved) from a table's QR preview.</p>
      {!menuLinked && (
        <p role="alert" className="mt-3 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-medium text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          No public menu link is set, so these QR codes contain only the table code as text — a phone camera
          will show the code but cannot open the menu. Add your menu link in Settings → Restaurant profile
          and reprint the QR cards so scanning opens the menu directly.
        </p>
      )}
      <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Filter by area">
        {areas.map((a) => (
          <button
            key={a}
            type="button"
            onClick={() => setArea(a)}
            aria-pressed={area === a}
            className={`rounded-full px-3 py-1.5 text-sm font-semibold ${area === a ? "bg-[var(--accent)] text-[var(--on-accent)]" : "bg-[var(--surface-alt)]"}`}
          >
            {a}
          </button>
        ))}
      </div>
      {state.tables.length === 0 ? (
        <div className="mt-4"><EmptyNote>No tables yet — add them in Table Management and their QR cards appear here.</EmptyNote></div>
      ) : (
        TABLE_AREAS.filter((a) => area === "All" || area === a).map((a) => {
          const zoneTables = visible.filter((t) => t.area === a);
          if (zoneTables.length === 0) return null;
          return (
            <section key={a} aria-label={a} className="mt-6">
              <h2 className="font-display text-xl font-semibold">{a}</h2>
              <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {zoneTables.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setPreviewId(t.id)}
                    className={`rounded-2xl border-2 p-4 text-left shadow-sm transition ${t.openOrders > 0 ? "border-amber-400 bg-amber-50 dark:bg-amber-950/30" : "border-[var(--accent)] bg-[#e7f6ec] dark:bg-emerald-950/30"}`}
                  >
                    <span className="flex items-center justify-between">
                      <span className="text-lg font-extrabold">{t.label}</span>
                      <span className={`h-3 w-3 rounded-full ${t.openOrders > 0 ? "bg-amber-500" : "bg-[#0e9f4e]"}`} aria-hidden />
                    </span>
                    <span className="mt-0.5 block text-sm text-[var(--dim)]">{t.code} · {t.seats} seats</span>
                    <span className="mt-2 flex flex-wrap items-center gap-1.5">
                      <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${TABLE_STATUS_META[t.status].className}`}>
                        {TABLE_STATUS_META[t.status].label}
                      </span>
                      {t.openOrders > 0 && (
                        <span className="text-xs font-semibold text-[var(--dim)]">{t.openOrders} open order{t.openOrders > 1 ? "s" : ""}</span>
                      )}
                      {!t.qrActive && <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-bold text-red-700">QR OFF</span>}
                    </span>
                    <span className="mt-1 block text-xs font-semibold text-[var(--accent)]">View QR →</span>
                  </button>
                ))}
              </div>
            </section>
          );
        })
      )}
      <h2 className="mt-8 font-display text-xl font-semibold">All QR cards</h2>
      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {state.tables.map((t) => (
          <QrCard key={t.id} state={state} tableId={t.id} />
        ))}
      </div>
      {previewTable && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-label={`QR preview for ${previewTable.label}`}>
          <div className="w-full max-w-xs rounded-3xl bg-[var(--surface)] p-4 pb-safe">
            <div className="flex items-center justify-between">
              <h2 className="font-bold">{previewTable.label} · {previewTable.code}</h2>
              <button type="button" aria-label="Close QR preview" onClick={() => setPreviewId(null)} className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--surface-alt)]">
                <X size={18} aria-hidden />
              </button>
            </div>
            <div className="mt-3">
              <QrCard state={state} tableId={previewTable.id} />
            </div>
            <p className="mt-2 break-all text-center text-xs text-[var(--dim)]">{qrPayload(state.profile, previewTable)}</p>
            {!menuLinked && (
              <p className="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-center text-xs font-medium text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                This QR is not a link yet — set the public menu link in Settings so phones open the menu on scan.
              </p>
            )}
            <label className="mt-3 block text-sm font-semibold">
              Table status (staff override)
              <select
                value={previewTable.status}
                disabled={setTableStatus.isPending}
                onChange={(e) =>
                  setTableStatus.mutate({
                    id: previewTable.id,
                    status: e.target.value as State["tables"][number]["status"],
                  })
                }
                aria-label={`Status for ${previewTable.label}`}
                className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 py-2"
              >
                {TABLE_STATUSES.map((s) => (
                  <option key={s} value={s}>{TABLE_STATUS_META[s].label}</option>
                ))}
              </select>
            </label>
            <p className="mt-1 text-xs text-[var(--dim)]">Order and payment events keep the status in step automatically. Reserved stays until you change it or a new order arrives.</p>
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------------- POS billing (Phase 3) ---------------- */

interface CartLine {
  dishId: number;
  qty: number;
  note: string;
  discount: number;
}

interface ReceiptData {
  orderId: number;
  when: string;
  tableLabel: string;
  orderType: string;
  customerName: string;
  cashierName: string;
  items: { name: string; qty: number; price: number; note: string }[];
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  amountPaid: number;
  method: string;
  paymentStatus: string;
  change: number;
}

function receiptFromOrder(state: State, order: Order): ReceiptData {
  const own = state.payments.filter((p) => p.orderId === order.id && p.kind === "payment");
  const last = own[own.length - 1];
  return {
    orderId: order.id,
    when: order.createdAt,
    tableLabel: order.orderType === "dine-in" || order.orderType === "qr" ? order.tableLabel : orderTypeLabel(order.orderType),
    orderType: order.orderType,
    customerName: order.customerName,
    cashierName: order.cashierName,
    items: order.items.map((i) => ({ name: i.name, qty: i.qty, price: i.unitPrice, note: i.note })),
    subtotal: order.subtotal,
    discount: order.discount,
    tax: order.taxAmount,
    total: order.total,
    amountPaid: order.amountPaid,
    method: last?.method ?? order.paymentMethod,
    paymentStatus: order.paymentStatus,
    change: 0,
  };
}

function ReceiptModal({ state, receipt, onClose }: { state: State; receipt: ReceiptData; onClose: () => void }) {
  const remaining = Math.max(0, receipt.total - receipt.amountPaid);
  const downloadPdf = () => {
    const lines: Parameters<typeof buildPdf>[0] = [
      { text: "ShizPOS", size: 14, bold: true, align: "center" },
      { text: state.profile.name || "Restaurant", size: 11, bold: true, align: "center" },
    ];
    if (state.profile.address) lines.push({ text: state.profile.address, size: 8, align: "center" });
    if (state.profile.phone) lines.push({ text: state.profile.phone, size: 8, align: "center" });
    lines.push(
      { text: `Receipt #${receipt.orderId}`, gap: 6 },
      { text: `Date: ${new Date(receipt.when).toLocaleString("en-PK")}` },
      { text: `Type: ${orderTypeLabel(receipt.orderType)}` },
      { text: `Table: ${receipt.tableLabel}` },
    );
    if (receipt.customerName) lines.push({ text: `Customer: ${receipt.customerName}` });
    if (receipt.cashierName) lines.push({ text: `Cashier: ${receipt.cashierName}` });
    lines.push({ text: "--------------------------------", align: "center" });
    for (const i of receipt.items) {
      lines.push({ text: `${i.qty} x ${i.name} — ${money(i.price * i.qty)}` });
      if (i.note) lines.push({ text: `   (${i.note})`, size: 8 });
    }
    lines.push(
      { text: "--------------------------------", align: "center" },
      { text: `Subtotal: ${money(receipt.subtotal)}` },
    );
    if (receipt.discount > 0) lines.push({ text: `Discount: -${money(receipt.discount)}` });
    if (receipt.tax > 0) lines.push({ text: `Tax: ${money(receipt.tax)}` });
    lines.push(
      { text: `Total: ${money(receipt.total)}`, bold: true },
      { text: `Paid${receipt.method ? ` (${receipt.method})` : ""}: ${money(receipt.amountPaid)}` },
    );
    if (receipt.change > 0) lines.push({ text: `Change: ${money(receipt.change)}` });
    if (remaining > 0) lines.push({ text: `Balance due: ${money(remaining)}`, bold: true });
    lines.push({ text: `Payment status: ${receipt.paymentStatus}` });
    if (state.profile.receiptFooter) lines.push({ text: state.profile.receiptFooter, align: "center", gap: 6 });
    downloadBlob(`shizpos-receipt-${receipt.orderId}.pdf`, buildPdf(lines));
  };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-label="Receipt">
      <div className="max-h-[90vh] w-full max-w-xs overflow-y-auto rounded-3xl bg-white p-5 text-[#1c2420] pb-safe">
        <p className="text-center text-lg font-extrabold">Shiz<span className="text-[#0e9f4e]">POS</span></p>
        <p className="text-center font-semibold">{state.profile.name || "Restaurant"}</p>
        {state.profile.address && <p className="text-center text-xs text-slate-500">{state.profile.address}</p>}
        {state.profile.phone && <p className="text-center text-xs text-slate-500">{state.profile.phone}</p>}
        <dl className="mt-2 space-y-0.5 border-t border-dashed border-slate-300 pt-2 text-xs text-slate-600">
          <div className="flex justify-between"><dt>Receipt</dt><dd className="font-semibold text-[#1c2420]">#{receipt.orderId}</dd></div>
          <div className="flex justify-between"><dt>Date &amp; time</dt><dd>{new Date(receipt.when).toLocaleString("en-PK", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</dd></div>
          <div className="flex justify-between"><dt>Type</dt><dd>{orderTypeLabel(receipt.orderType)}</dd></div>
          <div className="flex justify-between"><dt>Table</dt><dd>{receipt.tableLabel}</dd></div>
          {receipt.customerName && <div className="flex justify-between"><dt>Customer</dt><dd>{receipt.customerName}</dd></div>}
          {receipt.cashierName && <div className="flex justify-between"><dt>Cashier</dt><dd>{receipt.cashierName}</dd></div>}
        </dl>
        <ul className="mt-2 space-y-1 border-t border-dashed border-slate-300 pt-2 text-sm">
          {receipt.items.map((i, idx) => (
            <li key={idx}>
              <span className="flex justify-between"><span>{i.qty}× {i.name}</span><span>{money(i.price * i.qty)}</span></span>
              {i.note && <span className="block pl-4 text-xs text-slate-500">{i.note}</span>}
            </li>
          ))}
        </ul>
        <dl className="mt-2 space-y-1 border-t border-dashed border-slate-300 pt-2 text-sm">
          <div className="flex justify-between"><dt>Subtotal</dt><dd>{money(receipt.subtotal)}</dd></div>
          {receipt.discount > 0 && <div className="flex justify-between"><dt>Discount</dt><dd>−{money(receipt.discount)}</dd></div>}
          {receipt.tax > 0 && <div className="flex justify-between"><dt>Tax</dt><dd>{money(receipt.tax)}</dd></div>}
          <div className="flex justify-between font-extrabold"><dt>Total</dt><dd>{money(receipt.total)}</dd></div>
          <div className="flex justify-between"><dt>Paid{receipt.method ? ` (${receipt.method})` : ""}</dt><dd>{money(receipt.amountPaid)}</dd></div>
          {receipt.change > 0 && <div className="flex justify-between"><dt>Change</dt><dd>{money(receipt.change)}</dd></div>}
          {remaining > 0 && <div className="flex justify-between font-semibold text-red-700"><dt>Balance due</dt><dd>{money(remaining)}</dd></div>}
          <div className="flex justify-between"><dt>Payment status</dt><dd className="font-semibold capitalize">{receipt.paymentStatus}</dd></div>
        </dl>
        {state.profile.receiptFooter && <p className="mt-3 text-center text-xs text-slate-500">{state.profile.receiptFooter}</p>}
        <div className="mt-4 flex gap-2">
          <button type="button" onClick={downloadPdf} className="flex flex-1 items-center justify-center gap-1.5 rounded-full bg-[#0e9f4e] py-2.5 font-semibold text-white">
            <Download size={16} aria-hidden /> PDF
          </button>
          <button type="button" onClick={() => window.print()} className="flex flex-1 items-center justify-center gap-1.5 rounded-full bg-slate-100 py-2.5 font-semibold">
            <Printer size={16} aria-hidden /> Print
          </button>
          <button type="button" onClick={onClose} className="rounded-full bg-slate-100 px-4 py-2.5 font-semibold">Done</button>
        </div>
      </div>
    </div>
  );
}

export function PosView({
  state,
  cashierName,
  canDiscount,
  canRefund,
}: {
  state: State;
  cashierName: string;
  canDiscount: boolean;
  canRefund: boolean;
}) {
  const queryClient = useQueryClient();
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["state"] });
  const [tab, setTab] = useState<"new" | "open">("new");
  const [cat, setCat] = useState<number | "all">("all");
  const [search, setSearch] = useState("");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [orderType, setOrderType] = useState<OrderTypeKey>("dine-in");
  const [tableId, setTableId] = useState<number | null>(state.tables[0]?.id ?? null);
  const [customerName, setCustomerName] = useState("");
  const [orderNote, setOrderNote] = useState("");
  const [promoCode, setPromoCode] = useState("");
  const [extraDiscount, setExtraDiscount] = useState("");
  const [method, setMethod] = useState<string>("Cash");
  const [tendered, setTendered] = useState("");
  const [payAmount, setPayAmount] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [refundAmount, setRefundAmount] = useState("");
  const [openingCash, setOpeningCash] = useState("");
  const [countedCash, setCountedCash] = useState("");
  const [shiftResult, setShiftResult] = useState("");

  const catName = (id: number | null) => state.categories.find((c) => c.id === id)?.name ?? "More";
  const dishById = (id: number) => state.menuItems.find((d) => d.id === id);
  const dishes = state.menuItems.filter(
    (d) => (cat === "all" || d.categoryId === cat) && d.name.toLowerCase().includes(search.toLowerCase()),
  );

  const lines = cart
    .map((l) => ({ ...l, dish: dishById(l.dishId) }))
    .filter((l): l is CartLine & { dish: NonNullable<ReturnType<typeof dishById>> } => !!l.dish);
  const subtotal = lines.reduce((s, l) => s + l.dish.price * l.qty, 0);
  const lineDiscounts = lines.reduce((s, l) => s + Math.min(l.discount, l.dish.price * l.qty), 0);
  const promo = state.promotions.find((p) => p.active && p.code && p.code.toUpperCase() === promoCode.trim().toUpperCase());
  const promoDiscount = promo && subtotal >= promo.minOrder
    ? promo.type === "percent" ? Math.round((subtotal * promo.value) / 100) : promo.value
    : 0;
  const manualDiscount = canDiscount ? Math.max(0, parseInt(extraDiscount, 10) || 0) : 0;
  const discount = Math.min(subtotal, lineDiscounts + promoDiscount + manualDiscount);
  const tax = Math.round(((subtotal - discount) * state.profile.taxRate) / 100);
  const total = subtotal - discount + tax;

  const methods = PAYMENT_METHODS.filter(
    (m) =>
      (m === "Cash" && state.profile.acceptCash) ||
      (m === "Card" && state.profile.acceptCard) ||
      (m === "Bank Transfer" && state.profile.acceptBankTransfer) ||
      (m === "Wallet" && state.profile.acceptWallet),
  );
  const activeMethod = methods.includes(method as (typeof PAYMENT_METHODS)[number]) ? method : (methods[0] ?? "Cash");
  const isExternal = activeMethod !== "Cash";
  const tenderedNum = Math.max(0, parseInt(tendered, 10) || 0);
  const partialAmount = state.profile.allowPartialPayments ? Math.max(0, parseInt(payAmount, 10) || 0) : 0;
  const chargeAmount = partialAmount > 0 && partialAmount < total ? partialAmount : total;
  const change = activeMethod === "Cash" && tenderedNum > chargeAmount ? tenderedNum - chargeAmount : 0;

  const myShift = state.shifts.find((s) => s.status === "open" && s.cashierName === cashierName) ?? null;
  const shiftCash = useMemo(() => {
    if (!myShift) return { in: 0, out: 0 };
    const since = new Date(myShift.openedAt).getTime();
    const mine = state.payments.filter(
      (p) => p.method === "Cash" && p.cashierName === cashierName && new Date(p.createdAt).getTime() >= since,
    );
    return {
      in: mine.filter((p) => p.kind === "payment").reduce((s, p) => s + p.amount, 0),
      out: mine.filter((p) => p.kind === "refund").reduce((s, p) => s + p.amount, 0),
    };
  }, [myShift, state.payments, cashierName]);
  const expectedCash = myShift ? myShift.openingCash + shiftCash.in - shiftCash.out : 0;

  const openOrders = state.orders.filter(
    (o) => o.status !== "paid" && o.status !== "cancelled" && o.paymentStatus !== "paid",
  );
  const qrOpen = openOrders.filter((o) => o.source === "qr");
  const heldOrders = state.orders.filter((o) => o.status === "held");
  const selected = state.orders.find((o) => o.id === selectedId) ?? null;
  const selectedPayments = selected ? state.payments.filter((p) => p.orderId === selected.id) : [];
  const selectedRemaining = selected ? Math.max(0, selected.total - selected.amountPaid) : 0;
  const selPartial = state.profile.allowPartialPayments ? Math.max(0, parseInt(payAmount, 10) || 0) : 0;
  const selCharge = selPartial > 0 && selPartial < selectedRemaining ? selPartial : selectedRemaining;

  const addDish = (id: number) =>
    setCart((prev) => {
      const existing = prev.find((l) => l.dishId === id);
      if (existing) return prev.map((l) => (l.dishId === id ? { ...l, qty: Math.min(l.qty + 1, 50) } : l));
      return [...prev, { dishId: id, qty: 1, note: "", discount: 0 }];
    });
  const patchLine = (id: number, patch: Partial<CartLine>) =>
    setCart((prev) =>
      patch.qty !== undefined && patch.qty <= 0
        ? prev.filter((l) => l.dishId !== id)
        : prev.map((l) => (l.dishId === id ? { ...l, ...patch } : l)),
    );

  // One idempotency key per cart intent: a double-tap on Charge, or a retry
  // after a lost response, returns the same order from the server instead
  // of ringing the sale twice. Any change to the cart mints a fresh key.
  const posIdemRef = useRef<string>(newIdempotencyKey());
  const cartSignature = JSON.stringify({ cart, orderType, tableId, discount, customerName });
  useEffect(() => {
    posIdemRef.current = newIdempotencyKey();
  }, [cartSignature]);

  const place = useMutation({
    mutationFn: async (mode: "charge" | "kitchen" | "hold") => {
      if (lines.length === 0) throw new Error("Add at least one dish to the cart.");
      if (orderType === "dine-in" && !tableId) throw new Error("Pick a table for this dine-in order — or add tables in Table Management.");
      if (orderType === "qr" && !tableId) throw new Error("Pick the table this QR order belongs to.");
      if (mode === "charge") {
        if (isExternal && !confirmed) throw new Error(`Confirm the ${activeMethod} payment was actually received before recording it.`);
        if (activeMethod === "Cash" && tenderedNum > 0 && tenderedNum < chargeAmount) {
          throw new Error("The cash received is less than the amount being charged. Lower the charge amount or take the full amount.");
        }
      }
      // Takeaway and delivery are counter orders: they carry no table at
      // all. Dine-in and QR orders carry the chosen table.
      const needsTable = orderType === "dine-in" || orderType === "qr";
      const { orderId } = await api.placeOrder({
        tableId: needsTable ? tableId : null,
        idempotencyKey: posIdemRef.current,
        note: orderNote.trim(),
        customerName: customerName.trim(),
        paymentMethod: mode === "charge" ? activeMethod : "",
        discount,
        source: "pos",
        orderType,
        cashierName,
        held: mode === "hold",
        items: lines.map((l) => ({ menuItemId: l.dish.id, qty: l.qty, note: l.note.trim() })),
      });
      let paid = 0;
      if (mode === "charge") {
        await api.recordPayment({ orderId, method: activeMethod, amount: chargeAmount, kind: "payment", cashierName, note: "" });
        paid = chargeAmount;
      }
      return { orderId, mode, paid };
    },
    onSuccess: ({ orderId, mode, paid }) => {
      setReceipt({
        orderId,
        when: new Date().toISOString(),
        tableLabel:
          orderType === "dine-in" || orderType === "qr"
            ? (state.tables.find((t) => t.id === tableId)?.label ?? "Table")
            : orderTypeLabel(orderType),
        orderType,
        customerName: customerName.trim(),
        cashierName,
        items: lines.map((l) => ({ name: l.dish.name, qty: l.qty, price: l.dish.price, note: l.note.trim() })),
        subtotal,
        discount,
        tax,
        total,
        amountPaid: paid,
        method: mode === "charge" ? activeMethod : "",
        paymentStatus: paid >= total ? "paid" : paid > 0 ? "partial" : "unpaid",
        change: mode === "charge" ? change : 0,
      });
      setCart([]);
      setExtraDiscount("");
      setPromoCode("");
      setPayAmount("");
      setTendered("");
      setConfirmed(false);
      setOrderNote("");
      setError("");
      setNotice(
        mode === "hold"
          ? `Order #${orderId} is on hold — resume it from Open Bills when the customer is ready.`
          : mode === "kitchen"
            ? `Order #${orderId} sent to the kitchen. Bill it any time from Open Bills.`
            : `Order #${orderId} confirmed, sent to the kitchen${paid < total ? ` — ${money(total - paid)} still due` : ""}.`,
      );
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Could not complete the order."),
    onSettled: invalidate,
  });

  const recordPay = useMutation({
    mutationFn: async (kind: "payment" | "refund") => {
      if (!selected) throw new Error("Pick an open order first.");
      if (kind === "payment") {
        if (isExternal && !confirmed) throw new Error(`Confirm the ${activeMethod} payment was actually received before recording it.`);
        if (selCharge <= 0) throw new Error("Enter the amount the customer is paying.");
        return api.recordPayment({ orderId: selected.id, method: activeMethod, amount: selCharge, kind, cashierName, note: "" });
      }
      const amt = Math.max(0, parseInt(refundAmount, 10) || 0);
      if (amt <= 0) throw new Error("Enter the refund amount.");
      return api.recordPayment({ orderId: selected.id, method: selected.paymentMethod || activeMethod, amount: amt, kind, cashierName, note: "Refund at POS" });
    },
    onSuccess: (_r, kind) => {
      setNotice(kind === "payment" ? "Payment recorded." : "Refund recorded.");
      setError("");
      setPayAmount("");
      setTendered("");
      setRefundAmount("");
      setConfirmed(false);
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Could not record that."),
    onSettled: invalidate,
  });

  const setStatus = useOrderStatus();
  const openShiftMut = useMutation({
    mutationFn: async () => api.openShift({ cashierName, openingCash: Math.max(0, parseInt(openingCash, 10) || 0) }),
    onSuccess: () => {
      setOpeningCash("");
      setShiftResult("");
      setError("");
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Could not open the shift."),
    onSettled: invalidate,
  });
  const closeShiftMut = useMutation({
    mutationFn: async () => {
      if (!myShift) throw new Error("No open shift to close.");
      return api.closeShift({ shiftId: myShift.id, countedCash: Math.max(0, parseInt(countedCash, 10) || 0) });
    },
    onSuccess: (r) => {
      setShiftResult(
        `Shift closed. Expected cash ${money(r.expectedCash)} — difference ${r.difference === 0 ? "none, the drawer balances" : `${r.difference > 0 ? "+" : "−"}${money(Math.abs(r.difference))}`}.`,
      );
      setCountedCash("");
      setError("");
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Could not close the shift."),
    onSettled: invalidate,
  });

  const methodIcon = (m: string) =>
    m === "Cash" ? <Banknote size={15} aria-hidden className="mr-1 inline" />
    : m === "Card" ? <CreditCard size={15} aria-hidden className="mr-1 inline" />
    : m === "Bank Transfer" ? <Landmark size={15} aria-hidden className="mr-1 inline" />
    : <Wallet size={15} aria-hidden className="mr-1 inline" />;

  const paymentControls = (charge: number, remaining: number) => (
    <>
      <p className="mt-3 text-sm font-semibold" id="pos-pay-method">Payment method</p>
      <div className="mt-1.5 flex flex-wrap gap-2" role="group" aria-labelledby="pos-pay-method">
        {(methods.length ? methods : ["Cash"]).map((m) => (
          <button key={m} type="button" onClick={() => setMethod(m)} aria-pressed={activeMethod === m} className={`rounded-xl px-3 py-2 text-sm font-semibold ${activeMethod === m ? "bg-[var(--accent)] text-[var(--on-accent)]" : "bg-[var(--surface-alt)]"}`}>
            {methodIcon(m)}{m}
          </button>
        ))}
      </div>
      {state.profile.allowPartialPayments && remaining > 0 && (
        <label className="mt-3 block text-sm font-semibold">
          Pay part now (Rs) — blank pays the full {money(remaining)}
          <input value={payAmount} onChange={(e) => setPayAmount(e.target.value)} inputMode="numeric" placeholder={String(remaining)} className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 py-2" />
        </label>
      )}
      {activeMethod === "Cash" && (
        <div className="mt-3 grid grid-cols-2 gap-2">
          <label className="text-sm font-semibold">
            Cash received (Rs)
            <input value={tendered} onChange={(e) => setTendered(e.target.value)} inputMode="numeric" placeholder="0" className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 py-2" />
          </label>
          <p className="self-end rounded-lg bg-[var(--surface-alt)] px-2 py-2 text-sm">
            Change<br /><span className="text-base font-extrabold">{money(Math.max(0, tenderedNum - charge))}</span>
          </p>
        </div>
      )}
      {isExternal && (
        <label className="mt-3 flex cursor-pointer items-start gap-2 text-sm font-medium">
          <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--accent)]" />
          I confirm this {activeMethod} payment has actually been received. ShizPOS never marks an external payment successful without this confirmation.
        </label>
      )}
    </>
  );

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-extrabold tracking-tight">POS Billing</h1>
        <div className="flex gap-2" role="group" aria-label="POS mode">
          <button type="button" onClick={() => setTab("new")} aria-pressed={tab === "new"} className={`rounded-full px-4 py-2 text-sm font-semibold ${tab === "new" ? "bg-[#0a2540] text-white" : "bg-[var(--surface-alt)]"}`}>
            New sale
          </button>
          <button type="button" onClick={() => setTab("open")} aria-pressed={tab === "open"} className={`rounded-full px-4 py-2 text-sm font-semibold ${tab === "open" ? "bg-[#0a2540] text-white" : "bg-[var(--surface-alt)]"}`}>
            Open bills ({openOrders.length}){qrOpen.length > 0 ? ` · ${qrOpen.length} QR` : ""}{heldOrders.length > 0 ? ` · ${heldOrders.length} held` : ""}
          </button>
        </div>
      </div>

      {/* Cashier + shift strip */}
      <div className="mt-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3 shadow-sm">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          <span className="font-semibold">Cashier: {cashierName || "—"}</span>
          {myShift ? (
            <span className="inline-flex items-center gap-1.5 font-medium text-[var(--accent)]">
              <span className="h-2.5 w-2.5 rounded-full bg-[#0e9f4e]" aria-hidden />
              Shift open since {new Date(myShift.openedAt).toLocaleTimeString("en-PK", { hour: "numeric", minute: "2-digit" })} · Float {money(myShift.openingCash)} · Cash taken {money(shiftCash.in)} · Expected in drawer {money(expectedCash)}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 font-medium text-[var(--dim)]">
              <span className="h-2.5 w-2.5 rounded-full bg-slate-400" aria-hidden /> No open shift
            </span>
          )}
          <span className="ml-auto flex flex-wrap items-center gap-2">
            {myShift ? (
              <>
                <label className="sr-only" htmlFor="pos-counted">Counted cash in drawer (Rs)</label>
                <input id="pos-counted" value={countedCash} onChange={(e) => setCountedCash(e.target.value)} inputMode="numeric" placeholder="Counted cash (Rs)" className="w-40 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 py-2" />
                <button type="button" disabled={closeShiftMut.isPending} onClick={() => closeShiftMut.mutate()} className="rounded-full bg-[#0a2540] px-4 py-2 font-semibold text-white disabled:opacity-50">
                  Close shift
                </button>
              </>
            ) : (
              <>
                <label className="sr-only" htmlFor="pos-opening">Opening cash float (Rs)</label>
                <input id="pos-opening" value={openingCash} onChange={(e) => setOpeningCash(e.target.value)} inputMode="numeric" placeholder="Opening float (Rs)" className="w-40 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 py-2" />
                <button type="button" disabled={openShiftMut.isPending} onClick={() => openShiftMut.mutate()} className="rounded-full bg-[var(--accent)] px-4 py-2 font-semibold text-[var(--on-accent)] disabled:opacity-50">
                  Open shift
                </button>
              </>
            )}
          </span>
        </div>
        {shiftResult && <p className="mt-2 text-sm font-medium" role="status">{shiftResult}</p>}
        {!myShift && state.shifts.filter((s) => s.status === "closed").slice(0, 1).map((s) => (
          <p key={s.id} className="mt-1 text-xs text-[var(--dim)]">
            Last closed shift ({s.cashierName}): expected {money(s.expectedCash ?? 0)}, counted {money(s.countedCash ?? 0)}, difference {s.difference === null ? "—" : `${s.difference >= 0 ? "+" : "−"}${money(Math.abs(s.difference))}`}.
          </p>
        ))}
      </div>

      {error && <p role="alert" className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-800 dark:bg-red-950/40 dark:text-red-200">{error}</p>}
      {notice && !error && <p role="status" className="mt-3 rounded-xl bg-[#e7f6ec] px-3 py-2 text-sm font-medium text-[#0b5c2c] dark:bg-emerald-950/40 dark:text-emerald-200">{notice}</p>}

      {tab === "new" && (
        <div className="mt-4 grid gap-5 lg:grid-cols-[180px_minmax(0,1fr)_370px]">
          {/* Left: categories */}
          <nav aria-label="Menu categories" className="flex flex-wrap gap-2 lg:flex-col lg:flex-nowrap">
            <button type="button" onClick={() => setCat("all")} aria-pressed={cat === "all"} className={`rounded-xl px-3 py-2.5 text-left text-sm font-semibold ${cat === "all" ? "bg-[#0a2540] text-white" : "bg-[var(--surface)] border border-[var(--border)]"}`}>All dishes</button>
            {state.categories.map((c) => (
              <button key={c.id} type="button" onClick={() => setCat(c.id)} aria-pressed={cat === c.id} className={`rounded-xl px-3 py-2.5 text-left text-sm font-semibold ${cat === c.id ? "bg-[#0a2540] text-white" : "bg-[var(--surface)] border border-[var(--border)]"}`}>{c.name}</button>
            ))}
          </nav>

          {/* Center: product grid */}
          <div>
            <label className="relative block">
              <Search size={18} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--dim)]" />
              <span className="sr-only">Search dishes</span>
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search dishes…" className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] py-2.5 pl-10 pr-3" />
            </label>
            {state.menuItems.length === 0 ? (
              <div className="mt-4"><EmptyNote>No dishes yet — add them in Menu Management.</EmptyNote></div>
            ) : (
              <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
                {dishes.map((d) => {
                  const inCart = cart.find((l) => l.dishId === d.id)?.qty ?? 0;
                  const mods = d.modifiers.split(",").map((m) => m.trim()).filter(Boolean);
                  return (
                    <li key={d.id}>
                      <button
                        type="button"
                        disabled={!d.available}
                        onClick={() => addDish(d.id)}
                        className="w-full rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3 text-left shadow-sm disabled:opacity-50"
                        aria-label={d.available ? `Add ${d.name} to cart` : `${d.name} is unavailable`}
                      >
                        {d.imageUrl ? (
                          <img src={d.imageUrl} alt="" className="h-20 w-full rounded-lg object-cover" />
                        ) : (
                          <span aria-hidden className="flex h-20 w-full items-center justify-center rounded-lg bg-[var(--surface-alt)] font-display text-3xl font-bold text-[var(--accent)]">{d.name.charAt(0)}</span>
                        )}
                        <span className="mt-2 block truncate font-semibold">{d.name}</span>
                        <span className="block text-xs text-[var(--dim)]">{catName(d.categoryId)} · Qty {d.quantity}{mods.length ? ` · ${mods.length} option${mods.length > 1 ? "s" : ""}` : ""}</span>
                        <span className="flex items-center justify-between">
                          <span className="font-bold text-[var(--saffron)]">{money(d.price)}</span>
                          {!d.available ? (
                            <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-bold text-red-700">Unavailable</span>
                          ) : inCart > 0 ? (
                            <span className="rounded-full bg-[var(--accent)] px-2 py-0.5 text-xs font-bold text-[var(--on-accent)]">×{inCart}</span>
                          ) : null}
                        </span>
                      </button>
                    </li>
                  );
                })}
                {dishes.length === 0 && <li className="col-span-full"><EmptyNote>No dishes match that search.</EmptyNote></li>}
              </ul>
            )}
          </div>

          {/* Right: cart + billing */}
          <aside className="h-fit rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm lg:sticky lg:top-4" aria-label="Cart and billing">
            <h2 className="flex items-center gap-2 font-bold"><Receipt size={18} aria-hidden /> Cart &amp; billing</h2>
            <div className="mt-3 grid grid-cols-4 gap-1 rounded-xl bg-[var(--surface-alt)] p-1" role="group" aria-label="Order type">
              {ORDER_TYPES.map((t) => (
                <button key={t.key} type="button" onClick={() => setOrderType(t.key)} aria-pressed={orderType === t.key} className={`rounded-lg px-1 py-2 text-xs font-bold ${orderType === t.key ? "bg-[#0a2540] text-white" : "text-[var(--dim)]"}`}>
                  {t.label.replace(" Table Order", "")}
                </button>
              ))}
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {(orderType === "dine-in" || orderType === "qr") && (
                <label className="text-sm font-semibold">
                  Table
                  <select value={tableId ?? ""} onChange={(e) => setTableId(Number(e.target.value))} className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 py-2">
                    {state.tables.map((t) => (
                      <option key={t.id} value={t.id}>{t.label} · {t.code}{t.openOrders > 0 ? " (busy)" : ""}</option>
                    ))}
                  </select>
                </label>
              )}
              <label className={`text-sm font-semibold ${(orderType === "dine-in" || orderType === "qr") ? "" : "col-span-2"}`}>
                Customer
                <input {...FIELDS.placeOrder.customerName} value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="Walk-in" className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 py-2" />
              </label>
            </div>
            <label className="mt-2 block text-sm font-semibold">
              Order note
              <input {...FIELDS.placeOrder.note} value={orderNote} onChange={(e) => setOrderNote(e.target.value)} placeholder="e.g. Delivery address, extra napkins…" className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 py-2" />
            </label>

            <ul className="mt-3 divide-y divide-[var(--border)]">
              {lines.map((l) => {
                const mods = l.dish.modifiers.split(",").map((m) => m.trim()).filter(Boolean);
                return (
                  <li key={l.dishId} className="py-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium">{l.dish.name}</span>
                        <span className="text-xs text-[var(--dim)]">{money(l.dish.price)}</span>
                      </span>
                      <span className="flex items-center gap-1">
                        <button type="button" aria-label={`Remove one ${l.dish.name}`} onClick={() => patchLine(l.dishId, { qty: l.qty - 1 })} className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--surface-alt)]"><Minus size={14} aria-hidden /></button>
                        <span className="w-5 text-center text-sm font-bold">{l.qty}</span>
                        <button type="button" aria-label={`Add one more ${l.dish.name}`} onClick={() => patchLine(l.dishId, { qty: Math.min(l.qty + 1, 50) })} className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--surface-alt)]"><Plus size={14} aria-hidden /></button>
                      </span>
                      <span className="w-16 text-right text-sm font-semibold">{money(l.dish.price * l.qty - Math.min(l.discount, l.dish.price * l.qty))}</span>
                      <button type="button" aria-label={`Remove ${l.dish.name} from cart`} onClick={() => patchLine(l.dishId, { qty: 0 })} className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--surface-alt)] text-[var(--chili)]"><Trash2 size={14} aria-hidden /></button>
                    </div>
                    {mods.length > 0 && (
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {mods.map((m) => {
                          const active = l.note.split(",").map((x) => x.trim()).includes(m);
                          return (
                            <button
                              key={m}
                              type="button"
                              aria-pressed={active}
                              onClick={() => {
                                const parts = l.note.split(",").map((x) => x.trim()).filter(Boolean);
                                patchLine(l.dishId, { note: active ? parts.filter((x) => x !== m).join(", ") : [...parts, m].join(", ") });
                              }}
                              className={`rounded-full px-2 py-1 text-xs font-semibold ${active ? "bg-[var(--accent)] text-[var(--on-accent)]" : "bg-[var(--surface-alt)]"}`}
                            >
                              {m}
                            </button>
                          );
                        })}
                      </div>
                    )}
                    <div className="mt-1.5 flex gap-2">
                      <input value={l.note} onChange={(e) => patchLine(l.dishId, { note: e.target.value })} placeholder="Special instructions…" aria-label={`Instructions for ${l.dish.name}`} className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 py-1.5 text-xs" />
                      {canDiscount && (
                        <input
                          value={l.discount || ""}
                          onChange={(e) => patchLine(l.dishId, { discount: Math.max(0, parseInt(e.target.value, 10) || 0) })}
                          inputMode="numeric"
                          placeholder="−Rs"
                          aria-label={`Item discount for ${l.dish.name} in rupees`}
                          className="w-16 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 py-1.5 text-xs"
                        />
                      )}
                    </div>
                  </li>
                );
              })}
              {lines.length === 0 && <li className="py-4 text-center text-sm text-[var(--dim)]">Cart is empty — tap a dish to add it.</li>}
            </ul>

            <div className="mt-3 grid grid-cols-2 gap-2">
              <label className="text-sm font-semibold">
                Promo code
                <input value={promoCode} onChange={(e) => setPromoCode(e.target.value)} placeholder="e.g. WELCOME10" className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 py-2" />
              </label>
              {canDiscount ? (
                <label className="text-sm font-semibold">
                  Extra discount (Rs)
                  <input value={extraDiscount} onChange={(e) => setExtraDiscount(e.target.value)} inputMode="numeric" placeholder="0" className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 py-2" />
                </label>
              ) : (
                <p className="self-end rounded-lg bg-[var(--surface-alt)] px-2 py-2 text-xs text-[var(--dim)]">Manual discounts need a Manager or Admin sign-in. Promo codes still apply.</p>
              )}
            </div>
            {promoCode.trim() && (
              <p className="mt-1 text-xs font-medium" role="status">
                {promo ? (promoDiscount > 0 ? `Promo applied: −${money(promoDiscount)}` : `This promo needs a minimum order of ${money(promo.minOrder)}.`) : "That code is not an active promotion."}
              </p>
            )}
            <dl className="mt-3 space-y-1 border-t border-dashed border-[var(--border)] pt-3 text-sm">
              <div className="flex justify-between"><dt className="text-[var(--dim)]">Subtotal</dt><dd className="font-semibold">{money(subtotal)}</dd></div>
              <div className="flex justify-between"><dt className="text-[var(--dim)]">Discount</dt><dd className="font-semibold">−{money(discount)}</dd></div>
              <div className="flex justify-between"><dt className="text-[var(--dim)]">Tax ({state.profile.taxRate}%)</dt><dd className="font-semibold">{money(tax)}</dd></div>
              <div className="flex justify-between text-base"><dt className="font-bold">Total</dt><dd className="font-extrabold">{money(total)}</dd></div>
            </dl>

            {paymentControls(chargeAmount, total)}

            <div className="mt-4 grid grid-cols-2 gap-2">
              <button type="button" disabled={place.isPending || lines.length === 0} onClick={() => place.mutate("charge")} className="rounded-full bg-[var(--accent)] py-3 font-bold text-[var(--on-accent)] disabled:opacity-50">
                {place.isPending ? "Working…" : chargeAmount < total ? `Charge ${money(chargeAmount)} now` : `Charge · ${money(total)}`}
              </button>
              <button type="button" disabled={place.isPending || lines.length === 0} onClick={() => place.mutate("kitchen")} className="rounded-full bg-[#0a2540] py-3 font-bold text-white disabled:opacity-50">
                Send to kitchen
              </button>
              <button type="button" disabled={place.isPending || lines.length === 0} onClick={() => place.mutate("hold")} className="col-span-2 inline-flex items-center justify-center gap-1.5 rounded-full bg-[var(--surface-alt)] py-2.5 font-semibold disabled:opacity-50">
                <Pause size={15} aria-hidden /> Hold order
              </button>
            </div>
            <p className="mt-2 text-xs text-[var(--dim)]">Charging confirms the order and sends it to the kitchen display. Prices, discount caps and tax are re-checked on the server — the totals above always match the menu on record.</p>
          </aside>
        </div>
      )}

      {tab === "open" && (
        <div className="mt-4 grid gap-5 lg:grid-cols-[minmax(0,1fr)_370px]">
          <div>
            <h2 className="font-bold">Open bills — QR orders bill here, never twice</h2>
            <p className="mt-0.5 text-sm text-[var(--dim)]">Customer QR orders arrive with their table and items already on them. Pick one to take payment, print its receipt, resume a held order, or refund (managers only).</p>
            {openOrders.length === 0 ? (
              <div className="mt-3"><EmptyNote>No open bills right now. New POS and QR orders appear here until they are fully paid.</EmptyNote></div>
            ) : (
              <ul className="mt-3 grid gap-3 sm:grid-cols-2">
                {openOrders.map((o) => (
                  <li key={o.id}>
                    <button
                      type="button"
                      onClick={() => { setSelectedId(o.id); setPayAmount(""); setTendered(""); setConfirmed(false); }}
                      aria-pressed={selectedId === o.id}
                      className={`w-full rounded-2xl border-2 p-3 text-left shadow-sm ${selectedId === o.id ? "border-[var(--accent)] bg-[var(--surface)]" : "border-[var(--border)] bg-[var(--surface)]"}`}
                    >
                      <span className="flex items-center justify-between gap-2">
                        <span className="font-bold">#{o.id} · {o.orderType === "dine-in" || o.orderType === "qr" ? o.tableLabel : orderTypeLabel(o.orderType)}</span>
                        <span className="font-extrabold">{money(o.total)}</span>
                      </span>
                      <span className="mt-0.5 block text-xs text-[var(--dim)]">
                        {o.source === "qr" ? "QR table order" : "POS"} · {orderTypeLabel(o.orderType)} · {o.status === "held" ? "On hold" : o.status}
                        {o.cashierName ? ` · ${o.cashierName}` : ""} · {new Date(o.createdAt).toLocaleTimeString("en-PK", { hour: "numeric", minute: "2-digit" })}
                      </span>
                      <span className="mt-1 block truncate text-sm text-[var(--dim)]">{o.items.map((i) => `${i.qty}× ${i.name}`).join(", ")}</span>
                      <span className={`mt-1.5 inline-block rounded-full px-2 py-0.5 text-xs font-bold ${o.paymentStatus === "partial" ? "bg-amber-100 text-amber-800" : "bg-red-100 text-red-700"}`}>
                        {o.paymentStatus === "partial" ? `Part-paid ${money(o.amountPaid)} · ${money(o.total - o.amountPaid)} due` : "Unpaid"}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <h2 className="mb-2 mt-6 flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-[var(--dim)]"><History size={15} aria-hidden /> Recent transactions</h2>
            {state.payments.length === 0 ? (
              <EmptyNote>No payments recorded yet — every POS charge, bill payment and refund lands here.</EmptyNote>
            ) : (
              <ul className="divide-y divide-[var(--border)] rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-3">
                {state.payments.slice(0, 10).map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                    <span>
                      <span className="font-semibold">#{p.orderId}</span>{" "}
                      <span className="text-[var(--dim)]">{p.kind === "refund" ? "Refund" : "Payment"} · {p.method}{p.cashierName ? ` · ${p.cashierName}` : ""} · {new Date(p.createdAt).toLocaleString("en-PK", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</span>
                    </span>
                    <span className={`font-semibold ${p.kind === "refund" ? "text-[var(--chili)]" : ""}`}>{p.kind === "refund" ? "−" : ""}{money(p.amount)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <aside className="h-fit rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm lg:sticky lg:top-4" aria-label="Bill the selected order">
            {!selected ? (
              <p className="py-6 text-center text-sm text-[var(--dim)]">Pick an open bill on the left to take its payment here.</p>
            ) : (
              <>
                <h2 className="font-bold">Bill order #{selected.id} · {selected.orderType === "dine-in" || selected.orderType === "qr" ? selected.tableLabel : orderTypeLabel(selected.orderType)}</h2>
                <p className="text-xs text-[var(--dim)]">{selected.source === "qr" ? "QR table order" : "POS order"} · {orderTypeLabel(selected.orderType)}{selected.customerName ? ` · ${selected.customerName}` : ""}{selected.cashierName ? ` · rung up by ${selected.cashierName}` : ""}</p>
                <ul className="mt-2 space-y-1 text-sm">
                  {selected.items.map((i) => (
                    <li key={i.id}>
                      <span className="flex justify-between"><span>{i.qty}× {i.name}</span><span>{money(i.unitPrice * i.qty)}</span></span>
                      {i.note && <span className="block pl-4 text-xs text-[var(--dim)]">{i.note}</span>}
                    </li>
                  ))}
                </ul>
                {selected.note && <p className="mt-1 rounded bg-[var(--surface-alt)] px-2 py-1 text-xs text-[var(--dim)]">Note: {selected.note}</p>}
                <dl className="mt-2 space-y-1 border-t border-dashed border-[var(--border)] pt-2 text-sm">
                  <div className="flex justify-between"><dt className="text-[var(--dim)]">Subtotal</dt><dd>{money(selected.subtotal)}</dd></div>
                  {selected.discount > 0 && <div className="flex justify-between"><dt className="text-[var(--dim)]">Discount</dt><dd>−{money(selected.discount)}</dd></div>}
                  {selected.taxAmount > 0 && <div className="flex justify-between"><dt className="text-[var(--dim)]">Tax</dt><dd>{money(selected.taxAmount)}</dd></div>}
                  <div className="flex justify-between"><dt className="font-bold">Total</dt><dd className="font-extrabold">{money(selected.total)}</dd></div>
                  <div className="flex justify-between"><dt className="text-[var(--dim)]">Paid so far</dt><dd>{money(selected.amountPaid)}</dd></div>
                  <div className="flex justify-between text-base"><dt className="font-bold">Balance due</dt><dd className="font-extrabold">{money(selectedRemaining)}</dd></div>
                </dl>

                {selected.status === "held" && (
                  <button type="button" disabled={setStatus.isPending} onClick={() => setStatus.mutate({ orderId: selected.id, status: "new" })} className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-full bg-[#0a2540] py-2.5 font-semibold text-white disabled:opacity-50">
                    <Play size={15} aria-hidden /> Resume — send to kitchen
                  </button>
                )}

                {selectedRemaining > 0 && paymentControls(selCharge, selectedRemaining)}
                {selectedRemaining > 0 && (
                  <button type="button" disabled={recordPay.isPending} onClick={() => recordPay.mutate("payment")} className="mt-3 w-full rounded-full bg-[var(--accent)] py-3 font-bold text-[var(--on-accent)] disabled:opacity-50">
                    {recordPay.isPending ? "Recording…" : `Record payment · ${money(selCharge)}`}
                  </button>
                )}
                {selectedRemaining === 0 && <p className="mt-3 rounded-xl bg-[#e7f6ec] px-3 py-2 text-sm font-medium">This bill is fully paid.</p>}

                {selectedPayments.length > 0 && (
                  <ul className="mt-3 space-y-1 border-t border-dashed border-[var(--border)] pt-2 text-xs text-[var(--dim)]">
                    {selectedPayments.map((p) => (
                      <li key={p.id} className="flex justify-between">
                        <span>{p.kind === "refund" ? "Refund" : "Payment"} · {p.method} · {new Date(p.createdAt).toLocaleTimeString("en-PK", { hour: "numeric", minute: "2-digit" })}</span>
                        <span>{p.kind === "refund" ? "−" : ""}{money(p.amount)}</span>
                      </li>
                    ))}
                  </ul>
                )}

                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" onClick={() => setReceipt(receiptFromOrder(state, selected))} className="inline-flex items-center gap-1.5 rounded-full bg-[var(--surface-alt)] px-3 py-2 text-sm font-semibold">
                    <Printer size={14} aria-hidden /> Receipt / reprint
                  </button>
                  {selected.status !== "cancelled" && canRefund && (
                    <button type="button" disabled={setStatus.isPending} onClick={() => setStatus.mutate({ orderId: selected.id, status: "cancelled" })} className="rounded-full border border-[var(--chili)] px-3 py-2 text-sm font-semibold text-[var(--chili)] disabled:opacity-50">
                      Cancel order
                    </button>
                  )}
                </div>
                {!canRefund && <p className="mt-2 text-xs text-[var(--dim)]">Cancellations and refunds need a Manager or Admin sign-in.</p>}

                {canRefund && selected.amountPaid > 0 && (
                  <div className="mt-3 border-t border-dashed border-[var(--border)] pt-3">
                    <label className="text-sm font-semibold">
                      Refund (Rs) — up to {money(selected.amountPaid)} collected
                      <input value={refundAmount} onChange={(e) => setRefundAmount(e.target.value)} inputMode="numeric" placeholder="0" className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 py-2" />
                    </label>
                    <button type="button" disabled={recordPay.isPending} onClick={() => recordPay.mutate("refund")} className="mt-2 w-full rounded-full border border-[var(--chili)] py-2.5 font-semibold text-[var(--chili)] disabled:opacity-50">
                      Record refund
                    </button>
                  </div>
                )}
              </>
            )}
          </aside>
        </div>
      )}

      {receipt && <ReceiptModal state={state} receipt={receipt} onClose={() => setReceipt(null)} />}
    </div>
  );
}

/* ---------------- Reports ---------------- */

type ReportKey = "sales" | "orders" | "products" | "tax" | "payments" | "cashiers" | "inventory" | "staff" | "branches";

export function ReportsView({ state }: { state: State }) {
  const [tab, setTab] = useState<ReportKey>("sales");
  const tabs: { key: ReportKey; label: string }[] = [
    { key: "sales", label: "Sales" },
    { key: "orders", label: "Orders" },
    { key: "products", label: "Products" },
    { key: "tax", label: "Tax" },
    { key: "payments", label: "Payments" },
    { key: "cashiers", label: "Cashiers & Shifts" },
    { key: "inventory", label: "Inventory" },
    { key: "staff", label: "Staff" },
    { key: "branches", label: "Branches" },
  ];

  const data = useMemo((): { headers: string[]; rows: (string | number)[][] } => {
    const paid = state.orders.filter((o) => o.status === "paid");
    if (tab === "sales") {
      const byDay = new Map<string, { orders: number; revenue: number }>();
      for (const o of paid) {
        const day = new Date(o.createdAt).toLocaleDateString("en-PK");
        const cur = byDay.get(day) ?? { orders: 0, revenue: 0 };
        cur.orders += 1;
        cur.revenue += o.total;
        byDay.set(day, cur);
      }
      return { headers: ["Date", "Paid orders", "Revenue (Rs)"], rows: [...byDay.entries()].map(([d, v]) => [d, v.orders, v.revenue]) };
    }
    if (tab === "orders") {
      return {
        headers: ["Order", "Table", "Customer", "Status", "Payment", "Total (Rs)", "Date"],
        rows: state.orders.map((o) => [o.id, `${o.tableLabel} (${o.tableCode})`, o.customerName || "—", o.status, o.paymentStatus === "paid" ? `Paid · ${o.paymentMethod || "—"}` : "Unpaid", o.total, new Date(o.createdAt).toLocaleString("en-PK")]),
      };
    }
    if (tab === "products") {
      const map = new Map<string, { qty: number; revenue: number }>();
      for (const o of state.orders.filter((x) => x.status !== "cancelled")) {
        for (const i of o.items) {
          const cur = map.get(i.name) ?? { qty: 0, revenue: 0 };
          cur.qty += i.qty;
          cur.revenue += i.unitPrice * i.qty;
          map.set(i.name, cur);
        }
      }
      return { headers: ["Dish", "Qty sold", "Revenue (Rs)"], rows: [...map.entries()].map(([n, v]) => [n, v.qty, v.revenue]).sort((a, b) => Number(b[2]) - Number(a[2])) };
    }
    if (tab === "tax") {
      return {
        headers: ["Order", "Subtotal (Rs)", "Discount (Rs)", "Tax (Rs)", "Total (Rs)"],
        rows: state.orders.filter((o) => o.status !== "cancelled").map((o) => [o.id, o.subtotal, o.discount, o.taxAmount, o.total]),
      };
    }
    if (tab === "payments") {
      const map = new Map<string, { count: number; total: number }>();
      for (const o of paid) {
        const key = o.paymentMethod || "Unrecorded";
        const cur = map.get(key) ?? { count: 0, total: 0 };
        cur.count += 1;
        cur.total += o.total;
        map.set(key, cur);
      }
      const rows: (string | number)[][] = [...map.entries()].map(([m, v]) => [m, v.count, v.total]);
      const refunds = new Map<string, { count: number; total: number }>();
      for (const p of state.payments.filter((x) => x.kind === "refund")) {
        const cur = refunds.get(p.method) ?? { count: 0, total: 0 };
        cur.count += 1;
        cur.total += p.amount;
        refunds.set(p.method, cur);
      }
      for (const [m, v] of refunds) rows.push([`${m} refunds`, v.count, -v.total]);
      return { headers: ["Method", "Transactions", "Total (Rs)"], rows };
    }
    if (tab === "cashiers") {
      const byCashier = new Map<string, { orders: number; revenue: number; collected: number; refunds: number }>();
      const bump = (name: string) => {
        const key = name || "Counter (unattributed)";
        const cur = byCashier.get(key) ?? { orders: 0, revenue: 0, collected: 0, refunds: 0 };
        byCashier.set(key, cur);
        return cur;
      };
      for (const o of state.orders.filter((x) => x.status !== "cancelled")) {
        const cur = bump(o.cashierName);
        cur.orders += 1;
        if (o.status === "paid") cur.revenue += o.total;
      }
      for (const p of state.payments) {
        const cur = bump(p.cashierName);
        if (p.kind === "payment") cur.collected += p.amount;
        else cur.refunds += p.amount;
      }
      const rows: (string | number)[][] = [...byCashier.entries()].map(([name, v]) => [
        name, v.orders, v.revenue, v.collected, v.refunds,
      ]);
      rows.push(["— Shifts —", "", "", "", ""]);
      for (const s of state.shifts) {
        rows.push([
          `${s.cashierName} · ${s.status}`,
          new Date(s.openedAt).toLocaleString("en-PK", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }),
          `Float ${s.openingCash}`,
          s.expectedCash === null ? "Still open" : `Expected ${s.expectedCash}`,
          s.countedCash === null ? "—" : `Counted ${s.countedCash} · Diff ${s.difference === null ? "—" : s.difference}`,
        ]);
      }
      return { headers: ["Cashier / Shift", "Orders / Opened", "Revenue (Rs) / Float", "Collected (Rs) / Expected", "Refunds (Rs) / Counted"], rows };
    }
    if (tab === "inventory") {
      return {
        headers: ["Item", "Kind", "In stock", "Unit", "Reorder level", "Cost (Rs)", "Status"],
        rows: state.inventoryItems.map((i) => [i.name, i.kind, i.quantity, i.unit, i.reorderLevel, i.costPrice, i.lowStock ? "LOW STOCK" : "OK"]),
      };
    }
    if (tab === "staff") {
      return {
        headers: ["Name", "Role", "Shift", "Status", "Present today", "Last activity"],
        rows: state.staff.map((s) => [s.name, s.role, s.shift, s.status, s.presentToday ? "Yes" : "No", s.lastActivity || "—"]),
      };
    }
    return {
      headers: ["Branch", "Manager", "Tables", "Orders", "Revenue (Rs)"],
      rows: [
        ["Main restaurant", state.profile.name || "—", state.tables.filter((t) => !t.branchId).length, state.orders.filter((o) => !o.branchId).length, state.orders.filter((o) => !o.branchId && o.status === "paid").reduce((s, o) => s + o.total, 0)],
        ...state.branches.map((b) => [
          b.name,
          b.managerName || "—",
          state.tables.filter((t) => t.branchId === b.id).length,
          state.orders.filter((o) => o.branchId === b.id).length,
          state.orders.filter((o) => o.branchId === b.id && o.status === "paid").reduce((s, o) => s + o.total, 0),
        ]),
      ],
    };
  }, [tab, state]);

  const todaySummary = useMemo(() => {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const t0 = start.getTime();
    const todays = state.orders.filter((o) => new Date(o.createdAt).getTime() >= t0 && o.status !== "cancelled");
    const paysToday = state.payments.filter((p) => new Date(p.createdAt).getTime() >= t0);
    const byMethod = (m: string) =>
      paysToday.filter((p) => p.kind === "payment" && p.method === m).reduce((s, p) => s + p.amount, 0);
    return {
      orders: todays.length,
      sales: todays.filter((o) => o.status === "paid").reduce((s, o) => s + o.total, 0),
      cash: byMethod("Cash"),
      card: byMethod("Card") + byMethod("Bank Transfer") + byMethod("Wallet"),
      discounts: todays.reduce((s, o) => s + o.discount, 0),
      taxes: todays.reduce((s, o) => s + o.taxAmount, 0),
      refunds: paysToday.filter((p) => p.kind === "refund").reduce((s, p) => s + p.amount, 0),
    };
  }, [state.orders, state.payments]);

  return (
    <div className="mx-auto max-w-6xl px-4 py-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-extrabold tracking-tight">Reports &amp; Analytics</h1>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => downloadText(`shizpos-${tab}-report.csv`, toCsv(data.headers, data.rows))}
            className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-[var(--on-accent)]"
          >
            <Download size={15} aria-hidden /> Export CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-full bg-[var(--surface-alt)] px-4 py-2 text-sm font-semibold"
          >
            <Printer size={15} aria-hidden /> Print / PDF
          </button>
        </div>
      </div>
      <p className="mt-1 text-sm text-[var(--dim)]">Every report is built from your live database records. Print opens your device print sheet — choose “Save as PDF” there for a PDF copy.</p>
      <h2 className="mt-4 text-sm font-bold uppercase tracking-wide text-[var(--dim)]">Today at the till</h2>
      <div className="mt-2 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Today's Sales" value={money(todaySummary.sales)} sub={`${todaySummary.orders} orders today`} icon={Wallet} />
        <StatCard label="Cash Sales" value={money(todaySummary.cash)} sub="Recorded cash payments today" icon={Banknote} tone="navy" />
        <StatCard label="Card / Bank / Wallet" value={money(todaySummary.card)} sub="Recorded non-cash payments today" icon={CreditCard} />
        <StatCard label="Discounts Given" value={money(todaySummary.discounts)} sub={`Tax collected ${money(todaySummary.taxes)}`} icon={TrendingUp} tone="amber" />
        <StatCard label="Refunds" value={money(todaySummary.refunds)} sub="Refunded at the POS today" icon={AlertTriangle} tone={todaySummary.refunds > 0 ? "red" : "green"} />
      </div>
      <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Report type">
        {tabs.map((t) => (
          <button key={t.key} type="button" onClick={() => setTab(t.key)} aria-pressed={tab === t.key} className={`rounded-full px-3 py-1.5 text-sm font-semibold ${tab === t.key ? "bg-[var(--accent)] text-[var(--on-accent)]" : "bg-[var(--surface-alt)]"}`}>
            {t.label}
          </button>
        ))}
      </div>
      <div className="mt-4 overflow-x-auto rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-sm">
        <table className="w-full min-w-[520px] text-left text-sm">
          <thead>
            <tr className="border-b border-[var(--border)] bg-[var(--surface-alt)]">
              {data.headers.map((h) => (
                <th key={h} className="px-3 py-2.5 font-bold">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.rows.map((r, i) => (
              <tr key={i} className="border-b border-[var(--border)] last:border-0">
                {r.map((c, j) => (
                  <td key={j} className="px-3 py-2">{c}</td>
                ))}
              </tr>
            ))}
            {data.rows.length === 0 && (
              <tr><td colSpan={data.headers.length} className="px-3 py-8 text-center text-[var(--dim)]">Nothing to report yet — this fills in from real records.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Downloads a table's QR code as a PNG file. Used by the QR preview. */
export async function downloadQrPng(state: State, tableId: number) {
  const table = state.tables.find((t) => t.id === tableId);
  if (!table) return;
  const url = await toDataURL(qrPayload(state.profile, table), { width: 1024, margin: 2, errorCorrectionLevel: "M" });
  const a = document.createElement("a");
  a.href = url;
  a.download = `shizpos-qr-${table.code}.png`;
  a.click();
}
