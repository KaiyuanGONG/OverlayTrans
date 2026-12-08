# README Visual Assets

Visual assets in `docs/assets/` are generated deterministically from the current production bundle (`dist/`) via headless Chrome/Edge CDP and `sharp` in [`scripts/readme-assets.mjs`](../../scripts/readme-assets.mjs):

- `showcase-vn-{zh,en}.webp`: Live in-game overlay composite over *WHITE ALBUM 2* (Speed mode · Auto sampling).
- `showcase-quality-{zh,en}.webp`: Live in-game overlay composite over *Full Metal Daemon Muramasa* (Quality vision mode on vertical Japanese text).
- `showcase-glossary-{zh,en}.webp`: Live in-game overlay composite over *Suzerain* (Speed mode · Auto + built-in Glossary + Click-through lock).
- `ui-settings-api-{dark,light}-{zh,en}.webp`: Settings → API tab rendered directly from `dist/` (public-build defaults, live connection test badge).
- `ui-settings-translation-{dark,light}-{zh,en}.webp`: Settings → Translation tab rendered directly from `dist/` (Local `Qwen3-4B` runtime + loaded *Suzerain* glossary).

Regenerate cleanly after frontend updates (requires `sharp` and Chrome or Microsoft Edge installed):

```powershell
npm run build
node scripts/readme-assets.mjs
```

To also rebuild the three `showcase-*.webp` game composites, pass `--backdrops <dir>` containing `wa2.jpg`, `muramasa.jpg`, and `suzerain.jpg`.
