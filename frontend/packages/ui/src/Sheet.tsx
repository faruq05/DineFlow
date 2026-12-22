import { tr } from "@dineflow/i18n";
import { useEffect, useRef, type ReactNode } from "react";
import { cx } from "./cx";

/**
 * Modal sheet on the native <dialog>: focus trap, Esc to close and inert background
 * come from the platform. Bottom sheet on mobile, centered panel on desktop;
 * `side="right"` makes a drawer.
 */
export function Sheet({ open, onClose, title, children, side = "bottom", footer }: {
  open: boolean; onClose: () => void; title: string; children: ReactNode; side?: "bottom" | "right" | "center"; footer?: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-label={title}
      onClose={onClose}
      onClick={(e) => { if (e.target === ref.current) onClose(); }}
      className={cx(
        "m-0 max-h-none max-w-none bg-transparent p-0 text-fg backdrop:bg-black/45",
        side === "bottom" ? "fixed inset-x-0 bottom-0 top-auto w-full sm:inset-0 sm:m-auto sm:h-fit sm:w-fit" : side === "center" ? "fixed inset-0 m-auto h-fit w-[min(40rem,calc(100vw-2rem))] max-h-[calc(100dvh-2rem)] max-w-none" : "fixed inset-y-0 right-0 left-auto h-full",
      )}
    >
      {open && (
        <div className={cx(
          "df-glass df-sheet-in flex flex-col",
          side === "bottom" ? "max-h-[90dvh] w-full rounded-t-lg sm:w-[28rem] sm:rounded-lg" : side === "center" ? "max-h-[calc(100dvh-2rem)] w-full rounded-xl shadow-pop" : "h-full max-h-none w-[min(26rem,100vw)] rounded-l-lg",
        )}>
          <header className="flex items-center justify-between border-b border-[var(--df-glass-line)] px-5 py-4">
            <h2 className="text-lg">{title}</h2>
            <button type="button" onClick={onClose} aria-label={tr("Close")} className="grid size-8 place-items-center rounded-full text-muted hover:bg-fg/8 hover:text-fg cursor-pointer">✕</button>
          </header>
          <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
          {footer && <footer className="border-t border-[var(--df-glass-line)] px-5 py-4">{footer}</footer>}
        </div>
      )}
    </dialog>
  );
}
