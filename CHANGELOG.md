# 更新记录 / Changelog

OverlayTrans 每个版本的重要变化都记在这里，格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)。每条先写中文，再写英文。

All notable changes to OverlayTrans are documented in this file. The format is based on
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Each entry is given in Chinese, then in
English.

## [Unreleased]

## [3.1.2] - 2026-12-08

### Changed

- 手动与自动模式共用采集、OCR 和翻译流程。OCR、截图预览和图像翻译共享像素数据，预览按需编码。
  Manual and automatic capture share the OCR and translation pipeline. OCR, screenshot preview and image translation share frame data, and preview encoding runs on demand.
- 本地翻译复用 loopback HTTP 连接池，在线与本地翻译共用 SSE 解析。设置页按标签拆分。
  Local translation reuses a loopback HTTP connection pool, online and local translation share SSE parsing, and the settings implementation is split by tab.
- 配置使用 v4 格式，继续支持从 v3 升级。v1 和 v2 配置的自动迁移已移除。
  Config files use the v4 schema and still upgrade from v3. Automatic migration from v1 and v2 has been removed.

- 公开构建默认关闭试用。需要试用的分发包可在构建时显式配置网关地址。
  Public builds have trials disabled by default. Distributors can opt in by supplying a gateway URL at build time.

### Fixed

- 启动时，悬浮窗等到已保存的配置加载后再显示翻译和触发模式。
  Overlay windows wait for saved settings before displaying translation and trigger modes.

## [3.1.1] - 2026-12-06

### Fixed

- 修复在「设置 → 翻译引擎」切换本地模型档位（如从尚未缓存的 8B 切回已缓存的 4B）时，`get_local_status` 与 `start_local_runtime` 在防抖保存落盘前仍读取旧配置导致误显示「未下载」且无法直接启动的竞态问题；补充请求序号校验丢弃切模前发出的迟到响应，并在切换模型后同步刷新下方运行时控制栏状态。
  Fixed a race condition in Settings → Translation when switching bundled local models before debounced config persistence completes: `get_local_status` and `start_local_runtime` now honor the newly selected model immediately, out-of-order status responses are discarded, and runtime controls refresh when switching models.

## [3.1.0] - 2026-12-06

### Added

- 在引导页、API 设置页与空状态悬浮栏新增「7 天免费体验 ↗」入口，默认仍优先自备 API Key 与纯本地离线模式；同时支持直接粘贴完整 `#invite=` 邀请链接与短兑换码，并在网关开启 `Speed`（OCR 文本）+ `Quality`（VLM 看图）双模式。
  Added prominent 7-day free trial entry points in Onboarding, Settings → API, and the empty overlay card while keeping BYOK and offline local mode first-class; supports pasting full `#invite=` links or short redeem codes with both `Speed` and `Quality` modes on the gateway.
- 新增服务商智谱 GLM（免费文本模型 `glm-4-flash-250414`、`glm-4.7-flash` 与免费看图模型 `glm-4.6v-flash`）和 `Qwen3-1.7B`（`Q4_K_M` GGUF）极速本地模型档位（与 4B / 8B 同享固定版本号与严格字节数 + SHA-256 校验下载，大陆优先走 ModelScope 并支持断点/大小即时校验）。
  Added Zhipu GLM (with free text & vision tiers) and `Qwen3-1.7B` (`Q4_K_M` GGUF) compact local model tier with ModelScope-first mainland mirror routing, pinned revisions, streaming byte-limit enforcement, and SHA-256 verification.
- 新增 4 步首次启动引导（按中国大陆 / 海外分组服务商并支持当场测试连接与按服务商隔离密钥草稿）、悬浮窗一键切换 `Speed ↔ Quality` / 一键复制译文 / 鼠标穿透锁定，以及轻量按游戏术语表（CSV/JSON 导入及 *Suzerain* / *Blue Prince* 开箱词库）。
  Added the 4-step Onboarding flow with region-grouped presets and live connection testing, one-click `Speed ↔ Quality` switching and copy/click-through lock on both overlays, plus a zero-overhead per-game glossary with *Suzerain* and *Blue Prince* starter templates.
- 新增系统托盘菜单随界面语言实时切换中/英文与「立即翻译 (F8)」入口，安装包同步打包根目录 `LICENSE.txt`。
  System tray menu now switches dynamically between Chinese and English with UI language and adds an immediate `Translate now (F8)` action; installers now bundle the root `LICENSE.txt` notice.

### Changed

- 校准默认模型预设与端点：DeepSeek 默认 `deepseek-flash`（自动关闭思考模式）、Gemini 默认 `gemini-3.5-flash-lite`、OpenAI 默认 `gpt-5.4-mini`、Groq 默认 `openai/gpt-oss-20b`（纯文本）；所有在线连接探测与请求超时收紧为 5 秒建连 / 30 秒总时长并细化地区/余额/下线错误提示。
  Updated default presets (DeepSeek `deepseek-flash` non-thinking, Gemini `gemini-3.5-flash-lite`, OpenAI `gpt-5.4-mini`, Groq `openai/gpt-oss-20b` text-only), tightened connect timeout to 5s, and refined localized error guidance.
- 优化在线与本地核心链路：GDI 原生 BGRA 捕获直通缓存 WinRT `OcrEngine`（保留换行并过滤日文注音假名）、对大于 1280px 的 Quality VLM 截图自适应缩放编码、Auto 模式防抖二次确认及 180 ms 快采、异步连接池预热，以及本地 llama.cpp 开启 `cache_prompt` 与自适应 2–8 线程；取景框改为轻量透明角标并修复多屏/DPI 几何裁剪。
  Lowered end-to-end latency with zero-copy GDI BGRA capture, language-cached WinRT `OcrEngine` handles, smart >1280px VLM scaling, 180 ms Auto re-confirm debounce, async endpoint prewarm, local `cache_prompt` + adaptive threads, translucent viewfinder handles, and multi-monitor restore guards.
- 定稿中英双语《免费试用服务协议》与《隐私说明》，并重构中英双语 README 与深浅双色 SVG / WebP 界面展示资产。
  Finalized bilingual Free Trial Terms of Service and Privacy Notice, and redesigned bilingual README documentation with dark/light SVG diagrams and desktop screenshots.

### Fixed

- 修复引导页跨服务商保留未保存密钥、两个叠加窗将 `Local` 显示为 `Speed` 或跨 WebView 旧快照意外覆盖离线模式、Quality 模式丢失试用凭证、Auto 瞬时失败锁死同一行台词、词表未约束大小/注释哈希、以及 GDI 句柄与下载流超长边界问题。
  Fixed Onboarding retaining typed keys across provider switches, overlay controls mislabeling `Local` mode or overwriting it via stale snapshots, Quality mode dropping trial credentials, transient Auto failures locking retries, unbounded glossary imports/cache digest, GDI handle lifetime ordering, and streaming download byte-limit enforcement.
- 禁用所有在线及本地 HTTP 客户端的自动 3xx 重定向跟踪，防止误将本地文本或 Bearer 密钥发往跳转目标；本地模式严格限定 loopback 并禁止 `HTTP(S)_PROXY` 穿透；外部试用链接强制限制为受信任的 `https://try.meetgloss.com` 源或显式配置端点。
  Disabled automatic HTTP 3xx redirects across local and online clients, blocked proxy traversal in Local loopback mode, and restricted external trial portal URLs to trusted HTTPS origins.

## [3.0.4] - 2026-07-20

首个公开版本。
First public release.

### Added

- 三种翻译模式：速度模式（系统 OCR + 文本模型）、质量模式（截图 + 多模态模型）和本地模式（系统 OCR + 内置 llama.cpp）。
  Three translation modes: Speed (system OCR + text model), Quality (screenshot + multimodal model)
  and Local (system OCR + bundled llama.cpp).
- 在线服务商：DeepSeek、通义千问、Gemini、Groq、OpenAI，以及任意 OpenAI 兼容接口（Ollama、LM Studio、vLLM 等）。
  Online providers: DeepSeek, Qwen, Gemini, Groq, OpenAI and any OpenAI-compatible endpoint
  (Ollama, LM Studio, vLLM and others).
- 质量模式可以跟随文本服务，也可以单独配置图像服务商、模型和 Key。运行时失败的一帧会改用速度模式重试一次，并在翻译面板提示。
  Quality mode can follow the text provider or use a separate image provider, model and key. A
  frame that fails at runtime is retried once through Speed mode, with a warning in the panel.
- 译文边生成边显示。每次翻译带世代编号，慢到的旧结果不会盖掉新译文。
  Streaming output. Every translation carries a generation ID, so a slow, older result never
  overwrites a newer line.
- 翻译时带上最近几句对话，人名、称呼和语气更连贯。
  Recent dialogue is sent as context so names, forms of address and tone stay consistent.
- 手动（F8）和自动两种触发方式。画面没有变化时，自动模式会跳过整条流程。
  Manual (F8) and automatic triggers. Auto mode skips the whole pipeline when the captured region
  has not changed.
- 本地模式：Qwen3 4B 或 8B（Q4_K_M GGUF），按固定版本、大小和 SHA-256 下载并校验；只连本机 loopback，不会改用在线服务。
  Local mode with Qwen3 4B or 8B (Q4_K_M GGUF), pinned by revision, size and SHA-256. It talks only
  to a loopback server and never falls back to an online provider.
- 源语言支持英语、中文和日语，目标语言支持中文、英语和日语。
  Source languages English, Chinese and Japanese; target languages Chinese, English and Japanese.
- 中英双语界面，支持浅色、深色和跟随系统三种主题。
  Chinese and English interface with light, dark and system themes.
- NSIS（`.exe`）和 MSI 安装包，都内置本地模式要用的 llama.cpp 运行时。
  NSIS (`.exe`) and MSI installers, both bundling the llama.cpp runtime used by Local mode.

[Unreleased]: https://github.com/KaiyuanGONG/OverlayTrans/compare/v3.1.1...HEAD
[3.1.1]: https://github.com/KaiyuanGONG/OverlayTrans/compare/v3.1.0...v3.1.1
[3.1.0]: https://github.com/KaiyuanGONG/OverlayTrans/compare/v3.0.4...v3.1.0
[3.0.4]: https://github.com/KaiyuanGONG/OverlayTrans/releases/tag/v3.0.4
