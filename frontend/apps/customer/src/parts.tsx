/** Layout pieces shared by the diner screens. */
import type { ReactNode } from "react";
import { restaurant } from "@dineflow/mocks";
import { Icon, cx } from "@dineflow/ui";
import { useMenu } from "./data";

export function RoundButton({ label, children, onClick, pressed }: { label: string; children: ReactNode; onClick: () => void; pressed?: boolean }) {
  return (
    <button type="button" aria-label={label} aria-pressed={pressed} onClick={onClick}
      className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-full border border-line bg-surface text-fg shadow-card transition hover:border-primary hover:text-primary active:scale-95">
      {children}
    </button>
  );
}

export function TopBar({ title, subtitle, onBack, action }: { title: string; subtitle?: string; onBack: () => void; action?: ReactNode }) {
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-bg/90 backdrop-blur">
      <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-3">
        <RoundButton label="Back" onClick={onBack}><Icon name="back" /></RoundButton>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-lg leading-tight">{title}</h1>
          {subtitle && <p className="truncate text-xs text-muted">{subtitle}</p>}
        </div>
        {action}
      </div>
    </header>
  );
}

/** Action bar pinned to the bottom of the screen. */
export function BottomBar({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cx("fixed inset-x-0 bottom-0 z-20 border-t border-line bg-bg/95 pb-[env(safe-area-inset-bottom)] backdrop-blur", className)}>
      <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-3">{children}</div>
    </div>
  );
}

export function Row({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return (
    <div className={cx("flex items-baseline justify-between gap-3", strong ? "mt-2 border-t border-line pt-3 text-base font-semibold" : "text-sm text-muted")}>
      <dt>{k}</dt><dd className={cx("df-price", strong && "text-xl text-primary")}>{v}</dd>
    </div>
  );
}

/** Bill lines shared by the cart, checkout and receipt. */
export function BillRows({ totals, format }: { totals: { subtotal: number; service: number; duty: number; tax: number; total: number }; format: (n: number) => string }) {
  const pct = (bps: number) => (bps ? ` (${bps / 100}%)` : "");
  return (
    <dl className="grid gap-1.5">
      <Row k="Items subtotal" v={format(totals.subtotal)} />
      <Row k={`Service charge${pct(restaurant.serviceChargeBps)}`} v={format(totals.service)} />
      {totals.duty > 0 && <Row k={`Supplementary duty${pct(restaurant.dutyBps)}`} v={format(totals.duty)} />}
      <Row k={`VAT${pct(restaurant.taxBps)}`} v={format(totals.tax)} />
      <Row k="Total payable" v={format(totals.total)} strong />
    </dl>
  );
}

const COVERS = {
  bistro: ["var(--df-primary)", "var(--df-accent)", "🍲", "🥖", "🍷"],
  garden: ["var(--df-secondary)", "var(--df-accent)", "🥗", "🌿", "🍋"],
  night: ["var(--df-fg)", "var(--df-primary)", "🕯️", "🍜", "🫖"],
} as const;

/** Cover art picked in the customization studio. Drawn in CSS, so it works offline. */
export function Hero({ cover, className, children }: { cover: keyof typeof COVERS; className?: string; children?: ReactNode }) {
  const [base, glow, a, b, c] = COVERS[cover] ?? COVERS.bistro;
  return (
    <div className={cx("relative isolate overflow-hidden", className)}
      style={{ background: `radial-gradient(90% 80% at 85% 10%, color-mix(in srgb, ${glow} 70%, transparent), transparent 60%), linear-gradient(150deg, color-mix(in srgb, ${base} 75%, black), color-mix(in srgb, ${base} 32%, black))` }}>
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 select-none">
        <span className="absolute -right-10 top-6 grid size-52 place-items-center rounded-full bg-white/10 text-8xl">{a}</span>
        <span className="absolute right-36 top-28 grid size-24 place-items-center rounded-full bg-white/10 text-5xl">{b}</span>
        <span className="absolute -left-6 top-10 grid size-28 place-items-center rounded-full bg-white/10 text-5xl opacity-80">{c}</span>
      </div>
      {children}
    </div>
  );
}

export function useTableLabel() {
  const { tableName, profile } = useMenu();
  return [`Table ${tableName.replace(/^T(?=\d)/, "")}`, profile.branch].filter(Boolean).join(" · ");
}
