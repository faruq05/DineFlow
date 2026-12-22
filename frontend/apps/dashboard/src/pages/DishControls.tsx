import { tr } from "@dineflow/i18n";
import { Badge, Button } from "@dineflow/ui";
import type { ApiOrder } from "../api";
import { nextDishStep, type DishStep } from "./dishSteps";

export type DishItem = ApiOrder["items"][number];

/** One dish's progress and its next button(s). A dish can be moved one unit at a time or all at once. */
export function DishLine({ item, busy, onDish }: { item: DishItem; busy: boolean; onDish?: (item: DishItem, to: DishStep["to"], qty: number) => void }) {
  const step = nextDishStep(item.progress);
  const word = { preparing: tr("Cook"), ready: tr("Ready"), served: tr("Serve") } as const;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Badge tone={item.status === "Served" ? "success" : item.status === "Ready" ? "success" : item.status === "Preparing" ? "primary" : "neutral"}>{tr(item.status)}</Badge>
      <span className="text-xs text-muted">{item.status === "Served" ? tr("All served") : tr("{0} of {1} ready", item.progress.ready, item.progress.qty)}</span>
      {step && onDish && (
        <span className="ml-auto flex flex-wrap gap-1.5">
          {step.left === 1 ? (
            <Button size="sm" variant="outline" disabled={busy} onClick={() => onDish(item, step.to, 1)}>{word[step.to]}</Button>
          ) : (
            <>
              <Button size="sm" variant="outline" disabled={busy} onClick={() => onDish(item, step.to, 1)}>{word[step.to]} 1</Button>
              <Button size="sm" disabled={busy} onClick={() => onDish(item, step.to, step.left)}>{word[step.to]} {step.left}</Button>
            </>
          )}
        </span>
      )}
    </div>
  );
}
