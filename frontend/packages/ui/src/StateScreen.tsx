import type { ReactNode } from "react";
import { Icon, type IconName } from "./Icon";

/** Full-page loading, error and "nothing here" screens. */
export function StateScreen({ icon, title, children, action, busy }: {
  icon: IconName; title: string; children?: ReactNode; action?: ReactNode; busy?: boolean;
}) {
  return (
    <main className="grid min-h-dvh place-items-center p-4">
      <div role={busy ? "status" : "alert"} className="df-card grid w-full max-w-sm justify-items-center gap-3 p-8 text-center">
        <span aria-hidden className={`grid size-16 place-items-center rounded-full bg-primary/12 text-primary${busy ? " animate-pulse" : ""}`}><Icon name={icon} size={30} /></span>
        <h1 className="text-2xl">{title}</h1>
        {children && <p className="text-sm text-muted">{children}</p>}
        {action}
      </div>
    </main>
  );
}
