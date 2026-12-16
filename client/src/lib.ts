import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api, type ApiResponse } from "./api";

export type State = ApiResponse<typeof api, "getState">;
export type Profile = State["profile"];
export type DiningTable = State["tables"][number];
export type Category = State["categories"][number];
export type Dish = State["menuItems"][number];
export type Order = State["orders"][number];
export type OrderStatus = Order["status"];
export type Branch = State["branches"][number];
export type Supplier = State["suppliers"][number];
export type InventoryItem = State["inventoryItems"][number];
export type PurchaseOrder = State["purchaseOrders"][number];
export type StaffMember = State["staff"][number];
export type Customer = State["customers"][number];
export type Promotion = State["promotions"][number];
export type Payment = State["payments"][number];
export type Shift = State["shifts"][number];

export const OPEN_STATUSES: OrderStatus[] = ["new", "accepted", "preparing", "ready", "served"];

export const TABLE_AREAS = ["Main Hall", "Family Cabins", "Rooftop", "Outdoor Seating"] as const;
export const PAYMENT_METHODS = ["Cash", "Card", "Bank Transfer", "Wallet"] as const;

export const ORDER_TYPES = [
  { key: "dine-in", label: "Dine In" },
  { key: "takeaway", label: "Takeaway" },
  { key: "delivery", label: "Delivery" },
  { key: "qr", label: "QR Table Order" },
] as const;
export type OrderTypeKey = (typeof ORDER_TYPES)[number]["key"];

export function orderTypeLabel(key: string): string {
  return ORDER_TYPES.find((t) => t.key === key)?.label ?? "Dine In";
}

/** Downloads text content as a file (CSV exports). */
export function downloadText(filename: string, text: string, mime = "text/csv") {
  const blob = new Blob([text], { type: `${mime};charset=utf-8` });
  downloadBlob(filename, blob);
}

/** Saves a Blob as a downloaded file. */
export function downloadBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function toCsv(headers: string[], rows: (string | number)[][]): string {
  const esc = (v: string | number) => {
    const s = String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [headers.map(esc).join(","), ...rows.map((r) => r.map(esc).join(","))].join("\n");
}

export function money(n: number): string {
  return `Rs ${n.toLocaleString("en-PK")}`;
}

export function elapsedLabel(iso: string, now: number): string {
  const mins = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60000));
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  return `${h}h ${mins % 60}m`;
}

export function timeLabel(iso: string): string {
  return new Date(iso).toLocaleTimeString("en-PK", { hour: "numeric", minute: "2-digit" });
}

export const STATUS_META: Record<OrderStatus, { label: string; className: string }> = {
  new: { label: "New", className: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300" },
  accepted: { label: "Accepted", className: "bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300" },
  preparing: { label: "Preparing", className: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300" },
  ready: { label: "Ready", className: "bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300" },
  served: { label: "Served", className: "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300" },
  paid: { label: "Paid", className: "bg-[var(--surface-alt)] text-[var(--dim)]" },
  cancelled: { label: "Cancelled", className: "bg-[var(--surface-alt)] text-[var(--dim)] line-through" },
  held: { label: "On hold", className: "bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-300" },
};

/** Shared mutation for moving an order along the line. */
export function useOrderStatus() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (args: { orderId: number; status: OrderStatus }) => api.setOrderStatus(args),
    onError: () => {},
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["state"] }),
  });
}

/** The link a table's QR code points at, and the payload when no link is set yet. */
export function qrPayload(profile: Profile, table: DiningTable): string {
  const base = profile.menuBaseUrl.trim();
  if (base) {
    const sep = base.includes("?") ? "&" : "?";
    return `${base}${sep}table=${encodeURIComponent(table.code)}&v=${table.qrVersion}`;
  }
  return `Table ${table.code} — ${table.label} (QR v${table.qrVersion})`;
}

/** True when the QR payload is a real URL a phone camera can open. When the
 * restaurant has not set its public menu link, the payload is plain text —
 * every place that shows a QR must warn about that instead of pretending
 * the printed code opens the menu. */
export function qrPayloadIsUrl(profile: Profile): boolean {
  return /^https?:\/\//i.test(profile.menuBaseUrl.trim());
}

/** A fresh key for one order-placement intent. The client generates one
 * key per cart/checkout attempt and reuses it across retries of that same
 * attempt; the server turns a repeated key into the original order. */
export function newIdempotencyKey(): string {
  return `ord-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

export type TableStatus = DiningTable["status"];

export const TABLE_STATUS_META: Record<TableStatus, { label: string; className: string }> = {
  Available: { label: "Available", className: "bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300" },
  Occupied: { label: "Occupied", className: "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300" },
  Ordered: { label: "Ordered", className: "bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300" },
  Preparing: { label: "Preparing", className: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300" },
  Billing: { label: "Billing", className: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300" },
  Reserved: { label: "Reserved", className: "bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-300" },
};

export const TABLE_STATUSES = Object.keys(TABLE_STATUS_META) as TableStatus[];

/* ---------------- Receipt PDF ---------------- */

export interface PdfLine {
  text: string;
  size?: number;
  bold?: boolean;
  align?: "left" | "center";
  gap?: number;
}

function pdfEscape(text: string): string {
  return text
    .replace(/[^\x20-\x7E]/g, "")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

/**
 * Builds a real, self-contained PDF file (no external library) from styled
 * text lines — used for customer receipts, so "Download PDF" saves an
 * actual .pdf instead of relying on the print dialog.
 */
export function buildPdf(lines: PdfLine[]): Blob {
  const pageWidth = 226; // ~80mm thermal receipt width, in points
  const margin = 14;
  const maxWidth = pageWidth - margin * 2;
  const wrapped: (PdfLine & { y: number })[] = [];
  let height = margin + 6;
  for (const line of lines) {
    const size = line.size ?? 9;
    const charsPerLine = Math.max(8, Math.floor(maxWidth / (size * 0.52)));
    const words = line.text.split(/\s+/).filter(Boolean);
    const chunks: string[] = [];
    let cur = "";
    for (const word of words) {
      if ((cur ? `${cur} ${word}` : word).length <= charsPerLine) cur = cur ? `${cur} ${word}` : word;
      else {
        if (cur) chunks.push(cur);
        cur = word;
      }
    }
    chunks.push(cur);
    for (const chunk of chunks) {
      height += (line.gap ?? 0) + size * 1.45;
      wrapped.push({ ...line, text: chunk, y: height });
    }
  }
  const pageHeight = Math.ceil(height + margin);
  let content = "";
  for (const line of wrapped) {
    const size = line.size ?? 9;
    const font = line.bold ? "F2" : "F1";
    const text = pdfEscape(line.text);
    const textWidth = text.length * size * 0.52;
    const x = line.align === "center" ? Math.max(margin, (pageWidth - textWidth) / 2) : margin;
    content += `BT /${font} ${size} Tf ${x.toFixed(1)} ${(pageHeight - line.y).toFixed(1)} Td (${text}) Tj ET\n`;
  }
  const objects: string[] = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>",
    `<< /Length ${content.length} >>\nstream\n${content}endstream`,
  ];
  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xrefAt = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) pdf += `${String(off).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF`;
  return new Blob([pdf], { type: "application/pdf" });
}

/** The seven platform roles from the ShizPOS brief, and the app permission
 * level each one maps to. The role itself is stored on the server (account
 * or staff profile); the client only maps it to a permission level. */
export const PLATFORM_ROLES = [
  "Super Admin",
  "Restaurant Owner",
  "Branch Manager",
  "Cashier",
  "Waiter",
  "Kitchen Staff",
  "Inventory Manager",
] as const;
export type PlatformRole = (typeof PLATFORM_ROLES)[number];
export type PermissionLevel = "Admin" | "Manager" | "Cashier" | "Staff";

export function permissionForRole(role: string): PermissionLevel {
  switch (role) {
    case "Super Admin":
    case "Restaurant Owner":
    case "Admin":
      return "Admin";
    case "Branch Manager":
    case "Inventory Manager":
    case "Manager":
      return "Manager";
    case "Cashier":
      return "Cashier";
    default:
      return "Staff";
  }
}
