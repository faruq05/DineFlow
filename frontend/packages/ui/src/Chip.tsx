import type { ButtonHTMLAttributes } from "react";
import { cx } from "./cx";

/** Toggle chip for filters (dietary, spice) and option choices. */
export function Chip({ pressed, className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { pressed: boolean }) {
  return (
    <button
      type="button"
      {...rest}
      aria-pressed={pressed}
      className={cx(
        "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-sm transition duration-200 cursor-pointer active:scale-[.97]",
        pressed ? "border-primary bg-primary text-primary-fg shadow-[0_6px_16px_-8px_var(--df-primary)]" : "border-line bg-surface/70 text-fg hover:border-primary/60",
        className,
      )}
    />
  );
}
