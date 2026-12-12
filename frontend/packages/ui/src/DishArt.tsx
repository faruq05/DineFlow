import { cx } from "./cx";

export type Tint = "primary" | "secondary" | "accent" | "success";

export const tintClass: Record<Tint, string> = {
  primary: "df-tint-primary",
  secondary: "df-tint-secondary",
  accent: "df-tint-accent",
  success: "df-tint-success",
};

const sizes = { sm: "size-12 text-2xl", md: "size-24 text-5xl", lg: "size-44 text-8xl" };

/** Plate visual for a dish. Shows the photo when one exists, otherwise a placeholder glyph. */
export function DishArt({ image, glyph, size = "md", className }: {
  image?: string; glyph: string; size?: keyof typeof sizes; className?: string;
}) {
  return (
    <span aria-hidden className={cx("df-plate grid shrink-0 place-items-center rounded-full", sizes[size], className)}>
      {image ? <img src={image} alt="" className="size-full rounded-full object-cover" /> : <span className="drop-shadow-md">{glyph}</span>}
    </span>
  );
}
