import { useState } from "react";
import type { MenuItem } from "@dineflow/mocks";
import { cx } from "@dineflow/ui";

const TINTS = ["--df-primary", "--df-secondary", "--df-accent"] as const;
const order = ["Starters", "Biryani & Rice", "Curries & Grill", "Burgers & Pizza", "Desserts", "Drinks"];

/** The dish photo when the restaurant uploaded one; otherwise a plated placeholder in theme colors. */
export function FoodVisual({ item, className, round, size = "md" }: { item: MenuItem; className?: string; round?: boolean; size?: "sm" | "md" | "lg" }) {
  const [broken, setBroken] = useState(false);
  const tint = TINTS[Math.max(0, order.indexOf(item.category)) % TINTS.length]!;
  // A rounding class passed by the caller wins over the default.
  const shape = round ? "rounded-full" : className?.includes("rounded-") ? "" : "rounded-md";
  if (item.image && !broken) return <img src={item.image} alt="" loading="lazy" onError={() => setBroken(true)} className={cx("object-cover", shape, className)} />;
  return (
    <div aria-hidden className={cx("relative grid shrink-0 place-items-center overflow-hidden", shape, className)}
      style={{ background: `radial-gradient(circle at 30% 25%, color-mix(in srgb, var(${tint}) 8%, var(--df-surface)), color-mix(in srgb, var(${tint}) 30%, var(--df-surface)))` }}>
      {/* plate rim */}
      <span className="absolute left-1/2 top-1/2 aspect-square h-[78%] -translate-x-1/2 -translate-y-1/2 rounded-full border border-line bg-surface/80 shadow-card" />
      <span className={cx("relative leading-none", size === "lg" ? "text-8xl" : size === "md" ? "text-5xl" : "text-2xl")}>{item.emoji}</span>
    </div>
  );
}
