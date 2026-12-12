import type { ButtonHTMLAttributes } from "react";
import { cx } from "./cx";

/** Toggle chip for filters (dietary, spice) and option choices. */
export function Chip({ pressed, className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { pressed: boolean }) {
  return (
    <button
      {...rest}
      aria-pressed={pressed}
      className={cx(
        "h-8 rounded-full border px-3 text-sm transition cursor-pointer",
        pressed ? "border-primary bg-primary/10 text-primary" : "border-line text-muted hover:text-fg hover:border-muted",
        className,
      )}
    />
  );
}
