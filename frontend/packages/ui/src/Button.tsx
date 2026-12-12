import type { ButtonHTMLAttributes } from "react";
import { cx } from "./cx";

type Variant = "primary" | "secondary" | "soft" | "outline" | "glass" | "ghost" | "danger";
type Size = "sm" | "md" | "lg" | "icon";

const variants: Record<Variant, string> = {
  primary: "bg-primary text-primary-fg shadow-[0_10px_22px_-10px_var(--df-primary)] hover:-translate-y-px hover:brightness-110",
  secondary: "bg-secondary text-secondary-fg shadow-[0_10px_22px_-10px_var(--df-secondary)] hover:-translate-y-px hover:brightness-110",
  soft: "bg-primary/12 text-primary hover:bg-primary/20",
  outline: "border border-line bg-surface text-fg hover:border-primary hover:text-primary",
  glass: "df-glass text-fg hover:brightness-105",
  ghost: "text-fg hover:bg-fg/8",
  danger: "bg-danger text-white hover:brightness-110",
};
const sizes: Record<Size, string> = {
  sm: "h-8 px-3 text-sm",
  md: "h-10 px-4 text-sm",
  lg: "h-12 px-6 text-base",
  icon: "size-10 shrink-0",
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  block?: boolean;
}

export function Button({ variant = "primary", size = "md", loading, block, className, disabled, children, ...rest }: ButtonProps) {
  return (
    <button
      type="button"
      {...rest}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cx(
        "inline-flex items-center justify-center gap-2 rounded-button font-medium transition duration-200 active:scale-[.97] disabled:opacity-50 disabled:pointer-events-none cursor-pointer",
        variants[variant], sizes[size], block && "w-full", className,
      )}
    >
      {loading && <span className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden />}
      {children}
    </button>
  );
}
