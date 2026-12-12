import type { HTMLAttributes } from "react";
import { cx } from "./cx";

export function Card({ className, interactive, glass, ...rest }: HTMLAttributes<HTMLDivElement> & { interactive?: boolean; glass?: boolean }) {
  return (
    <div
      {...rest}
      className={cx(
        "rounded-lg",
        glass ? "df-glass" : "border border-line bg-surface shadow-card",
        interactive && "transition duration-200 hover:-translate-y-0.5 hover:shadow-pop cursor-pointer",
        className,
      )}
    />
  );
}
