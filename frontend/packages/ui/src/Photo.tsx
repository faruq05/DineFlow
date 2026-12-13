import { useState } from "react";
import { cx } from "./cx";

/** Path of a restaurant photo in frontend/public (credits in CREDITS.md). */
export const scene = (name: "dining-room" | "bar-room" | "open-hall" | "feast" | "spread" | "chef") => `/photos/scenes/${name}.webp`;

/** A decorative photo that falls back to a warm tint if it cannot load. */
export function Photo({ src, alt = "", className, eager }: { src: string; alt?: string; className?: string; eager?: boolean }) {
  const [broken, setBroken] = useState(false);
  if (broken) return <span aria-hidden className={cx("block bg-high", className)} />;
  return <img src={src} alt={alt} loading={eager ? "eager" : "lazy"} decoding="async" onError={() => setBroken(true)} className={cx("object-cover", className)} />;
}
