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

## Theming
A theme is plain JSON (`Theme` in `packages/theme/src/types.ts`): colors, fonts, base size, radius, density, elevation.
`ThemeProvider` writes it to CSS variables; Tailwind utilities (`bg-primary`, `rounded-md`, spacing) read those variables, so
no component contains a raw color. To brand a restaurant, store its theme JSON and pass it as `<ThemeProvider initial={theme}>`.
Radius and density are clamped, and `mergeTheme` drops unknown keys, so API-supplied JSON can't break the layout.
Try it live in the dashboard under **Branding**.

Rules kept: no prices/totals decided in the UI (totals are labelled estimates), no secrets, mock OTP/SMS marked `NEEDS CREDENTIALS`.
