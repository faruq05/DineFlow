/** Per-tenant theme. Plain JSON so it can be stored in the DB and served by the API. */
export interface Theme {
  id: string;
  name: string;
  /** Colors as hex (#rrggbb). Foreground colors are derived when omitted. */
  colors: {
    background: string;
    surface: string;
    foreground: string;
    muted: string;
    border: string;
    primary: string;
    accent: string;
    success: string;
    warning: string;
    danger: string;
    primaryForeground?: string;
    accentForeground?: string;
  };
  typography: {
    fontSans: string;
    fontDisplay: string;
    /** Base font size in px. */
    baseSize: number;
    /** Heading weight. */
    headingWeight: number;
  };
  /** Corner radius scale base in px (0 = square, 24 = pill-like). */
  radius: number;
  /** Spacing density multiplier: compact 0.85, comfortable 1, spacious 1.2. */
  density: number;
  /** Elevation style. */
  elevation: "flat" | "soft" | "lifted";
}

export type ThemePatch = Partial<Omit<Theme, "colors" | "typography">> & {
  colors?: Partial<Theme["colors"]>;
  typography?: Partial<Theme["typography"]>;
};
