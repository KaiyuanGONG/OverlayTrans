# OverlayTrans Architecture

OverlayTrans is a Windows-only Tauri 2 desktop app. React 18 + TypeScript renders four windows
(capture box, translation panel, settings, onboarding); Rust + Tokio owns capture, WinRT OCR,
online streaming translation, the local llama.cpp runtime, configuration, hotkey and tray.

## Runtime flow

```text
F8 hotkey / capture-box button / Auto cadence (see "Auto mode and OCR text")
  → shared pipeline try_lock + new generation ID
  → capture the cropped screen region (GDI BitBlt; measured insets, formula fallback)
  → change detection (image hash; unchanged frames are skipped in Auto mode)
  → Speed / Local: WinRT OCR + CJK-aware whitespace normalization (zh, en, ja);
                   line breaks are kept and Japanese furigana is dropped
    Quality:       PNG screenshot sent to a vision model
  → streaming translation (online SSE or loopback llama.cpp)
  → generation-tagged status / chunk / result / warning / error events
  → translation panel
```

## Translation modes

- **Speed** — WinRT OCR → streaming online text model.
- **Quality** — screenshot → vision (VLM) model, using either the text provider or a separate
  image profile (`api.vision`). A runtime failure (timeout, provider error) retries the frame once
  through Speed and emits `translation-warning`; configuration errors never fall back.
- **Local** — WinRT OCR → llama.cpp over loopback. Backends: the bundled sidecar
  (`bundled_llama_cpp`) or a user-run server (`custom_loopback`, restricted to `127.x`,
  `localhost`, `::1`). Local mode never reads the remote API configuration and never falls back online.

## Auto mode and OCR text

- Auto mode samples the capture region every `trigger.auto_interval_ms` (500 ms by default). In
  Speed and Local mode a line is translated only after two consecutive samples read the same, and
  text at least 90% similar to the last translated line is skipped, so typewriter-style text is
  translated once (`services/auto_stability.rs`). When the image hash reports no change, OCR is
  skipped unless a line is waiting for its second reading or the sample is every 4th one, which
  catches changes the 8×8 hash misses. Quality mode follows the image hash only.
- OCR output keeps the original line breaks, and Japanese furigana (the small kana printed over
  kanji) is dropped before translation.

## Online providers and requests

- Remote providers: DeepSeek, Qwen (`domestic` / `international` endpoints), Zhipu GLM, Gemini,
  Groq, OpenAI and `custom` (any OpenAI-compatible endpoint).
- DeepSeek defaults to `deepseek-flash`, with thinking mode disabled automatically. Zhipu GLM
  offers the free text models `glm-4-flash-250414` and `glm-4.7-flash` and the free image model
  `glm-4.6v-flash`.
- Provider presets record whether the endpoint is normally reachable from mainland China without a
  proxy (`mainland_reachable`) and where users create a key (`key_url`). The frontend uses the
  first to group providers by region.
- Connecting to a provider times out after 5 s, so an unreachable network fails fast.
- Provider failures are reported as specific errors: invalid key, insufficient balance,
  unsupported region, retired model and unreachable network.
- Free trial (`trial`): only in builds that set `OVERLAYTRANS_TRIAL_URL` at compile time
  (`option_env!`; https, or http to `127.0.0.1`/`localhost` for testing, checked in `build.rs`).
  Other builds list no trial and contain no gateway address. The user redeems a code for a token
  (`trial_redeem`); text requests go to `{gateway}/v1/chat/completions` with the
  `X-OverlayTrans-Target`/`-Source` headers and at most three context pairs. Gateway errors become
  `Trial error <code> (…)` and are mapped by code, never by HTTP status. A refused token is removed;
  an expired one (`token_expired`) is kept, because the author can extend it. A Retry-After answer
  pauses Auto mode for the trial; a used-up total (`trial_total_exhausted`) or an expired token stops
  it until the token, its rules, the provider or the mode change, or Auto mode is restarted (F8
  still asks). A stream that fails midway keeps its text, marked incomplete, out of the cache and
  the context. Trial results are labeled as AI translation. Gateway 0.2.0 codes may have a total
  cap and a validity period; both are optional in every answer, so a 0.1.0 gateway still works.

## Generations, cache and state

- `AppState` (`services/mod.rs`) holds the config, context history, last image hash, last OCR
  text, the pipeline mutex and a monotonic generation counter.
- Every capture run takes a new generation. A semantic config change (mode, languages, provider,
  endpoint, text model, image profile, Local settings, context size) also advances it and clears the
  LRU cache, context, OCR baseline and image hash. UI-only preferences (the theme and the region)
  never advance the generation or clear caches.
- The frontend ignores events whose generation is older than the latest one it has seen.
- Online results are cached in a 200-entry LRU keyed by normalized source, target language,
  provider, endpoint, model, mode, prompt version, context digest and (Quality) image hash.
  Local results are not cached.

## Capture overlay and click-through

The capture window is transparent and undecorated. `cursor_passthrough.rs` polls the cursor and
toggles `set_ignore_cursor_events`, so the content area stays click-through while the title bar,
border and resize handles remain interactive (frozen while a mouse button is held).
`overlay_metrics.rs` is the single source of the border/title/handle geometry; OCR crops use
measured physical-pixel insets reported by the frontend and fall back to a formula.

The box is drawn as a viewfinder: two toolbar pills in the transparent title band, then a hairline
and four corner brackets in the configured hue (the border band itself stays transparent). The
poller also sends `capture-hover` when the cursor enters or leaves the window plus its arming
margin; the pills fade to 45 % while it is away, except during an error. The webview cannot detect
this itself because it gets no mouse events over the click-through centre.

## Backend map (`src-tauri/src/`)

| Path | Responsibility |
|---|---|
| `main.rs` | Entry point; hides the console in release builds |
| `lib.rs` | Tauri builder, plugins, command registration, tray, window lifecycle, startup, runtime shutdown on exit |
| `commands/capture.rs` | Manual and Auto pipelines, crop geometry, Quality→Speed fallback, generation-tagged events |
| `commands/config.rs` | Config read/write/reset, provider presets, key clearing, trigger mode, semantic-change reset |
| `commands/local.rs` | Local status, GGUF download/cancel/delete, runtime start/stop/test |
| `commands/ocr.rs` | WinRT OCR self-test and language-pack check |
| `commands/translate.rs` | Text and image API credential tests |
| `commands/trial.rs` | Free trial: availability, redeem, usage, refused tokens, Auto-mode pause |
| `models/config.rs` | Canonical config v4, provider presets, v3 → v4 schema upgrade |
| `models/translation.rs` | Event payloads and context entries |
| `models/ocr_result.rs` | OCR result type |
| `services/mod.rs` | `AppState`, generation counter, config persistence |
| `services/screen_capture.rs` | Windows GDI capture |
| `services/change_detector.rs` | Image-hash change detection |
| `services/ocr_winrt.rs` | The only OCR adapter (`Windows.Media.Ocr`) |
| `services/translate_online.rs` | URL building, request bodies, SSE streaming, context, LRU cache, developer key file, trial requests |
| `services/trial.rs` | Trial gateway address from the build, redeem/usage client, `TrialError`, quota headers |
| `services/translate_local.rs` | Loopback-only translation against llama.cpp |
| `services/local_model.rs` | Pinned GGUF manifest, download, verification stamp, deletion |
| `services/local_process.rs` | llama-server process state machine and health polling |
| `services/local_runtime.rs` | Local runtime orchestration, CPU feature check, packaged-runtime checks |
| `services/hotkey.rs` | Global translation hotkey |
| `services/cursor_passthrough.rs` | Region-based mouse click-through and hover reporting for the capture window |
| `services/overlay_metrics.rs` | Capture-box geometry constants and `get_overlay_metrics` |
| `services/windows_shell.rs` | Repoints this app's desktop/Start-menu shortcuts to the versioned icon |
| `utils/download.rs` | Streaming download with progress, cancel, SHA-256 and atomic replace |
| `utils/text.rs` | CJK whitespace normalization |
| `utils/image_processing.rs` | Capture rectangle types |

## Frontend map (`src/`)

| Path | Responsibility |
|---|---|
| `main.tsx`, `App.tsx` | One bundle; picks the view from the window label and applies `config-updated` |
| `windows/CaptureOverlay.tsx` | Capture box, trigger controls, resize handles, inset measurement |
| `windows/TranslationPanel.tsx` | Generation-aware streaming output, history, warnings and errors |
| `windows/SettingsPanel.tsx`, `windows/settings/` | Tabs: Trigger, Display, Capture, Translation (incl. Local model/runtime), API, About |
| `windows/Onboarding.tsx` | Four-step first-run guide, including the region choice and a connection test |
| `components/WarningBanner.tsx` | Inline warning banner |
| `components/TrialSection.tsx` | Free trial in the API tab: terms, redeem code, token ID, today's allowance with the code's total and end date, an ended token |
| `stores/configStore.ts` | Ordered optimistic config writes with backend reconciliation |
| `stores/translationStore.ts` | Generation-aware translation event state |
| `stores/themeStore.ts` | System / light / dark theme |
| `stores/langStore.ts` | UI language (zh/en), synchronized across windows |
| `lib/configContract.ts` | Supported languages, provider and vision capability helpers |
| `lib/onboardingConfig.ts` | Applies onboarding choices to the config |
| `lib/overlayGeometry.ts` | Physical-pixel inset computation |
| `lib/userFacingError.ts` | Maps backend errors (including free trial codes) and warnings to i18n keys |
| `lib/trial.ts`, `lib/trialTerms.ts` | Free trial commands and helpers; draft terms and privacy notice |
| `i18n/index.ts` | zh/en tables with identical key sets |
| `types/` | TypeScript mirrors of the config and event payloads |

## Events

| Event | Payload / purpose |
|---|---|
| `translation-status` | `{status, generation}` — capturing, ocr, translating, done, idle, error |
| `translation-chunk` | Streaming text increment for a generation |
| `translation-result` | Final text for a generation |
| `translation-warning` | Non-fatal warning (e.g. Quality→Speed fallback) |
| `translation-error` | Failure for a generation |
| `auto-mode-changed` | Auto trigger on/off |
| `config-updated` | `{revision, config}` after every accepted write |
| `trial-usage` | `{daily_limit, remaining, total_remaining}` reported by a free trial answer (`total_remaining` only for a capped code) |
| `hotkey-triggered` | Global hotkey pressed |
| `capture-hover` | `true` / `false` when the cursor enters / leaves the capture window (sent on change; `get_capture_hover` returns the last value) |
| `onboarding-replay-requested` | Reopen onboarding from Settings |
| `local-model-progress` | GGUF download/verification progress |
| `local-runtime-status` | Local runtime state changes |

## Configuration

Stored as JSON at `%APPDATA%\OverlayTrans\config.json`; config version 4. Canonical v3 files are
upgraded on load and saved back in the v4 schema (schemas older than v3 are rejected). The
v3 → v4 step moves a capture frame hue still at the old red default (0) to the new cyan default (188), once.

- Modes: `speed`, `quality`, `local`; trigger: `manual`, `auto`
- Remote provider IDs: `deepseek`, `qwen` (region `domestic` / `international`), `zhipu`, `gemini`, `groq`, `openai`, `custom`, and `trial` in builds with a trial gateway
- Free trial credential (`api.trial`: `token`, `token_id`, and `total_limit` / `expires_at` when the
  code has them): absent until a code is redeemed, written only by the trial commands (the rules are
  refreshed from each usage answer), kept when the provider changes
- Image profile (`api.vision`): `follow_text` or `separate` (own provider, model and key)
- Source languages: `en`, `ja`, `zh` (`auto` is rejected on the OCR path); target languages: `zh`, `en`, `ja`
- Local backend IDs: `bundled_llama_cpp`, `custom_loopback`
- Local model IDs: `qwen3_1_7b`, `qwen3_4b`, `qwen3_8b` (`custom` is reserved in the schema but not selectable)
- UI theme: `system`, `light`, `dark` (UI-only preference, no pipeline side effects)
- UI region (`ui.region`): `auto`, `cn`, `intl`. A UI-only preference chosen during onboarding;
  `auto` is resolved on the frontend from the system time zone. With `cn`, provider lists are split
  into providers reachable from mainland China and providers that need a non-mainland network.

API keys live only in this file (plus the optional git-ignored developer key file described in
`CONTRIBUTING.md`). Default configs ship with empty keys, and the bundle never includes
`config.json`, `.overlaytrans.local.json` or `.env` files.

## Local runtime

- `scripts/prepare-sidecar.mjs` builds a static Windows x64 CPU `llama-server` from the pinned
  llama.cpp `b10068` source; see `docs/THIRD_PARTY_LICENSES.md` for build flags and verification.
- Bundled Local inference requires an AVX2-compatible CPU with FMA, F16C, and BMI2; the check runs
  before the runtime starts. Remote Speed and Quality modes are unaffected.
- The server binds `127.0.0.1` on a free port with `--ctx-size 2048` and half the logical cores
  (1–4 threads); it is healthy once `/health` answers, and it is stopped on mode changes, Local
  setting changes, model deletion and app exit.
- Models: `ggml-org/Qwen3-1.7B-GGUF`, `Qwen/Qwen3-4B-GGUF`, and `Qwen/Qwen3-8B-GGUF` (Q4_K_M), pinned by revision, size and
  SHA-256, downloaded only on request into the app data directory.
- Download sources: in mainland China the ModelScope copy of the repository is tried first, with
  Hugging Face as the fallback. Both serve byte-identical files, and the size and SHA-256 checks
  are the same whichever source delivered the file.

## Validation

The complete gate (Rust fmt/Clippy/tests, Vitest, build, license reports, installer smoke) is in
[`PACKAGING_WINDOWS.md`](PACKAGING_WINDOWS.md). CI (`.github/workflows/ci.yml`) runs Vitest, the
frontend build and the Rust fmt/Clippy/test checks on `windows-latest`, compiling against empty
sidecar placeholders instead of building llama.cpp.
