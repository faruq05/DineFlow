import { localeFor, tr } from "@dineflow/i18n";
/** Small building blocks and hooks shared by the staff screens. */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { formatMoney } from "@dineflow/mocks";
import { Card, Icon, cx, useToast, type IconName } from "@dineflow/ui";
import { api, photo, type Category, type Dish } from "./api";

export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-2xl sm:text-[1.75rem]">{tr(title)}</h1>
        {subtitle && <p className="mt-0.5 text-sm text-muted">{tr(subtitle)}</p>}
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
export type Tone = keyof typeof TONES;

/** One headline number. */
export function Stat({ label, value, hint, icon, tone = "primary" }: { label: string; value: string; hint?: string; icon?: IconName; tone?: Tone }) {
  return (
    <Card className="flex items-start justify-between gap-3 p-4">
      <div className="min-w-0">
        <p className="truncate text-xs font-medium text-muted">{tr(label)}</p>
        <p className="df-price mt-1 truncate text-xl leading-tight xl:text-2xl">{value}</p>
        {hint && <p className="mt-1 truncate text-xs text-muted">{tr(hint)}</p>}
      </div>
      {icon && <span className={cx("hidden size-10 shrink-0 place-items-center rounded-md sm:grid", TONES[tone])}><Icon name={icon} size={19} /></span>}
    </Card>
  );
}

export const Stats = ({ children }: { children: ReactNode }) => <div className="mb-4 grid grid-cols-2 gap-3 xl:grid-cols-4">{children}</div>;

/** A titled card. */
export function Panel({ title, action, children, className, flush }: { title: string; action?: ReactNode; children: ReactNode; className?: string; flush?: boolean }) {
  return (
    <Card className={cx("flex min-w-0 flex-col overflow-hidden", className)}>
      <div className="flex min-h-13 items-center justify-between gap-3 border-b border-line px-4 py-2.5">
        <h2 className="text-base">{tr(title)}</h2>
        {action}
      </div>
      <div className={cx("min-w-0 flex-1", !flush && "p-4")}>{children}</div>
    </Card>
  );
}

/** Sales per day. One series, so no legend; the chosen day is the solid bar. */
export function DayBars({ days, selected, className, allLabels }: {
  days: { date: string; sales: number }[]; selected: string; className?: string;
  /** Only where the chart is wide enough; otherwise a value shows on the chosen day and on hover. */
  allLabels?: boolean;
}) {
  const peak = Math.max(1, ...days.map((d) => d.sales));
  return (
    <ol className={cx("flex h-56 items-stretch gap-2 sm:gap-3", className)} aria-label={tr("Sales by day")}>
      {days.map((d) => (
        <li key={d.date} className="group flex min-w-0 flex-1 flex-col items-center gap-2" title={`${d.date}: ${formatMoney(d.sales)}`}>
          <div className="flex w-full flex-1 flex-col items-center justify-end gap-1 border-b border-line">
            <span className={cx("df-price whitespace-nowrap text-[0.65rem]", d.date === selected ? "text-fg" : cx("hidden text-muted group-hover:block", allLabels && "xl:block"))}>
              {d.sales ? formatMoney(d.sales) : "–"}
            </span>
            <span className={cx("w-full max-w-12 rounded-t-[4px] transition-colors", d.date === selected ? "bg-primary" : "bg-primary/30 group-hover:bg-primary/55")}
              style={{ height: `${Math.max(1, (d.sales / peak) * 82)}%` }} />
          </div>
          <span className={cx("text-xs", d.date === selected ? "font-semibold" : "text-muted")}>{new Date(`${d.date}T12:00:00`).toLocaleDateString(localeFor(), { weekday: "short" })}</span>
          <span className="sr-only">{formatMoney(d.sales)}</span>
        </li>
      ))}
    </ol>
  );
}

const BAR_BG: Record<Tone, string> = { primary: "bg-primary", secondary: "bg-secondary", accent: "bg-accent", success: "bg-success", danger: "bg-danger" };

/** Coloured bars for how a total splits, e.g. stars or statuses. Each row carries its own tone. */
export function ToneBars({ rows }: { rows: { label: string; value: number; shown: string; tone?: Tone }[] }) {
  const total = rows.reduce((n, r) => n + r.value, 0);
  return (
    <ul className="grid gap-3">
      {rows.map((r) => (
        <li key={r.label} className="grid gap-1.5">
          <div className="flex items-baseline justify-between gap-2 text-sm">
            <span className="flex items-center gap-2"><span className={cx("size-2.5 rounded-full", BAR_BG[r.tone ?? "primary"])} />{r.label}<span className="text-xs text-muted">{total ? Math.round((r.value / total) * 100) : 0}%</span></span>
            <span className="df-price">{r.shown}</span>
          </div>
          <span className="h-2.5 overflow-hidden rounded-full bg-high"><span className={cx("block h-full rounded-r-[4px]", BAR_BG[r.tone ?? "primary"])} style={{ width: `${total ? (r.value / total) * 100 : 0}%` }} /></span>
        </li>
      ))}
    </ul>
  );
}

/** Labelled horizontal bars in one hue: how a total splits. */
export function ShareBars({ rows }: { rows: { label: string; value: number; shown: string }[] }) {
  const total = rows.reduce((n, r) => n + r.value, 0);
  return (
    <ul className="grid gap-3">
      {rows.map((r) => (
        <li key={tr(r.label)} className="grid gap-1.5">
          <div className="flex items-baseline justify-between gap-2 text-sm">
            <span className="capitalize">{r.label}<span className="ml-2 text-xs text-muted">{total ? Math.round((r.value / total) * 100) : 0}%</span></span>
            <span className="df-price">{r.shown}</span>
          </div>
          <span className="h-2 overflow-hidden rounded-full bg-high"><span className="block h-full rounded-r-[4px] bg-primary" style={{ width: `${total ? (r.value / total) * 100 : 0}%` }} /></span>
        </li>
      ))}
    </ul>
  );
}

export function DishThumb({ dish, className }: { dish?: Pick<Dish, "image_url" | "emoji">; className?: string }) {
  return (
    <span aria-hidden className={cx("grid shrink-0 place-items-center overflow-hidden rounded-md bg-low text-xl", className)}>
      {dish?.image_url ? <img src={photo(dish.image_url)!} alt="" loading="lazy" className="size-full object-cover" /> : dish?.emoji ?? "🍽️"}
    </span>
  );
}

/** Dishes by name, so order lines can show their photo. */
export function useDishes() {
  const [menu] = useLoad<Category[]>("/dashboard/menu");
  return new Map((menu ?? []).flatMap((c) => c.items).map((d) => [d.name_en, d]));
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
  label: string; value: T; onChange: (v: T) => void; items: { value: T; label: string; count?: number }[];
}) {
  return (
    <div className="no-scrollbar flex min-w-0 gap-2 overflow-x-auto pb-1" role="group" aria-label={label}>
      {items.map((i) => (
        <button key={String(i.value)} type="button" aria-pressed={value === i.value} onClick={() => onChange(i.value)}
          className={cx("h-9 shrink-0 cursor-pointer rounded-full border px-4 text-sm font-medium transition", value === i.value ? "border-fg bg-fg text-bg" : "border-line bg-surface hover:border-primary")}>
          {i.label}{i.count !== undefined && <span className="ml-1.5 opacity-70">{i.count}</span>}
        </button>
      ))}
    </div>
  );
}

/** Loads a GET endpoint; `every` re-reads it while the screen is open. */
export function useLoad<T>(path: string, every = 0) {
  const toast = useToast();
  const [data, setData] = useState<T | null>(null);
  const failed = useRef(false);
  const reload = useCallback(() => api<{ data: T }>(path).then(
    (r) => { failed.current = false; setData(r.data); },
    (e: Error) => { if (!failed.current) toast(e.message); failed.current = true; },
  ), [path, toast]);
  useEffect(() => {
    void reload();
    if (!every) return;
    const timer = setInterval(() => { if (!document.hidden) void reload(); }, every);
    return () => clearInterval(timer);
  }, [reload, every]);
  return [data, reload] as const;
}

/** Runs one change at a time, shows the outcome, then refreshes. */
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
      if (done) toast(tr(done));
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

let zone: string | undefined;
export const setTimeZone = (name: string) => { zone = name; };
/** The restaurant's date, which the server files orders under, whatever the device's time zone. */
export const today = (now = new Date()) => now.toLocaleDateString("en-CA", { timeZone: zone });
export const minutesSince = (iso: string) => Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
export const clock = (iso: string) => new Date(iso).toLocaleTimeString(localeFor(), { hour: "numeric", minute: "2-digit" });
export const tableNo = (name: string) => name.replace(/^T(?=\d)/, "");

export interface Daily {
  date: string; sales: number; orders: number; average: number; cancelled: number; charges: { name: string; rate_bps: number; amount: number }[]; refunded: number;
  paid: { cash: number; card: number; online: number };
  top: { name: string; qty: number; revenue: number }[];
  reviews: { order: string; table: string; rating: number; comment: string | null }[];
  week: { date: string; sales: number }[];
}
