import { useEffect, useRef, type ReactNode } from "react";
import { cx } from "./cx";

/**
 * Modal sheet on the native <dialog>: focus trap, Esc to close and inert background
 * come from the platform. Bottom sheet on mobile, centered panel on desktop;
 * `side="right"` makes a drawer.
 */
export function Sheet({ open, onClose, title, children, side = "bottom", footer }: {
  open: boolean; onClose: () => void; title: string; children: ReactNode; side?: "bottom" | "right"; footer?: ReactNode;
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
        "m-0 bg-transparent p-0 text-fg backdrop:bg-black/45 max-h-none max-w-none",
        side === "bottom" ? "fixed inset-x-0 bottom-0 top-auto w-full sm:inset-0 sm:m-auto sm:h-fit sm:w-fit" : "fixed inset-y-0 right-0 left-auto h-full",
      )}
    >
      <div className={cx(
        "flex flex-col bg-surface shadow-pop df-sheet-in max-h-[90dvh]",
        side === "bottom" ? "w-full rounded-t-lg sm:w-[28rem] sm:rounded-lg" : "h-full max-h-none w-[min(26rem,100vw)]",
      )}>
        <header className="flex items-center justify-between border-b border-line px-5 py-4">
          <h2 className="text-lg">{title}</h2>
          <button onClick={onClose} aria-label="Close" className="grid size-8 place-items-center rounded-full text-muted hover:bg-line/60 hover:text-fg cursor-pointer">✕</button>
        </header>
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && <footer className="border-t border-line px-5 py-4">{footer}</footer>}
      </div>
    </dialog>
  );
}
