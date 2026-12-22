import { localeFor, tr } from "@dineflow/i18n";
/** Small building blocks shared by the platform screens. */
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { formatMoney } from "@dineflow/mocks";
import { Badge, Card, Icon, cx, useToast, type IconName } from "@dineflow/ui";
import { api } from "./api";
import type { Flag, Rules } from "./types";

export const money = (minor: number, currency: string) => formatMoney(minor, currency, localeFor());
export const num = (n: number) => new Intl.NumberFormat(localeFor()).format(n);
export const day = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString(localeFor(), { day: "numeric", month: "short" });

/** "3 hours ago", or a dash when there is no date. */
export function ago(iso: string | null): string {
  if (!iso) return tr("Never");
  const minutes = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  const rtf = new Intl.RelativeTimeFormat(localeFor(), { numeric: "auto" });
  if (minutes < 60) return rtf.format(-minutes, "minute");
  if (minutes < 60 * 24) return rtf.format(-Math.round(minutes / 60), "hour");
  return rtf.format(-Math.round(minutes / 1440), "day");
}

export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-2xl sm:text-[1.75rem]">{title}</h1>
        {subtitle && <p className="mt-0.5 text-sm text-muted">{subtitle}</p>}
      </div>
      {action && <div className="flex flex-wrap items-center gap-2">{action}</div>}
    </header>
  );
}

const TONES = {
  primary: "bg-primary/12 text-primary",
  secondary: "bg-secondary/15 text-secondary",
  accent: "bg-accent/25 text-warning",
  success: "bg-success/15 text-success",
  danger: "bg-danger/12 text-danger",
} as const;

/** One headline number. `hint` is plain text under it, e.g. the change from the period before. */
export function Stat({ label, value, hint, icon, tone = "primary" }: { label: string; value: string; hint?: string; icon?: IconName; tone?: keyof typeof TONES }) {
  return (
    <Card className="flex items-start justify-between gap-3 p-4">
      <div className="min-w-0">
        <p className="truncate text-xs font-medium text-muted">{label}</p>
        <p className="df-price mt-1 truncate text-xl leading-tight xl:text-2xl">{value}</p>
        {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
      </div>
      {icon && <span className={cx("hidden size-10 shrink-0 place-items-center rounded-md sm:grid", TONES[tone])}><Icon name={icon} size={19} /></span>}
    </Card>
  );
}

export const Stats = ({ children }: { children: ReactNode }) => <div className="mb-4 grid grid-cols-2 gap-3 xl:grid-cols-4">{children}</div>;

export function Panel({ title, action, children, className, flush }: { title: string; action?: ReactNode; children: ReactNode; className?: string; flush?: boolean }) {
  return (
    <Card className={cx("flex min-w-0 flex-col overflow-hidden", className)}>
      <div className="flex min-h-13 items-center justify-between gap-3 border-b border-line px-4 py-2.5">
        <h2 className="text-base">{title}</h2>
        {action}
      </div>
      <div className={cx("min-w-0 flex-1", !flush && "p-4")}>{children}</div>
    </Card>
  );
}

export function Empty({ icon = "box", children }: { icon?: IconName; children: ReactNode }) {
  return (
    <Card className="grid justify-items-center gap-3 p-10 text-center text-sm text-muted">
      <span className="grid size-12 place-items-center rounded-full bg-low"><Icon name={icon} /></span>
      {children}
    </Card>
  );
}

export function Pills<T extends string | number>({ label, value, onChange, items }: {
  label: string; value: T; onChange: (v: T) => void; items: { value: T; label: string }[];
}) {
  return (
    <div className="no-scrollbar flex min-w-0 gap-2 overflow-x-auto pb-1" role="group" aria-label={label}>
      {items.map((i) => (
        <button key={String(i.value)} type="button" aria-pressed={value === i.value} onClick={() => onChange(i.value)}
          className={cx("h-9 shrink-0 cursor-pointer rounded-full border px-4 text-sm font-medium transition", value === i.value ? "border-fg bg-fg text-bg" : "border-line bg-surface hover:border-primary")}>
          {i.label}
        </button>
      ))}
    </div>
  );
}

export const PERIODS = [7, 30, 90] as const;
export type Days = (typeof PERIODS)[number];
export const periodItems = () => PERIODS.map((d) => ({ value: d, label: tr("{0} days", d) }));

/** Loads one GET endpoint. The result is thrown away when the path changes, so a slow answer never shows the wrong period. */
export function useLoad<T>(path: string, every = 0) {
  const toast = useToast();
  const [state, setState] = useState<{ path: string; data: T } | null>(null);
  const failed = useRef(false);
  const reload = useCallback(() => api<{ data: T }>(path).then(
    (r) => { failed.current = false; setState({ path, data: r.data }); },
    (e: Error) => { if (!failed.current) toast(e.message); failed.current = true; },
  ), [path, toast]);
  useEffect(() => {
    void reload();
    if (!every) return;
    const timer = setInterval(() => { if (!document.hidden) void reload(); }, every);
    return () => clearInterval(timer);
  }, [reload, every]);
  return [state?.path === path ? state.data : null, reload] as const;
}

/** Runs one change at a time and shows the outcome. */
export function useAction() {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const run = useCallback(async (work: () => Promise<unknown>, done?: string) => {
    if (running.current) return false; // no double submit
    running.current = true;
    setBusy(true);
    try {
      await work();
      if (done) toast(done);
      return true;
    } catch (e) {
      toast((e as Error).message);
      return false;
    } finally {
      running.current = false;
      setBusy(false);
    }
  }, [toast]);
  return { run, busy };
}

export function StatusBadge({ status }: { status: "active" | "suspended" }) {
  return <Badge tone={status === "active" ? "success" : "danger"}>{status === "active" ? tr("Active") : tr("Suspended")}</Badge>;
}

/** "+12%" or "−8%" from the period before; honest about having nothing to compare with. */
export function trendText(percent: number | null): string {
  if (percent === null) return tr("No earlier period to compare");
  return tr("{0} compared with the period before", `${percent > 0 ? "+" : percent < 0 ? "−" : ""}${Math.abs(percent)}%`);
}

export function Trend({ percent }: { percent: number | null }) {
  if (percent === null) return <span className="text-muted" title={tr("No earlier period to compare")}>–</span>;
  return <span className={cx("text-xs font-medium", percent > 0 ? "text-success" : percent < 0 ? "text-danger" : "text-muted")}>{percent > 0 ? "▲" : percent < 0 ? "▼" : "•"} {Math.abs(percent)}%</span>;
}

/** What a warning says, with the numbers that caused it. */
export function flagText(f: Flag): string {
  switch (f.kind) {
    case "inactive": return f.days === null ? tr("Has never received an order") : tr("No orders for {0} days", f.days);
    case "orders_dropped": return tr("Orders fell from {0} to {1} week on week", f.previous_7, f.last_7);
    case "high_cancellations": return tr("{0} of {1} orders cancelled in 30 days", f.cancelled, f.placed);
    case "ai_errors": return tr("{0} of {1} AI requests failed this week", f.failed, f.requests);
    case "low_rating": return tr("Average rating {0} from {1} reviews", f.average, f.reviews);
  }
}

/** The rules behind every warning, so nobody has to guess what triggers one. */
export function rulesText(r: Rules): string[] {
  return [
    tr("No orders for {0} days or more", r.inactive_days),
    tr("Orders in the last 7 days at {0}% or less of the 7 days before (when that was {1} or more)", r.drop_below_percent, r.drop_min_orders),
    tr("{0}% or more of orders cancelled in 30 days (from {1} orders)", r.cancel_at_percent, r.cancel_min_orders),
    tr("{0}% or more of AI requests failed in 7 days (from {1} requests)", r.ai_fail_at_percent, r.ai_min_requests),
    tr("Average rating under {0} in 30 days (from {1} reviews)", r.rating_below, r.rating_min_reviews),
  ];
}

/** Marks what the data cannot show yet, in words, instead of a number that would mislead. */
export const UNAVAILABLE: Record<string, string> = {
  subscriptions: "Subscriptions and plans",
  plan: "Plan and limits",
  subscription: "Subscription and payment status",
  sms_usage: "SMS usage",
  whatsapp_usage: "WhatsApp usage",
  system_health: "System health and errors",
};

export function NotTracked({ keys }: { keys: string[] }) {
  return (
    <ul className="grid gap-2 text-sm">
      {keys.map((k) => (
        <li key={k} className="flex items-center justify-between gap-3">
          <span>{tr(UNAVAILABLE[k] ?? k)}</span>
          <Badge>{tr("Not set up yet")}</Badge>
        </li>
      ))}
    </ul>
  );
}

/** Bars for one number per day. One series, so no legend; the first and last date are named. */
export function DailyChart({ days, format, label }: { days: { date: string; value: number }[]; format: (n: number) => string; label: string }) {
  const peak = Math.max(0, ...days.map((d) => d.value));
  if (peak === 0) return <p className="py-10 text-center text-sm text-muted">{tr("Nothing in this period yet.")}</p>;
  return (
    <div>
      <ol className="flex h-52 items-stretch gap-px sm:gap-0.5" aria-label={label}>
        {days.map((d) => (
          <li key={d.date} className="group flex min-w-0 flex-1 flex-col justify-end border-b border-line" title={`${day(d.date)}: ${format(d.value)}`}>
            <span className="block w-full rounded-t-[3px] bg-primary/55 transition-colors group-hover:bg-primary" style={{ height: `${d.value > 0 ? Math.max(2, (d.value / peak) * 100) : 0}%` }} />
            <span className="sr-only">{day(d.date)}: {format(d.value)}</span>
          </li>
        ))}
      </ol>
      <div className="mt-1.5 flex justify-between text-xs text-muted"><span>{day(days[0]!.date)}</span><span>{tr("Highest day {0}", format(peak))}</span><span>{day(days[days.length - 1]!.date)}</span></div>
    </div>
  );
}

/** Labelled horizontal bars in one hue: how a total splits. */
export function ShareBars({ rows }: { rows: { label: string; value: number; shown: string }[] }) {
  const total = rows.reduce((n, r) => n + r.value, 0);
  return (
    <ul className="grid gap-3">
      {rows.map((r) => (
        <li key={r.label} className="grid gap-1.5">
          <div className="flex items-baseline justify-between gap-2 text-sm">
            <span>{r.label}<span className="ml-2 text-xs text-muted">{total ? Math.round((r.value / total) * 100) : 0}%</span></span>
            <span className="df-price">{r.shown}</span>
          </div>
          <span className="h-2 overflow-hidden rounded-full bg-high"><span className="block h-full rounded-r-[4px] bg-primary" style={{ width: `${total ? (r.value / total) * 100 : 0}%` }} /></span>
        </li>
      ))}
    </ul>
  );
}


export type Tone = "primary" | "success" | "warning" | "danger" | "info";
const TONE_BG: Record<Tone, string> = {
  primary: "bg-primary", success: "bg-[var(--c-success,#15803d)]", warning: "bg-[var(--c-warning,#b45309)]", danger: "bg-[var(--c-danger,#ba1a1a)]", info: "bg-[var(--c-info,#0e7490)]",
};
const TONE_TEXT: Record<Tone, string> = {
  primary: "text-primary", success: "text-[var(--c-success,#15803d)]", warning: "text-[var(--c-warning,#b45309)]", danger: "text-[var(--c-danger,#ba1a1a)]", info: "text-[var(--c-info,#0e7490)]",
};

/** Clickable status tiles: each one is a colour-coded count that filters the list below it. */
export function StatusTiles({ items, value, onChange, label }: {
  items: { value: string; label: string; count: number; tone: Tone; icon: IconName }[]; value: string; onChange: (v: string) => void; label: string;
}) {
  return (
    <div role="group" aria-label={label} className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {items.map((it) => {
        const on = value === it.value;
        return (
          <button key={it.value} type="button" aria-pressed={on} onClick={() => onChange(it.value)}
            className={cx("grid cursor-pointer gap-2 rounded-xl border bg-surface p-4 text-left shadow-card transition hover:-translate-y-px",
              on ? "border-current ring-2 ring-current/25" : "border-line", TONE_TEXT[it.tone])}>
            <span className="flex items-center justify-between">
              <span className={cx("grid size-9 place-items-center rounded-lg text-white", TONE_BG[it.tone])}><Icon name={it.icon} size={18} /></span>
              <span className="df-price text-2xl font-bold text-fg">{it.count}</span>
            </span>
            <span className="text-sm font-medium text-fg">{it.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Coloured bars for how a total splits across statuses or plans. */
export function ToneBars({ rows }: { rows: { label: string; value: number; shown: string; tone?: Tone }[] }) {
  const total = rows.reduce((n, r) => n + r.value, 0);
  return (
    <ul className="grid gap-3">
      {rows.map((r) => (
        <li key={r.label} className="grid gap-1.5">
          <div className="flex items-baseline justify-between gap-2 text-sm">
            <span className="flex items-center gap-2"><span className={cx("size-2.5 rounded-full", TONE_BG[r.tone ?? "primary"])} />{r.label}<span className="text-xs text-muted">{total ? Math.round((r.value / total) * 100) : 0}%</span></span>
            <span className="df-price">{r.shown}</span>
          </div>
          <span className="h-2.5 overflow-hidden rounded-full bg-high"><span className={cx("block h-full rounded-r-[4px]", TONE_BG[r.tone ?? "primary"])} style={{ width: `${total ? (r.value / total) * 100 : 0}%` }} /></span>
        </li>
      ))}
    </ul>
  );
}

/** "1500.50" typed by a person to minor units; null when it is not a positive amount. */
export function toMinor(text: string): number | null {
  const n = Number(text.replace(/,/g, "").trim());
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : null;
}
export const fromMinor = (minor: number | null | undefined) => (minor == null ? "" : String(minor / 100));

export const dateText = (iso: string | null | undefined) => (iso ? new Date(iso.includes("T") || iso.includes("Z") ? iso : iso.replace(" ", "T") + "Z").toLocaleDateString(localeFor(), { dateStyle: "medium" }) : "–");

const PermissionContext = createContext<string[]>([]);
export const PermissionProvider = PermissionContext.Provider;
/** Whether the signed-in staff member holds a permission. The server checks it again on every request. */
export const useCan = () => { const list = useContext(PermissionContext); return (permission: string) => list.includes(permission); };

const STATUS_TONE: Record<string, "success" | "primary" | "danger" | "warning" | "neutral"> = {
  active: "success", trialing: "primary", past_due: "danger", canceled: "neutral", expired: "neutral", open: "warning", paid: "success", void: "neutral", overdue: "danger",
};
const STATUS_TEXT: Record<string, string> = {
  active: "Active", trialing: "Trial", past_due: "Past due", canceled: "Canceled", expired: "Expired", open: "Open", paid: "Paid", void: "Void", overdue: "Overdue",
};
/** One badge for any subscription or invoice status. */
export function StateBadge({ status }: { status: string }) {
  return <Badge tone={STATUS_TONE[status] ?? "neutral"}>{tr(STATUS_TEXT[status] ?? status)}</Badge>;
}
