import { tr } from "@dineflow/i18n";
import { useId, useState, type InputHTMLAttributes, type ReactNode } from "react";
import { Icon } from "./Icon";
import { cx } from "./cx";

export interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  hint?: ReactNode;
  error?: string;
}

/** Labelled input with hint/error wired through aria. Password fields get a show/hide toggle. */
export function Field({ label, hint, error, className, id, type, ...rest }: FieldProps) {
  const auto = useId();
  const fid = id ?? auto;
  const msgId = `${fid}-msg`;
  const [shown, setShown] = useState(false);
  const password = type === "password";
  const input = (
    <input
      {...rest}
      id={fid}
      type={password && shown ? "text" : type}
      aria-invalid={error ? true : undefined}
      aria-describedby={error || hint ? msgId : undefined}
      className={cx(
        "h-11 rounded-md border bg-surface px-3.5 text-sm placeholder:text-muted transition",
        password && "w-full pr-12",
        error ? "border-danger" : "border-line hover:border-muted focus:border-primary",
      )}
    />
  );
  return (
    <div className={cx("grid gap-1", className)}>
      <label htmlFor={fid} className="text-sm font-medium">{label}</label>
      {password ? (
        <div className="relative">
          {input}
          <button
            type="button"
            onClick={() => setShown((v) => !v)}
            aria-pressed={shown}
            aria-label={shown ? tr("Hide characters") : tr("Show characters")}
            aria-controls={fid}
            className="absolute inset-y-0 right-1 my-auto grid size-9 cursor-pointer place-items-center rounded-full text-muted transition hover:bg-fg/8 hover:text-fg focus-visible:outline-2 focus-visible:outline-primary"
          >
            <Icon name={shown ? "eyeOff" : "eye"} size={18} />
          </button>
        </div>
      ) : input}
      {(error || hint) && <p id={msgId} className={cx("text-xs", error ? "text-danger" : "text-muted")}>{error ?? hint}</p>}
    </div>
  );
}
