/** Semantic color roles (Material-3 style). Components only ever reference these, never raw hex. */
export interface Roles {
  primary: string; onPrimary: string; primaryContainer: string; onPrimaryContainer: string;
  secondary: string; onSecondary: string; secondaryContainer: string; onSecondaryContainer: string;
  tertiary: string; onTertiary: string; tertiaryContainer: string; onTertiaryContainer: string;
  error: string; onError: string; errorContainer: string; onErrorContainer: string;
  background: string; onBackground: string;
  surface: string; surfaceDim: string; surfaceBright: string;
  surfaceContainerLowest: string; surfaceContainerLow: string; surfaceContainer: string;
  surfaceContainerHigh: string; surfaceContainerHighest: string;
  onSurface: string; surfaceVariant: string; onSurfaceVariant: string;
  outline: string; outlineVariant: string;
  inverseSurface: string; inverseOnSurface: string; inversePrimary: string;
  saffronAccent: string; herbSuccess: string; chiliAlert: string;
}

export interface Seeds {
  primary: string;
  secondary: string;
  tertiary: string;
  /** Warm or cool base the surfaces are tinted from. */
  neutral: string;
}

/**
 * Per-restaurant theme. Plain JSON so the backend can store and serve it.
 * `seeds` are what the owner edits; `palette` holds the generated light and dark roles.
 */
export interface Theme {
  id: string;
  name: string;
  mode: "light" | "dark";
  seeds: Seeds;
  palette: { light: Roles; dark: Roles };
  typography: {
    /** Display, headline and label font stack. */
    display: string;
    /** Body font stack. */
    body: string;
    /** Prices and codes. */
    mono: string;
    /** Base font size in px. */
    baseSize: number;
  };
  /** Shape of buttons and cards: pill (default), soft or crisp. */
  radius: "pill" | "soft" | "crisp";
  /** Spacing multiplier: compact 0.9, comfortable 1, spacious 1.1. */
  density: number;
  elevation: "flat" | "soft" | "lifted";
  /** Frosted-glass surfaces (floating assistant, sheets): blur in px, fill opacity 0.3-1. */
  glass: { blur: number; opacity: number };
  layout: {
    menu: "editorial" | "compact";
    assistant: "inline" | "floating";
  };
  /** Optional storefront branding. */
  branding: { tagline?: string; heroImage?: string };
}

export type ThemePatch = Partial<Omit<Theme, "seeds" | "palette" | "typography" | "glass" | "layout" | "branding">> & {
  seeds?: Partial<Seeds>;
  palette?: { light?: Partial<Roles>; dark?: Partial<Roles> };
  typography?: Partial<Theme["typography"]>;
  glass?: Partial<Theme["glass"]>;
  layout?: Partial<Theme["layout"]>;
  branding?: Partial<Theme["branding"]>;
};
