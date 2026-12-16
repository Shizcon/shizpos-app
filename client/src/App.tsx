import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
BarChart3,
Bell,
Building2,
ChefHat,
ChevronLeft,
ChevronRight,
ClipboardList,
LayoutDashboard,
LogOut,
Menu as MenuIcon,
Package,
QrCode,
Receipt,
Search,
Settings,
Tag,
Truck,
Users,
UtensilsCrossed,
X,
} from "lucide-react";
import { api } from "./api";
import { CustomerView } from "./CustomerView";
import { KitchenView, WaiterView } from "./StaffViews";
import { CategoriesManager, DishesManager, ProfileForm, Section, TablesManager } from "./AdminView";
import { OrdersView, OverviewView, PosView, QrTablesView, ReportsView } from "./DashboardViews";
import { BranchesView, CustomersView, InventoryView, PromotionsView, StaffView, SuppliersView } from "./ModuleViews";
import { LoginView, type Role, type Session } from "./LoginView";
import { SupabasePanel } from "./SupabasePanel";
import {
clientId,
loadCache,
pushStateToSupabase,
saveCache,
sbSignOut,
subscribeSupabaseSync,
type SyncStatus,
} from "./supabase";
import type { State } from "./lib";

type View =
  | "overview"
  | "qr"
  | "orders"
  | "pos"
  | "kitchen"
  | "menu"
  | "tables"
  | "inventory"
  | "suppliers"
  | "staff"
  | "customers"
  | "reports"
  | "branches"
  | "promotions"
  | "settings"
  | "customermenu"
  | "waiter";

const NAV: { id: View; label: string; icon: typeof LayoutDashboard; roles: Role[] }[] = [
  { id: "overview", label: "Overview", icon: LayoutDashboard, roles: ["Admin", "Manager"] },
  { id: "qr", label: "QR Tables", icon: QrCode, roles: ["Admin", "Manager", "Cashier"] },
  { id: "orders", label: "Orders", icon: ClipboardList, roles: ["Admin", "Manager", "Cashier", "Staff"] },
  { id: "pos", label: "POS Billing", icon: Receipt, roles: ["Admin", "Manager", "Cashier"] },
  { id: "kitchen", label: "Kitchen Display (KDS)", icon: ChefHat, roles: ["Admin", "Manager", "Staff"] },
  { id: "waiter", label: "Waiter Board", icon: Bell, roles: ["Admin", "Manager", "Staff"] },
  { id: "menu", label: "Menu Management", icon: UtensilsCrossed, roles: ["Admin", "Manager"] },
  { id: "tables", label: "Table Management", icon: MenuIcon, roles: ["Admin", "Manager"] },
  { id: "inventory", label: "Inventory", icon: Package, roles: ["Admin", "Manager"] },
  { id: "suppliers", label: "Suppliers", icon: Truck, roles: ["Admin", "Manager"] },
  { id: "staff", label: "Staff Management", icon: Users, roles: ["Admin", "Manager"] },
  { id: "customers", label: "Customers", icon: Users, roles: ["Admin", "Manager", "Cashier"] },
  { id: "reports", label: "Reports & Analytics", icon: BarChart3, roles: ["Admin", "Manager"] },
  { id: "branches", label: "Branch Management", icon: Building2, roles: ["Admin"] },
  { id: "promotions", label: "Promotions & Discounts", icon: Tag, roles: ["Admin", "Manager"] },
  { id: "settings", label: "Settings", icon: Settings, roles: ["Admin", "Manager"] },
  { id: "customermenu", label: "Customer Menu (QR view)", icon: QrCode, roles: ["Admin", "Manager", "Cashier", "Staff"] },
];

const LANDING: Record<Role, View> = {
  Admin: "overview",
  Manager: "overview",
  Cashier: "pos",
  Staff: "kitchen",
};

const SESSION_KEY = "shizpos-session";
const BRANCH_KEY = "shizpos-branch";

interface StoredSession extends Session {
  expiresAt: number;
}

function loadSession(): Session | null {
  try {
    for (const store of [localStorage, sessionStorage]) {
      const raw = store.getItem(SESSION_KEY);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as StoredSession;
      if (
        parsed &&
        typeof parsed.email === "string" &&
        typeof parsed.role === "string" &&
        typeof parsed.expiresAt === "number" &&
        parsed.expiresAt > Date.now()
      ) {
        return {
          role: parsed.role,
          displayRole: typeof parsed.displayRole === "string" ? parsed.displayRole : parsed.role,
          email: parsed.email,
          name: typeof parsed.name === "string" ? parsed.name : "",
          uid: typeof parsed.uid === "string" ? parsed.uid : undefined,
          viaSupabase: parsed.viaSupabase === true,
          notice: typeof parsed.notice === "string" ? parsed.notice : undefined,
        };
      }
      store.removeItem(SESSION_KEY);
    }
    return null;
  } catch {
    return null;
  }
}

function storeSession(session: Session, remember: boolean) {
  try {
    const payload: StoredSession = {
      ...session,
      // Remember Me: 7 days in local storage. Otherwise this tab only, 8 hours.
      expiresAt: Date.now() + (remember ? 7 * 24 * 3600_000 : 8 * 3600_000),
    };
    const store = remember ? localStorage : sessionStorage;
    const other = remember ? sessionStorage : localStorage;
    other.removeItem(SESSION_KEY);
    store.setItem(SESSION_KEY, JSON.stringify(payload));
  } catch {
    // Storage unavailable; the session still lasts for this visit.
  }
}

function clearSession() {
  try {
    localStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // Nothing to clear.
  }
}

/** Filters the shared state down to one branch (tables + their orders) when a branch is selected. Counter orders (takeaway/delivery) carry no table and stay visible under every branch filter. */
function scopeToBranch(state: State, branchId: number | null): State {
  if (branchId === null) return state;
  const tables = state.tables.filter((t) => t.branchId === branchId);
  const tableIds = new Set(tables.map((t) => t.id));
  return { ...state, tables, orders: state.orders.filter((o) => o.tableId === null || tableIds.has(o.tableId)) };
}

export function App() {
  const [session, setSession] = useState<Session | null>(loadSession);
  const [view, setView] = useState<View>("overview");
  const [collapsed, setCollapsed] = useState(false);
  const [mobileNav, setMobileNav] = useState(false);
  const [search, setSearch] = useState("");
  const [showNotifs, setShowNotifs] = useState(false);
  const [branchSel, setBranchSel] = useState<string>(() => {
    try {
      return localStorage.getItem(BRANCH_KEY) ?? "all";
    } catch {
      return "all";
    }
  });

  const queryClient = useQueryClient();
  const [sbOnline, setSbOnline] = useState<boolean | null>(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>("idle");
  const [syncMessage, setSyncMessage] = useState("");
  const [noticeDismissed, setNoticeDismissed] = useState(false);
  const [deniedDismissed, setDeniedDismissed] = useState(false);
  const lastPushRef = useRef(0);

  const state = useQuery({
    queryKey: ["state"],
    queryFn: () => api.getState({}),
    refetchInterval: 5000,
    enabled: !!session,
    // Offline fallback: the last state that was on screen is cached locally
    // and shown (with an Offline notice) instead of a blank screen.
    placeholderData: () => loadCache()?.state,
  });

  // Cache every good state locally for the offline fallback.
  useEffect(() => {
    if (state.data) saveCache(state.data);
  }, [state.data]);

  // Supabase sync watch: connection state + snapshots pushed by other
  // devices into the shizpos_state meta row.
  useEffect(() => {
    if (!session) return;
    const unsubscribe = subscribeSupabaseSync({
      onRemote: (meta) => {
        if (meta.clientId !== clientId() && meta.updatedAt > lastPushRef.current) {
          void queryClient.invalidateQueries({ queryKey: ["state"] });
        }
      },
      onConnection: (connected) => setSbOnline(connected),
    });
    return unsubscribe;
  }, [session, queryClient]);

  // Push this device's state to Supabase Postgres (debounced). The result
  // is reported honestly — a refused, pending-setup or unreachable sync
  // is shown, never hidden.
  useEffect(() => {
    if (!session || !state.data) return;
    const data = state.data;
    const timer = setTimeout(() => {
      setSyncStatus("syncing");
      pushStateToSupabase(data)
        .then((r) => {
          setSyncStatus(r.status);
          setSyncMessage(r.message);
          if (r.status === "synced") lastPushRef.current = Date.now();
        })
        .catch(() => {
          setSyncStatus("error");
          setSyncMessage("Supabase sync failed unexpectedly; local data is unaffected.");
        });
    }, 1200);
    return () => clearTimeout(timer);
  }, [state.data, session]);

  // A printed QR carries ?table=<code>; open the customer menu on that table.
  const linkedTableId = useMemo(() => {
    if (!state.data) return null;
    const param = new URLSearchParams(window.location.search).get("table");
    if (!param) return null;
    const match = state.data.tables.find(
      (t) => t.code.toLowerCase() === param.toLowerCase() || String(t.id) === param,
    );
    return match?.id ?? null;
  }, [state.data]);

  if (!session) {
    return (
      <LoginView
        onSignIn={(s, remember) => {
          storeSession(s, remember);
          setSession(s);
          setView(LANDING[s.role]);
        }}
      />
    );
  }

  const signOut = () => {
    sbSignOut();
    clearSession();
    setSession(null);
  };

  const raw = state.data;
  const branchId = branchSel === "all" ? null : Number(branchSel);
  const scoped = raw ? scopeToBranch(raw, branchId) : null;
  const navItems = NAV.filter((n) => n.roles.includes(session.role));
  const activeView = navItems.some((n) => n.id === view) ? view : LANDING[session.role];

  const newOrders = raw?.orders.filter((o) => o.status === "new") ?? [];
  const lowStock = raw?.inventoryItems.filter((i) => i.lowStock) ?? [];
  const notifCount =
    (raw?.profile.notifyNewOrder ? newOrders.length : 0) + (raw?.profile.notifyLowStock ? lowStock.length : 0);

  const go = (v: View) => {
    setView(v);
    setMobileNav(false);
  };

  const searchResults = (() => {
    const q = search.trim().toLowerCase();
    if (!q || !raw) return null;
    return {
      dishes: raw.menuItems.filter((d) => d.name.toLowerCase().includes(q)).slice(0, 4),
      tables: raw.tables.filter((t) => t.label.toLowerCase().includes(q) || t.code.toLowerCase().includes(q)).slice(0, 4),
      orders: raw.orders.filter((o) => String(o.id) === q || o.customerName.toLowerCase().includes(q)).slice(0, 4),
      customers: raw.customers.filter((c) => c.name.toLowerCase().includes(q)).slice(0, 4),
    };
  })();

  const sidebar = (mobile: boolean) => (
    <div className="flex h-full flex-col bg-[#0a2540] text-white">
      <div className="flex items-center gap-2 px-4 pb-2 pt-4">
        {raw?.profile.logoUrl ? (
          <img src={raw.profile.logoUrl} alt="" className="h-10 w-10 shrink-0 rounded-xl bg-white object-cover" />
        ) : (
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0e9f4e] text-white">
            <QrCode size={22} aria-hidden />
          </span>
        )}
        {(!collapsed || mobile) && (
          <span className="leading-tight">
            <span className="block text-xl font-extrabold tracking-tight">
              Shiz<span className="text-[#2fbf71]">POS</span>
            </span>
            <span className="block text-[11px] font-medium text-slate-300">Restaurant ERP &amp; QR Ordering</span>
          </span>
        )}
        {mobile && (
          <button type="button" aria-label="Close navigation" onClick={() => setMobileNav(false)} className="ml-auto flex h-9 w-9 items-center justify-center rounded-full bg-white/10">
            <X size={18} aria-hidden />
          </button>
        )}
      </div>
      <nav aria-label="Dashboard modules" className="mt-2 flex-1 space-y-0.5 overflow-y-auto px-2 pb-4">
        {navItems.map(({ id, label, icon: Icon }) => {
          const active = activeView === id;
          const badge = id === "orders" ? newOrders.length : id === "inventory" ? lowStock.length : 0;
          return (
            <button
              key={id}
              type="button"
              onClick={() => go(id)}
              aria-current={active ? "page" : undefined}
              title={collapsed && !mobile ? label : undefined}
              className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition ${
                active ? "bg-[#0e9f4e] text-white shadow" : "text-slate-200 hover:bg-white/10"
              }`}
            >
              <Icon size={18} aria-hidden className="shrink-0" />
              {(!collapsed || mobile) && <span className="flex-1 truncate">{label}</span>}
              {badge > 0 && (!collapsed || mobile) && (
                <span className="rounded-full bg-red-500 px-2 py-0.5 text-xs font-bold text-white">{badge}</span>
              )}
            </button>
          );
        })}
      </nav>
      {!mobile && (
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          className="mx-2 mb-3 flex items-center justify-center gap-1 rounded-xl bg-white/10 py-2 text-sm font-semibold"
        >
          {collapsed ? <ChevronRight size={16} aria-hidden /> : <><ChevronLeft size={16} aria-hidden /> Collapse</>}
        </button>
      )}
      <div className="border-t border-white/10 px-4 py-3">
        {(!collapsed || mobile) && <p className="truncate text-sm font-bold">{session.name || session.displayRole}</p>}
        {(!collapsed || mobile) && <p className="truncate text-xs text-slate-300">{session.displayRole} · {session.email}</p>}
        <button
          type="button"
          onClick={signOut}
          className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-2 text-sm font-semibold"
        >
          <LogOut size={15} aria-hidden /> {(!collapsed || mobile) && "Sign out"}
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)] lg:flex">
      {/* Desktop sidebar */}
      <aside className={`sticky top-0 hidden h-screen shrink-0 lg:block ${collapsed ? "w-[76px]" : "w-64"}`} aria-label="Sidebar">
        {sidebar(false)}
      </aside>
      {/* Mobile drawer */}
      {mobileNav && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/50" onClick={() => setMobileNav(false)} aria-hidden />
          <aside className="absolute inset-y-0 left-0 w-72 max-w-[85vw] shadow-2xl" aria-label="Sidebar">
            {sidebar(true)}
          </aside>
        </div>
      )}

      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-40 border-b border-[var(--border)] bg-[var(--surface)] pt-safe">
          <div className="flex items-center gap-2 px-4 py-2.5">
            <button type="button" aria-label="Open navigation" onClick={() => setMobileNav(true)} className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--surface-alt)] lg:hidden">
              <MenuIcon size={19} aria-hidden />
            </button>
            <label className="relative min-w-0 flex-1 sm:max-w-xs">
              <Search size={17} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--dim)]" />
              <span className="sr-only">Global search</span>
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search dishes, tables, orders, customers…"
                className="w-full rounded-full border border-[var(--border)] bg-[var(--bg)] py-2 pl-9 pr-3 text-sm"
              />
            </label>
            <label className="hidden items-center gap-1.5 text-sm font-semibold text-[var(--dim)] md:flex">
              <Building2 size={16} aria-hidden />
              <span className="sr-only">Branch</span>
              <select
                aria-label="Select branch"
                value={branchSel}
                onChange={(e) => {
                  setBranchSel(e.target.value);
                  try {
                    localStorage.setItem(BRANCH_KEY, e.target.value);
                  } catch {
                    // Selection still applies for this visit.
                  }
                }}
                className="rounded-full border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm font-semibold text-[var(--text)]"
              >
                <option value="all">{raw?.profile.name || "All branches"}</option>
                {raw?.branches.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </label>
            <div className="relative ml-auto">
              <button
                type="button"
                aria-label={`Notifications${notifCount ? `, ${notifCount} unread` : ""}`}
                onClick={() => setShowNotifs((v) => !v)}
                aria-expanded={showNotifs}
                className="relative flex h-10 w-10 items-center justify-center rounded-full bg-[var(--surface-alt)]"
              >
                <Bell size={18} aria-hidden />
                {notifCount > 0 && (
                  <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1 text-[11px] font-bold text-white">{notifCount}</span>
                )}
              </button>
              {showNotifs && (
                <div className="absolute right-0 z-50 mt-2 w-72 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3 shadow-xl" role="status">
                  <p className="font-bold">Notifications</p>
                  {notifCount === 0 && <p className="mt-1 text-sm text-[var(--dim)]">Nothing needs attention right now.</p>}
                  {raw?.profile.notifyNewOrder && newOrders.slice(0, 4).map((o) => (
                    <button key={o.id} type="button" onClick={() => { setShowNotifs(false); go("orders"); }} className="mt-2 block w-full rounded-xl bg-[var(--surface-alt)] px-3 py-2 text-left text-sm">
                      New order #{o.id} at {o.tableLabel} — open the order monitor
                    </button>
                  ))}
                  {raw?.profile.notifyLowStock && lowStock.slice(0, 4).map((i) => (
                    <button key={i.id} type="button" onClick={() => { setShowNotifs(false); go("inventory"); }} className="mt-2 block w-full rounded-xl bg-red-50 px-3 py-2 text-left text-sm text-red-800 dark:bg-red-950/40 dark:text-red-200">
                      Low stock: {i.name} — {i.quantity} {i.unit} left
                    </button>
                  ))}
                </div>
              )}
            </div>
            <span className="hidden text-right text-xs leading-tight text-[var(--dim)] sm:block">
              <span className="block font-bold text-[var(--text)]">{session.displayRole}</span>
              {session.email}
            </span>
          </div>
          {searchResults && (
            <div className="border-t border-[var(--border)] px-4 py-2" role="status" aria-label="Search results">
              {searchResults.dishes.length + searchResults.tables.length + searchResults.orders.length + searchResults.customers.length === 0 && (
                <p className="text-sm text-[var(--dim)]">No matches for “{search.trim()}”.</p>
              )}
              <div className="flex flex-wrap gap-2">
                {searchResults.dishes.map((d) => (
                  <button key={`d${d.id}`} type="button" onClick={() => go("pos")} className="rounded-full bg-[var(--surface-alt)] px-3 py-1.5 text-sm font-semibold">Dish: {d.name}</button>
                ))}
                {searchResults.tables.map((t) => (
                  <button key={`t${t.id}`} type="button" onClick={() => go("qr")} className="rounded-full bg-[var(--surface-alt)] px-3 py-1.5 text-sm font-semibold">Table: {t.label} · {t.code}</button>
                ))}
                {searchResults.orders.map((o) => (
                  <button key={`o${o.id}`} type="button" onClick={() => go("orders")} className="rounded-full bg-[var(--surface-alt)] px-3 py-1.5 text-sm font-semibold">Order #{o.id} · {o.tableLabel}</button>
                ))}
                {searchResults.customers.map((c) => (
                  <button key={`c${c.id}`} type="button" onClick={() => go("customers")} className="rounded-full bg-[var(--surface-alt)] px-3 py-1.5 text-sm font-semibold">Customer: {c.name}</button>
                ))}
              </div>
            </div>
          )}
          <div className="px-4 pb-2 md:hidden">
            <select
              aria-label="Select branch"
              value={branchSel}
              onChange={(e) => setBranchSel(e.target.value)}
              className="w-full rounded-full border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm font-semibold"
            >
              <option value="all">{raw?.profile.name || "All branches"}</option>
              {raw?.branches.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
          </div>
        </header>

        {session.notice && !noticeDismissed && (
          <div className="border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-100" role="status">
            <div className="mx-auto flex max-w-5xl items-start gap-2">
              <p className="flex-1">{session.notice}</p>
              <button type="button" aria-label="Dismiss sign-in notice" onClick={() => setNoticeDismissed(true)} className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-amber-100 dark:bg-amber-900">
                <X size={14} aria-hidden />
              </button>
            </div>
          </div>
        )}
        {sbOnline === false && (
          <div className="border-b border-red-200 bg-red-50 px-4 py-2.5 text-sm font-medium text-red-800 dark:border-red-900 dark:bg-red-950/50 dark:text-red-100" role="alert">
            <p className="mx-auto max-w-5xl">
              Offline — Supabase is unreachable. You are seeing the last synced data; everything keeps working
              locally and will sync to Supabase when the connection returns.
            </p>
          </div>
        )}
        {(syncStatus === "denied" || syncStatus === "setup-pending") && !deniedDismissed && (
          <div className="border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-100" role="status">
            <div className="mx-auto flex max-w-5xl items-start gap-2">
              <p className="flex-1">
                Supabase sync is paused: {syncMessage || "the one-time setup SQL still has to be run in the Supabase dashboard."}{" "}
                Your data is safe in ShizPOS — Settings → Supabase shows the exact SQL to copy.
              </p>
              <button type="button" aria-label="Dismiss Supabase sync notice" onClick={() => setDeniedDismissed(true)} className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-amber-100 dark:bg-amber-900">
                <X size={14} aria-hidden />
              </button>
            </div>
          </div>
        )}

        <main>
          {state.isPending && <p className="px-4 py-16 text-center text-[var(--dim)]">Loading ShizPOS…</p>}
          {state.error && (
            <div className="mx-auto max-w-xl px-4 py-16 text-center">
              <p className="font-semibold">ShizPOS could not load.</p>
              <p className="mt-1 text-sm text-[var(--dim)]">Check your connection and try again.</p>
              <button type="button" onClick={() => void state.refetch()} className="mt-4 rounded-full bg-[var(--accent)] px-5 py-2.5 font-semibold text-[var(--on-accent)]">
                Retry
              </button>
            </div>
          )}
          {raw && scoped && activeView === "overview" && <OverviewView state={scoped} />}
          {raw && scoped && activeView === "qr" && <QrTablesView state={scoped} />}
          {raw && scoped && activeView === "orders" && <OrdersView state={scoped} />}
          {raw && scoped && activeView === "pos" && (
            <PosView
              state={scoped}
              cashierName={session.name || session.email}
              canDiscount={session.role === "Admin" || session.role === "Manager"}
              canRefund={session.role === "Admin" || session.role === "Manager"}
            />
          )}
          {raw && scoped && activeView === "kitchen" && <KitchenView state={scoped} />}
          {raw && scoped && activeView === "waiter" && <WaiterView state={scoped} />}
          {raw && scoped && activeView === "menu" && (
            <div className="mx-auto max-w-3xl px-4 pb-10">
              <Section title="Menu categories"><CategoriesManager state={raw} /></Section>
              <Section title="Dishes"><DishesManager state={raw} /></Section>
            </div>
          )}
          {raw && scoped && activeView === "tables" && (
            <div className="mx-auto max-w-3xl px-4 pb-10">
              <Section title="Tables & QR codes"><TablesManager state={raw} /></Section>
            </div>
          )}
          {raw && scoped && activeView === "inventory" && <InventoryView state={raw} />}
          {raw && scoped && activeView === "suppliers" && <SuppliersView state={raw} />}
          {raw && scoped && activeView === "staff" && <StaffView state={raw} />}
          {raw && scoped && activeView === "customers" && <CustomersView state={raw} />}
          {raw && scoped && activeView === "reports" && <ReportsView state={scoped} />}
          {raw && scoped && activeView === "branches" && <BranchesView state={raw} />}
          {raw && scoped && activeView === "promotions" && <PromotionsView state={raw} />}
          {raw && scoped && activeView === "settings" && (
            <div className="mx-auto max-w-3xl px-4 pb-10">
              <Section title="Restaurant profile & settings">
                <ProfileForm key={JSON.stringify(raw.profile)} state={raw} />
              </Section>
              <Section title="Supabase — project shizpos">
                <SupabasePanel
                  syncStatus={syncStatus}
                  syncMessage={syncMessage}
                  sbOnline={sbOnline}
                  cloudState={raw}
                  onPhotosSynced={() => void queryClient.invalidateQueries({ queryKey: ["state"] })}
                />
              </Section>
              <p className="mt-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 text-sm text-[var(--dim)]">
                Signed in as <span className="font-semibold text-[var(--text)]">{session.name || session.email}</span> with the{" "}
                <span className="font-semibold text-[var(--text)]">{session.displayRole}</span> role. That role is stored on
                your ShizPOS account (or staff profile for PIN sign-in) and checked on the server — it decides which
                modules open: Cashier lands on POS Billing, Kitchen Staff on the Kitchen Display, and only Admin-level
                roles open Branch Management. Sessions expire after 8 hours, or 7 days with Remember Me. Use Sign out
                in the sidebar to switch accounts.
              </p>
            </div>
          )}
          {raw && scoped && activeView === "customermenu" && (
            <CustomerView state={scoped} initialTableId={linkedTableId} onGoSetup={() => go("tables")} />
          )}
        </main>
      </div>
    </div>
  );
}
