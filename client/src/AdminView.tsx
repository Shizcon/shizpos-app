import { useEffect, useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Download, ImagePlus, Pencil, Plus, Printer, RefreshCw, Trash2, X } from "lucide-react";
import { toDataURL } from "qrcode";
import { fileToBase64 } from "@hatch/space-sdk/client";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { api } from "./api";
import { EmptyNote } from "./components";
import { money, qrPayload, qrPayloadIsUrl, TABLE_STATUS_META, TABLE_STATUSES, type Dish, type State } from "./lib";

const FIELDS = actionFields<typeof Actions>();

function useInvalidate() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: ["state"] });
}

export function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="font-display text-2xl font-semibold">{title}</h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}

const inputCls =
  "w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-base";
const labelCls = "block text-sm font-semibold";

/* ---------------- Logo ---------------- */

export function LogoControl({ state }: { state: State }) {
  const invalidate = useInvalidate();
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const save = useMutation({
    mutationFn: async (args: { image?: { dataBase64: string; mimeType: string }; remove?: boolean }) =>
      api.saveLogo(args),
    onSuccess: () => {
      setDone(true);
      setError("");
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Could not save the logo."),
    onSettled: invalidate,
  });
  const pick = async (file: File | undefined) => {
    if (!file) return;
    setDone(false);
    try {
      const { dataBase64, mimeType } = await fileToBase64(file);
      save.mutate({ image: { dataBase64, mimeType } });
    } catch {
      setError("That image could not be read. Try a JPEG or PNG.");
    }
  };
  return (
    <div className="mt-1.5">
      <div className="flex flex-wrap items-center gap-3">
        {state.profile.logoUrl ? (
          <img src={state.profile.logoUrl} alt="Restaurant logo" className="h-14 w-14 rounded-xl border border-[var(--border)] bg-white object-cover" />
        ) : (
          <span className="flex h-14 w-14 items-center justify-center rounded-xl bg-[var(--surface-alt)] text-[var(--dim)]">
            <ImagePlus size={20} aria-hidden />
          </span>
        )}
        <label className="cursor-pointer rounded-full bg-[var(--surface-alt)] px-3 py-2 text-sm font-semibold">
          {state.profile.logoUrl ? "Change logo" : "Upload logo"}
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            aria-label="Upload restaurant logo"
            className="sr-only"
            onChange={(e) => void pick(e.target.files?.[0])}
          />
        </label>
        {state.profile.logoUrl && (
          <button type="button" onClick={() => save.mutate({ remove: true })} disabled={save.isPending} className="text-sm font-semibold text-[var(--chili)]">
            Remove
          </button>
        )}
        {save.isPending && <span className="text-sm text-[var(--dim)]">Saving…</span>}
        {done && !save.isPending && <span role="status" className="text-sm font-medium text-[var(--accent)]">Logo saved.</span>}
      </div>
      {error && <p role="alert" className="mt-1 text-sm font-medium text-[var(--chili)]">{error}</p>}
      <p className="mt-1 text-xs text-[var(--dim)]">Shown in the sidebar, on the customer menu, and on receipts.</p>
    </div>
  );
}

/* ---------------- Profile ---------------- */

export function ProfileForm({ state }: { state: State }) {
  const invalidate = useInvalidate();
  const p = state.profile;
  const [name, setName] = useState(p.name);
  const [tagline, setTagline] = useState(p.tagline);
  const [phone, setPhone] = useState(p.phone);
  const [hours, setHours] = useState(p.hours);
  const [menuBaseUrl, setMenuBaseUrl] = useState(p.menuBaseUrl);
  const [address, setAddress] = useState(p.address);
  const [email, setEmail] = useState(p.email);
  const [ownerName, setOwnerName] = useState(p.ownerName);
  const [country, setCountry] = useState(p.country);
  const [city, setCity] = useState(p.city);
  const [plannedBranches, setPlannedBranches] = useState(String(p.plannedBranches));
  const [currency, setCurrency] = useState(p.currency);
  const [taxRate, setTaxRate] = useState(String(p.taxRate));
  const [receiptFooter, setReceiptFooter] = useState(p.receiptFooter);
  const [acceptCash, setAcceptCash] = useState(p.acceptCash);
  const [acceptCard, setAcceptCard] = useState(p.acceptCard);
  const [acceptWallet, setAcceptWallet] = useState(p.acceptWallet);
  const [acceptBankTransfer, setAcceptBankTransfer] = useState(p.acceptBankTransfer);
  const [allowPartialPayments, setAllowPartialPayments] = useState(p.allowPartialPayments);
  const [notifyNewOrder, setNotifyNewOrder] = useState(p.notifyNewOrder);
  const [notifyLowStock, setNotifyLowStock] = useState(p.notifyLowStock);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const save = useMutation({
    mutationFn: async () =>
      api.saveProfile({
        name: name.trim(),
        tagline: tagline.trim(),
        phone: phone.trim(),
        hours: hours.trim(),
        menuBaseUrl: menuBaseUrl.trim(),
        address: address.trim(),
        email: email.trim(),
        ownerName: ownerName.trim(),
        country: country.trim(),
        city: city.trim(),
        plannedBranches: Math.max(1, parseInt(plannedBranches, 10) || 1),
        currency: currency.trim() || "PKR",
        taxRate: Math.max(0, Number(taxRate) || 0),
        receiptFooter: receiptFooter.trim(),
        acceptCash,
        acceptCard,
        acceptWallet,
        acceptBankTransfer,
        allowPartialPayments,
        notifyNewOrder,
        notifyLowStock,
      }),
    onSuccess: () => {
      setSaved(true);
      setError("");
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Could not save."),
    onSettled: invalidate,
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setSaved(false);
    save.mutate();
  };
  return (
    <form onSubmit={submit} className="grid gap-3 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:grid-cols-2">
      <div>
        <label className={labelCls} htmlFor="pf-name">Restaurant name</label>
        <input {...FIELDS.saveProfile.name} id="pf-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Lahore Darbar" className={inputCls} />
      </div>
      <div>
        <label className={labelCls} htmlFor="pf-tagline">Tagline</label>
        <input {...FIELDS.saveProfile.tagline} id="pf-tagline" value={tagline} onChange={(e) => setTagline(e.target.value)} placeholder="e.g. Desi food, made fresh" className={inputCls} />
      </div>
      <div>
        <label className={labelCls} htmlFor="pf-phone">Phone</label>
        <input {...FIELDS.saveProfile.phone} id="pf-phone" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="03xx xxxxxxx" className={inputCls} />
      </div>
      <div>
        <label className={labelCls} htmlFor="pf-hours">Opening hours</label>
        <input {...FIELDS.saveProfile.hours} id="pf-hours" value={hours} onChange={(e) => setHours(e.target.value)} placeholder="e.g. 11 AM – 11 PM" className={inputCls} />
      </div>
      <div className="sm:col-span-2">
        <label className={labelCls} htmlFor="pf-url">Public menu link (printed inside the QR codes)</label>
        <input {...FIELDS.saveProfile.menuBaseUrl} id="pf-url" value={menuBaseUrl} onChange={(e) => setMenuBaseUrl(e.target.value)} placeholder="https://your-menu-link — leave blank until you have one" className={inputCls} />
        <p className="mt-1 text-xs text-[var(--dim)]">
          When this is set, each table's QR opens this link with that table attached. Until then the QR
          contains only the table code as plain text — a phone camera shows the code but cannot open the
          menu, so set this link before printing QR cards for the tables.
        </p>
      </div>
      <div>
        <label className={labelCls} htmlFor="pf-address">Business address</label>
        <input {...FIELDS.saveProfile.address} id="pf-address" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Street, city" className={inputCls} />
      </div>
      <div>
        <label className={labelCls} htmlFor="pf-email">Business email</label>
        <input {...FIELDS.saveProfile.email} id="pf-email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="owner@restaurant.com" className={inputCls} />
      </div>
      <div>
        <label className={labelCls} htmlFor="pf-owner">Owner name</label>
        <input {...FIELDS.saveProfile.ownerName} id="pf-owner" value={ownerName} onChange={(e) => setOwnerName(e.target.value)} placeholder="Restaurant owner's name" className={inputCls} />
      </div>
      <div>
        <label className={labelCls} htmlFor="pf-country">Country</label>
        <input {...FIELDS.saveProfile.country} id="pf-country" value={country} onChange={(e) => setCountry(e.target.value)} placeholder="e.g. Pakistan" className={inputCls} />
      </div>
      <div>
        <label className={labelCls} htmlFor="pf-city">City</label>
        <input {...FIELDS.saveProfile.city} id="pf-city" value={city} onChange={(e) => setCity(e.target.value)} placeholder="e.g. Nawabshah" className={inputCls} />
      </div>
      <div>
        <label className={labelCls} htmlFor="pf-branches">Number of branches</label>
        <input {...FIELDS.saveProfile.plannedBranches} id="pf-branches" type="number" value={plannedBranches} onChange={(e) => setPlannedBranches(e.target.value)} placeholder="1" className={inputCls} />
      </div>
      <div className="sm:col-span-2">
        <span className={labelCls}>Restaurant logo</span>
        <LogoControl state={state} />
      </div>
      <div>
        <label className={labelCls} htmlFor="pf-currency">Currency code</label>
        <input {...FIELDS.saveProfile.currency} id="pf-currency" value={currency} onChange={(e) => setCurrency(e.target.value)} placeholder="PKR" className={inputCls} />
      </div>
      <div>
        <label className={labelCls} htmlFor="pf-tax">Tax rate % (applied in POS billing)</label>
        <input {...FIELDS.saveProfile.taxRate} id="pf-tax" type="number" value={taxRate} onChange={(e) => setTaxRate(e.target.value)} placeholder="0" className={inputCls} />
      </div>
      <div className="sm:col-span-2">
        <label className={labelCls} htmlFor="pf-footer">Receipt footer</label>
        <input {...FIELDS.saveProfile.receiptFooter} id="pf-footer" value={receiptFooter} onChange={(e) => setReceiptFooter(e.target.value)} placeholder="e.g. Thank you for dining with us!" className={inputCls} />
      </div>
      <fieldset className="sm:col-span-2">
        <legend className={labelCls}>Payment methods accepted</legend>
        <div className="mt-1.5 flex flex-wrap gap-4">
          {([
            ["Cash", acceptCash, setAcceptCash],
            ["Card", acceptCard, setAcceptCard],
            ["Bank Transfer", acceptBankTransfer, setAcceptBankTransfer],
            ["Wallet", acceptWallet, setAcceptWallet],
          ] as const).map(([label, val, set]) => (
            <label key={label} className="flex cursor-pointer items-center gap-2 font-medium">
              <input type="checkbox" checked={val} onChange={(e) => set(e.target.checked)} className="h-5 w-5 accent-[var(--accent)]" />
              {label}
            </label>
          ))}
        </div>
        <label className="mt-2 flex cursor-pointer items-center gap-2 font-medium">
          <input type="checkbox" checked={allowPartialPayments} onChange={(e) => setAllowPartialPayments(e.target.checked)} className="h-5 w-5 accent-[var(--accent)]" />
          Allow partial payments at the POS (balance stays open until fully paid)
        </label>
      </fieldset>
      <fieldset className="sm:col-span-2">
        <legend className={labelCls}>Notifications</legend>
        <div className="mt-1.5 flex flex-wrap gap-4">
          {([
            ["New order alerts", notifyNewOrder, setNotifyNewOrder],
            ["Low stock alerts", notifyLowStock, setNotifyLowStock],
          ] as const).map(([label, val, set]) => (
            <label key={label} className="flex cursor-pointer items-center gap-2 font-medium">
              <input type="checkbox" checked={val} onChange={(e) => set(e.target.checked)} className="h-5 w-5 accent-[var(--accent)]" />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      {error && <p role="alert" className="text-sm font-medium text-[var(--chili)] sm:col-span-2">{error}</p>}
      <div className="flex items-center gap-3 sm:col-span-2">
        <button type="submit" disabled={save.isPending} className="rounded-full bg-[var(--accent)] px-5 py-2.5 font-semibold text-[var(--on-accent)] disabled:opacity-50">
          {save.isPending ? "Saving…" : "Save profile"}
        </button>
        {saved && <span role="status" className="text-sm font-medium text-[var(--accent)]">Saved.</span>}
      </div>
    </form>
  );
}

/* ---------------- Tables + QR cards ---------------- */

export function QrCard({ state, tableId }: { state: State; tableId: number }) {
  const table = state.tables.find((t) => t.id === tableId);
  const [src, setSrc] = useState<string | null>(null);
  const payload = table ? qrPayload(state.profile, table) : "";
  useEffect(() => {
    let live = true;
    if (!payload) return;
    toDataURL(payload, { width: 512, margin: 1, errorCorrectionLevel: "M" })
      .then((url) => live && setSrc(url))
      .catch(() => live && setSrc(null));
    return () => {
      live = false;
    };
  }, [payload]);
  if (!table) return null;
  return (
    <div className="flex flex-col items-center rounded-[var(--radius)] border border-[var(--border)] bg-white p-4 text-center text-[#1c2420]">
      <p className="flex items-center gap-1.5 text-sm font-extrabold tracking-tight">
        <span className="flex h-6 w-6 items-center justify-center rounded-md bg-[#0e9f4e] text-white">
          <QrGlyph />
        </span>
        Shiz<span className="-ml-1.5 text-[#0e9f4e]">POS</span>
      </p>
      {state.profile.logoUrl && (
        <img src={state.profile.logoUrl} alt="" className="mt-2 h-10 w-10 rounded-lg object-cover" />
      )}
      {src ? (
        <img src={src} alt={`QR code for ${table.label}`} className={`my-2 h-40 w-40 ${table.qrActive ? "" : "opacity-30 grayscale"}`} />
      ) : (
        <div className="my-2 flex h-40 w-40 items-center justify-center bg-slate-100 text-xs text-slate-500">QR…</div>
      )}
      <p className="text-sm font-semibold">{table.qrActive ? "Scan to Order" : "QR switched off"}</p>
      {!qrPayloadIsUrl(state.profile) && (
        <p className="mt-1 rounded-lg bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-800">
          Not a link yet — set the public menu link in Settings, then reprint.
        </p>
      )}
      <p className="mt-1.5 rounded-full bg-[#0e9f4e] px-3 py-1 text-sm font-bold text-white">{table.label}</p>
      {state.profile.name && <p className="mt-2 text-xs text-slate-500">{state.profile.name}</p>}
      <p className="mt-1 text-[11px] text-slate-400">
        {table.code} · QR v{table.qrVersion}
        {table.branchId ? ` · ${state.branches.find((b) => b.id === table.branchId)?.name ?? "Branch"}` : " · Main restaurant"}
      </p>
      {src && (
        <span className="mt-3 flex flex-wrap justify-center gap-2">
          <a
            href={src}
            download={`shizpos-qr-${table.code}.png`}
            className="inline-flex items-center gap-1.5 rounded-full bg-[var(--surface-alt)] px-3 py-1.5 text-sm font-semibold text-[var(--text)]"
          >
            <Download size={15} aria-hidden /> PNG
          </a>
          <button
            type="button"
            onClick={() => window.print()}
            aria-label={`Print QR stand for ${table.label} (save as PDF from the print dialog)`}
            className="inline-flex items-center gap-1.5 rounded-full bg-[var(--surface-alt)] px-3 py-1.5 text-sm font-semibold text-[var(--text)]"
          >
            <Printer size={15} aria-hidden /> Print / PDF
          </button>
        </span>
      )}
    </div>
  );
}

function QrGlyph() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden>
      <rect x="3" y="3" width="7" height="7" rx="1" />
      <rect x="14" y="3" width="7" height="7" rx="1" />
      <rect x="3" y="14" width="7" height="7" rx="1" />
      <path d="M14 14h3v3h-3zM21 14v.01M14 21v.01M18 18h3v3h-3z" />
    </svg>
  );
}

export function TablesManager({ state }: { state: State }) {
  const invalidate = useInvalidate();
  const [label, setLabel] = useState("");
  const [seats, setSeats] = useState("4");
  const [area, setArea] = useState("Main Hall");
  const [branchId, setBranchId] = useState("");
  const [error, setError] = useState("");
  const nextCode = `T-${String(state.tables.length + 1).padStart(2, "0")}`;
  const add = useMutation({
    mutationFn: async () =>
      api.addTable({
        code: nextCode,
        label: label.trim(),
        seats: Math.max(1, parseInt(seats, 10) || 4),
        area,
        branchId: branchId ? Number(branchId) : null,
      }),
    onSuccess: () => {
      setLabel("");
      setError("");
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Could not add the table."),
    onSettled: invalidate,
  });
  const remove = useMutation({
    mutationFn: async (id: number) => api.deleteTable({ id }),
    onError: (e) => setError(e instanceof Error ? e.message : "Could not delete the table."),
    onSettled: invalidate,
  });
  const qrToggle = useMutation({
    mutationFn: async (args: { id: number; active: boolean }) => api.setTableQr(args),
    onError: (e) => setError(e instanceof Error ? e.message : "Could not update the QR."),
    onSettled: invalidate,
  });
  const qrRegen = useMutation({
    mutationFn: async (id: number) => api.regenerateTableQr({ id }),
    onError: (e) => setError(e instanceof Error ? e.message : "Could not regenerate the QR."),
    onSettled: invalidate,
  });
  const statusOverride = useMutation({
    mutationFn: async (args: { id: number; status: State["tables"][number]["status"] }) => api.setTableStatus(args),
    onError: (e) => setError(e instanceof Error ? e.message : "Could not update the table status."),
    onSettled: invalidate,
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!label.trim()) {
      setError("Give the table a label, e.g. Table 1.");
      return;
    }
    add.mutate();
  };
  return (
    <div>
      <form onSubmit={submit} className="flex flex-wrap items-end gap-2 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-4">
        <div className="min-w-40 flex-1">
          <label className={labelCls} htmlFor="tbl-label">New table label</label>
          <input {...FIELDS.addTable.label} id="tbl-label" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Table 1" className={inputCls} />
        </div>
        <div className="w-24">
          <label className={labelCls} htmlFor="tbl-seats">Seats</label>
          <input {...FIELDS.addTable.seats} id="tbl-seats" value={seats} onChange={(e) => setSeats(e.target.value)} className={inputCls} />
        </div>
        <div className="w-40">
          <label className={labelCls} htmlFor="tbl-area">Area</label>
          <select id="tbl-area" value={area} onChange={(e) => setArea(e.target.value)} className={inputCls}>
            {["Main Hall", "Family Cabins", "Rooftop", "Outdoor Seating"].map((a) => (
              <option key={a} value={a}>{a}</option>
            ))}
          </select>
        </div>
        <div className="w-44">
          <label className={labelCls} htmlFor="tbl-branch">Branch</label>
          <select id="tbl-branch" value={branchId} onChange={(e) => setBranchId(e.target.value)} className={inputCls}>
            <option value="">Main restaurant</option>
            {state.branches.map((b) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </select>
        </div>
        <p className="pb-2 text-sm text-[var(--dim)]">Code: <span className="font-bold text-[var(--text)]">{nextCode}</span></p>
        <button type="submit" disabled={add.isPending} className="inline-flex items-center gap-1 rounded-full bg-[var(--accent)] px-4 py-2.5 font-semibold text-[var(--on-accent)] disabled:opacity-50">
          <Plus size={16} aria-hidden /> Add table
        </button>
      </form>
      {error && <p role="alert" className="mt-2 text-sm font-medium text-[var(--chili)]">{error}</p>}
      {state.tables.length === 0 ? (
        <div className="mt-3"><EmptyNote>No tables yet. Add your first table and its QR card appears below.</EmptyNote></div>
      ) : (
        <>
          <ul className="mt-3 divide-y divide-[var(--border)] rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-3">
            {state.tables.map((t) => (
              <li key={t.id} className="flex items-center justify-between gap-2 py-2.5">
                <span className="font-semibold">
                  {t.label}{" "}
                  <span className="text-sm font-normal text-[var(--dim)]">
                    · {t.code} · {t.seats} seats · {t.area}
                    {t.branchId ? ` · ${state.branches.find((b) => b.id === t.branchId)?.name ?? "Branch"}` : ""}
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${TABLE_STATUS_META[t.status].className}`}>
                    {TABLE_STATUS_META[t.status].label}
                  </span>
                  <select
                    value={t.status}
                    disabled={statusOverride.isPending}
                    onChange={(e) =>
                      statusOverride.mutate({ id: t.id, status: e.target.value as State["tables"][number]["status"] })
                    }
                    aria-label={`Set status for ${t.label}`}
                    title="Staff status override"
                    className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 py-1.5 text-xs font-semibold"
                  >
                    {TABLE_STATUSES.map((s) => (
                      <option key={s} value={s}>{TABLE_STATUS_META[s].label}</option>
                    ))}
                  </select>
                  {t.openOrders > 0 && <span className="text-xs font-semibold text-[var(--saffron)]">{t.openOrders} open</span>}
                  <button
                    type="button"
                    onClick={() => qrToggle.mutate({ id: t.id, active: !t.qrActive })}
                    disabled={qrToggle.isPending}
                    aria-pressed={t.qrActive}
                    aria-label={`${t.qrActive ? "Switch off" : "Switch on"} QR ordering for ${t.label}`}
                    className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${t.qrActive ? "bg-[var(--accent)]" : "bg-[var(--border)]"}`}
                  >
                    <span className={`absolute top-1 h-5 w-5 rounded-full bg-white transition-all ${t.qrActive ? "left-6" : "left-1"}`} />
                  </button>
                  <span className="hidden text-xs font-semibold text-[var(--dim)] sm:inline">{t.qrActive ? "QR on" : "QR off"}</span>
                  <button
                    type="button"
                    aria-label={`Regenerate QR code for ${t.label}`}
                    title="Regenerate QR (old prints stop matching)"
                    onClick={() => qrRegen.mutate(t.id)}
                    disabled={qrRegen.isPending}
                    className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--surface-alt)]"
                  >
                    <RefreshCw size={16} aria-hidden />
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${t.label}`}
                    onClick={() => remove.mutate(t.id)}
                    disabled={remove.isPending}
                    className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--surface-alt)] text-[var(--chili)]"
                  >
                    <Trash2 size={16} aria-hidden />
                  </button>
                </span>
              </li>
            ))}
          </ul>
          <h3 className="mt-5 text-sm font-bold uppercase tracking-wide text-[var(--dim)]">QR cards — download and print for each table</h3>
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {state.tables.map((t) => (
              <QrCard key={t.id} state={state} tableId={t.id} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/* ---------------- Categories ---------------- */

export function CategoriesManager({ state }: { state: State }) {
  const invalidate = useInvalidate();
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const add = useMutation({
    mutationFn: async () => api.addCategory({ name: name.trim() }),
    onSuccess: () => {
      setName("");
      setError("");
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Could not add the category."),
    onSettled: invalidate,
  });
  const remove = useMutation({
    mutationFn: async (id: number) => api.deleteCategory({ id }),
    onError: (e) => setError(e instanceof Error ? e.message : "Could not delete the category."),
    onSettled: invalidate,
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) {
      setError("Type a category name first.");
      return;
    }
    add.mutate();
  };
  return (
    <div>
      <form onSubmit={submit} className="flex flex-wrap items-end gap-2">
        <div className="min-w-48 flex-1">
          <label className={labelCls} htmlFor="cat-name">New category</label>
          <input {...FIELDS.addCategory.name} id="cat-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. BBQ, Karahi, Drinks" className={inputCls} />
        </div>
        <button type="submit" disabled={add.isPending} className="inline-flex items-center gap-1 rounded-full bg-[var(--accent)] px-4 py-2.5 font-semibold text-[var(--on-accent)] disabled:opacity-50">
          <Plus size={16} aria-hidden /> Add category
        </button>
      </form>
      {error && <p role="alert" className="mt-2 text-sm font-medium text-[var(--chili)]">{error}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        {state.categories.map((c) => (
          <span key={c.id} className="inline-flex items-center gap-1 rounded-full bg-[var(--surface)] border border-[var(--border)] py-1 pl-3 pr-1 text-sm font-semibold">
            {c.name}
            <button
              type="button"
              aria-label={`Delete category ${c.name}`}
              onClick={() => remove.mutate(c.id)}
              disabled={remove.isPending}
              className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--chili)]"
            >
              <X size={14} aria-hidden />
            </button>
          </span>
        ))}
        {state.categories.length === 0 && <p className="text-sm text-[var(--dim)]">No categories yet — dishes can also sit under “More”.</p>}
      </div>
    </div>
  );
}

/* ---------------- Dishes ---------------- */

interface ImageDraft {
  dataBase64: string;
  mimeType: string;
  preview: string;
}

function DishForm({
  state,
  dish,
  onDone,
}: {
  state: State;
  dish: Dish | null;
  onDone: () => void;
}) {
  const invalidate = useInvalidate();
  const [name, setName] = useState(dish?.name ?? "");
  const [description, setDescription] = useState(dish?.description ?? "");
  const [modifiers, setModifiers] = useState(dish?.modifiers ?? "");
  const [price, setPrice] = useState(dish ? String(dish.price) : "");
  const [quantity, setQuantity] = useState(dish ? String(dish.quantity) : "");
  const [categoryId, setCategoryId] = useState<string>(dish?.categoryId ? String(dish.categoryId) : "");
  const [available, setAvailable] = useState(dish?.available ?? true);
  const [image, setImage] = useState<ImageDraft | null>(null);
  const [removeImage, setRemoveImage] = useState(false);
  const [error, setError] = useState("");

  const save = useMutation({
    mutationFn: async () =>
      api.saveMenuItem({
        id: dish?.id ?? null,
        categoryId: categoryId ? Number(categoryId) : null,
        name: name.trim(),
        description: description.trim(),
        modifiers: modifiers.trim(),
        price: Math.max(0, parseInt(price, 10) || 0),
        quantity: Math.max(0, parseInt(quantity, 10) || 0),
        available,
        image: image ? { dataBase64: image.dataBase64, mimeType: image.mimeType } : undefined,
        removeImage,
      }),
    onSuccess: onDone,
    onError: (e) => setError(e instanceof Error ? e.message : "Could not save the dish."),
    onSettled: invalidate,
  });

  const pickPhoto = async (file: File | undefined) => {
    if (!file) return;
    try {
      const { dataBase64, mimeType } = await fileToBase64(file);
      setImage({ dataBase64, mimeType, preview: `data:${mimeType};base64,${dataBase64}` });
      setRemoveImage(false);
    } catch {
      setError("That photo could not be read. Try a JPEG or PNG.");
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) {
      setError("Give the dish a name.");
      return;
    }
    if (!price.trim() || Number.isNaN(parseInt(price, 10))) {
      setError("Give the dish a price in rupees.");
      return;
    }
    save.mutate();
  };

  const previewSrc = image?.preview ?? (!removeImage ? dish?.imageUrl : null) ?? null;

  return (
    <form onSubmit={submit} className="grid gap-3 rounded-[var(--radius)] border border-[var(--accent)] bg-[var(--surface)] p-4 sm:grid-cols-2">
      <div>
        <label className={labelCls} htmlFor="dish-name">Dish name</label>
        <input {...FIELDS.saveMenuItem.name} id="dish-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Chicken Karahi (Half)" className={inputCls} />
      </div>
      <div>
        <label className={labelCls} htmlFor="dish-quantity">Quantity (servings in stock)</label>
        <input {...FIELDS.saveMenuItem.quantity} id="dish-quantity" type="number" value={quantity} onChange={(e) => setQuantity(e.target.value)} placeholder="e.g. 20" className={inputCls} />
      </div>
      <div>
        <label className={labelCls} htmlFor="dish-price">Amount / Price (Rs)</label>
        <input {...FIELDS.saveMenuItem.price} id="dish-price" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="850" className={inputCls} />
      </div>
      <div>
        <label className={labelCls} htmlFor="dish-cat">Category</label>
        <select id="dish-cat" value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className={inputCls}>
          <option value="">No category</option>
          {state.categories.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
      </div>
      <div>
        <label className={labelCls} htmlFor="dish-photo">Photo</label>
        <div className="flex items-center gap-3">
          {previewSrc ? (
            <img src={previewSrc} alt="" className="h-14 w-14 rounded-lg object-cover" />
          ) : (
            <span className="flex h-14 w-14 items-center justify-center rounded-lg bg-[var(--surface-alt)] text-[var(--dim)]">
              <ImagePlus size={20} aria-hidden />
            </span>
          )}
          <label className="cursor-pointer rounded-full bg-[var(--surface-alt)] px-3 py-2 text-sm font-semibold">
            {previewSrc ? "Change photo" : "Add photo"}
            <input
              id="dish-photo"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
              onChange={(e) => void pickPhoto(e.target.files?.[0])}
            />
          </label>
          {previewSrc && (
            <button
              type="button"
              onClick={() => {
                setImage(null);
                setRemoveImage(true);
              }}
              className="text-sm font-semibold text-[var(--chili)]"
            >
              Remove
            </button>
          )}
        </div>
      </div>
      <div className="sm:col-span-2">
        <label className={labelCls} htmlFor="dish-desc">Description</label>
        <input {...FIELDS.saveMenuItem.description} id="dish-desc" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="e.g. Desi ghee, green chillies, serves 2" className={inputCls} />
      </div>
      <div className="sm:col-span-2">
        <label className={labelCls} htmlFor="dish-mods">Customization options (comma-separated)</label>
        <input {...FIELDS.saveMenuItem.modifiers} id="dish-mods" value={modifiers} onChange={(e) => setModifiers(e.target.value)} placeholder="e.g. Extra spicy, Less salt, No onion" className={inputCls} />
        <p className="mt-1 text-xs text-[var(--dim)]">Shown as one-tap options on the POS and customer menu cart lines for this dish.</p>
      </div>
      <label className="flex cursor-pointer items-center gap-2 font-medium" htmlFor="dish-available">
        <input id="dish-available" type="checkbox" checked={available} onChange={(e) => setAvailable(e.target.checked)} className="h-5 w-5 accent-[var(--accent)]" />
        Available on the menu
      </label>
      {error && <p role="alert" className="text-sm font-medium text-[var(--chili)] sm:col-span-2">{error}</p>}
      <div className="flex gap-2 sm:col-span-2">
        <button type="submit" disabled={save.isPending} className="rounded-full bg-[var(--accent)] px-5 py-2.5 font-semibold text-[var(--on-accent)] disabled:opacity-50">
          {save.isPending ? "Saving…" : dish ? "Save changes" : "Add dish"}
        </button>
        <button type="button" onClick={onDone} className="rounded-full bg-[var(--surface-alt)] px-5 py-2.5 font-semibold">
          Cancel
        </button>
      </div>
    </form>
  );
}

export function DishesManager({ state }: { state: State }) {
  const invalidate = useInvalidate();
  const [editing, setEditing] = useState<Dish | null>(null);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState("");
  const remove = useMutation({
    mutationFn: async (id: number) => api.deleteMenuItem({ id }),
    onError: (e) => setError(e instanceof Error ? e.message : "Could not delete the dish."),
    onSettled: invalidate,
  });
  const toggle = useMutation({
    mutationFn: async (dish: Dish) =>
      api.saveMenuItem({
        id: dish.id,
        categoryId: dish.categoryId,
        name: dish.name,
        description: dish.description,
        price: dish.price,
        available: !dish.available,
      }),
    onError: (e) => setError(e instanceof Error ? e.message : "Could not update the dish."),
    onSettled: invalidate,
  });
  const catName = (id: number | null) => state.categories.find((c) => c.id === id)?.name ?? "More";
  return (
    <div>
      {!adding && !editing && (
        <button
          type="button"
          onClick={() => setAdding(true)}
          className="inline-flex items-center gap-1 rounded-full bg-[var(--accent)] px-4 py-2.5 font-semibold text-[var(--on-accent)]"
        >
          <Plus size={16} aria-hidden /> Add dish
        </button>
      )}
      {(adding || editing) && (
        <DishForm
          state={state}
          dish={editing}
          onDone={() => {
            setAdding(false);
            setEditing(null);
          }}
        />
      )}
      {error && <p role="alert" className="mt-2 text-sm font-medium text-[var(--chili)]">{error}</p>}
      <ul className="mt-3 space-y-2">
        {state.menuItems.map((dish) => (
          <li key={dish.id} className="flex items-center gap-3 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-3">
            {dish.imageUrl ? (
              <img src={dish.imageUrl} alt="" className="h-14 w-14 shrink-0 rounded-lg object-cover" />
            ) : (
              <span aria-hidden className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg bg-[var(--surface-alt)] font-display text-2xl font-bold text-[var(--accent)]">
                {dish.name.charAt(0)}
              </span>
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">
                {dish.name} <span className="text-sm font-normal text-[var(--dim)]">· {catName(dish.categoryId)}</span>
              </p>
              <p className="text-sm text-[var(--dim)]">
                {money(dish.price)} · Qty {dish.quantity} · {dish.available ? "Available" : "Off the menu"}
              </p>
            </div>
            <button
              type="button"
              onClick={() => toggle.mutate(dish)}
              disabled={toggle.isPending}
              aria-pressed={dish.available}
              aria-label={`${dish.available ? "Mark unavailable" : "Mark available"}: ${dish.name}`}
              className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${dish.available ? "bg-[var(--accent)]" : "bg-[var(--border)]"}`}
            >
              <span className={`absolute top-1 h-5 w-5 rounded-full bg-white transition-all ${dish.available ? "left-6" : "left-1"}`} />
            </button>
            <button
              type="button"
              aria-label={`Edit ${dish.name}`}
              onClick={() => {
                setAdding(false);
                setEditing(dish);
              }}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--surface-alt)]"
            >
              <Pencil size={16} aria-hidden />
            </button>
            <button
              type="button"
              aria-label={`Delete ${dish.name}`}
              onClick={() => remove.mutate(dish.id)}
              disabled={remove.isPending}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--surface-alt)] text-[var(--chili)]"
            >
              <Trash2 size={16} aria-hidden />
            </button>
          </li>
        ))}
        {state.menuItems.length === 0 && (
          <EmptyNote>No dishes yet. Add the first dish — name, price, category, and a photo if you have one.</EmptyNote>
        )}
      </ul>
    </div>
  );
}

/* ---------------- Setup root ---------------- */

export function SetupView({ state }: { state: State }) {
  return (
    <div className="mx-auto max-w-3xl px-4 pb-10">
      <Section title="Restaurant profile">
        <ProfileForm key={JSON.stringify(state.profile)} state={state} />
      </Section>
      <Section title="Tables & QR codes">
        <TablesManager state={state} />
      </Section>
      <Section title="Menu categories">
        <CategoriesManager state={state} />
      </Section>
      <Section title="Dishes">
        <DishesManager state={state} />
      </Section>
    </div>
  );
}
