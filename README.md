# OverlayTrans

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/mark-dark.svg">
    <img alt="OverlayTrans" src="docs/assets/mark-light.svg" width="84">
  </picture>
</p>

<h1 align="center">OverlayTrans</h1>

<p align="center">
  给没有中文的游戏、视觉小说和外语视频实时加上中文翻译（支持双向互译）。<br>
  框住字幕按 <code>F8</code> 或开启自动采样，原句下方或旁边流式浮现译文；支持免费体验、自带 Key 与完全离线本地运行。
</p>

<p align="center">
  <a href="https://github.com/KaiyuanGONG/OverlayTrans/releases/latest">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="docs/assets/cta-download-dark-zh.svg">
      <img alt="下载 Windows 版" src="docs/assets/cta-download-light-zh.svg" height="36">
    </picture>
  </a>
  <a href="https://try.meetgloss.com/ot/#apply">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="docs/assets/cta-trial-dark-zh.svg">
      <img alt="免费申请 7 天体验" src="docs/assets/cta-trial-light-zh.svg" height="36">
    </picture>
  </a>
  <a href="#实测延迟与服务商">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="docs/assets/cta-bench-dark-zh.svg">
      <img alt="实测模型延迟" src="docs/assets/cta-bench-light-zh.svg" height="36">
    </picture>
  </a>
  <a href="README.en.md">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="docs/assets/cta-lang-dark-zh.svg">
      <img alt="English" src="docs/assets/cta-lang-light-zh.svg" height="36">
    </picture>
  </a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/hero-dark-zh.svg">
    <img alt="OverlayTrans 实时游戏屏幕翻译演示" src="docs/assets/hero-light-zh.svg" width="900">
  </picture>
</p>

---

## 为什么选择 OverlayTrans

- **不改游戏文件、不挂钩子**：直接识别画面文字或截取字幕区域图像，适用于 **Steam 无边框窗口游戏**、经典老作、视觉小说与浏览器外语视频。
- **开箱 30 秒可用，三种路线随心切**：默认自备 API Key（BYOK）；没有 Key 时可在引导页、设置页或空状态页一键进入 **[7 天免费体验](https://try.meetgloss.com/ot/#apply)**（支持大陆优化 Qwen3.6-Flash 与海外直连 Gemini/OpenAI 双路线）；注重隐私或纯离线则一键下载 **`Qwen3 1.7B / 4B / 8B`** 在本机 `127.0.0.1` 推理。
- **为推剧情和打游戏优化的悬浮交互**：悬浮工具栏内置一键切换 **Speed ↔ Quality**、**一键复制当前译文**、**鼠标穿透锁定**（防止误拖误点），以及按词动态匹配的 **轻量游戏术语表**（未命中零额外 token）。
- **低延迟底层链路**：Windows GDI 原生 BGRA 采集直通 WinRT `SoftwareBitmap`、按语言标签缓存 `OcrEngine` 实例、Auto 模式 180 ms 自适应二次确认防抖、以及客户端启动/切服务商异步连接池预热。

---

## 30 秒上手

1. **安装运行**：从 [GitHub Releases](https://github.com/KaiyuanGONG/OverlayTrans/releases/latest) 下载 `OverlayTrans_3.1.1_x64-setup.exe`（NSIS 安装器）或 `OverlayTrans_3.1.1_x64_en-US.msi`（MSI 安装包）并启动。
2. **三选一配置翻译服务**（首次启动引导 4 步完成）：
   - **自备 API Key（默认推荐）**：填入自己的 DeepSeek、通义千问、智谱 GLM、Gemini、OpenAI、Groq 或兼容接口 Key；在 **智谱 GLM** 中甚至提供免费文本与视觉模型。
   - **还没有 API Key？免费申请 7 天体验**：点击应用内显眼的 **「免费申请 7 天体验 ↗」** 按钮（或访问 [try.meetgloss.com/ot/#apply](https://try.meetgloss.com/ot/#apply)），填写邮箱与使用场景即可收到含兑换码的邮件；也可直接将完整邀请链接（`#invite=...`）或短兑换码粘贴进设置页兑换。
   - **完全离线（本地模式）**：到 **设置 → 翻译引擎** 一键下载 **`Qwen3-1.7B`（约 1.28 GB，极速轻量）**、**`Qwen3-4B`（约 2.5 GB，默认平衡）** 或 **`Qwen3-8B`（约 5.03 GB，更高准确度）**，由内置 `llama.cpp` 仅在 `127.0.0.1` 运行。
3. **框住字幕开始翻译**：把半透明取景框拖到游戏台词/字幕上方，按 `F8` 单次翻译，或点采集框上的 **手动 → 自动** 实现翻页即译。需要看花体信件、地图标注或竖排日文时，直接在取景框或译文面板标题栏切换 **Quality** 模式。

---

## 一屏三档架构

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/modes-dark-zh.svg">
    <img alt="OverlayTrans Speed、Quality、Local 三档翻译架构" src="docs/assets/modes-light-zh.svg" width="900">
  </picture>
</p>

| 模式 | 触发方式与耗时特点 | 核心适用场景 | 数据流向与回退策略 |
|---|---|---|---|
| **Speed（速度 · 默认）** | Windows GDI 原生 BGRA 采集 → 缓存 WinRT OCR（< 15 ms）→ 流式文本模型 | 常规台词、视觉小说对话框、YouTube/Twitch 字幕 | 仅发送识别出的纯文本与上下文，不上传截图 |
| **Quality（质量 · 视觉）** | 大图智能缩放到最长边 1280 px（JPEG q88）→ 多模态 VLM | 花体英文信件、报纸双栏、竖排日文、复杂描边字体 | 直接识图理解与翻译；单次失败后自动用 Speed 重试一次（试用模式亦支持） |
| **Local（本地离线）** | WinRT OCR → 本机 `llama-server`（2–8 自适应线程 + Prompt KV 复用） | 离线长剧情、对数据完全不出本机有严格要求 | 仅访问 `127.0.0.1` 回环地址，**绝不回退**任何云端服务商 |

---

## 界面一览

<table>
  <tr>
    <td width="50%" align="center">
      <strong>首次引导 · BYOK / 免费体验 / 本地模型并列</strong><br><br>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/assets/ui-onboarding-dark-zh.webp">
        <img alt="OverlayTrans 首次启动引导界面" src="docs/assets/ui-onboarding-light-zh.webp" width="420">
      </picture>
    </td>
    <td width="50%" align="center">
      <strong>API 设置 · 路线徽标 / 额度进度 / 视觉开关</strong><br><br>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/assets/ui-settings-trial-dark-zh.webp">
        <img alt="OverlayTrans 设置页试用配置界面" src="docs/assets/ui-settings-trial-light-zh.webp" width="420">
      </picture>
    </td>
  </tr>
</table>

<p align="center">
  <strong>游戏中实时叠加效果：不切屏取景框（Speed/Quality 一键切换）+ 防眩光译文窗（复制 / 穿透锁定 / 看原文）</strong><br><br>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/ui-overlay-dark-zh.webp">
    <img alt="OverlayTrans 游戏中取景框与悬浮译文面板效果" src="docs/assets/ui-overlay-light-zh.webp" width="880">
  </picture>
</p>

---

## 实测延迟与服务商

以下数据于 **2026-12-06** 基于真实策略游戏英文台词、日语视觉小说台词及合成手写体/报纸截图（各候选运行 3 轮取中位数）实测生成，并已用于校准内置预设型号：

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/benchmark-dark-zh.svg">
    <img alt="OverlayTrans 主力模型首字延迟与总耗时实测图表" src="docs/assets/benchmark-light-zh.svg" width="900">
  </picture>
</p>

| 服务商预设 | 大陆直连 | 默认文本型号（Speed） | 视觉型号（Quality） | 2026-12-06 实测延迟（中位数） / 备注 |
|---|---|---|---|---|
| **免费试用（7 天体验）** | ✓ 双轨 | `trial-auto` | `trial-auto`（已开启） | 海外 `gemini-3.5-flash-lite`（备 OpenAI/OR）· 大陆阿里百炼 `qwen/qwen3.6-flash` |
| **DeepSeek** | ✓ | `deepseek-flash` | 需独立配视觉（或用智谱/Qwen） | 官方推荐极速主力（同时保留 `deepseek-v4-pro`） |
| **Qwen（通义千问）** | ✓ | `qwen3.6-flash` | `qwen3.6-flash` / `qwen3.6-plus` | 阿里云百炼国内/国际端点；OpenRouter Alibaba Int. 实测 Text **548 / 974 ms**（$0.017/千句）、VLM **1299 / 1516 ms** |
| **Zhipu GLM（智谱）** | ✓ | `glm-4-flash-250414` / `glm-4.7-flash` | `glm-4.6v-flash` | 免费层提供文本与看图模型；OpenRouter 测 `glm-4.7-flash` Text **428 / 887 ms** |
| **Gemini (Google)** | 需代理 | `gemini-3.5-flash-lite` | `gemini-3.5-flash-lite` | 直连 Text **326 / 482 ms**、VLM **725 / 770 ms**（~$0.036/千句）；已替代停用的 2.5 新用户端点 |
| **OpenAI** | 需代理 | `gpt-5.4-mini` | `gpt-5.4-mini` | 直连 Text **445 / 646 ms**、VLM **539 / 795 ms**；亦支持 `gpt-5.4-nano` 与 `gpt-6-luna` |
| **OpenRouter (via Custom)** | 视网络 | `deepseek/deepseek-v4.1-flash` 等 | `qwen/qwen3.6-flash` 等 | 选 **Custom** 填入 `https://openrouter.ai/api/v1`；`deepseek-v4.1-flash` 实测 Text **287 / 539 ms**（$0.022/千句） |
| **Groq** | 需代理 | `openai/gpt-oss-20b` | 暂不支持（仅文本） | 高速开源模型预设（含 `openai/gpt-oss-120b`）；看图可独立配置其他视觉服务商 |
| **Custom（自定义）** | 任意 | 自填兼容 OpenAI `/chat/completions` 接口 | 按勾选支持 | 支持本地 Ollama / LM Studio / 企业代理 / 自建网关 |

> 说明：智谱 / DeepSeek 直连密钥由用户在应用内自行填写；上表中 OR 实测值通过 OpenRouter 测速路线取得，本地模型（`Qwen3 1.7B / 4B / 8B`）推理速度随本机 CPU 核数与内存带宽变化。

---

## 游戏内高频功能

- **一键切模式（Speed ↔ Quality）**：取景框与译文面板标题栏均有切换按钮。平时开 Speed 秒出译文，遇到手写信件、新闻剪报、斜体碑文时点一下切到 Quality，看完点回 Speed。
- **一键复制当前译文**：悬浮窗右上角复制按钮即点即复制到系统剪贴板，方便查生词、记录剧情笔记或发给朋友。
- **鼠标穿透锁定（防误触）**：锁定后整个译文窗对鼠标完全穿透不挡操作；将鼠标移到顶部控制条即可随时解锁恢复拖拽与调大小。
- **轻量按游戏术语表（Glossary）**：在 **设置 → 翻译引擎** 可导入 CSV/JSON 词表，也可一键载入内置的 **Suzerain（政局模拟）** 或 **Blue Prince（解谜建筑）** 术语表；翻译时**仅将本句命中的词条动态注入 Prompt**，未命中不增加任何 token 开销。

---

## 系统要求、兼容性与隐私

- **支持系统**：Windows 10 (1809+) / Windows 11（64 位）。OCR 基于 Windows 内置 `Windows.Media.Ocr`（若缺源语言 OCR 包，手动与自动模式均会给出直达安装指引），截图采用 Windows GDI。
- **窗口要求**：游戏需使用 **无边框窗口（Borderless）** 或 **窗口化** 模式；独占全屏会遮挡所有桌面悬浮窗，无字幕纯语音视频不在支持范围内。视觉小说精准钩子抽词需求推荐配合 [LunaTranslator](https://github.com/HIllya51/LunaTranslator)。
- **处理器要求**：本地模式需要支持 AVX2 的处理器（含 FMA、F16C 与 BMI2 指令集），以保证内置 `llama.cpp` 稳定运行；在线速度/质量模式不受此限制。
- **隐私承诺**：自备 API Key 仅保存于本机 `%APPDATA%\OverlayTrans\config.json` 且仅发往你选择的服务商；OverlayTrans 客户端无任何埋点、崩溃遥测或广告代码。使用开源免费体验网关时，服务器仅在内存中转发翻译请求，**绝不持久化原文、截图或译文**，仅以加盐哈希 IP 与令牌编号统计每日配额，详情见网关与设置页中的服务协议与隐私说明。

---

## 从源码构建

需要 Windows 10 (1809+) / Windows 11、[Node.js](https://nodejs.org/) 20.19+（或 22.13+ / 24+）、Rust Stable MSVC 工具链，以及 Visual Studio Build Tools（含 *Desktop development with C++* 与 CMake；首次构建 `llama.cpp` sidecar 需联网且需支持 AVX2 / FMA / F16C / BMI2）。

```powershell
git clone https://github.com/KaiyuanGONG/OverlayTrans.git
cd OverlayTrans
npm ci
node scripts/prepare-sidecar.mjs   # 从固定版本源码编译 llama-server（首次执行一次）
npm run tauri dev                  # 开发调试；正式打包使用 npm run tauri build
```

更多工程架构、打包门禁与许可说明见：
- [系统架构与配置说明](docs/ARCHITECTURE.md)
- [Windows 发布与校验手册](docs/PACKAGING_WINDOWS.md)
- [贡献指南](CONTRIBUTING.md) · [版本记录](CHANGELOG.md) · [安全报告](SECURITY.md)

---

## 许可、致谢与品牌政策

- **源代码**：采用 [MIT 许可证](LICENSE) 开源。
- **品牌素材**：OverlayTrans 名称、变色龙图标、应用图形与安装器品牌视觉不受 MIT 授权，使用规则见[商标与品牌政策](TRADEMARKS.md)。第三方依赖完整许可清单见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) 与 [docs/THIRD_PARTY_LICENSES.md](docs/THIRD_PARTY_LICENSES.md)。
- **核心致谢**：[Tauri](https://tauri.app/) · [llama.cpp](https://github.com/ggml-org/llama.cpp) · [Qwen](https://github.com/QwenLM) · [ModelScope](https://modelscope.cn/) / [Hugging Face](https://huggingface.co/) · [React](https://react.dev/) · [TailwindCSS](https://tailwindcss.com/) · [Zustand](https://github.com/pmndrs/zustand)
