import type { HTMLAttributes } from "react";
import { cx } from "./cx";

export function Card({ className, interactive, ...rest }: HTMLAttributes<HTMLDivElement> & { interactive?: boolean }) {
  return (
    <div
      {...rest}
      className={cx(
        "rounded-lg border border-line bg-surface shadow-card",
        interactive && "transition hover:-translate-y-0.5 hover:shadow-pop cursor-pointer",
        className,
      )}
    />
  );
}
