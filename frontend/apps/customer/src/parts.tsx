import { formatMoney, startingPrice, type MenuItem } from "@dineflow/mocks";
import type { Totals } from "@dineflow/mocks";
import { tr } from "@dineflow/i18n";
/** Layout pieces shared by the diner screens. */
import type { ReactNode } from "react";
import { Icon, Photo, cx, scene } from "@dineflow/ui";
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
    <header className="sticky top-0 z-20 border-b border-line/70 bg-bg/90 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3 lg:px-8">
        <RoundButton label={tr("Back")} onClick={onBack}><Icon name="back" /></RoundButton>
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
    <div className={cx("fixed inset-x-0 bottom-0 z-20 border-t border-line/70 bg-surface/95 shadow-pop pb-[env(safe-area-inset-bottom)] backdrop-blur", className)}>
      <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3 lg:px-8">{children}</div>
    </div>
  );
}

export function Row({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return (
    <div className={cx("flex items-baseline justify-between gap-3", strong ? "mt-2 border-t border-line pt-3 text-base font-semibold" : "text-sm text-muted")}>
      <dt>{tr(k)}</dt><dd className={cx("df-price", strong && "text-xl text-primary")}>{v}</dd>
    </div>
  );
}

/** Bill lines shared by the cart, checkout and receipt. */
export function BillRows({ totals, format }: { totals: Totals; format: (n: number) => string }) {
  return (
    <dl className="grid gap-1.5">
      <Row k="Items subtotal" v={format(totals.subtotal)} />
      {!!totals.discount && <Row k="Coupon discount" v={`−${format(totals.discount)}`} />}
      {totals.charges.map((c) => <Row key={c.name} k={`${tr(c.name)} (${c.rate_bps / 100}%)`} v={format(c.amount)} />)}
      <Row k="Total payable" v={format(totals.total)} strong />
    </dl>
  );
}

/** The photo and tint behind each cover picked in the customization studio. */
const COVERS = {
  bistro: ["dining-room", "var(--df-primary)"],
  garden: ["open-hall", "var(--df-secondary)"],
  night: ["bar-room", "var(--df-fg)"],
} as const;

export function Hero({ cover, className, children }: { cover: keyof typeof COVERS; className?: string; children?: ReactNode }) {
  const [photo, tint] = COVERS[cover] ?? COVERS.bistro;
  return (
    <div className={cx("relative isolate overflow-hidden bg-fg", className)}>
      <Photo src={scene(photo)} eager className="absolute inset-0 -z-20 size-full" />
      <div aria-hidden className="df-scrim absolute inset-0 -z-10" />
      <div aria-hidden className="absolute inset-0 -z-10" style={{ background: `linear-gradient(160deg, color-mix(in srgb, ${tint} 38%, transparent), transparent 55%)` }} />
      {children}
    </div>
  );
}

export function useTableLabel() {
  const { tableName, profile } = useMenu();
  return [tr("Table {0}", tableName.replace(/^T(?=\d)/, "")), profile.branch].filter(Boolean).join(" · ");
}

/** "From ৳180" where sizes change the price. */
export function priceLabel(item: MenuItem) {
  const { price, from } = startingPrice(item);
  return from ? tr("From {0}", formatMoney(price)) : formatMoney(price);
}

