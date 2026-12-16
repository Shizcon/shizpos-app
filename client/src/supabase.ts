// Supabase integration for ShizPOS — project "shizpos"
// (ref whqgilebhlyaerjexejb, South Asia / Mumbai, free tier).
//
// Implemented against Supabase's official REST APIs (Auth / GoTrue,
// PostgREST for the Postgres tables, and the Storage API) so the
// integration is plain, auditable fetch calls. The anon/publishable key
// below is the project's public client identifier by design; access is
// controlled by Row Level Security policies (see SETUP_SQL), not by
// hiding it. It is never rendered in the UI. No service_role key or
// database password exists anywhere in this app.
//
// Where ShizPOS data lives in Supabase:
// - Postgres table public.shizpos_state — one row per data section
//   (profile, branches, tables, categories, menuItems, orders,
//   inventoryItems, inventoryLogs, purchaseOrders, suppliers, staff,
//   customers, promotions, payments, shifts, meta), data as jsonb.
// - Postgres table public.shizpos_accounts — one row per signed-in
//   account, holding its ShizPOS role (read at sign-in, never picked
//   in the UI).
// - Storage bucket "shizpos-photos" (public) — dish photos under
//   dishes/, the restaurant logo under logo/.
// - Supabase Auth — email/password sign-in, registration, reset emails.
//
// The tables and policies are created by running SETUP_SQL once in the
// Supabase dashboard SQL editor (Settings → Supabase shows it copyable).
// Until that one step is done, sign-in falls back to the server-verified
// ShizPOS account and sync reports "setup pending" — never a fake success.

import type { State } from "./lib";

const SB = {
  url: "https://whqgilebhlyaerjexejb.supabase.co",
  anonKey:
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6IndocWdpbGViaGx5YWVyamV4ZWpiIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTcwMDIyMzEsImV4cCI6MjExMjU3ODIzMX0.cbWMuCt6HKnoI5tPTr3Ey6FuvauPCFxa7Z-4JeBaij8",
};

export const SB_PROJECT_REF = "whqgilebhlyaerjexejb";
export const SB_PROJECT_NAME = "shizpos";
export const SB_PHOTOS_BUCKET = "shizpos-photos";
export const SB_PUBLIC_PHOTOS_PREFIX = `${SB.url}/storage/v1/object/public/${SB_PHOTOS_BUCKET}/`;

const AUTH_STORE_KEY = "shizpos-sb-auth";
const CACHE_KEY = "shizpos-cache";
const LEGACY_CACHE_KEY = "shizpos-fb-cache";
const CLIENT_ID_KEY = "shizpos-client-id";

export function clientId(): string {
  try {
    let id = sessionStorage.getItem(CLIENT_ID_KEY);
    if (!id) {
      id = `c-${Math.random().toString(36).slice(2, 10)}`;
      sessionStorage.setItem(CLIENT_ID_KEY, id);
    }
    return id;
  } catch {
    return "c-anon";
  }
}

export class SbError extends Error {
  code: string;
  /** The setup SQL has not been run in the dashboard yet (tables missing). */
  setupPending: boolean;
  /** The request never reached Supabase (offline / network failure). */
  network: boolean;
  constructor(message: string, code = "", opts?: { network?: boolean }) {
    super(message);
    this.name = "SbError";
    this.code = code;
    this.setupPending = code === "SETUP_PENDING";
    this.network = !!opts?.network;
  }
}

export interface SbAuth {
  uid: string;
  email: string;
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
}

export interface SbAccount {
  email: string;
  name: string;
  role: string;
  branchId?: number | null;
}

function storeAuth(auth: SbAuth | null) {
  try {
    if (auth) localStorage.setItem(AUTH_STORE_KEY, JSON.stringify(auth));
    else localStorage.removeItem(AUTH_STORE_KEY);
  } catch {
    // Storage unavailable; the session still works in memory via the app session.
  }
}

export function loadStoredAuth(): SbAuth | null {
  try {
    const raw = localStorage.getItem(AUTH_STORE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SbAuth;
    if (parsed && typeof parsed.uid === "string" && typeof parsed.refreshToken === "string") return parsed;
    return null;
  } catch {
    return null;
  }
}

function sbHeaders(token?: string): Record<string, string> {
  return {
    apikey: SB.anonKey,
    Authorization: `Bearer ${token ?? SB.anonKey}`,
    "Content-Type": "application/json",
  };
}

async function sbFetch(path: string, init: RequestInit, token?: string): Promise<Response> {
  try {
    return await fetch(`${SB.url}${path}`, {
      ...init,
      headers: { ...sbHeaders(token), ...(init.headers as Record<string, string> | undefined) },
    });
  } catch {
    throw new SbError("Supabase could not be reached. Check your internet connection.", "", { network: true });
  }
}

interface AuthErrorBody {
  code?: string;
  msg?: string;
  message?: string;
  error?: string;
  error_description?: string;
}

function friendlyAuthError(code: string, fallback: string): string {
  switch (code) {
    case "invalid_credentials":
      return "Supabase rejected this email or password.";
    case "email_not_confirmed":
      return "This Supabase account's email is not confirmed yet — open the confirmation email Supabase sent and click the link, then sign in.";
    case "user_already_exists":
    case "email_exists":
      return "An account with this email already exists in Supabase. Sign in instead.";
    case "weak_password":
      return "Password is too weak for Supabase — use at least 6 characters.";
    case "validation_failed":
      return "That email address is not valid.";
    case "over_email_send_rate_limit":
    case "over_request_rate_limit":
      return "Too many attempts — Supabase has paused this for a while. Try again later.";
    case "signup_disabled":
      return "Sign-up is disabled in the Supabase project (Authentication → Providers).";
    default:
      return fallback;
  }
}

interface TokenResponse {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  user: { id: string; email?: string; user_metadata?: Record<string, unknown> };
}

function toAuth(data: TokenResponse): SbAuth {
  const auth: SbAuth = {
    uid: data.user.id,
    email: data.user.email ?? "",
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresAt: Date.now() + Number(data.expires_in ?? 3600) * 1000,
  };
  storeAuth(auth);
  return auth;
}

async function authCall<T>(path: string, body: Record<string, unknown>): Promise<T> {
  const res = await sbFetch(path, { method: "POST", body: JSON.stringify(body) });
  const data = (await res.json().catch(() => null)) as (T & AuthErrorBody) | null;
  if (!res.ok || !data) {
    const code = data?.code ?? data?.error ?? `HTTP_${res.status}`;
    const fallback = data?.msg ?? data?.message ?? data?.error_description ?? `Supabase sign-in failed (${code}).`;
    throw new SbError(friendlyAuthError(code, fallback), code);
  }
  return data;
}

async function refreshAuth(stored: SbAuth): Promise<SbAuth> {
  const data = await authCall<TokenResponse>("/auth/v1/token?grant_type=refresh_token", {
    refresh_token: stored.refreshToken,
  }).catch((e: unknown) => {
    if (e instanceof SbError && !e.network) storeAuth(null);
    throw e;
  });
  return toAuth({ ...data, user: { ...data.user, email: data.user.email ?? stored.email } });
}

/** Returns a signed-in Supabase auth with a fresh access token, or null
 * when no Supabase session exists on this device. */
export async function currentAuth(): Promise<SbAuth | null> {
  const stored = loadStoredAuth();
  if (!stored) return null;
  if (stored.expiresAt > Date.now() + 60_000) return stored;
  try {
    return await refreshAuth(stored);
  } catch {
    return null;
  }
}

export function sbSignOut() {
  const stored = loadStoredAuth();
  storeAuth(null);
  if (stored) {
    // Best effort: revoke the refresh token server-side too.
    void sbFetch("/auth/v1/logout", { method: "POST" }, stored.accessToken).catch(() => null);
  }
}

const SETUP_PENDING_MESSAGE =
  "Supabase sign-in worked, but the ShizPOS tables do not exist in the project yet. Run the setup SQL once in the Supabase dashboard (SQL Editor) — Settings → Supabase in this app shows the exact SQL to copy.";

async function readAccountRow(uid: string, token: string): Promise<SbAccount | null> {
  const res = await sbFetch(
    `/rest/v1/shizpos_accounts?id=eq.${encodeURIComponent(uid)}&select=email,name,role,branch_id`,
    { method: "GET" },
    token,
  );
  if (res.status === 404) throw new SbError(SETUP_PENDING_MESSAGE, "SETUP_PENDING");
  if (res.status === 401 || res.status === 403) {
    throw new SbError(
      "Supabase is signed in, but the database policies do not allow reading the ShizPOS account record yet. Run the setup SQL from Settings → Supabase in the dashboard SQL editor.",
      "PERMISSION_DENIED",
    );
  }
  if (!res.ok) throw new SbError(`Could not read the Supabase account record (HTTP ${res.status}).`, "REST_READ");
  const rows = (await res.json().catch(() => null)) as
    | { email: string; name: string; role: string; branch_id: number | null }[]
    | null;
  const row = rows?.[0];
  if (!row || typeof row.role !== "string") return null;
  return { email: row.email ?? "", name: row.name ?? "", role: row.role, branchId: row.branch_id ?? null };
}

async function writeAccountRow(uid: string, token: string, account: SbAccount): Promise<void> {
  const res = await sbFetch(
    "/rest/v1/shizpos_accounts",
    {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify({
        id: uid,
        email: account.email,
        name: account.name,
        role: account.role,
        branch_id: account.branchId ?? null,
        updated_at: new Date().toISOString(),
      }),
    },
    token,
  );
  if (res.status === 404) throw new SbError(SETUP_PENDING_MESSAGE, "SETUP_PENDING");
  if (res.status === 401 || res.status === 403) {
    throw new SbError(
      "Your Supabase account exists, but its ShizPOS role record could not be saved: the database policies refused the write. Run the setup SQL from Settings → Supabase in the dashboard SQL editor, then sign in again.",
      "PERMISSION_DENIED",
    );
  }
  if (!res.ok) throw new SbError(`Could not save the Supabase account record (HTTP ${res.status}).`, "REST_WRITE");
}

export interface SbSignInResult {
  auth: SbAuth;
  account: SbAccount;
}

/** Email/password sign-in against Supabase Auth. The role is read from
 * public.shizpos_accounts — never from the UI. If the account row is
 * missing but registration stored name/role in the user's metadata
 * (email-confirmation flow), the row is created from that metadata. */
export async function sbSignIn(email: string, password: string): Promise<SbSignInResult> {
  const data = await authCall<TokenResponse>("/auth/v1/token?grant_type=password", { email, password });
  const auth = toAuth(data);
  let account = await readAccountRow(auth.uid, auth.accessToken);
  if (!account) {
    const meta = data.user.user_metadata ?? {};
    if (typeof meta.role === "string" && meta.role) {
      account = {
        email: auth.email,
        name: typeof meta.name === "string" ? meta.name : "",
        role: meta.role,
        branchId: null,
      };
      await writeAccountRow(auth.uid, auth.accessToken, account);
    }
  }
  if (!account) {
    throw new SbError(
      "This Supabase account has no ShizPOS role record in shizpos_accounts yet. Register the restaurant from the Register tab, or ask your Super Admin to add the record.",
      "NO_ROLE_RECORD",
    );
  }
  return { auth, account };
}

/** Creates a Supabase Auth user and stores its role record in
 * public.shizpos_accounts. When the project requires email confirmation,
 * Supabase returns no session: that is reported as
 * EMAIL_CONFIRMATION_PENDING (the name/role ride in user metadata and
 * the account row is created at first confirmed sign-in). */
export async function sbRegister(args: {
  email: string;
  password: string;
  name: string;
  role: string;
}): Promise<SbSignInResult> {
  const data = await authCall<Partial<TokenResponse> & { id?: string }>("/auth/v1/signup", {
    email: args.email,
    password: args.password,
    data: { name: args.name, role: args.role },
  });
  if (!data.access_token || !data.user) {
    throw new SbError(
      "Supabase created the account and sent a confirmation email. Open it, click the link, then sign in — your role record is created automatically at that first sign-in.",
      "EMAIL_CONFIRMATION_PENDING",
    );
  }
  const auth = toAuth(data as TokenResponse);
  const account: SbAccount = { email: args.email, name: args.name, role: args.role, branchId: null };
  await writeAccountRow(auth.uid, auth.accessToken, account);
  return { auth, account };
}

/** Sends a Supabase password-reset email. Resolves only when Supabase
 * accepts the request; it never pretends an email was sent. */
export async function sbSendPasswordReset(email: string): Promise<void> {
  await authCall("/auth/v1/recover", { email });
}

export interface SupabaseProbe {
  reachable: boolean;
  /** Email/password provider enabled in Supabase Auth. */
  authEnabled: boolean;
  googleEnabled: boolean;
  /** exists = setup SQL has been run; missing = tables not created yet. */
  tables: "exists" | "missing" | "unreachable";
  bucket: "exists" | "missing" | "unreachable";
}

/** Probes the live Supabase project without any user credentials and
 * classifies what answers — used for the honest status in the app. */
export async function probeSupabase(): Promise<SupabaseProbe> {
  let reachable = false;
  let authEnabled = false;
  let googleEnabled = false;
  try {
    const res = await sbFetch("/auth/v1/settings", { method: "GET" });
    reachable = res.status > 0;
    if (res.ok) {
      const data = (await res.json().catch(() => null)) as {
        external?: { email?: boolean; google?: boolean };
      } | null;
      authEnabled = data?.external?.email === true;
      googleEnabled = data?.external?.google === true;
    }
  } catch {
    return { reachable: false, authEnabled: false, googleEnabled: false, tables: "unreachable", bucket: "unreachable" };
  }
  let tables: SupabaseProbe["tables"] = "unreachable";
  try {
    const res = await sbFetch("/rest/v1/shizpos_state?select=section&limit=1", { method: "GET" });
    if (res.ok || res.status === 401 || res.status === 403) tables = "exists";
    else if (res.status === 404) tables = "missing";
  } catch {
    tables = "unreachable";
  }
  let bucket: SupabaseProbe["bucket"] = "unreachable";
  try {
    const res = await sbFetch(`/storage/v1/object/list/${SB_PHOTOS_BUCKET}`, {
      method: "POST",
      body: JSON.stringify({ prefix: "", limit: 1 }),
    });
    if (res.ok) bucket = "exists";
    else if (res.status === 404 || res.status === 400) bucket = "missing";
  } catch {
    bucket = "unreachable";
  }
  return { reachable, authEnabled, googleEnabled, tables, bucket };
}

// ---------------------------------------------------------------------------
// Database sync into public.shizpos_state
// ---------------------------------------------------------------------------

export type SyncStatus =
  | "idle"
  | "syncing"
  | "synced"
  | "no-auth"
  | "denied"
  | "setup-pending"
  | "offline"
  | "error";

/** Builds the section snapshot from the app state. Staff PINs are never
 * synced. The accounts table is managed by the auth functions above and
 * is never overwritten by a state push. */
export function buildSnapshot(state: State): Record<string, unknown> {
  return {
    profile: state.profile,
    branches: state.branches,
    tables: state.tables,
    categories: state.categories,
    menuItems: state.menuItems,
    orders: state.orders,
    inventoryItems: state.inventoryItems,
    inventoryLogs: state.inventoryLogs,
    purchaseOrders: state.purchaseOrders,
    suppliers: state.suppliers,
    staff: state.staff.map((s) => ({ ...s, pin: undefined })),
    customers: state.customers,
    promotions: state.promotions,
    payments: state.payments,
    shifts: state.shifts,
    meta: {
      updatedAt: Date.now(),
      clientId: clientId(),
      orderCount: state.orders.length,
      tableCount: state.tables.length,
    },
  };
}

/** Pushes the current app state into Supabase Postgres (one upserted row
 * per section) with the signed-in user's token. Returns what actually
 * happened — never a fake success. */
export async function pushStateToSupabase(state: State): Promise<{ status: SyncStatus; message: string }> {
  const auth = await currentAuth();
  if (!auth) {
    return {
      status: "no-auth",
      message: "Not signed in with Supabase — data is stored in ShizPOS only until a Supabase session exists.",
    };
  }
  const snapshot = buildSnapshot(state);
  const now = new Date().toISOString();
  const rows = Object.entries(snapshot).map(([section, data]) => ({
    section,
    data,
    updated_at: now,
    updated_by: auth.uid,
  }));
  let res: Response;
  try {
    res = await sbFetch(
      "/rest/v1/shizpos_state",
      {
        method: "POST",
        headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
        body: JSON.stringify(rows),
      },
      auth.accessToken,
    );
  } catch (e) {
    if (e instanceof SbError && e.network) {
      return { status: "offline", message: "Supabase is unreachable — changes are kept locally and will sync later." };
    }
    throw e;
  }
  if (res.status === 404) {
    return {
      status: "setup-pending",
      message:
        "Supabase tables do not exist yet, so nothing could sync. Run the setup SQL once in the Supabase dashboard SQL editor — Settings → Supabase shows the exact SQL. Your data is safe in ShizPOS meanwhile.",
    };
  }
  if (res.status === 401 || res.status === 403) {
    return {
      status: "denied",
      message:
        "Supabase refused the sync write (Row Level Security). Run the setup SQL from Settings → Supabase in the dashboard SQL editor so the policies allow signed-in staff.",
    };
  }
  if (!res.ok) return { status: "error", message: `Supabase sync failed (HTTP ${res.status}).` };
  saveCache(state);
  return { status: "synced", message: "Synced to Supabase Postgres (shizpos_state)." };
}

export interface RemoteMeta {
  updatedAt: number;
  clientId: string;
  orderCount: number;
  tableCount: number;
}

/** Watches the meta section in Supabase (polled every 15 seconds with the
 * signed-in user's token) and reports connectivity. Calls onRemote when
 * another device pushes a newer snapshot. */
export function subscribeSupabaseSync(args: {
  onRemote: (meta: RemoteMeta) => void;
  onConnection: (connected: boolean) => void;
}): () => void {
  let closed = false;
  const tick = async () => {
    if (closed) return;
    try {
      const auth = await currentAuth();
      if (!auth) {
        const res = await sbFetch("/auth/v1/health", { method: "GET" });
        if (!closed) args.onConnection(res.ok);
        return;
      }
      const res = await sbFetch(
        "/rest/v1/shizpos_state?section=eq.meta&select=data",
        { method: "GET" },
        auth.accessToken,
      );
      if (closed) return;
      // A 404 here means the setup SQL has not run yet — Supabase itself
      // is still reachable, so that counts as connected.
      args.onConnection(res.status > 0);
      if (!res.ok) return;
      const rows = (await res.json().catch(() => null)) as { data?: RemoteMeta }[] | null;
      const meta = rows?.[0]?.data;
      if (meta && typeof meta.updatedAt === "number") args.onRemote(meta);
    } catch {
      if (!closed) args.onConnection(false);
    }
  };
  void tick();
  const timer = window.setInterval(() => void tick(), 15_000);
  return () => {
    closed = true;
    window.clearInterval(timer);
  };
}

// ---------------------------------------------------------------------------
// Offline cache (last state that was on screen / synced)
// ---------------------------------------------------------------------------

export function saveCache(state: State) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ savedAt: Date.now(), state }));
  } catch {
    // Cache is best-effort.
  }
}

export function loadCache(): { savedAt: number; state: State } | null {
  try {
    // Falls back to the pre-Supabase cache key so an existing device keeps
    // its offline copy across the shift.
    const raw = localStorage.getItem(CACHE_KEY) ?? localStorage.getItem(LEGACY_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { savedAt: number; state: State };
    if (parsed && parsed.state && Array.isArray(parsed.state.orders)) return parsed;
    return null;
  } catch {
    return null;
  }
}

/** Real Supabase round-trip test used by Settings → Supabase: writes a
 * small test row into shizpos_state, reads it back, deletes it, and
 * reports exactly what happened. */
export async function runRoundTripTest(): Promise<{ ok: boolean; message: string }> {
  const auth = await currentAuth();
  if (!auth) {
    return { ok: false, message: "Sign in with your Supabase email and password first — the test needs an authenticated user." };
  }
  const stamp = Date.now();
  let write: Response;
  try {
    write = await sbFetch(
      "/rest/v1/shizpos_state",
      {
        method: "POST",
        headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
        body: JSON.stringify([
          { section: "connection_test", data: { at: stamp, by: auth.email, clientId: clientId() }, updated_at: new Date().toISOString(), updated_by: auth.uid },
        ]),
      },
      auth.accessToken,
    );
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Supabase could not be reached." };
  }
  if (write.status === 404) {
    return {
      ok: false,
      message:
        "The shizpos_state table does not exist yet. Run the setup SQL below once in the Supabase dashboard SQL editor, then run the test again.",
    };
  }
  if (write.status === 401 || write.status === 403) {
    return {
      ok: false,
      message:
        "The test write was refused by Row Level Security. Run the setup SQL below in the dashboard SQL editor so signed-in staff may write, then test again.",
    };
  }
  if (!write.ok) return { ok: false, message: `Supabase write failed (HTTP ${write.status}).` };
  const read = await sbFetch(
    "/rest/v1/shizpos_state?section=eq.connection_test&select=data",
    { method: "GET" },
    auth.accessToken,
  );
  if (!read.ok) return { ok: false, message: `Supabase read-back failed (HTTP ${read.status}).` };
  const rows = (await read.json().catch(() => null)) as { data?: { at?: number } }[] | null;
  if (rows?.[0]?.data?.at !== stamp) return { ok: false, message: "Supabase read-back did not match the value just written." };
  await sbFetch("/rest/v1/shizpos_state?section=eq.connection_test", { method: "DELETE" }, auth.accessToken).catch(
    () => null,
  );
  return {
    ok: true,
    message: `Round-trip verified: wrote and read back a test row in shizpos_state at ${new Date(stamp).toLocaleTimeString()}.`,
  };
}

// ---------------------------------------------------------------------------
// Storage photos (bucket shizpos-photos)
// ---------------------------------------------------------------------------

/** Uploads one image to the shizpos-photos bucket and returns its public
 * URL (the bucket is public, so the guest QR menu can display menu
 * photos without a Supabase session). Throws an SbError saying exactly
 * why an upload could not happen. */
export async function uploadImageToStorage(objectPath: string, blob: Blob): Promise<string> {
  const auth = await currentAuth();
  if (!auth) throw new SbError("Sign in with a Supabase account first — photo sync needs a Supabase session.", "NO_AUTH");
  let res: Response;
  try {
    res = await fetch(`${SB.url}/storage/v1/object/${SB_PHOTOS_BUCKET}/${objectPath}`, {
      method: "POST",
      headers: {
        apikey: SB.anonKey,
        Authorization: `Bearer ${auth.accessToken}`,
        "Content-Type": blob.type || "application/octet-stream",
        "x-upsert": "true",
      },
      body: blob,
    });
  } catch {
    throw new SbError("Supabase Storage could not be reached.", "", { network: true });
  }
  if (res.status === 404) {
    throw new SbError(
      `The ${SB_PHOTOS_BUCKET} bucket was not found. Run the setup SQL from Settings → Supabase (it creates the bucket and its policies), then sync again.`,
      "BUCKET_NOT_FOUND",
    );
  }
  if (res.status === 400 || res.status === 401 || res.status === 403) {
    throw new SbError(
      "Supabase Storage refused the upload — the bucket has no upload policy for signed-in staff yet. Run the setup SQL from Settings → Supabase in the dashboard SQL editor, then sync again.",
      "PERMISSION_DENIED",
    );
  }
  if (!res.ok) throw new SbError(`Supabase Storage upload failed (HTTP ${res.status}).`, "STORAGE_WRITE");
  return `${SB_PUBLIC_PHOTOS_PREFIX}${objectPath}`;
}

export interface PhotoSyncResult {
  uploaded: number;
  failed: number;
  message: string;
}

/** Copies every dish photo and the restaurant logo that are not on
 * Supabase Storage yet into the shizpos-photos bucket, recording each
 * public URL through the callbacks (which persist it on the server).
 * Photos already on Supabase are skipped; a photo whose recorded URL
 * still points at the old Firebase bucket is copied across too. */
export async function syncPhotosToStorage(
  state: State,
  handlers: { onDish: (id: number, url: string) => Promise<void>; onLogo: (url: string) => Promise<void> },
): Promise<PhotoSyncResult> {
  const auth = await currentAuth();
  if (!auth) {
    return { uploaded: 0, failed: 0, message: "Sign in with a Supabase email account first — photo sync needs a Supabase session." };
  }
  const onSupabase = (url: string | null | undefined) => !!url && url.startsWith(SB_PUBLIC_PHOTOS_PREFIX);
  const jobs: { fetchUrl: string; path: string; done: (url: string) => Promise<void> }[] = [];
  for (const dish of state.menuItems) {
    if (dish.imageUrl && !onSupabase(dish.storageImageUrl)) {
      jobs.push({
        fetchUrl: dish.imageUrl,
        path: `dishes/${dish.id}`,
        done: (url) => handlers.onDish(dish.id, url),
      });
    }
  }
  if (state.profile.logoUrl && !onSupabase(state.profile.logoStorageUrl)) {
    jobs.push({ fetchUrl: state.profile.logoUrl, path: "logo/logo", done: handlers.onLogo });
  }
  if (jobs.length === 0) {
    return { uploaded: 0, failed: 0, message: "Every photo is already on Supabase Storage." };
  }
  let uploaded = 0;
  let failed = 0;
  let lastError = "";
  for (const job of jobs) {
    try {
      const res = await fetch(job.fetchUrl);
      if (!res.ok) throw new Error(`Could not read the stored photo (HTTP ${res.status}).`);
      const blob = await res.blob();
      const ext = blob.type.includes("png") ? "png" : blob.type.includes("webp") ? "webp" : "jpg";
      const url = await uploadImageToStorage(`${job.path}.${ext}`, blob);
      await job.done(url);
      uploaded += 1;
    } catch (e) {
      failed += 1;
      lastError = e instanceof Error ? e.message : "Upload failed.";
    }
  }
  if (uploaded > 0 && failed === 0) {
    return { uploaded, failed, message: `${uploaded} photo${uploaded === 1 ? "" : "s"} copied to Supabase Storage (${SB_PHOTOS_BUCKET}).` };
  }
  if (uploaded > 0) {
    return { uploaded, failed, message: `${uploaded} copied, ${failed} failed. ${lastError}` };
  }
  return { uploaded, failed, message: lastError || "No photos could be copied to Supabase Storage." };
}

/** The exact one-time setup SQL for the Supabase dashboard SQL editor.
 * Idempotent: running it again changes nothing and deletes no data.
 * The same text ships as supabase/setup.sql in the app package. */
export const SETUP_SQL = `-- ShizPOS on Supabase — one-time setup (project "shizpos").
-- Run this once in the Supabase dashboard: SQL Editor -> New query -> paste -> Run.
-- Safe to run again: every statement is idempotent and nothing is deleted.

create extension if not exists pgcrypto;

-- One row per signed-in account; holds the ShizPOS role read at sign-in.
create table if not exists public.shizpos_accounts (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null default '',
  name text not null default '',
  role text not null default 'Restaurant Owner'
    check (role in ('Super Admin', 'Restaurant Owner', 'Branch Manager',
                    'Cashier', 'Waiter', 'Kitchen Staff', 'Inventory Manager')),
  branch_id integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- One row per data section (profile, tables, menuItems, orders, ...),
-- the section's records as jsonb. Written by signed-in staff devices.
create table if not exists public.shizpos_state (
  section text primary key,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id)
);

alter table public.shizpos_accounts enable row level security;
alter table public.shizpos_state enable row level security;

grant select, insert, update, delete on public.shizpos_accounts to authenticated;
grant select, insert, update, delete on public.shizpos_state to authenticated;
grant select on public.shizpos_state to anon;

-- The caller's ShizPOS role, without RLS recursion on the accounts table.
create or replace function public.shizpos_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role from public.shizpos_accounts where id = auth.uid()
$$;
revoke all on function public.shizpos_role() from public;
grant execute on function public.shizpos_role() to authenticated;

-- Accounts: read your own record (owners/admins read all), create and
-- update only your own. Only owners/admins may change someone's role.
drop policy if exists "shizpos_accounts_select" on public.shizpos_accounts;
create policy "shizpos_accounts_select" on public.shizpos_accounts
  for select to authenticated
  using (id = auth.uid() or public.shizpos_role() in ('Super Admin', 'Restaurant Owner'));

drop policy if exists "shizpos_accounts_insert" on public.shizpos_accounts;
create policy "shizpos_accounts_insert" on public.shizpos_accounts
  for insert to authenticated
  with check (id = auth.uid());

drop policy if exists "shizpos_accounts_update" on public.shizpos_accounts;
create policy "shizpos_accounts_update" on public.shizpos_accounts
  for update to authenticated
  using (id = auth.uid() or public.shizpos_role() in ('Super Admin', 'Restaurant Owner'))
  with check (id = auth.uid() or public.shizpos_role() in ('Super Admin', 'Restaurant Owner'));

-- State: signed-in staff with a ShizPOS account read and write every
-- section. Guests (anon) may read only the public menu sections, so a
-- QR menu can load without an account; orders and money sections are
-- never readable without sign-in.
drop policy if exists "shizpos_state_staff_all" on public.shizpos_state;
create policy "shizpos_state_staff_all" on public.shizpos_state
  for all to authenticated
  using (public.shizpos_role() is not null)
  with check (public.shizpos_role() is not null);

drop policy if exists "shizpos_state_public_menu" on public.shizpos_state;
create policy "shizpos_state_public_menu" on public.shizpos_state
  for select to anon
  using (section in ('profile', 'branches', 'tables', 'categories', 'menuItems', 'promotions'));

-- Photos bucket (public menu pictures) + its policies: anyone may view,
-- only signed-in staff with a ShizPOS account may upload/replace/delete.
insert into storage.buckets (id, name, public)
values ('shizpos-photos', 'shizpos-photos', true)
on conflict (id) do update set public = true;

drop policy if exists "shizpos_photos_public_read" on storage.objects;
create policy "shizpos_photos_public_read" on storage.objects
  for select to public
  using (bucket_id = 'shizpos-photos');

drop policy if exists "shizpos_photos_staff_insert" on storage.objects;
create policy "shizpos_photos_staff_insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'shizpos-photos' and public.shizpos_role() is not null);

drop policy if exists "shizpos_photos_staff_update" on storage.objects;
create policy "shizpos_photos_staff_update" on storage.objects
  for update to authenticated
  using (bucket_id = 'shizpos-photos' and public.shizpos_role() is not null)
  with check (bucket_id = 'shizpos-photos' and public.shizpos_role() is not null);

drop policy if exists "shizpos_photos_staff_delete" on storage.objects;
create policy "shizpos_photos_staff_delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'shizpos-photos' and public.shizpos_role() is not null);
`;
