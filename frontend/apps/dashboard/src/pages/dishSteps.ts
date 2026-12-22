import type { DishProgress } from "@dineflow/mocks";

/** The stage a dish moves to next and how many of its units are still waiting there. Null once every unit is served. */
export interface DishStep { to: "preparing" | "ready" | "served"; left: number }

/** Mirrors the server's rule: a unit moves one stage at a time, so each stage counts only what the one before has passed. */
export function nextDishStep(p: DishProgress): DishStep | null {
  if (p.qty - p.preparing > 0) return { to: "preparing", left: p.qty - p.preparing };
  if (p.preparing - p.ready > 0) return { to: "ready", left: p.preparing - p.ready };
  if (p.ready - p.served > 0) return { to: "served", left: p.ready - p.served };
  return null;
}
