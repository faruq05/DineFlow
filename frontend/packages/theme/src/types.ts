/** Per-tenant theme. Plain JSON so it can be stored in the DB and served by the API. */
export interface Theme {
  id: string;
  name: string;
  /** Surface mode. Drives shadows, glass tint and the browser `color-scheme`. */
  mode: "light" | "dark";
  /** Colors as hex (#rrggbb). Foreground colors are derived when omitted. */
  colors: {
    background: string;
    surface: string;
    foreground: string;
    muted: string;
    border: string;
    primary: string;
    secondary: string;
    accent: string;
    success: string;
    warning: string;
    danger: string;
    primaryForeground?: string;
    secondaryForeground?: string;
    accentForeground?: string;
  };
  typography: {
    /** Body font stack. */
    fontSans: string;
    /** Heading font stack. */
    fontDisplay: string;
    /** Base font size in px. */
    baseSize: number;
    headingWeight: number;
  };
  /** Corner radius scale base in px (0 = square, 28 = pill-like). */
  radius: number;
  /** Spacing multiplier: compact 0.85, comfortable 1, spacious 1.2. */
  density: number;
  elevation: "flat" | "soft" | "lifted";
  /** Glassmorphism strength 0-100 (translucency and blur of glass surfaces). */
  glass: number;
}

export type ThemePatch = Partial<Omit<Theme, "colors" | "typography">> & {
  colors?: Partial<Theme["colors"]>;
  typography?: Partial<Theme["typography"]>;
};
