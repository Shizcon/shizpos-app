import { useEffect, useState, type ReactNode } from "react";
import { toDataURL } from "qrcode";
import { elapsedLabel, money, STATUS_META, timeLabel, type Order } from "./lib";

export function StatusPill({ status }: { status: Order["status"] }) {
  const meta = STATUS_META[status];
  return (
    <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${meta.className}`}>
      {meta.label}
    </span>
  );
}

export function EmptyNote({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-[var(--radius)] border border-dashed border-[var(--border)] bg-[var(--surface)] px-4 py-6 text-center text-sm text-[var(--dim)]">
      {children}
    </div>
  );
}

/** A kitchen-style ticket: table, age, lines, total, and caller-supplied actions. */
export function OrderTicket({
  order,
  now,
  children,
}: {
  order: Order;
  now: number;
  children?: ReactNode;
}) {
  const fresh = order.status === "new" && now - new Date(order.createdAt).getTime() < 5 * 60000;
  return (
    <article
      className={`overflow-hidden rounded-[var(--radius)] border bg-[var(--surface)] ${
        fresh ? "border-[var(--chili)]" : "border-[var(--border)]"
      }`}
    >
      <div className="flex items-center justify-between gap-2 px-3 pt-3">
        <p className="text-base font-bold">
          {order.tableLabel}{" "}
          <span className="text-sm font-semibold text-[var(--dim)]">· {order.tableCode}</span>
        </p>
        <StatusPill status={order.status} />
      </div>
      <p className="px-3 text-xs text-[var(--dim)]">
        Ticket #{order.id} · {timeLabel(order.createdAt)} · {elapsedLabel(order.createdAt, now)} ago
      </p>
      <ul className="px-3 py-2">
        {order.items.map((item) => (
          <li key={item.id} className="flex items-baseline justify-between gap-2 py-0.5 text-sm">
            <span>
              <span className="font-bold text-[var(--accent)]">{item.qty}×</span> {item.name}
              {item.note && <span className="block pl-6 text-xs text-[var(--dim)]">{item.note}</span>}
            </span>
            <span className="shrink-0 text-[var(--dim)]">{money(item.unitPrice * item.qty)}</span>
          </li>
        ))}
      </ul>
      {order.note && (
        <p className="mx-3 mb-2 rounded bg-[var(--surface-alt)] px-2 py-1 text-xs text-[var(--dim)]">
          Note: {order.note}
        </p>
      )}
      <div className="flex items-center justify-between border-t border-dashed border-[var(--border)] px-3 py-2">
        <span className="text-sm font-bold">{money(order.total)}</span>
        {children && <div className="flex flex-wrap justify-end gap-2">{children}</div>}
      </div>
    </article>
  );
}

/** Renders a QR code for the given payload text. */
export function QrImage({ text, size = 176, label }: { text: string; size?: number; label: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    toDataURL(text, { width: size * 2, margin: 1, errorCorrectionLevel: "M" })
      .then((url) => {
        if (live) setSrc(url);
      })
      .catch(() => {
        if (live) setSrc(null);
      });
    return () => {
      live = false;
    };
  }, [text, size]);
  if (!src) {
    return (
      <div
        aria-label={label}
        className="flex items-center justify-center rounded bg-[var(--surface-alt)] text-xs text-[var(--dim)]"
        style={{ width: size, height: size }}
      >
        QR…
      </div>
    );
  }
  return <img src={src} alt={label} width={size} height={size} className="rounded" />;
}

export function ActionButton({
  children,
  onClick,
  disabled,
  variant = "primary",
  ariaLabel,
}: {
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  variant?: "primary" | "ghost" | "danger";
  ariaLabel?: string;
}) {
  const styles =
    variant === "primary"
      ? "bg-[var(--accent)] text-[var(--on-accent)]"
      : variant === "danger"
        ? "bg-transparent text-[var(--chili)] border border-[var(--chili)]"
        : "bg-[var(--surface-alt)] text-[var(--text)]";
  return (
    <button
      type="button"
      aria-label={ariaLabel}
      onClick={onClick}
      disabled={disabled}
      className={`rounded-full px-3 py-1.5 text-sm font-semibold disabled:opacity-50 ${styles}`}
    >
      {children}
    </button>
  );
}
