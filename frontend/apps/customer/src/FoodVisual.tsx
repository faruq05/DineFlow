import type { MenuItem } from "@dineflow/mocks";
import { cx } from "@dineflow/ui";

const TINTS = ["--df-primary", "--df-secondary", "--df-accent"] as const;
const order = ["Starters", "Mains", "Desserts", "Drinks"];

/** Placeholder food visual: themed tinted tile with a large emoji. Real photos replace this later (menu images, P2). */
export function FoodVisual({ item, className, size = "md" }: { item: MenuItem; className?: string; size?: "sm" | "md" | "lg" }) {
  const tint = TINTS[Math.max(0, order.indexOf(item.category)) % TINTS.length]!;
  if (item.image) return <img src={item.image} alt="" className={cx("rounded-lg object-cover", className)} />;
  return (
    <div
      aria-hidden
      className={cx("relative grid place-items-center overflow-hidden rounded-lg", className)}
      style={{ background: `linear-gradient(145deg, color-mix(in srgb, var(${tint}) 26%, var(--df-surface)), color-mix(in srgb, var(${tint}) 8%, var(--df-surface)))` }}
    >
      <span className="absolute -right-4 -top-4 size-24 rounded-full opacity-30 blur-2xl" style={{ background: `var(${tint})` }} />
      <span className={cx("df-float relative drop-shadow-[0_10px_14px_rgb(0_0_0/0.25)]", size === "lg" ? "text-8xl" : size === "md" ? "text-6xl" : "text-4xl")}>{item.emoji}</span>
    </div>
  );
}
