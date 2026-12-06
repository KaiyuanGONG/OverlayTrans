# OverlayTrans

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/mark-dark.svg">
    <img alt="OverlayTrans" src="docs/assets/mark-light.svg" width="84">
  </picture>
</p>

<h1 align="center">OverlayTrans</h1>

<p align="center">
  Real-time overlay translation for unlocalized Windows games, visual novels, and foreign videos.<br>
  Frame subtitles cleanly, press <code>F8</code> or switch to Auto, and read streaming translations in an unobtrusive overlay — via 7-day Free Trial, your own API key, or 100% offline Local AI.
</p>

<p align="center">
  <a href="https://github.com/KaiyuanGONG/OverlayTrans/releases/latest">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="docs/assets/cta-download-dark-en.svg">
      <img alt="Download Windows" src="docs/assets/cta-download-light-en.svg" height="36">
    </picture>
  </a>
  <a href="https://try.meetgloss.com/ot/#apply">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="docs/assets/cta-trial-dark-en.svg">
      <img alt="Free 7-day trial" src="docs/assets/cta-trial-light-en.svg" height="36">
    </picture>
  </a>
  <a href="#benchmarks--provider-presets">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="docs/assets/cta-bench-dark-en.svg">
      <img alt="Benchmarks" src="docs/assets/cta-bench-light-en.svg" height="36">
    </picture>
  </a>
  <a href="README.md">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="docs/assets/cta-lang-dark-en.svg">
      <img alt="简体中文" src="docs/assets/cta-lang-light-en.svg" height="36">
    </picture>
  </a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/hero-dark-en.svg">
    <img alt="OverlayTrans Live Game Translation Showcase" src="docs/assets/hero-light-en.svg" width="900">
  </picture>
</p>

---

## Why OverlayTrans

- **Zero hooking, zero game-file edits**: Reads on-screen text directly or sends cropped regions to multimodal vision models. Works out of the box across borderless Windows games, classic titles, visual novels, and browser videos.
- **30-second start across three paths**: Keep **BYOK (Bring Your Own Key)** as the default; apply with one click for a **[Free 7-day Trial](https://try.meetgloss.com/ot/#apply)** (dual-route Direct Overseas & Mainland-optimized relays with both text and vision); or run **`Qwen3 1.7B / 4B / 8B`** strictly offline on `127.0.0.1`.
- **Built for real gameplay**: Toggle **Speed ↔ Quality** right from the capture viewfinder or translation bar, copy the latest line in one click, lock **mouse click-through** so you never misclick subtitles mid-battle, and pin proper nouns with a zero-overhead **per-game Glossary**.
- **Engineered for low latency**: Native Windows GDI BGRA capture to WinRT `SoftwareBitmap`, language-cached `OcrEngine` handles, adaptive 180 ms Auto re-confirm debounce, and async connection-pool warm-up on startup and provider changes.

---

## 30-Second Quick Start

1. **Install**: Grab `OverlayTrans_3.1.1_x64-setup.exe` (NSIS installer) or `OverlayTrans_3.1.1_x64_en-US.msi` (MSI installer) from [GitHub Releases](https://github.com/KaiyuanGONG/OverlayTrans/releases/latest).
2. **Pick your translation engine** (guided in 4 steps on first launch):
   - **Bring Your Own Key (Default)**: Use your own key with DeepSeek, Qwen, Zhipu GLM, Gemini, OpenAI, Groq, or any OpenAI-compatible endpoint (Zhipu offers free text & vision tiers).
   - **No key yet? Free 7-day Trial**: Click **Apply for 7-day free trial ↗** inside onboarding, Settings → API, or the empty overlay state (or visit [try.meetgloss.com/ot/#apply](https://try.meetgloss.com/ot/#apply)), or paste an `#invite=` link / short code directly into Settings.
   - **100% Offline Local Mode**: Download **`Qwen3-1.7B` (~1.28 GB ultra-fast)**, **`Qwen3-4B` (~2.5 GB balanced default)**, or **`Qwen3-8B` (~5.03 GB higher accuracy)** from Settings → Translation and run offline via bundled `llama.cpp`.
3. **Frame & play**: Drag the translucent viewfinder over subtitles and hit `F8` (or toggle **Manual → Auto** on the top pill for hands-free line detection). Hit **Quality** whenever stylized letters, newspapers, or vertical Japanese text appear.

---

## Three Translation Modes

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/modes-dark-en.svg">
    <img alt="OverlayTrans Speed, Quality, and Local Mode Architecture" src="docs/assets/modes-light-en.svg" width="900">
  </picture>
</p>

| Mode | Pipeline & Latency Profile | Best For | Data Route & Fallback |
|---|---|---|---|
| **Speed (Default)** | Native BGRA capture → Cached WinRT OCR (< 15 ms) → Streaming text LLM | Dialogue boxes, strategy UI, VN text, web video captions | Sends only recognized text + recent lines; never uploads screenshots |
| **Quality (Vision VLM)** | Smart downscale (> 1280 px → JPEG q88) → Vision LLM | Handwritten notes, ornate fonts, vertical Japanese, complex backdrops | Reads pixels directly without requiring a Windows OCR pack; falls back once to Speed on failure |
| **Local (Offline)** | WinRT OCR → Bundled `llama-server` (2–8 adaptive threads + KV prompt cache) | Complete privacy, air-gapped play, zero per-line API cost | Strictly `127.0.0.1` loopback; **never falls back** to any cloud provider |

---

## UI Showcase

<table>
  <tr>
    <td width="50%" align="center">
      <strong>Onboarding · BYOK, 7-Day Trial &amp; Local Side-by-Side</strong><br><br>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/assets/ui-onboarding-dark-en.webp">
        <img alt="OverlayTrans Onboarding Guide" src="docs/assets/ui-onboarding-light-en.webp" width="420">
      </picture>
    </td>
    <td width="50%" align="center">
      <strong>Settings → API · Route Badge, Quota &amp; Vision Support</strong><br><br>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/assets/ui-settings-trial-dark-en.webp">
        <img alt="OverlayTrans API Settings and Trial View" src="docs/assets/ui-settings-trial-light-en.webp" width="420">
      </picture>
    </td>
  </tr>
</table>

<p align="center">
  <strong>Live In-Game Composite: Translucent Viewfinder (Speed/Quality Toggle) + Anti-Glare Panel (Copy / Click-Through Lock)</strong><br><br>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/ui-overlay-dark-en.webp">
    <img alt="OverlayTrans Live Game Capture and Translation Panel" src="docs/assets/ui-overlay-light-en.webp" width="880">
  </picture>
</p>

---

## Benchmarks & Provider Presets

Measured on **2026-12-06** across 3 alternating runs on real EN strategy dialogue, JA visual novel lines, and synthetic handwritten/newspaper captures (median latency & cost):

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/benchmark-dark-en.svg">
    <img alt="Live Model Latency Benchmarks Chart" src="docs/assets/benchmark-light-en.svg" width="900">
  </picture>
</p>

| Preset | Mainland Direct | Default Text Model (Speed) | Vision Model (Quality) | 2026-12-06 Median Latency / Notes |
|---|---|---|---|---|
| **Free trial (7-day)** | ✓ Dual-route | `trial-auto` | `trial-auto` (Enabled) | Direct track `gemini-3.5-flash-lite` (OpenAI/OR failover) · Mainland Alibaba `qwen/qwen3.6-flash` |
| **DeepSeek** | ✓ | `deepseek-flash` | Separate vision provider | Low-latency direct Chinese/English dialogue preset (+ `deepseek-v4-pro`) |
| **Qwen** | ✓ | `qwen3.6-flash` | `qwen3.6-flash` / `qwen3.6-plus` | Alibaba Bailian Domestic/Intl endpoints; OpenRouter Alibaba Int. Text **548 / 974 ms** ($0.017/1k), VLM **1299 / 1516 ms** |
| **Zhipu GLM** | ✓ | `glm-4-flash-250414` / `glm-4.7-flash` | `glm-4.6v-flash` | Free text & VLM tiers; OpenRouter `glm-4.7-flash` Text **428 / 887 ms** |
| **Gemini (Google)** | Overseas | `gemini-3.5-flash-lite` | `gemini-3.5-flash-lite` | Direct Text **326 / 482 ms**, VLM **725 / 770 ms** (~$0.036/1k); replaces deprecated 2.5 new-user endpoint |
| **OpenAI** | Overseas | `gpt-5.4-mini` | `gpt-5.4-mini` | Direct Text **445 / 646 ms**, VLM **539 / 795 ms**; also `gpt-5.4-nano` & `gpt-6-luna` |
| **OpenRouter (via Custom)** | Varies | `deepseek/deepseek-v4.1-flash`, etc. | `qwen/qwen3.6-flash`, etc. | Select **Custom** with `https://openrouter.ai/api/v1`; `deepseek-v4.1-flash` Text **287 / 539 ms** ($0.022/1k) |
| **Groq** | Overseas | `openai/gpt-oss-20b` | None (text only) | High-throughput open-weight preset (`openai/gpt-oss-120b`); pair with separate Vision provider if needed |
| **Custom** | Any | Any OpenAI `/chat/completions` URL | Optional toggle | Works with Ollama, LM Studio, or self-hosted relays |

---

## In-Game Controls & Per-Game Glossary

- **One-Click Mode Switch (Speed ↔ Quality)**: Switch instantly between fast OCR+LLM and VLM screenshot translation without leaving your game.
- **One-Click Copy**: Copy the latest translated line straight to the clipboard from the overlay bar.
- **Mouse Click-Through Lock**: Keep the translation box visually anchored over game HUDs without stealing mouse clicks; hover the top pill anytime to unlock, move, or resize.
- **Zero-Waste Per-Game Glossary**: Import CSV or JSON glossaries under Settings → Translation or load the built-in **Suzerain** / **Blue Prince** starter templates. Only terms detected in the current line are injected into the prompt—unmatched lines consume zero extra tokens.

---

## Requirements & Privacy

- **Supported OS**: Windows 10 (1809+) / 11 (x64). OCR uses `Windows.Media.Ocr` (with install prompts if a language pack is missing in either Manual or Auto mode); screen capture uses Windows GDI.
- **Game Window Mode**: Use **Borderless** or **Windowed** mode (exclusive fullscreen hides desktop overlays; uncaptioned speech without text is out of scope). For memory-hooking visual novels, check [LunaTranslator](https://github.com/HIllya51/LunaTranslator).
- **Processor Requirement**: Local mode requires an AVX2-compatible processor (with FMA, F16C, and BMI2) for the bundled `llama.cpp` runtime; Speed and Quality modes are unaffected.
- **Privacy**: Your own API keys stay locally in `%APPDATA%\OverlayTrans\config.json` and only talk to the provider you configure. The client includes zero telemetry or analytics. On the official open-source trial gateway, source text, screenshots, and translations stay strictly in memory and are **never stored**—only salted IP hashes and token IDs are tracked for quota enforcement.

---

## Build from Source

Requires Windows 10 (1809+) / 11, [Node.js](https://nodejs.org/) 20.19+ (or 22.13+ / 24+), stable Rust with MSVC, and Visual Studio Build Tools (*Desktop development with C++* + CMake; building the `llama.cpp` sidecar requires network access and an AVX2 / FMA / F16C / BMI2 CPU).

```powershell
git clone https://github.com/KaiyuanGONG/OverlayTrans.git
cd OverlayTrans
npm ci
node scripts/prepare-sidecar.mjs   # builds pinned llama-server once into src-tauri/binaries/
npm run tauri dev                  # development; use `npm run tauri build` for installers
```

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/PACKAGING_WINDOWS.md](docs/PACKAGING_WINDOWS.md), [CONTRIBUTING.md](CONTRIBUTING.md), [CHANGELOG.md](CHANGELOG.md), and [SECURITY.md](SECURITY.md) for engineering details.

---

## License, Acknowledgements & Trademarks

- **Source code**: Released under the [MIT License](LICENSE).
- **Brand assets**: The OverlayTrans name, chameleon mark, app icons, and installer visuals are governed by the [Trademark and Brand Policy](TRADEMARKS.md). Third-party dependency notices are recorded in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and [docs/THIRD_PARTY_LICENSES.md](docs/THIRD_PARTY_LICENSES.md).
- **Acknowledgements**: [Tauri](https://tauri.app/) · [llama.cpp](https://github.com/ggml-org/llama.cpp) · [Qwen](https://github.com/QwenLM) · [ModelScope](https://modelscope.cn/) / [Hugging Face](https://huggingface.co/) · [React](https://react.dev/) · [TailwindCSS](https://tailwindcss.com/) · [Zustand](https://github.com/pmndrs/zustand)
