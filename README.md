<div align="center">

<img src="src-tauri/icons/256x256.png" width="104" alt="OverlayTrans" />

# OverlayTrans

给没有中文的游戏、视觉小说和外语视频实时加上中文翻译（也支持中 / 英 / 日互译）。<br>
把透明取景框盖到字幕上，按 `F8` 或切到自动，译文就会流式浮在游戏之上——自备 API Key 或完全离线本地运行。

[![Release](https://img.shields.io/github/v/release/KaiyuanGONG/OverlayTrans?style=flat-square&labelColor=1e293b&color=6366f1)](https://github.com/KaiyuanGONG/OverlayTrans/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/KaiyuanGONG/OverlayTrans/total?style=flat-square&labelColor=1e293b&color=22d3ee)](https://github.com/KaiyuanGONG/OverlayTrans/releases)
[![Windows](https://img.shields.io/badge/Windows-10%20%2F%2011%20x64-6366f1?style=flat-square&labelColor=1e293b)](#运行环境与隐私)
[![License](https://img.shields.io/badge/license-MITNC--1.0-34d399?style=flat-square&labelColor=1e293b)](LICENSE)

[下载安装包](https://github.com/KaiyuanGONG/OverlayTrans/releases/latest) ·
[实景效果](#实景效果) ·
[三种模式怎么选](#三种模式怎么选) ·
[快速上手](#快速上手) ·
[服务商与实测参考](#支持的服务商与实测参考) ·
[常见问题](#常见问题) ·
[English](README.en.md)

<br>

<img src="docs/assets/showcase-vn-zh.webp" width="880" alt="OverlayTrans 在《WHITE ALBUM 2》上的实时悬浮翻译效果（速度模式 · 自动采样）" />

<sub>实景叠加效果：《WHITE ALBUM 2》（速度模式 · 自动采样，未改动任何游戏文件）</sub>

</div>

---

## 为什么做这个

很多老 Galgame、海外独立游戏或者刚发售的文字冒险，长期没有官方中文。以前玩这类作品要么频繁切屏截张图去搜，要么用把上下文切碎的纯机翻——上一句还是"先生"，下一句人称和称谓就乱套了。

OverlayTrans 只安安静静地浮在你的游戏画面上：

- **不改游戏文件、不挂内存钩子** — 通过 Windows GDI 截取框内区域，直接用系统 OCR 或多模态模型读字，Steam 无边框游戏、老日系 PC 作品和网页视频都能直接用。如果你的主要需求是给支持 Hook 的 Galgame 精准抽词或日语查词注音，老牌工具 [LunaTranslator](https://github.com/HIllya51/LunaTranslator) 会更合适。
- **带着上下文流式出字** — 每次翻译都会带上最近几句对话，人名、称呼和说话语气在连续台词之间保持一致；译文边生成边上屏，不用干等整句跑完。
- **真正可离线** — 内置 `llama.cpp` 运行 `Qwen3` GGUF 模型，在本地模式里严格只访问 `127.0.0.1` 回环地址，完全不读取远程 API 配置，也不会偷偷回退到联网。

---

## 实景效果

<p align="center">
  <img src="docs/assets/showcase-quality-zh.webp" width="840" alt="OverlayTrans 在《装甲恶鬼村正》竖排日文上的质量视觉模式效果" /><br>
  <sub><b>竖排日文与花体字 · Quality 视觉模式</b>：《装甲恶鬼村正》原生竖排台词直接送入多模态视觉模型，不依赖系统 OCR 语言包。</sub>
</p>

<br>

<p align="center">
  <img src="docs/assets/showcase-glossary-zh.webp" width="840" alt="OverlayTrans 在《Suzerain》上启用内置术语表与鼠标穿透锁定的效果" /><br>
  <sub><b>长段英文 + 按词术语表 + 穿透锁定</b>：《Suzerain》政局对话自动命中内置专有名词表，锁定鼠标穿透后不会挡住游戏点击。</sub>
</p>

<sub>说明：以上界面中的悬浮取景框与译文面板均由本仓库当前版本前端直接渲染，叠加于《WHITE ALBUM 2》《装甲恶鬼村正》与《Suzerain》实机游戏画面上，仅作功能效果演示。</sub>

---

## 三种模式怎么选

| 模式 | 链路与特点 | 适合什么画面 | 数据去向与回退 |
|---|---|---|---|
| **Speed（速度 · 默认）** | Windows GDI 原生采集 → 缓存 WinRT OCR → 命中术语注入 → 文本模型流式输出 | 常规横排字幕、视觉小说对话框、策略游戏对话、B站/YouTube 视频 | 仅发送识别出的纯文本与最近上下文，不上传截图 |
| **Quality（质量 · 视觉）** | 大图智能缩放到最长边 1280 px（JPEG q88）→ 多模态视觉模型识图直译 | 竖排日文、花体手写信件、旧报纸剪报、复杂描边艺术字 | 直接发给视觉模型，不依赖 Windows OCR 包；单次失败后自动用 Speed 重试一次 |
| **Local（本地离线）** | WinRT OCR → 本机内置 `llama-server`（2–8 自适应线程 + Prompt KV 缓存复用） | 离线长剧情、对数据完全不出本机有严格要求、零 API 开销 | 严格仅访问 `127.0.0.1` 回环地址，**绝不回退**任何云端服务商 |

---

## 快速上手

1. **下载安装**：前往 [GitHub Releases](https://github.com/KaiyuanGONG/OverlayTrans/releases/latest) 下载 `OverlayTrans_3.1.2_x64-setup.exe`（NSIS 安装器，推荐）或 `OverlayTrans_3.1.2_x64_en-US.msi`。
2. **选一种翻译方式**（首次启动引导 4 步即可配好）：
   - **自备 API Key**：填入 DeepSeek、通义千问、智谱 GLM（提供免费文本与看图模型）、Gemini、OpenAI、Groq 或任意 OpenAI 兼容接口（含 OpenRouter、Ollama、LM Studio）。
   - **纯本地离线**：在 **设置 → 翻译引擎** 一键下载 **`Qwen3-1.7B`（约 1.28 GB，轻量极速）**、**`Qwen3-4B`（约 2.5 GB，默认平衡）** 或 **`Qwen3-8B`（约 5.03 GB，更高准确度）**，校验通过后即可在 `127.0.0.1` 离线翻译。
3. **框住字幕开玩**：把游戏切到**无边框窗口**或**窗口化**，拖动半透明取景框盖住字幕位置，按 `F8` 单次翻译，或点采集框右上角 **手动 → 自动** 实现翻页自动出字。

<table>
  <tr>
    <td width="50%" align="center">
      <strong>API 设置 · 按地区分组 / 实测延迟徽标</strong><br><br>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/assets/ui-settings-api-dark-zh.webp">
        <img alt="OverlayTrans API 设置页" src="docs/assets/ui-settings-api-light-zh.webp" width="410">
      </picture>
    </td>
    <td width="50%" align="center">
      <strong>翻译引擎 · 游戏术语表与本地模型管理</strong><br><br>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/assets/ui-settings-translation-dark-zh.webp">
        <img alt="OverlayTrans 翻译引擎与本地模型设置页" src="docs/assets/ui-settings-translation-light-zh.webp" width="410">
      </picture>
    </td>
  </tr>
</table>

---

## 为打游戏做的顺手细节

- **悬浮窗一键切 Speed ↔ Quality**：平时用 Speed 秒出译文，遇到手写信件、竖排文字或特殊字体时点一下标题栏切到 Quality，看完再点回来，不用退回设置窗口。
- **鼠标穿透锁定与一键复制**：开启穿透锁定后，整个译文面板对游戏点击完全透明；指针移回顶部控制条即可随时解锁拖拽或调整大小，右上角支持一键复制当前译文。
- **防抖自动采样与生成编号保护**：Auto 模式会做双次确认防抖与约 90% 文本相似度去重（打字机效果逐字蹦出时不会重复扣请求），每次翻译携带严格递增的世代编号，慢到的旧结果永远不会覆盖新台词。
- **日语注音过滤与轻量术语表**：WinRT OCR 自动过滤汉字上方的小号假名注音（furigana）并保留换行；支持导入 CSV / JSON 词表及一键载入内置的 *Suzerain* / *Blue Prince* 术语库，**仅在当前句命中词条时才注入 Prompt**，未命中零额外 token。

---

## 支持的服务商与实测参考

客户端自带按网络地区排序与 5 秒建连超时提示，预设型号于 **2026-12-06** 核对并基于真实游戏台词跑了 3 轮测速（中位数，供选型参考）：

| 服务商预设 | 大陆直连 | 默认文本模型（Speed） | 视觉模型（Quality） | 参考实测延迟与备注 |
|---|---|---|---|---|
| **DeepSeek** | ✓ | `deepseek-flash` | 需单独配视觉服务 | 自动关闭思考模式，中文长剧情稳定主力（含 `deepseek-v4-pro`） |
| **Qwen（通义千问）** | ✓ | `qwen3.6-flash` | `qwen3.6-flash` / `qwen3.6-plus` | 支持百炼国内/国际站；Alibaba Int. 实测 Text **548 / 974 ms**（$0.017/千句）、VLM **1299 / 1516 ms** |
| **智谱 GLM** | ✓ | `glm-4-flash-250414` / `glm-4.7-flash` | `glm-4.6v-flash` | 官方免费层同时覆盖文本与看图模型；`glm-4.7-flash` 实测 Text **428 / 887 ms** |
| **Gemini (Google)** | 需代理 | `gemini-3.5-flash-lite` | `gemini-3.5-flash-lite` | 直连 Text **326 / 482 ms**、VLM **725 / 770 ms**（约 $0.036/千句） |
| **OpenAI** | 需代理 | `gpt-5.4-mini` | `gpt-5.4-mini` | 直连 Text **445 / 646 ms**、VLM **539 / 795 ms**；另内置 `gpt-5.4-nano`、`gpt-6-luna` |
| **Groq** | 需代理 | `openai/gpt-oss-20b` | 暂不支持（纯文本） | 高吞吐开源权重预设（含 `openai/gpt-oss-120b`）；看图可独立配其他服务商 |
| **Custom（自定义）** | 任意 | 任意 OpenAI `/chat/completions` 接口 | 按勾选开启 | 支持 OpenRouter（`deepseek-v4.1-flash` 实测 **287 / 539 ms**）、Ollama、LM Studio、自建网关 |

---

## 运行环境与隐私

> [!TIP]
> 游戏画面请务必设为**无边框窗口（Borderless）**或**窗口化**。Windows 下的独占全屏会遮挡所有桌面悬浮窗。

- **系统与语言包**：Windows 10 (1809+) / Windows 11（64 位）。支持英语、日语、简体中文之间的互译；Speed 与 Local 模式使用系统内置 `Windows.Media.Ocr`（若缺日语或中文 OCR 语言包，软件内会直接弹出安装引导），Quality 模式无需语言包。
- **处理器要求**：本地模式需要支持 AVX2 的处理器（同时包含 FMA、F16C 与 BMI2 指令集），用于稳定运行内置 `llama.cpp`；在线速度/质量模式不受此限制。
- **隐私承诺**：API Key 仅保存在本机 `%APPDATA%\OverlayTrans\config.json` 并只发往你配置的服务商；客户端不包含任何行为埋点、崩溃遥测或广告代码。

---

## 常见问题

**为什么采集框识别不到文字，或者日文识别成乱码？**
通常是 Windows 还没装对应源语言的 OCR 语言包。到系统 **设置 → 时间和语言 → 语言和区域** 添加「日语」或「英语（美国）」，等基本输入/文字识别包下完后重启软件；如果遇到竖排、艺术字或高透明描边字幕，直接在取景框上切到 **Quality** 模式即可。

**进游戏后悬浮窗不见了，或者切回桌面才看到？**
把游戏显示设置改成**无边框窗口**或**窗口化**。大多数游戏默认的「全屏独占」模式会接管显示输出，使任何桌面悬浮窗都无法叠在最前。

**没有 API Key 想免费用，怎么选最省心？**
两种零成本方案：在线可以注册 [智谱 GLM](https://bigmodel.cn/usercenter/proj-mgmt/apikeys)，它提供免费的 `glm-4-flash-250414` 文本模型和 `glm-4.6v-flash` 视觉模型；彻底不想联网或担心限额，可以直接在 **设置 → 翻译引擎** 下载本地 `Qwen3-1.7B` 或 `4B`。

**支持网页视频或播放器吗？**
支持。B站、YouTube、Twitch 生肉直播或本地播放器，只要画面上有字幕文字且不是独占全屏，框住就能翻译；纯语音无字幕的音频流不在支持范围内。

**会出 macOS 或 Linux 版本吗？**
暂无计划。核心截图采用 Windows GDI，高速离线识别依赖 `Windows.Media.Ocr`，跨平台需要重写这两套底层链路。

---

## 路线图

- [x] Speed（OCR + 文本模型）/ Quality（VLM 识图）/ Local（内置 `llama.cpp`）三档模式
- [x] GDI 原生采集 + WinRT OCR 语言包检测、日语假名过滤与换行保留
- [x] 世代 ID 防乱序流式输出、Auto 自适应防抖与连接池预热
- [x] 一键切换 Speed ↔ Quality、一键复制译文、鼠标穿透锁定
- [x] 按词动态匹配的游戏术语表（CSV / JSON 导入 + *Suzerain* / *Blue Prince* 内置词库）
- [ ] 韩语源语言识别与翻译
- [ ] 按游戏窗口自动切换几何位置、模式与术语表的独立档案
- [ ] 翻译历史记录导出

有想要的功能或使用问题，欢迎到 [Issues](https://github.com/KaiyuanGONG/OverlayTrans/issues) 交流。

---

## 从源码构建

<details>
<summary>展开查看开发环境要求与构建命令（Windows + MSVC）</summary>

需要 Windows 10 (1809+) / 11、[Node.js](https://nodejs.org/) 20.19+（或 22.13+ / 24+）、Rust Stable MSVC 工具链，以及 Visual Studio Build Tools（勾选 *Desktop development with C++* 与 CMake；首次编译 `llama.cpp` sidecar 需联网且构建机需支持 AVX2 / FMA / F16C / BMI2）。

```powershell
git clone https://github.com/KaiyuanGONG/OverlayTrans.git
cd OverlayTrans
npm ci
node scripts/prepare-sidecar.mjs   # 从固定版本源码编译 llama-server 到 src-tauri/binaries/
npm run tauri dev                  # 本地开发运行；打正式安装包请使用 npm run tauri build
```

工程细节、测试命令与发布校验门禁：
- [系统架构与配置说明](docs/ARCHITECTURE.md)
- [Windows 发布与校验手册](docs/PACKAGING_WINDOWS.md)
- [贡献指南](CONTRIBUTING.md) · [更新日志](CHANGELOG.md) · [安全报告](SECURITY.md)

</details>

---

## 许可与致谢

- **源代码**：以 [MITNC-1.0](LICENSE) 公开源码。
- **品牌与图形**：OverlayTrans 名称、变色龙图标及安装器视觉素材不在 MITNC-1.0 授权范围内，使用规范见[商标与品牌政策](TRADEMARKS.md)。第三方依赖完整许可见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) 与 [docs/THIRD_PARTY_LICENSES.md](docs/THIRD_PARTY_LICENSES.md)。
- **致谢**：[Tauri](https://tauri.app/) · [llama.cpp](https://github.com/ggml-org/llama.cpp) · [Qwen](https://github.com/QwenLM) · [ModelScope](https://modelscope.cn/) / [Hugging Face](https://huggingface.co/) · [React](https://react.dev/) · [TailwindCSS](https://tailwindcss.com/) · [Zustand](https://github.com/pmndrs/zustand)

此前按 MIT 发布的版本仍按其发布时的条款使用。
