import { useEffect, useState } from "react";
import {
  CheckCircle2,
  CloudOff,
  Copy,
  DatabaseBackup,
  FlaskConical,
  Loader2,
  RefreshCw,
  Upload,
  XCircle,
} from "lucide-react";
import { api } from "./api";
import {
  SB_PHOTOS_BUCKET,
  SB_PROJECT_NAME,
  SB_PROJECT_REF,
  SB_PUBLIC_PHOTOS_PREFIX,
  SETUP_SQL,
  buildSnapshot,
  loadStoredAuth,
  probeSupabase,
  runRoundTripTest,
  syncPhotosToStorage,
  type SupabaseProbe,
  type SyncStatus,
} from "./supabase";
import { downloadText, toCsv, type State } from "./lib";

export interface SupabasePanelProps {
  syncStatus: SyncStatus;
  syncMessage: string;
  sbOnline: boolean | null;
  cloudState: State;
  onPhotosSynced: () => void;
}

const SYNC_LABEL: Record<SyncStatus, string> = {
  idle: "Waiting for the first sync…",
  syncing: "Syncing to Supabase…",
  synced: "Synced — ShizPOS data is live in Supabase Postgres (shizpos_state).",
  "no-auth": "Local only — sign in with a Supabase email account to sync.",
  denied: "Sync refused by the database policies (run the setup SQL below).",
  "setup-pending": "Tables not created yet — run the one-time setup SQL below.",
  offline: "Offline — Supabase unreachable, working from local data.",
  error: "Last sync attempt failed.",
};

const LAST_BACKUP_KEY = "shizpos-last-backup";

function SqlBlock() {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(SETUP_SQL);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  };
  return (
    <div className="mt-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-bold">One-time setup SQL — Supabase dashboard → SQL Editor</p>
        <button
          type="button"
          onClick={() => void copy()}
          className="inline-flex items-center gap-1.5 rounded-full bg-[var(--surface-alt)] px-3 py-1.5 text-sm font-semibold"
        >
          <Copy size={14} aria-hidden /> {copied ? "Copied" : "Copy SQL"}
        </button>
      </div>
      <pre className="mt-2 max-h-80 overflow-auto rounded-xl bg-[#0a2540] p-3 text-[11px] leading-relaxed text-slate-100">
        {SETUP_SQL}
      </pre>
    </div>
  );
}

export function SupabasePanel({ syncStatus, syncMessage, sbOnline, cloudState, onPhotosSynced }: SupabasePanelProps) {
  const [probe, setProbe] = useState<SupabaseProbe | null>(null);
  const [probing, setProbing] = useState(false);
  const [test, setTest] = useState<{ ok: boolean; message: string } | null>(null);
  const [testing, setTesting] = useState(false);
  const [photoSync, setPhotoSync] = useState<{ ok: boolean; message: string } | null>(null);
  const [photoSyncing, setPhotoSyncing] = useState(false);
  const [lastBackup, setLastBackup] = useState<string | null>(() => {
    try {
      return localStorage.getItem(LAST_BACKUP_KEY);
    } catch {
      return null;
    }
  });
  const sbUser = loadStoredAuth();

  const onSupabase = (url: string | null | undefined) => !!url && url.startsWith(SB_PUBLIC_PHOTOS_PREFIX);
  const dishesWithPhotos = cloudState.menuItems.filter((m) => m.imageUrl).length;
  const dishesOnStorage = cloudState.menuItems.filter((m) => onSupabase(m.storageImageUrl)).length;
  const logoOnStorage = onSupabase(cloudState.profile.logoStorageUrl);
  const photosPending =
    cloudState.menuItems.filter((m) => m.imageUrl && !onSupabase(m.storageImageUrl)).length +
    (cloudState.profile.logoUrl && !logoOnStorage ? 1 : 0);

  const runProbe = async () => {
    setProbing(true);
    try {
      setProbe(await probeSupabase());
    } finally {
      setProbing(false);
    }
  };

  useEffect(() => {
    void runProbe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const runTest = async () => {
    setTesting(true);
    setTest(null);
    try {
      setTest(await runRoundTripTest());
    } catch (e) {
      setTest({ ok: false, message: e instanceof Error ? e.message : "The round-trip test failed." });
    } finally {
      setTesting(false);
    }
  };

  const runPhotoSync = async () => {
    setPhotoSyncing(true);
    setPhotoSync(null);
    try {
      const result = await syncPhotosToStorage(cloudState, {
        onDish: async (id, url) => {
          await api.setDishStorageUrl({ id, url });
        },
        onLogo: async (url) => {
          await api.setLogoStorageUrl({ url });
        },
      });
      setPhotoSync({ ok: result.failed === 0, message: result.message });
      if (result.uploaded > 0) onPhotosSynced();
    } catch (e) {
      setPhotoSync({ ok: false, message: e instanceof Error ? e.message : "Photo sync failed." });
    } finally {
      setPhotoSyncing(false);
    }
  };

  const markBackupDone = () => {
    const stamp = new Date().toISOString();
    try {
      localStorage.setItem(LAST_BACKUP_KEY, stamp);
    } catch {
      // Reminder is best-effort.
    }
    setLastBackup(stamp);
  };

  const dateTag = () => new Date().toISOString().slice(0, 10);

  /** Full backup: every section exactly as synced to Supabase (staff PINs
   * excluded), so the restaurant's records survive outside the free plan. */
  const downloadJsonBackup = () => {
    const payload = {
      app: "ShizPOS",
      exportedAt: new Date().toISOString(),
      supabaseProject: SB_PROJECT_REF,
      data: buildSnapshot(cloudState),
    };
    downloadText(`shizpos-backup-${dateTag()}.json`, JSON.stringify(payload, null, 2), "application/json");
    markBackupDone();
  };

  const csvSections: { label: string; file: string; headers: string[]; rows: (string | number)[][] }[] = [
    {
      label: "Orders CSV",
      file: "orders",
      headers: ["Order", "Table", "Type", "Status", "Customer", "Items", "Discount", "Tax", "Paid", "Payment", "Placed"],
      rows: cloudState.orders.map((o) => [
        o.id,
        o.tableLabel,
        o.orderType,
        o.status,
        o.customerName,
        o.items.map((i) => `${i.qty} x ${i.name}`).join("; "),
        o.discount,
        o.taxAmount,
        o.amountPaid,
        o.paymentMethod,
        o.createdAt,
      ]),
    },
    {
      label: "Menu CSV",
      file: "menu",
      headers: ["Dish", "Category", "Quantity", "Amount (Rs)", "Available", "Description"],
      rows: cloudState.menuItems.map((m) => [
        m.name,
        cloudState.categories.find((c) => c.id === m.categoryId)?.name ?? "",
        m.quantity,
        m.price,
        m.available ? "Yes" : "No",
        m.description,
      ]),
    },
    {
      label: "Tables CSV",
      file: "tables",
      headers: ["Table", "Code", "Seats", "Area", "Status", "QR active"],
      rows: cloudState.tables.map((t) => [t.label, t.code, t.seats, t.area, t.status, t.qrActive ? "Yes" : "No"]),
    },
    {
      label: "Customers CSV",
      file: "customers",
      headers: ["Name", "Phone", "Email", "Notes"],
      rows: cloudState.customers.map((c) => [c.name, c.phone, c.email, c.notes]),
    },
    {
      label: "Inventory CSV",
      file: "inventory",
      headers: ["Item", "Kind", "Quantity", "Unit", "Reorder level", "Cost (Rs)"],
      rows: cloudState.inventoryItems.map((i) => [i.name, i.kind, i.quantity, i.unit, i.reorderLevel, i.costPrice]),
    },
  ];

  const downloadCsv = (section: (typeof csvSections)[number]) => {
    downloadText(`shizpos-${section.file}-${dateTag()}.csv`, toCsv(section.headers, section.rows));
    markBackupDone();
  };

  const backupDue = !lastBackup || Date.now() - new Date(lastBackup).getTime() > 7 * 24 * 3600_000;

  const row = (label: string, ok: boolean | null, text: string) => (
    <li className="flex items-start gap-2 py-1.5">
      {ok === null ? (
        <Loader2 size={17} aria-hidden className="mt-0.5 shrink-0 animate-spin text-[var(--dim)]" />
      ) : ok ? (
        <CheckCircle2 size={17} aria-hidden className="mt-0.5 shrink-0 text-green-600" />
      ) : (
        <XCircle size={17} aria-hidden className="mt-0.5 shrink-0 text-red-500" />
      )}
      <span className="text-sm">
        <span className="font-semibold">{label}: </span>
        {text}
      </span>
    </li>
  );

  return (
    <div>
      <ul className="divide-y divide-[var(--border)]">
        {row(
          "Supabase project",
          probe ? probe.reachable : null,
          probe
            ? probe.reachable
              ? `"${SB_PROJECT_NAME}" (${SB_PROJECT_REF}, South Asia / Mumbai, free tier) — reachable from this device.`
              : "The Supabase project could not be reached from this device right now."
            : "Checking…",
        )}
        {row(
          "Supabase Auth (login)",
          probe ? probe.authEnabled : null,
          probe
            ? probe.authEnabled
              ? `Email/password sign-in is enabled; roles are read from the shizpos_accounts table. Google sign-in is ${probe.googleEnabled ? "enabled" : "not enabled in this project"}, and new accounts confirm their email before first sign-in. Until a Supabase account is verified, the server-verified ShizPOS account remains the fallback and the login screen says so.`
              : "Email/password sign-in is not enabled in the project (Authentication → Providers). ShizPOS signs you in with its server-verified accounts meanwhile — Supabase sign-in is never faked."
            : "Checking…",
        )}
        {row(
          "Database tables (Postgres)",
          probe ? probe.tables === "exists" : null,
          !probe
            ? "Checking…"
            : probe.tables === "exists"
              ? "shizpos_state and shizpos_accounts exist — the setup SQL has been run."
              : probe.tables === "missing"
                ? "Not created yet — this is the one remaining dashboard step. Copy the setup SQL below into Supabase dashboard → SQL Editor → Run once; it creates the tables, Row Level Security policies and storage policies, and is safe to re-run. Nothing syncs to the database until then, and no data is lost meanwhile."
                : "The database could not be reached from this device right now.",
        )}
        {row(
          "Storage bucket (dish photos & logo)",
          probe ? probe.bucket === "exists" && photosPending === 0 : null,
          !probe
            ? "Checking…"
            : probe.bucket === "missing"
              ? `The ${SB_PHOTOS_BUCKET} bucket was not found. The setup SQL below creates it (public) with its policies.`
              : probe.bucket === "unreachable"
                ? "Supabase Storage could not be reached from this device right now."
                : `Bucket ${SB_PHOTOS_BUCKET} exists (public). ${dishesOnStorage} of ${dishesWithPhotos} dish photos${cloudState.profile.logoUrl ? ` and the logo (${logoOnStorage ? "synced" : "not synced yet"})` : ""} are on Supabase Storage${photosPending > 0 ? ` — ${photosPending} still to sync (upload policies come from the setup SQL below).` : "."}`,
        )}
        {row(
          "Signed in with Supabase",
          sbUser ? true : null,
          sbUser
            ? `${sbUser.email} (uid ${sbUser.uid.slice(0, 8)}…)`
            : "No Supabase session on this device (server account or staff PIN sign-in). Database and photo sync run only for Supabase sessions.",
        )}
        {row(
          "Live connection",
          sbOnline,
          sbOnline === null
            ? "Connecting…"
            : sbOnline
              ? "Connected — changes from other devices are picked up automatically."
              : "Offline — you are seeing the last synced data; nothing is lost.",
        )}
        {row(
          "Database sync",
          syncStatus === "synced",
          `${SYNC_LABEL[syncStatus]}${syncMessage && syncStatus !== "synced" ? ` ${syncMessage}` : ""}`,
        )}
      </ul>

      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void runProbe()}
          disabled={probing}
          className="inline-flex items-center gap-1.5 rounded-full bg-[var(--surface-alt)] px-4 py-2 text-sm font-semibold disabled:opacity-60"
        >
          <RefreshCw size={15} aria-hidden /> {probing ? "Checking…" : "Re-check connection"}
        </button>
        <button
          type="button"
          onClick={() => void runTest()}
          disabled={testing}
          className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-[var(--on-accent)] disabled:opacity-60"
        >
          <FlaskConical size={15} aria-hidden /> {testing ? "Testing…" : "Run Supabase round-trip test"}
        </button>
        <button
          type="button"
          onClick={() => void runPhotoSync()}
          disabled={photoSyncing}
          className="inline-flex items-center gap-1.5 rounded-full bg-[var(--surface-alt)] px-4 py-2 text-sm font-semibold disabled:opacity-60"
        >
          <Upload size={15} aria-hidden /> {photoSyncing ? "Syncing photos…" : "Sync photos to Supabase Storage"}
        </button>
      </div>
      {test && (
        <p
          role="status"
          className={`mt-2 rounded-xl px-3 py-2 text-sm font-medium ${
            test.ok
              ? "bg-green-50 text-green-800 dark:bg-green-950/40 dark:text-green-200"
              : "bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-200"
          }`}
        >
          {test.message}
        </p>
      )}
      {photoSync && (
        <p
          role="status"
          className={`mt-2 rounded-xl px-3 py-2 text-sm font-medium ${
            photoSync.ok
              ? "bg-green-50 text-green-800 dark:bg-green-950/40 dark:text-green-200"
              : "bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-200"
          }`}
        >
          {photoSync.message}
        </p>
      )}

      <h3 className="mt-5 flex items-center gap-2 font-bold">
        <DatabaseBackup size={17} aria-hidden /> Weekly backup export
      </h3>
      <p className="mt-1 text-sm text-[var(--dim)]">
        The free Supabase plan has no automatic backups, and a free project pauses after about a week without
        activity (daily restaurant use avoids that; a paused project is restored from the dashboard). Download a
        backup every week and keep it somewhere safe.{" "}
        {lastBackup
          ? `Last backup on this device: ${new Date(lastBackup).toLocaleString()}${backupDue ? " — a new one is due." : "."}`
          : "No backup has been downloaded on this device yet."}
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={downloadJsonBackup}
          className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-[var(--on-accent)]"
        >
          <DatabaseBackup size={15} aria-hidden /> Download full backup (JSON)
        </button>
        {csvSections.map((section) => (
          <button
            key={section.file}
            type="button"
            onClick={() => downloadCsv(section)}
            className="rounded-full bg-[var(--surface-alt)] px-4 py-2 text-sm font-semibold"
          >
            {section.label}
          </button>
        ))}
      </div>

      <h3 className="mt-5 font-bold">The one remaining dashboard step (project owner)</h3>
      <ol className="mt-1 list-decimal space-y-1 pl-5 text-sm text-[var(--dim)]">
        <li>
          Open the Supabase dashboard → project <span className="font-semibold text-[var(--text)]">shizpos</span> →{" "}
          <span className="font-semibold text-[var(--text)]">SQL Editor → New query</span>, paste the setup SQL
          below and press <span className="font-semibold text-[var(--text)]">Run</span>. It creates the{" "}
          <span className="font-semibold text-[var(--text)]">shizpos_state</span> and{" "}
          <span className="font-semibold text-[var(--text)]">shizpos_accounts</span> tables, their Row Level
          Security policies, and the <span className="font-semibold text-[var(--text)]">shizpos-photos</span>{" "}
          bucket policies. It deletes nothing and is safe to run again.
        </li>
        <li>
          Then register/sign in here with email and password (confirm the email Supabase sends, if asked). From
          that first Supabase sign-in, the database and photos sync automatically — use{" "}
          <span className="font-semibold text-[var(--text)]">Run Supabase round-trip test</span> and{" "}
          <span className="font-semibold text-[var(--text)]">Sync photos to Supabase Storage</span> above to
          verify.
        </li>
      </ol>

      <SqlBlock />

      <p className="mt-3 flex items-start gap-1.5 text-sm text-[var(--dim)]">
        <CloudOff size={15} aria-hidden className="mt-0.5 shrink-0" />
        Customer QR ordering never touches Supabase directly — orders go through the ShizPOS server, and a
        signed-in dashboard syncs them into Supabase Postgres. Guests need no Supabase account; the only public
        pieces are the menu sections and the dish photos, because they are the restaurant's public menu.
      </p>
    </div>
  );
}
