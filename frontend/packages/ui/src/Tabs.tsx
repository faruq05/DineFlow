import { useRef, type KeyboardEvent } from "react";
import { cx } from "./cx";

export interface TabItem { id: string; label: string; badge?: string | number }

/** Accessible tab list (arrow keys, roving tabindex). Render panels yourself, keyed by `value`. */
export function Tabs({ items, value, onChange, label, className }: {
  items: TabItem[]; value: string; onChange: (id: string) => void; label: string; className?: string;
}) {
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  function onKey(e: KeyboardEvent) {
    const i = items.findIndex((t) => t.id === value);
    let n = i;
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
    <div role="tablist" aria-label={label} onKeyDown={onKey} className={cx("flex gap-1 overflow-x-auto no-scrollbar", className)}>
      {items.map((t) => {
        const active = t.id === value;
        return (
          <button
            key={t.id}
            ref={(el) => { refs.current[t.id] = el; }}
            role="tab"
            id={`tab-${t.id}`}
            aria-selected={active}
            aria-controls={`panel-${t.id}`}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(t.id)}
            className={cx(
              "shrink-0 rounded-full px-4 h-9 text-sm font-medium transition cursor-pointer",
              active ? "bg-primary text-primary-fg shadow-card" : "text-muted hover:text-fg hover:bg-line/60",
            )}
          >
            {t.label}
            {t.badge !== undefined && <span className="ml-1.5 opacity-70">{t.badge}</span>}
          </button>
        );
      })}
    </div>
  );
}
