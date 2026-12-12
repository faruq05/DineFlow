import { useId, type InputHTMLAttributes, type ReactNode } from "react";
import { cx } from "./cx";

export interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  hint?: ReactNode;
  error?: string;
}

/** Labelled input with hint/error wired through aria. */
export function Field({ label, hint, error, className, id, ...rest }: FieldProps) {
  const auto = useId();
  const fid = id ?? auto;
  const msgId = `${fid}-msg`;
  return (
    <div className={cx("grid gap-1", className)}>
      <label htmlFor={fid} className="text-sm font-medium">{label}</label>
      <input
        {...rest}
        id={fid}
        aria-invalid={error ? true : undefined}
        aria-describedby={error || hint ? msgId : undefined}
        className={cx(
          "h-11 rounded-md border bg-surface px-3.5 text-sm placeholder:text-muted transition",
          error ? "border-danger" : "border-line hover:border-muted focus:border-primary",
        )}
      />
      {(error || hint) && <p id={msgId} className={cx("text-xs", error ? "text-danger" : "text-muted")}>{error ?? hint}</p>}
    </div>
  );
}
