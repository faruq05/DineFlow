import { useRef, type KeyboardEvent } from "react";
import { cx } from "./cx";

export interface TabItem { id: string; label: string; icon?: string; badge?: string | number }

/** Accessible tab list (arrow keys, roving tabindex). Render panels yourself, keyed by `value`. */
export function Tabs({ items, value, onChange, label, className, wrap }: {
  items: TabItem[]; value: string; onChange: (id: string) => void; label: string; className?: string; wrap?: boolean;
}) {
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  function onKey(e: KeyboardEvent) {
    const i = items.findIndex((t) => t.id === value);
    let n: number;
    if (e.key === "ArrowRight") n = (i + 1) % items.length;
    else if (e.key === "ArrowLeft") n = (i - 1 + items.length) % items.length;
    else if (e.key === "Home") n = 0;
    else if (e.key === "End") n = items.length - 1;
    else return;
    e.preventDefault();
    const next = items[n]!;
    onChange(next.id);
    refs.current[next.id]?.focus();
  }
  return (
    <div role="tablist" aria-label={label} onKeyDown={onKey} className={cx("no-scrollbar flex gap-2 py-1", wrap ? "flex-wrap" : "overflow-x-auto", className)}>
      {items.map((t) => {
        const active = t.id === value;
        return (
          <button
            key={t.id}
            ref={(el) => { refs.current[t.id] = el; }}
            role="tab"
            type="button"
            id={`tab-${t.id}`}
            aria-selected={active}
            aria-controls={`panel-${t.id}`}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(t.id)}
            className={cx(
              "inline-flex h-10 shrink-0 items-center gap-2 rounded-full px-4 text-sm font-medium transition duration-200 cursor-pointer",
              active ? "bg-primary text-primary-fg shadow-[0_8px_18px_-8px_var(--df-primary)]" : "bg-surface/70 text-muted hover:text-fg border border-line",
            )}
          >
            {t.icon && <span aria-hidden>{t.icon}</span>}
            {t.label}
            {t.badge !== undefined && <span className="opacity-70">{t.badge}</span>}
          </button>
        );
      })}
    </div>
  );
}
