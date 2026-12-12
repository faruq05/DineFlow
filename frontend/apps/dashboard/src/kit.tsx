/** Small building blocks and hooks shared by the staff screens. */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Card, Icon, cx, useToast, type IconName } from "@dineflow/ui";
import { api } from "./api";

export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-2xl sm:text-3xl">{title}</h1>
        {subtitle && <p className="text-sm text-muted">{subtitle}</p>}
      </div>
      {action && <div className="flex flex-wrap items-center gap-2">{action}</div>}
    </header>
  );
}

export function Stat({ label, value, hint, icon }: { label: string; value: string; hint?: string; icon?: IconName }) {
  return (
    <Card className="flex items-center gap-3 p-4">
      {icon && <span className="hidden size-11 shrink-0 place-items-center rounded-full bg-primary/12 text-primary sm:grid"><Icon name={icon} /></span>}
      <div className="min-w-0">
        <p className="truncate text-xs text-muted">{label}</p>
        <p className="df-price truncate text-xl sm:text-2xl">{value}</p>
        {hint && <p className="truncate text-xs text-muted">{hint}</p>}
      </div>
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
  label: string; value: T; onChange: (v: T) => void; items: { value: T; label: string; count?: number }[];
}) {
  return (
    <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1" role="group" aria-label={label}>
      {items.map((i) => (
        <button key={String(i.value)} type="button" aria-pressed={value === i.value} onClick={() => onChange(i.value)}
          className={cx("h-9 shrink-0 cursor-pointer rounded-full border px-4 text-sm font-medium transition", value === i.value ? "border-fg bg-fg text-bg" : "border-line bg-surface hover:border-primary")}>
          {i.label}{i.count !== undefined && <span className="ml-1.5 opacity-70">({i.count})</span>}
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

export const minutesSince = (iso: string) => Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
export const clock = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
export const tableNo = (name: string) => name.replace(/^T(?=\d)/, "");
