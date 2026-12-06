# README Visual Assets

Visual assets in `docs/assets/` are generated deterministically from the current production bundle (`dist/`) and design tokens by [`scripts/readme-assets.mjs`](../../scripts/readme-assets.mjs):

- `mark-{dark,light}.svg`: Monochrome chameleon mark with GitHub dark/light theme adaptation.
- `cta-{download,trial,bench,lang}-{dark,light}-{zh,en}.svg`: Bilingual SVG CTA pills.
- `hero-{dark,light}-{zh,en}.svg`: Animated showcase vector (honoring `prefers-reduced-motion`).
- `modes-{dark,light}-{zh,en}.svg`: Three-mode pipeline diagram (Speed, Quality, Local).
- `benchmark-{dark,light}-{zh,en}.svg`: Live benchmark chart generated from `2026-12-06` median measurements.
- `ui-{onboarding,settings-trial,overlay}-{dark,light}-{zh,en}.webp`: Desensitized Playwright WebP captures rendered directly from the Vite build (`dist/`).

Regenerate cleanly after frontend or benchmark updates (requires `@napi-rs/canvas`, `playwright` with Chromium installed, and `sharp`, or `OVERLAYTRANS_ASSET_NODE_PATH` pointing to an existing tool directory):

```powershell
npm run build
node scripts/readme-assets.mjs
```
