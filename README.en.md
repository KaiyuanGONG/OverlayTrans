<div align="center">

<img src="src-tauri/icons/256x256.png" width="104" alt="OverlayTrans" />

# OverlayTrans

Real-time overlay translation for unlocalized Windows games, visual novels, and foreign videos.<br>
Frame subtitles cleanly, hit `F8` or switch to Auto, and read streaming translations right over your game — with your own API key or completely offline.

[![Release](https://img.shields.io/github/v/release/KaiyuanGONG/OverlayTrans?style=flat-square&labelColor=1e293b&color=6366f1)](https://github.com/KaiyuanGONG/OverlayTrans/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/KaiyuanGONG/OverlayTrans/total?style=flat-square&labelColor=1e293b&color=22d3ee)](https://github.com/KaiyuanGONG/OverlayTrans/releases)
[![Windows](https://img.shields.io/badge/Windows-10%20%2F%2011%20x64-6366f1?style=flat-square&labelColor=1e293b)](#requirements-and-privacy)
[![License](https://img.shields.io/badge/license-MIT-34d399?style=flat-square&labelColor=1e293b)](LICENSE)

[Download](https://github.com/KaiyuanGONG/OverlayTrans/releases/latest) ·
[In Action](#in-action) ·
[Three Modes](#three-translation-modes) ·
[Quick Start](#quick-start) ·
[Providers & Latency](#providers-and-latency) ·
[FAQ](#faq) ·
[简体中文](README.md)

<br>

<img src="docs/assets/showcase-vn-en.webp" width="880" alt="OverlayTrans live overlay over WHITE ALBUM 2 in Speed mode with Auto sampling" />

<sub>Live composite over <i>WHITE ALBUM 2</i> (Speed mode · Auto sampling, zero game-file edits)</sub>

</div>

---

## Why OverlayTrans

Most screen translators force you to alt-tab out of your game, paste screenshots into another window, or live with stateless line-by-line machine translation that forgets who is talking two lines later.

OverlayTrans stays light and stays out of your way:

- **Zero hooking, zero game-file edits** — Captures the framed screen region via native Windows GDI and reads text with Windows OCR or a multimodal vision model. Works on borderless Steam titles, classic Japanese VNs, and browser video alike. *(If you specifically want memory hooking and dictionary lookup for classic Galgames, [LunaTranslator](https://github.com/HIllya51/LunaTranslator) is a great fit.)*
- **Context-aware streaming** — Keeps recent lines in conversation history so character names, pronouns, and tone stay consistent across dialogue, streaming tokens into view as they arrive.
- **Genuinely offline Local mode** — Bundles `llama.cpp` to run quantized `Qwen3` GGUF models strictly on `127.0.0.1` loopback, never touching remote API settings or falling back online.

---

## In Action

<p align="center">
  <img src="docs/assets/showcase-quality-en.webp" width="840" alt="OverlayTrans Quality vision mode translating vertical Japanese text in Full Metal Daemon Muramasa" /><br>
  <sub><b>Vertical Japanese &amp; ornate fonts · Quality mode</b>: <i>Full Metal Daemon Muramasa</i> vertical dialogue sent straight to a Vision LLM—no Windows OCR language pack needed.</sub>
</p>

<br>

<p align="center">
  <img src="docs/assets/showcase-glossary-en.webp" width="840" alt="OverlayTrans Speed mode over Suzerain with built-in per-game Glossary and click-through lock enabled" /><br>
  <sub><b>Long dialogue + zero-waste Glossary + Click-through lock</b>: Built-in <i>Suzerain</i> proper-noun glossary matches terms per line while keeping clicks passing straight through to the game.</sub>
</p>

<sub>Note: Overlays shown above are rendered directly from this repo's production UI build over captures from <i>WHITE ALBUM 2</i>, <i>Full Metal Daemon Muramasa</i>, and <i>Suzerain</i> for demonstration.</sub>

---

## Three Translation Modes

| Mode | Pipeline | Best For | Data Route & Fallback |
|---|---|---|---|
| **Speed (Default)** | Native GDI capture → Cached WinRT OCR → Matched Glossary → Streaming text LLM | Standard dialogue boxes, visual novels, strategy UI, YouTube/Twitch captions | Sends recognized text + recent context only; never uploads screenshots |
| **Quality (Vision VLM)** | Smart downscale (1280 px max edge, JPEG q88) → Vision LLM | Vertical Japanese (`縦書き`), stylized letters, newspapers, heavy outlines | Reads pixels directly without an OCR pack; retries once via Speed on runtime failure |
| **Local (Offline)** | WinRT OCR → Bundled `llama-server` (2–8 adaptive threads + KV prompt reuse) | Air-gapped play, strict privacy, zero per-line API cost | Strictly `127.0.0.1` loopback; **never falls back** to any cloud API |

---

## Quick Start

1. **Install**: Download `OverlayTrans_3.1.2_x64-setup.exe` (NSIS installer, recommended) or `OverlayTrans_3.1.2_x64_en-US.msi` from [GitHub Releases](https://github.com/KaiyuanGONG/OverlayTrans/releases/latest).
2. **Pick an engine** (4-step first-run guide):
   - **Bring Your Own Key**: Paste an API key for DeepSeek, Qwen, Zhipu GLM (offers free text & vision tiers), Gemini, OpenAI, Groq, or any OpenAI-compatible endpoint (OpenRouter, Ollama, LM Studio).
   - **100% Offline Local Mode**: Open **Settings → Translation** to download **`Qwen3-1.7B` (~1.28 GB, ultra-fast)**, **`Qwen3-4B` (~2.5 GB, balanced default)**, or **`Qwen3-8B` (~5.03 GB, higher accuracy)** with SHA-256 verification and run locally on `127.0.0.1`.
3. **Frame & play**: Set your game to **Borderless Window** or **Windowed**, drag the translucent viewfinder over the subtitles, and press `F8`—or flip **Manual → Auto** on the capture pill for hands-free updates.

<table>
  <tr>
    <td width="50%" align="center">
      <strong>Settings → API · Region Grouping &amp; Live Connection Test</strong><br><br>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/assets/ui-settings-api-dark-en.webp">
        <img alt="OverlayTrans API Settings" src="docs/assets/ui-settings-api-light-en.webp" width="410">
      </picture>
    </td>
    <td width="50%" align="center">
      <strong>Settings → Translation · Per-Game Glossary &amp; Local Engine</strong><br><br>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/assets/ui-settings-translation-dark-en.webp">
        <img alt="OverlayTrans Translation and Local Engine Settings" src="docs/assets/ui-settings-translation-light-en.webp" width="410">
      </picture>
    </td>
  </tr>
</table>

---

## Built for Actual Play

- **One-click Speed ↔ Quality toggle**: Switch straight from either overlay title bar whenever handwritten notes, stylized fonts, or vertical Japanese appear, then toggle back to Speed without opening Settings.
- **Click-through lock & instant copy**: Lock the translation panel so mouse clicks pass right through into your game; hover the top bar anytime to unlock, move, resize, or copy the current line.
- **Typewriter-safe Auto cadence & generation guards**: Auto mode waits for two matching samples plus 90% similarity dedup so typewriter text translates once, and every run carries a monotonic generation ID so stale responses never overwrite newer lines.
- **Furigana filtering & zero-waste Glossary**: WinRT OCR preserves line breaks while stripping small Japanese furigana above kanji. Import CSV/JSON glossaries or load built-in *Suzerain* / *Blue Prince* starter sets—only terms found in the current line are injected, adding zero extra tokens otherwise.

---

## Providers and Latency

Presets sort by network reachability with a 5 s connect timeout. Measurements below were recorded on **2026-12-06** across 3-run medians on real game dialogue:

| Preset | Mainland Direct | Default Text Model (Speed) | Vision Model (Quality) | Reference Latency & Notes |
|---|---|---|---|---|
| **DeepSeek** | ✓ | `deepseek-flash` | Separate vision provider | Thinking disabled automatically; fast EN/ZH dialogue (+ `deepseek-v4-pro`) |
| **Qwen** | ✓ | `qwen3.6-flash` | `qwen3.6-flash` / `qwen3.6-plus` | Domestic & Intl Bailian endpoints; Alibaba Int. Text **548 / 974 ms** ($0.017/1k), VLM **1299 / 1516 ms** |
| **Zhipu GLM** | ✓ | `glm-4-flash-250414` / `glm-4.7-flash` | `glm-4.6v-flash` | Free text & VLM tiers included; `glm-4.7-flash` Text **428 / 887 ms** |
| **Gemini (Google)** | Overseas | `gemini-3.5-flash-lite` | `gemini-3.5-flash-lite` | Direct Text **326 / 482 ms**, VLM **725 / 770 ms** (~$0.036/1k) |
| **OpenAI** | Overseas | `gpt-5.4-mini` | `gpt-5.4-mini` | Direct Text **445 / 646 ms**, VLM **539 / 795 ms**; also `gpt-5.4-nano` & `gpt-6-luna` |
| **Groq** | Overseas | `openai/gpt-oss-20b` | Text only | High-throughput open-weight preset (`openai/gpt-oss-120b`); pair with separate VLM if needed |
| **Custom** | Any | Any OpenAI `/chat/completions` URL | Optional checkbox | Works with OpenRouter (`deepseek-v4.1-flash` Text **287 / 539 ms**), Ollama, LM Studio, or local relays |

---

## Requirements and Privacy

> [!TIP]
> Run games in **Borderless Window** or **Windowed** mode. Exclusive fullscreen prevents desktop overlays from appearing on top.

- **OS & OCR packs**: Windows 10 (1809+) / Windows 11 (x64). Supports bidirectional translation across English, Japanese, and Simplified Chinese. Speed and Local modes use `Windows.Media.Ocr` (the app alerts and links directly to Windows Language Settings if a pack is missing); Quality mode needs no OCR pack.
- **Processor requirement**: Local mode requires an AVX2-compatible processor (with FMA, F16C, and BMI2) for the bundled `llama.cpp` runtime; Speed and Quality modes are unaffected.
- **Privacy**: API keys stay locally in `%APPDATA%\OverlayTrans\config.json` and only talk to the provider you configure. There is zero telemetry, crash reporting, or ad code.

---

## FAQ

**OCR returns nothing or garbled Japanese.**
The Windows OCR language pack for your source language is likely missing—install it under **Settings → Time & language → Language & region** and restart OverlayTrans. For vertical text or stylized fonts, switch the overlay bar to **Quality** mode.

**The overlay disappears behind my game.**
Switch the game's display mode from *Exclusive Fullscreen* to *Borderless Windowed* or *Windowed*.

**Can I run it completely free without an API bill?**
Yes—either use **Zhipu GLM** (which includes free text `glm-4-flash-250414` and vision `glm-4.6v-flash` models), or download a local `Qwen3-1.7B` / `4B` GGUF model under **Settings → Translation** to run offline.

**Does it work on YouTube, Twitch, or media players?**
Yes—anything rendered in a non-exclusive window works, including live streams and video players with rendered captions. Uncaptioned audio without on-screen text is out of scope.

**Will macOS or Linux be supported?**
Not planned. Screen capture uses Windows GDI and Speed/Local OCR relies on `Windows.Media.Ocr`; supporting other OSes would require replacing both subsystems.

---

## Roadmap

- [x] Speed (OCR + LLM), Quality (VLM), and Local (bundled `llama.cpp`) modes
- [x] Native GDI capture + WinRT OCR language check, furigana filtering, line-break preservation
- [x] Generation-guarded streaming, Auto debounce & similarity dedup, endpoint prewarm
- [x] One-click Speed ↔ Quality toggle, copy line, mouse click-through lock
- [x] Zero-overhead per-game Glossary (CSV/JSON import + *Suzerain* & *Blue Prince* starters)
- [ ] Korean source language support
- [ ] Per-game saved window geometry, mode, and glossary profiles
- [ ] Translation history export

Suggestions and bug reports are welcome in [Issues](https://github.com/KaiyuanGONG/OverlayTrans/issues).

---

## Build from Source

<details>
<summary>Show prerequisites and build steps (Windows + MSVC)</summary>

Requires Windows 10 (1809+) / 11, [Node.js](https://nodejs.org/) 20.19+ (or 22.13+ / 24+), stable Rust with MSVC, and Visual Studio Build Tools (*Desktop development with C++* + CMake; building the `llama.cpp` sidecar requires internet access and an AVX2 / FMA / F16C / BMI2 CPU).

```powershell
git clone https://github.com/KaiyuanGONG/OverlayTrans.git
cd OverlayTrans
npm ci
node scripts/prepare-sidecar.mjs   # compiles pinned llama-server once into src-tauri/binaries/
npm run tauri dev                  # development; use `npm run tauri build` for installers
```

Engineering docs and release gates:
- [Architecture & Config Schema](docs/ARCHITECTURE.md)
- [Windows Packaging & Release Checklist](docs/PACKAGING_WINDOWS.md)
- [Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md) · [Security](SECURITY.md)

</details>

---

## License & Acknowledgements

- **Source code**: Released under the [MIT License](LICENSE).
- **Brand assets**: The OverlayTrans name, chameleon icon, and installer visuals are not covered by MIT; see the [Trademark and Brand Policy](TRADEMARKS.md). Third-party dependency notices live in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and [docs/THIRD_PARTY_LICENSES.md](docs/THIRD_PARTY_LICENSES.md).
- **Acknowledgements**: [Tauri](https://tauri.app/) · [llama.cpp](https://github.com/ggml-org/llama.cpp) · [Qwen](https://github.com/QwenLM) · [ModelScope](https://modelscope.cn/) / [Hugging Face](https://huggingface.co/) · [React](https://react.dev/) · [TailwindCSS](https://tailwindcss.com/) · [Zustand](https://github.com/pmndrs/zustand)
