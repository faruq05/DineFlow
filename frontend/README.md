# DineFlow frontend

pnpm workspace (Node 22+, pnpm 10). All data is **mock** (`packages/mocks`) until the `/api/v1` modules exist.

```
pnpm install
pnpm dev:customer     # diner app      http://localhost:5173  (menu → cart → order tracking)
pnpm dev:dashboard    # restaurant app http://localhost:5174  (orders board, bills, branding editor)
pnpm typecheck && pnpm test && pnpm build
```

| Package | Purpose |
|---|---|
| `packages/theme` | Theme JSON type, presets, `ThemeProvider`, theme → CSS variables (`--df-*`) |
| `packages/ui` | Accessible components styled only through theme variables (Tailwind v4) |
| `packages/mocks` | Urban Plate menu/orders, money formatting, estimate helpers (display only) |

## Design system
A theme is plain JSON (`Theme` in `packages/theme/src/types.ts`): light/dark mode, colors (primary, secondary, accent, surfaces, text), heading and body fonts, text size, corner radius, spacing density, shadow style and glass strength.
`ThemeProvider` writes it to CSS variables (`--df-*`); Tailwind utilities (`bg-primary`, `bg-secondary`, `rounded-md`, spacing) and the `df-glass` surface read those variables, so no component contains a raw color or font.
Radius, density and glass are clamped and `mergeTheme` drops unknown keys, so API-supplied JSON can't break the layout. Six presets ship (DineFlow, Aurora, Ember, Forest, Citrus, Fresh); every preset is tested for WCAG AA contrast.
Fonts (Inter, DM Sans, Outfit, Space Grotesk, Fraunces) are bundled with `@fontsource`, no external CDN.

**Customization panel** (`ThemePanel` / `ThemeDrawer` in `packages/ui`): the palette button in both apps, and the dashboard Branding page. Presets, light/dark, colors with contrast checks, fonts, shape, glass, JSON copy/paste, reset. Changes apply app-wide instantly and persist locally. In production the restaurant's saved theme is the default.

## Assistant (customer app)
Draggable glassmorphism assistant (drag the orb or the panel header; arrow keys on the grip; Esc minimizes). Replies are structured cards: request chips, item carousel with add-to-cart, dietary filters that apply to the menu, live cart, call waiter / request bill. It shares the one cart with the visual menu.
**It is a mock**: a local keyword engine (`assistant/engine.ts`) stands in for the future `AIProvider` (NEEDS CREDENTIALS). It only references menu items by id; prices and availability always come from the menu, and ordering works without it.
