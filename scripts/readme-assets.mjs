/**
 * Generates bilingual dark/light README SVG diagrams, CTA badges, and real UI WebP
 * screenshots from the production `dist/` bundle with desensitized Tauri mocks.
 * Optional social-preview output can be written via `--social-preview <path>`
 * or `OVERLAYTRANS_SOCIAL_PREVIEW_OUT`.
 */
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const distDir = path.join(root, "dist");
const outDir = path.join(root, "docs", "assets");
mkdirSync(outDir, { recursive: true });

const spFlagIdx = process.argv.indexOf("--social-preview");
const socialPreviewOut =
  (spFlagIdx !== -1 && process.argv[spFlagIdx + 1] ? path.resolve(process.argv[spFlagIdx + 1]) : null) ||
  (process.env.OVERLAYTRANS_SOCIAL_PREVIEW_OUT ? path.resolve(process.env.OVERLAYTRANS_SOCIAL_PREVIEW_OUT) : null);

function resolveToolModule(pkgName) {
  const bases = [import.meta.url];
  const extra = process.env.OVERLAYTRANS_ASSET_NODE_PATH?.trim();
  if (extra) bases.push(extra);
  for (const base of bases) {
    try {
      return createRequire(base)(pkgName);
    } catch {
      // try next base
    }
  }
  throw new Error(
    `Missing ${pkgName}. Install @napi-rs/canvas, playwright, and sharp (or set OVERLAYTRANS_ASSET_NODE_PATH).`,
  );
}

const { createCanvas } = resolveToolModule("@napi-rs/canvas");
const { chromium } = resolveToolModule("playwright");
const sharp = resolveToolModule("sharp");

const fonts =
  '-apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei UI", "PingFang SC", "Noto Sans CJK SC", system-ui, sans-serif';
const mono = '"Cascadia Mono", "Consolas", ui-monospace, monospace';

const metricsCanvas = createCanvas(1, 1).getContext("2d");
function measureTextPx(label, size = 15, weight = 700) {
  metricsCanvas.font = `${weight} ${size}px ${fonts}`;
  return Math.ceil(metricsCanvas.measureText(label).width);
}

const esc = (s) =>
  String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const PALETTES = {
  dark: {
    bg: "#0a0d14",
    wash: "#162038",
    surface: "#121622",
    top: "#191f30",
    inner: "#181e2c",
    edge: "#2d374e",
    text: "#f4f6fb",
    muted: "#9aa5be",
    dim: "#6c7894",
    indigo: "#6366f1",
    indigoText: "#a5b4fc",
    indigoSoft: "#1d2248",
    cyan: "#22d3ee",
    cyanText: "#67e8f9",
    cyanSoft: "#123244",
    emerald: "#34d399",
    emeraldText: "#6ee7b7",
    emeraldSoft: "#13352a",
    amber: "#f59e0b",
    amberText: "#fcd34d",
    amberSoft: "#382811",
    violet: "#a855f7",
    violetText: "#d8b4fe",
    violetSoft: "#2b1c44",
    onPrimary: "#ffffff",
  },
  light: {
    bg: "#f4f6fb",
    wash: "#e4ebfa",
    surface: "#ffffff",
    top: "#f6f8fc",
    inner: "#f2f5fb",
    edge: "#d6deed",
    text: "#151c2c",
    muted: "#475569",
    dim: "#64748b",
    indigo: "#4f46e5",
    indigoText: "#4338ca",
    indigoSoft: "#eef2ff",
    cyan: "#0891b2",
    cyanText: "#0e7490",
    cyanSoft: "#ecfeff",
    emerald: "#10b981",
    emeraldText: "#047857",
    emeraldSoft: "#ecfdf5",
    amber: "#d97706",
    amberText: "#b45309",
    amberSoft: "#fffbeb",
    violet: "#9333ea",
    violetText: "#7e22ce",
    violetSoft: "#faf5ff",
    onPrimary: "#ffffff",
  },
};

function wrapSvg({ width, height, lang, title, desc, css = "", body }) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" lang="${lang === "zh" ? "zh-CN" : "en"}">
<title>${esc(title)}</title>
${desc ? `<desc>${esc(desc)}</desc>` : ""}
<style>
  svg { font-family: ${fonts}; }
  .mono { font-family: ${mono}; }
  ${css}
</style>
<defs>
  <filter id="card-shadow" x="-6%" y="-6%" width="112%" height="118%">
    <feDropShadow dx="0" dy="8" stdDeviation="12" flood-color="#000000" flood-opacity="0.22"/>
  </filter>
  <linearGradient id="brand-grad" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0%" stop-color="#22d3ee"/>
    <stop offset="50%" stop-color="#6366f1"/>
    <stop offset="100%" stop-color="#a855f7"/>
  </linearGradient>
</defs>
${body}
</svg>\n`;
}

function ctaSvg(lang, theme, p, label, kind) {
  const icons = {
    download: "M9 3v8m0 0-3-3m3 3 3-3M3 13v1.5A1.5 1.5 0 0 0 4.5 16h9a1.5 1.5 0 0 0 1.5-1.5V13",
    trial: "M3 7h12v3H3zm1.5 3v6h9v-6M9 7v9M9 7C5 7 5.5 2.5 7 3c1 .3 1.6 2 2 4 .4-2 1-3.7 2-4 1.5-.5 2 4-2 4Z",
    bench: "M3 14h2.5v-4H3v4Zm4.8 0h2.5V6H7.8v8Zm4.8 0h2.5V3.5h-2.5V14Z",
    lang: "M9 2a7 7 0 1 0 0 14 7 7 0 0 0 0-14Zm-6.6 7h13.2M9 2.2c1.8 2 2.7 4.3 2.7 6.8S10.8 13.8 9 15.8C7.2 13.8 6.3 11.5 6.3 9S7.2 4.2 9 2.2Z",
  };
  const height = 36;
  const padX = 14;
  const textX = padX + 18 + 7;
  const width = Math.max(96, textX + measureTextPx(label, 14, 700) + padX + 4);
  const isPrimary = kind === "download";
  const isTrial = kind === "trial";
  const fill = isPrimary
    ? "url(#brand-grad)"
    : isTrial
    ? p.amberSoft
    : p.surface;
  const stroke = isPrimary ? "#6366f1" : isTrial ? p.amber : p.edge;
  const ink = isPrimary ? p.onPrimary : isTrial ? p.amberText : p.text;

  const body = `<rect x="1" y="1" width="${width - 2}" height="${height - 2}" rx="17" fill="${fill}" stroke="${stroke}" stroke-opacity="${isPrimary ? "0.4" : "0.65"}"/>
<path d="${icons[kind]}" transform="translate(${padX} 9)" fill="none" stroke="${ink}" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"/>
<text x="${textX}" y="23" font-size="14" font-weight="700" fill="${ink}">${esc(label)}</text>`;
  return wrapSvg({ width, height, lang, title: label, body });
}

function heroSvg(lang, p, markInner) {
  const isZh = lang === "zh";
  const c = isZh
    ? {
        title: "OverlayTrans 实时游戏屏幕翻译演示",
        desc: "红蓝取景框框住游戏字幕，按 F8 或自动防抖采样后 326ms 起流式浮现双语译文与命中术语提示。",
        sceneTag: "策略剧情游戏画面（无边框窗口 · 60 FPS 不切屏）",
        speaker: "ARCH-MINISTER ORWIN",
        srcLine1: "The cabinet demands an immediate",
        srcLine2: "vote before Agnolia closes the sea.",
        capturePill: "OverlayTrans · 自动",
        modePill: "Speed / Quality",
        panelStatus: "已翻译 · Gemini 3.5 Flash-Lite · 326 ms",
        tgtLine1: "奥温首席大臣：内阁要求立即表决，",
        tgtLine2: "抢在阿格诺利亚封锁马尔基安海之前。",
        glossaryTag: "术语命中 ×2：Agnolia · Markian Sea",
        pipelineA: "原生 BGRA 帧直传",
        pipelineB: "WinRT OCR 缓存 (<15 ms)",
        pipelineC: "180 ms 确认 + 按词术语",
        pipelineD: "防眩光 + 穿透锁定",
      }
    : {
        title: "OverlayTrans Live Game Translation Showcase",
        desc: "Frame game subtitles cleanly; press F8 or let adaptive Auto mode stream translations with matched glossary terms.",
        sceneTag: "Strategy RPG Scene (Borderless Window · Zero Alt-Tab)",
        speaker: "ARCH-MINISTER ORWIN",
        srcLine1: "The cabinet demands an immediate",
        srcLine2: "vote before Agnolia closes the sea.",
        capturePill: "OverlayTrans · Auto",
        modePill: "Speed / Quality",
        panelStatus: "Translated · Gemini 3.5 Flash-Lite · 326 ms",
        tgtLine1: "Arch-Minister Orwin: Cabinet demands",
        tgtLine2: "a vote before Agnolia closes the sea.",
        glossaryTag: "Glossary ×2: Agnolia · Markian Sea (0 extra)",
        pipelineA: "Native BGRA capture",
        pipelineB: "Cached OCR (< 15 ms)",
        pipelineC: "180 ms + glossary",
        pipelineD: "Anti-glare + lock",
      };

  const css = `
    .pulse-dot { animation: pulse 2s ease-in-out infinite; }
    .stream-1 { animation: fadeUp 8s ease-out infinite; }
    .stream-2 { animation: fadeUpLate 8s ease-out infinite; }
    @keyframes pulse { 0%,100% { opacity: 1; } 50% { opacity: .4; } }
    @keyframes fadeUp { 0% { opacity: 0; transform: translateY(4px); } 15%,92% { opacity: 1; transform: translateY(0); } 100% { opacity: .85; } }
    @keyframes fadeUpLate { 0%,20% { opacity: 0; transform: translateY(5px); } 36%,92% { opacity: 1; transform: translateY(0); } 100% { opacity: .85; } }
    @media (prefers-reduced-motion: reduce) { * { animation: none !important; } }
  `;

  const body = `
<rect width="960" height="520" rx="20" fill="${p.bg}"/>
<circle cx="150" cy="80" r="220" fill="${p.wash}" opacity="0.6"/>
<circle cx="820" cy="440" r="240" fill="${p.indigoSoft}" opacity="0.55"/>

<!-- Game viewport canvas -->
<rect x="28" y="24" width="904" height="388" rx="16" fill="#0d1322" stroke="${p.edge}" filter="url(#card-shadow)"/>
<rect x="29" y="25" width="902" height="36" rx="15" fill="#131b2e"/>
<circle cx="52" cy="43" r="5" fill="#ef4444"/><circle cx="70" cy="43" r="5" fill="#f59e0b"/><circle cx="88" cy="43" r="5" fill="#10b981"/>
<text x="110" y="48" font-size="13" font-weight="600" fill="#94a3b8">${esc(c.sceneTag)}</text>

<!-- Stylized atmospheric game scene elements -->
<rect x="52" y="76" width="856" height="196" rx="10" fill="#151f36" stroke="#253453"/>
<path d="M52 246 L230 154 L390 212 L590 128 L770 198 L908 160 L908 272 L52 272 Z" fill="#1e2d4c" opacity="0.72"/>
<circle cx="760" cy="120" r="28" fill="#22d3ee" opacity="0.16"/>
<rect x="86" y="102" width="180" height="58" rx="8" fill="#0f172a" stroke="#334155" opacity="0.88"/>
<text x="102" y="126" font-size="12" font-weight="700" fill="#67e8f9">EAST MERKOPA · 1954</text>
<text x="102" y="146" font-size="11" fill="#94a3b8">Budget: +2 SR · Stability: 74%</text>

<!-- Capture Overlay around game subtitle -->
<rect x="88" y="284" width="440" height="24" rx="10" fill="#0f172a" fill-opacity="0.88" stroke="#ffffff33"/>
<circle cx="104" cy="296" r="4" fill="#34d399" class="pulse-dot"/>
<text x="116" y="300" font-size="11" font-weight="700" fill="#f8fafc">${esc(c.capturePill)}</text>
<rect x="402" y="287" width="116" height="18" rx="6" fill="#312e81" stroke="#6366f188"/>
<text x="460" y="299" font-size="10.5" font-weight="700" fill="#e0e7ff" text-anchor="middle">${esc(c.modePill)}</text>

<rect x="88" y="312" width="440" height="84" rx="10" fill="#0b101d" fill-opacity="0.78" stroke="#ffffff40"/>
<!-- Cyan corner brackets -->
<path d="M88 328v-16h16 M512 312h16v16 M88 380v16h16 M512 396h16v-16" fill="none" stroke="#22d3ee" stroke-width="3.2" stroke-linecap="round"/>
<text x="108" y="335" font-size="11.5" font-weight="700" fill="#67e8f9">${esc(c.speaker)}</text>
<text x="108" y="357" font-size="14" fill="#e2e8f0">${esc(c.srcLine1)}</text>
<text x="108" y="378" font-size="14" fill="#e2e8f0">${esc(c.srcLine2)}</text>

<!-- Translation Panel Floating Card on right -->
<rect x="548" y="218" width="362" height="178" rx="14" fill="#0f172ae8" stroke="#6366f180" stroke-width="1.4" filter="url(#card-shadow)"/>
<rect x="549" y="219" width="360" height="30" rx="13" fill="#172036"/>
<g transform="translate(559 224) scale(0.08)">${markInner}</g>
<text x="583" y="238" font-size="11.5" font-weight="700" fill="#e2e8f0">OverlayTrans</text>
<rect x="804" y="224" width="52" height="18" rx="5" fill="#1e293b"/>
<text x="830" y="236" font-size="10" font-weight="600" fill="#cbd5e1" text-anchor="middle">Copy</text>
<rect x="862" y="224" width="38" height="18" rx="5" fill="#312e81"/>
<text x="881" y="236" font-size="10" font-weight="700" fill="#c7d2fe" text-anchor="middle">Lock</text>

<text x="564" y="268" font-size="10.5" font-weight="600" fill="#6ee7b7">${esc(c.panelStatus)}</text>
<g class="stream-1">
  <text x="564" y="296" font-size="14.5" font-weight="700" fill="#ffffff">${esc(c.tgtLine1)}</text>
</g>
<g class="stream-2">
  <text x="564" y="321" font-size="14.5" font-weight="700" fill="#ffffff">${esc(c.tgtLine2)}</text>
</g>
<rect x="564" y="346" width="330" height="34" rx="7" fill="#13352a" stroke="#34d39955"/>
<text x="576" y="367" font-size="11" font-weight="600" fill="#6ee7b7">${esc(c.glossaryTag)}</text>

<!-- Bottom fast pipeline strip -->
<rect x="28" y="428" width="904" height="68" rx="14" fill="${p.surface}" stroke="${p.edge}"/>
${[
  [c.pipelineA, p.cyanSoft, p.cyanText, 44],
  [c.pipelineB, p.indigoSoft, p.indigoText, 272],
  [c.pipelineC, p.amberSoft, p.amberText, 500],
  [c.pipelineD, p.emeraldSoft, p.emeraldText, 728],
]
  .map(
    ([label, bg, ink, x], i) => `
  <rect x="${x}" y="442" width="194" height="40" rx="10" fill="${bg}" stroke="${ink}" stroke-opacity="0.35"/>
  <text x="${x + 97}" y="466" font-size="12" font-weight="700" fill="${ink}" text-anchor="middle">${esc(label)}</text>
  ${i < 3 ? `<path d="M${x + 202} 462h20m-5-4 5 4-5 4" fill="none" stroke="${p.dim}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>` : ""}
`
  )
  .join("")}
`;
  return wrapSvg({ width: 960, height: 520, lang, title: c.title, desc: c.desc, css, body });
}

function modesSvg(lang, p) {
  const isZh = lang === "zh";
  const copy = isZh
    ? {
        title: "三档翻译架构与数据去向",
        heading: "一屏三档模式：日常高速、花体看图、本机零外发",
        cards: [
          {
            badge: "速度模式 · Speed（默认）",
            color: p.cyan,
            bg: p.cyanSoft,
            ink: p.cyanText,
            flow: "BGRA 截图 → WinRT OCR（缓存复用）→ 命中术语注入 → 文本模型流式",
            bullets: ["手打按 F8 · 自动每 180 ms 二次确认", "Gemini 3.5 Flash-Lite 实测首字 326 ms", "兼容 DeepSeek / 通义千问 / 智谱 / OpenAI / 体验网关"],
          },
          {
            badge: "质量模式 · Quality（视觉 VLM）",
            color: p.violet,
            bg: p.violetSoft,
            ink: p.violetText,
            flow: "1280 px 等比压缩 (JPEG q88) → 多模态视觉模型 → 失败自动回退 Speed",
            bullets: ["专克花体字、竖排日文、信件报纸与复杂背景", "免装 Windows OCR 语言包，图像语义一次到位", "悬浮工具栏可按游戏/场景一键切换"],
          },
          {
            badge: "本地离线 · Local（隐私零外发）",
            color: p.emerald,
            bg: p.emeraldSoft,
            ink: p.emeraldText,
            flow: "WinRT OCR → 127.0.0.1 内置 llama-server → Prompt KV 缓存复用",
            bullets: ["严格仅走 loopback，绝不回退任何云端服务商", "支持 Qwen3 1.7B（1.28 GB 轻量极速）/ 4B / 8B", "自适应 2–8 线程，离线玩剧情大作 0 API 费用"],
          },
        ],
      }
    : {
        title: "Three Translation Modes and Data Routes",
        heading: "Three modes in one overlay: Low-latency OCR, Stylized VLM, Offline Local",
        cards: [
          {
            badge: "Speed Mode · OCR + Text (Default)",
            color: p.cyan,
            bg: p.cyanSoft,
            ink: p.cyanText,
            flow: "Native BGRA → Cached WinRT OCR → Matched Glossary → Streaming LLM",
            bullets: ["Manual F8 or Auto 180 ms fast confirm cadence", "Gemini 3.5 Flash-Lite: 326 ms TTFT, 482 ms total", "Supports DeepSeek, Qwen, Zhipu, OpenAI, Custom & Trial"],
          },
          {
            badge: "Quality Mode · Multimodal Vision",
            color: p.violet,
            bg: p.violetSoft,
            ink: p.violetText,
            flow: "Smart 1280px resize (JPEG q88) → Vision LLM → Single Speed fallback",
            bullets: ["Built for stylized fonts, vertical Japanese & letters", "No OCR language pack required for image reading", "One-click Speed ↔ Quality toggle on both overlays"],
          },
          {
            badge: "Local Mode · Loopback Offline",
            color: p.emerald,
            bg: p.emeraldSoft,
            ink: p.emeraldText,
            flow: "WinRT OCR → 127.0.0.1 Bundled llama-server → Reused KV Cache",
            bullets: ["Strictly loopback-only, never falls back to cloud APIs", "Qwen3 1.7B (1.28 GB ultra-fast), 4B, or 8B GGUF", "Adaptive 2–8 CPU threads, zero API cost offline"],
          },
        ],
      };

function wrapTwoLines(text, maxChars, isZh) {
  if (text.length <= maxChars) return [text, ""];
  if (isZh) return [text.slice(0, maxChars), text.slice(maxChars)];
  let splitAt = text.lastIndexOf(" ", maxChars);
  if (splitAt <= Math.floor(maxChars * 0.45)) splitAt = maxChars;
  return [text.slice(0, splitAt).trimEnd(), text.slice(splitAt).trimStart()];
}

  const body = `
<rect width="960" height="360" rx="18" fill="${p.bg}"/>
<text x="32" y="42" font-size="18" font-weight="800" fill="${p.text}">${esc(copy.heading)}</text>
${copy.cards
  .map((card, i) => {
    const x = 28 + i * 308;
    const [flowLine1, flowLine2] = wrapTwoLines(card.flow, isZh ? 24 : 36, isZh);
    return `
  <rect x="${x}" y="64" width="288" height="268" rx="14" fill="${p.surface}" stroke="${p.edge}"/>
  <rect x="${x + 16}" y="82" width="256" height="28" rx="14" fill="${card.bg}" stroke="${card.color}" stroke-opacity="0.4"/>
  <text x="${x + 144}" y="100" font-size="12" font-weight="800" fill="${card.ink}" text-anchor="middle">${esc(card.badge)}</text>
  <rect x="${x + 16}" y="122" width="256" height="52" rx="10" fill="${p.inner}" stroke="${p.edge}"/>
  <text x="${x + 26}" y="144" font-size="11" font-weight="600" fill="${p.text}">${esc(flowLine1)}</text>
  <text x="${x + 26}" y="162" font-size="11" font-weight="600" fill="${p.muted}">${esc(flowLine2)}</text>
  ${card.bullets
    .map((b, j) => {
      const [line1, line2] = wrapTwoLines(b, isZh ? 23 : 35, isZh);
      return `
    <circle cx="${x + 24}" cy="${198 + j * 40}" r="3.5" fill="${card.color}"/>
    <text x="${x + 36}" y="${202 + j * 40}" font-size="12" fill="${p.text}">${esc(line1)}</text>
    ${line2 ? `<text x="${x + 36}" y="${218 + j * 40}" font-size="11.5" fill="${p.muted}">${esc(line2)}</text>` : ""}
  `;
    })
    .join("")}
`;
  })
  .join("")}
`;
  return wrapSvg({ width: 960, height: 360, lang, title: copy.title, body });
}

function benchmarkSvg(lang, p) {
  const isZh = lang === "zh";
  const rows = [
    { name: "deepseek-v4.1-flash", route: isZh ? "OpenRouter 文本" : "OpenRouter · Text", ttft: 287, total: 539, cost: "$0.022 / 1k", color: p.cyan },
    { name: "gemini-3.5-flash-lite", route: isZh ? "官方直连 · 文本 / 视觉" : "Direct · Text & Vision", ttft: 326, total: 482, cost: "$0.036 / 1k", color: p.indigo },
    { name: "gpt-5.4-mini", route: isZh ? "官方直连 · 文本 / 视觉" : "Direct · Text & Vision", ttft: 445, total: 646, cost: "$0.144 / 1k", color: p.violet },
    { name: "z-ai/glm-4.7-flash", route: isZh ? "免费层级 · 文本" : "Free Tier · Text", ttft: 428, total: 887, cost: isZh ? "免费 ($0)" : "Free ($0)", color: p.emerald },
    { name: "qwen/qwen3.6-flash", route: isZh ? "Alibaba Int. · 大陆体验" : "Alibaba Int. · Mainland", ttft: 548, total: 974, cost: "$0.017 / 1k", color: p.amber },
  ];
  const title = isZh ? "实测主力模型延迟对比（2026-12-06，EN/JA 游戏台词 3 轮中位数）" : "Live Model Latency Benchmarks (2026-12-06, 3-Run Median)";
  const sub = isZh ? "深色条为首字延迟 TTFT（ms），浅色条为整句完成耗时（ms）；全部支持流式首字先行展示" : "Solid bar = TTFT (ms), Faded bar = Total completion time (ms); all streaming";
  const maxMs = 1200;
  const barX = 336;
  const barW = 414;

  const body = `
<rect width="960" height="340" rx="18" fill="${p.bg}"/>
<text x="30" y="38" font-size="17" font-weight="800" fill="${p.text}">${esc(title)}</text>
<text x="30" y="60" font-size="12" fill="${p.muted}">${esc(sub)}</text>
${rows
  .map((r, idx) => {
    const y = 84 + idx * 48;
    const totalW = Math.round((r.total / maxMs) * barW);
    const ttftW = Math.round((r.ttft / maxMs) * barW);
    return `
  <rect x="28" y="${y}" width="904" height="40" rx="10" fill="${p.surface}" stroke="${p.edge}"/>
  <text x="42" y="${y + 18}" font-size="12.5" font-weight="700" fill="${p.text}" class="mono">${esc(r.name)}</text>
  <text x="42" y="${y + 33}" font-size="11" fill="${p.muted}">${esc(r.route)}</text>
  <rect x="${barX}" y="${y + 12}" width="${barW}" height="16" rx="8" fill="${p.inner}"/>
  <rect x="${barX}" y="${y + 12}" width="${totalW}" height="16" rx="8" fill="${r.color}" fill-opacity="0.35"/>
  <rect x="${barX}" y="${y + 12}" width="${ttftW}" height="16" rx="8" fill="${r.color}"/>
  <text x="${barX + totalW + 10}" y="${y + 24}" font-size="11.5" font-weight="700" fill="${p.text}">${r.ttft} / ${r.total} ms</text>
  <text x="916" y="${y + 24}" font-size="12" font-weight="700" fill="${p.muted}" text-anchor="end">${esc(r.cost)}</text>
`;
  })
  .join("")}
`;
  return wrapSvg({ width: 960, height: 340, lang, title, body });
}

function writeAllVectors() {
  const brandSignal = readFileSync(path.join(root, "src", "assets", "brand", "chameleon-signal.svg"), "utf8");
  const markInner = brandSignal.replace(/^[\s\S]*?<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "");

  const ctaLabels = {
    zh: { download: "下载 Windows 版", trial: "免费申请 7 天体验", bench: "实测模型延迟", lang: "English" },
    en: { download: "Download Windows", trial: "Free 7-day trial", bench: "Benchmarks", lang: "简体中文" },
  };

  const writeCleanSvg = (filePath, svg) => writeFileSync(filePath, svg.replace(/[ \t]+$/gm, ""));

  for (const [theme, palette] of Object.entries(PALETTES)) {
    const monoFile = path.join(root, "src", "assets", "brand", `chameleon-mono-${theme}.svg`);
    if (existsSync(monoFile)) {
      writeCleanSvg(path.join(outDir, `mark-${theme}.svg`), readFileSync(monoFile, "utf8"));
    }
    for (const lang of ["zh", "en"]) {
      for (const kind of ["download", "trial", "bench", "lang"]) {
        const label = ctaLabels[lang][kind];
        const targetLang = kind === "lang" ? (lang === "zh" ? "en" : "zh") : lang;
        writeCleanSvg(
          path.join(outDir, `cta-${kind}-${theme}-${lang}.svg`),
          ctaSvg(targetLang, theme, palette, label, kind),
        );
      }
      writeCleanSvg(path.join(outDir, `hero-${theme}-${lang}.svg`), heroSvg(lang, palette, markInner));
      writeCleanSvg(path.join(outDir, `modes-${theme}-${lang}.svg`), modesSvg(lang, palette));
      writeCleanSvg(path.join(outDir, `benchmark-${theme}-${lang}.svg`), benchmarkSvg(lang, palette));
    }
  }
  console.log("  Generated SVG vectors in docs/assets/");
}

function startStaticServer() {
  const mimeMap = {
    ".html": "text/html; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".json": "application/json",
  };
  const server = createServer((req, res) => {
    const urlPath = (req.url || "/").split("?")[0];
    const rel = urlPath === "/" ? "index.html" : urlPath.replace(/^\/+/, "");
    const target = path.join(distDir, rel);
    if (!target.startsWith(distDir) || !existsSync(target)) {
      res.writeHead(404);
      res.end("Not found");
      return;
    }
    const ext = path.extname(target);
    res.writeHead(200, { "Content-Type": mimeMap[ext] || "application/octet-stream" });
    res.end(readFileSync(target));
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      resolve({ server, url: `http://127.0.0.1:${addr.port}` });
    });
  });
}

function tauriMockScript({ label, lang, theme, tab, withTrialToken }) {
  const presets = [
    {
      id: "trial",
      label: "免费试用（7 天体验）",
      base_url: "",
      text_models: ["trial-auto"],
      vlm_models: ["trial-auto"],
      default_text_model: "trial-auto",
      default_vlm_model: "trial-auto",
      supports_vision: true,
      qwen_international_base_url: null,
      mainland_reachable: true,
      key_url: null,
    },
    {
      id: "deepseek",
      label: "DeepSeek",
      base_url: "https://api.deepseek.com",
      text_models: ["deepseek-flash", "deepseek-v4-pro"],
      vlm_models: [],
      default_text_model: "deepseek-flash",
      default_vlm_model: "",
      supports_vision: false,
      qwen_international_base_url: null,
      mainland_reachable: true,
      key_url: "https://platform.deepseek.com/api_keys",
    },
    {
      id: "qwen",
      label: "Qwen",
      base_url: "https://dashscope.aliyuncs.com/compatible-mode/v1",
      text_models: ["qwen3.6-flash", "qwen3.6-plus", "qwen3.7-plus"],
      vlm_models: ["qwen3.6-flash", "qwen3.6-plus"],
      default_text_model: "qwen3.6-flash",
      default_vlm_model: "qwen3.6-flash",
      supports_vision: true,
      qwen_international_base_url: "https://dashscope-intl.aliyuncs.com/compatible-mode/v1",
      mainland_reachable: true,
      key_url: "https://bailian.console.aliyun.com/?apiKey=1",
    },
    {
      id: "gemini",
      label: "Gemini (Google)",
      base_url: "https://generativelanguage.googleapis.com/v1beta/openai/",
      text_models: ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-3.5-flash"],
      vlm_models: ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-3.5-flash"],
      default_text_model: "gemini-3.5-flash-lite",
      default_vlm_model: "gemini-3.5-flash-lite",
      supports_vision: true,
      qwen_international_base_url: null,
      mainland_reachable: false,
      key_url: "https://aistudio.google.com/apikey",
    },
    {
      id: "openai",
      label: "OpenAI",
      base_url: "https://api.openai.com/v1",
      text_models: ["gpt-5.4-mini", "gpt-5.4-nano", "gpt-6-luna"],
      vlm_models: ["gpt-5.4-mini", "gpt-5.4-nano", "gpt-6-luna"],
      default_text_model: "gpt-5.4-mini",
      default_vlm_model: "gpt-5.4-mini",
      supports_vision: true,
      qwen_international_base_url: null,
      mainland_reachable: false,
      key_url: "https://platform.openai.com/api-keys",
    },
  ];

  const cfg = {
    version: 4,
    api: {
      provider: withTrialToken ? "trial" : "deepseek",
      qwen_region: null,
      base_url: "",
      api_key: "",
      text_model: withTrialToken ? "trial-auto" : "deepseek-flash",
      vlm_model: withTrialToken ? "trial-auto" : "",
      custom_supports_vision: false,
      vision: {
        mode: "follow_text",
        provider: "qwen",
        qwen_region: "domestic",
        base_url: "",
        api_key: "",
        model: "qwen3.6-flash",
        custom_supports_vision: false,
      },
      trial: withTrialToken
        ? {
            token: "ot_demo_token_0001",
            token_id: "t_demo0001",
            total_limit: 500,
            expires_at: "2026-12-13T23:59:59+08:00",
            route: lang === "zh" ? "mainland" : "direct",
            supports_vision: true,
          }
        : null,
    },
    trigger: { mode: "auto", hotkey: "F8", auto_interval_ms: 500, change_threshold: 4 },
    translation: {
      mode: label === "capture" ? "speed" : "speed",
      source_lang: "en",
      target_lang: lang === "zh" ? "zh" : "en",
      context_size: 5,
      glossary_enabled: true,
      glossary_entries: [
        { source: "Agnolia", target: "阿格诺利亚" },
        { source: "Markian Sea", target: "马尔基安海" },
      ],
    },
    capture_region: { x: 80, y: 200, width: 640, height: 160, border_hue: 188, border_opacity: 100, show_border: true },
    display: {
      x: 80,
      y: 380,
      width: 720,
      height: 220,
      bg_hue: 215,
      bg_opacity: 82,
      font_family: "Microsoft YaHei UI",
      font_size: 18,
      font_color: "#ffffff",
      lock_passthrough: false,
    },
    local: { backend: "bundled_llama_cpp", model: "qwen3_1_7b", custom_base_url: null, custom_model: null, threads: 6 },
    ui: { theme, region: lang === "zh" ? "cn" : "intl", language: lang },
    onboarding_completed: true,
    onboarding_revision: 1,
  };

  return `
    (() => {
      try {
        localStorage.setItem("overlaytrans_lang", ${JSON.stringify(lang)});
        if (${JSON.stringify(tab || "")}) {
          localStorage.setItem("overlaytrans_settings_tab", ${JSON.stringify(tab)});
        } else {
          localStorage.removeItem("overlaytrans_settings_tab");
        }
      } catch {}

      const listeners = new Map();
      const callbacks = new Map();
      let nextCb = 1;
      window.__OT_EMIT = (event, payload) => {
        const ids = listeners.get(event) || [];
        for (const id of ids) {
          const fn = callbacks.get(id);
          if (fn) fn({ event, payload });
        }
      };

      window.__TAURI_INTERNALS__ = {
        metadata: {
          currentWindow: { label: ${JSON.stringify(label)} },
          currentWebview: { label: ${JSON.stringify(label)}, windowLabel: ${JSON.stringify(label)} },
        },
        transformCallback(fn) {
          const id = nextCb++;
          callbacks.set(id, fn);
          return id;
        },
        unregisterCallback(id) {
          callbacks.delete(id);
        },
        invoke(cmd, args) {
          if (cmd === "plugin:event|listen") {
            const arr = listeners.get(args.event) || [];
            arr.push(args.handler);
            listeners.set(args.event, arr);
            return Promise.resolve(args.handler);
          }
          if (cmd === "plugin:event|unlisten") return Promise.resolve(null);
          if (cmd === "plugin:event|emit") return Promise.resolve(null);
          if (cmd === "get_config") return Promise.resolve(${JSON.stringify(cfg)});
          if (cmd === "set_config") return Promise.resolve(2);
          if (cmd === "get_presets") return Promise.resolve(${JSON.stringify(presets)});
          if (cmd === "check_ocr_language") return Promise.resolve(true);
          if (cmd === "trial_info") return Promise.resolve({ available: true, apply_url: "https://try.meetgloss.com/ot/#apply" });
          if (cmd === "trial_usage") {
            return Promise.resolve({
              daily_limit: 300,
              used_today: 18,
              remaining: 282,
              total_limit: 500,
              total_used: 18,
              total_remaining: 482,
              expires_at: "2026-12-13T23:59:59+08:00",
              route: ${JSON.stringify(lang === "zh" ? "mainland" : "direct")},
              supports_vision: true,
            });
          }
          if (cmd === "get_local_status") {
            return Promise.resolve({
              runtime_packaged: true,
              model_state: "ready",
              model_bytes: 1282439264,
              model_expected_bytes: 1282439264,
              download_progress: 100,
              server_state: "running",
              active_model: "qwen3_1_7b",
              endpoint: "http://127.0.0.1:41900/v1",
              last_error: null,
            });
          }
          if (cmd === "get_overlay_metrics") return Promise.resolve({ border_px: 6, title_h: 24, handle_px: 16, edge_px: 8 });
          if (cmd === "get_capture_hover") return Promise.resolve(true);
          if (cmd === "test_api_text") {
            return Promise.resolve({
              provider: "Gemini (Google)",
              model: "gemini-3.5-flash-lite",
              test_type: "text",
              latency_ms: 326,
              output: ${JSON.stringify(lang === "zh" ? "你好，今天过得怎么样？" : "Hello, how are you doing today?")},
            });
          }
          return Promise.resolve(null);
        },
      };
    })();
  `;
}

async function captureScreenshots() {
  const { server, url } = await startStaticServer();
  let browser;
  try {
    for (const options of [{}, { channel: "chrome" }, { channel: "msedge" }]) {
      try {
        browser = await chromium.launch({
          timeout: 15000,
          args: ["--no-proxy-server"],
          ...options,
        });
        break;
      } catch {
        // try next installed browser
      }
    }
    if (!browser) throw new Error("No Chromium/Edge/Chrome browser found for Playwright");

    let socialCardPng = null;

    for (const theme of ["dark", "light"]) {
      for (const lang of ["zh", "en"]) {
        // 1) Onboarding Step 2
        {
          const page = await browser.newPage({ viewport: { width: 680, height: 480 }, deviceScaleFactor: 2 });
          await page.addInitScript(tauriMockScript({ label: "onboarding", lang, theme, tab: "", withTrialToken: false }));
          await page.goto(url, { waitUntil: "networkidle" });
          await page.getByRole("button", { name: lang === "zh" ? "下一步" : "Next" }).click();
          await page.waitForTimeout(250);
          const png = await page.screenshot({ type: "png" });
          await sharp(png).webp({ quality: 90 }).toFile(path.join(outDir, `ui-onboarding-${theme}-${lang}.webp`));
          await page.close();
        }

        // 2) Settings API Tab (Trial + Route + Vision badge + BYOK switcher)
        {
          const page = await browser.newPage({ viewport: { width: 820, height: 610 }, deviceScaleFactor: 2 });
          await page.addInitScript(tauriMockScript({ label: "settings", lang, theme, tab: "api", withTrialToken: true }));
          await page.goto(url, { waitUntil: "networkidle" });
          await page.waitForTimeout(300);
          const png = await page.screenshot({ type: "png" });
          await sharp(png).webp({ quality: 90 }).toFile(path.join(outDir, `ui-settings-trial-${theme}-${lang}.webp`));
          await page.close();
        }

        // 3) Live In-Game Overlay composite (CaptureOverlay + TranslationPanel)
        {
          const capPage = await browser.newPage({ viewport: { width: 580, height: 150 }, deviceScaleFactor: 2 });
          await capPage.addInitScript(tauriMockScript({ label: "capture", lang, theme, tab: "", withTrialToken: true }));
          await capPage.goto(url, { waitUntil: "networkidle" });
          await capPage.evaluate(() => {
            window.__OT_EMIT?.("translation-status", { status: "done", generation: 1 });
          });
          await capPage.waitForTimeout(200);
          const capPng = await capPage.screenshot({ type: "png", omitBackground: true });
          await capPage.close();

          const panPage = await browser.newPage({ viewport: { width: 640, height: 184 }, deviceScaleFactor: 2 });
          await panPage.addInitScript(tauriMockScript({ label: "translation", lang, theme, tab: "", withTrialToken: true }));
          await panPage.goto(url, { waitUntil: "networkidle" });
          await panPage.evaluate((isZh) => {
            window.__OT_EMIT?.("translation-status", { status: "done", generation: 1 });
            window.__OT_EMIT?.("translation-result", {
              source: "The cabinet demands an immediate vote before Agnolia closes the Markian Sea corridor.",
              target: isZh
                ? "内阁要求立即发起表决，抢在阿格诺利亚封锁马尔基安海贸易航道之前。"
                : "Cabinet demands an immediate vote before Agnolia closes the Markian Sea corridor.",
              ocr_engine: "winrt-en-US",
              translation_engine: "speed",
              provider_label: "Gemini",
              latency_ms: 326,
              generation: 1,
              trial: false,
              incomplete: false,
            });
          }, lang === "zh");
          await panPage.waitForTimeout(250);
          const panPng = await panPage.screenshot({ type: "png", omitBackground: true });
          await panPage.close();

          const comp = await browser.newPage({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 2 });
          const isZh = lang === "zh";
          await comp.setContent(`<!doctype html><meta charset="utf-8"><style>
            * { box-sizing: border-box; }
            body {
              margin: 0; width: 960px; height: 540px; position: relative; overflow: hidden;
              font-family: ${fonts};
              background: linear-gradient(150deg, #0b1120 0%, #16223b 48%, #0f172a 100%);
              color: #e2e8f0;
            }
            .hud {
              position: absolute; top: 20px; left: 28px; right: 28px; height: 152px;
              border-radius: 14px; border: 1px solid rgba(255,255,255,0.12);
              background: radial-gradient(circle at 75% 30%, rgba(34,211,238,0.14), transparent 55%), rgba(15,23,42,0.75);
              padding: 18px 24px;
            }
            .hud-title { font-size: 13px; letter-spacing: 0.08em; color: #67e8f9; font-weight: 700; text-transform: uppercase; }
            .hud-quote { margin-top: 10px; font-size: 17px; line-height: 1.5; color: #cbd5e1; max-width: 720px; }
            .sub-box {
              position: absolute; left: 62px; top: 212px; width: 520px; padding: 36px 18px 18px;
              font-size: 16px; line-height: 1.45; color: #f8fafc;
            }
            .cap { position: absolute; left: 48px; top: 184px; width: 580px; height: 150px; }
            .pan { position: absolute; right: 48px; top: 342px; width: 640px; height: 184px; }
          </style>
          <body>
            <div class="hud">
              <div class="hud-title">${isZh ? "游戏无边框窗口预览 · LIVE OVERLAY" : "BORDERLESS GAME VIEWPORT · LIVE OVERLAY"}</div>
              <div class="hud-quote">${isZh ? "上框体为半透明可拖拽取景框，支持一键切换 Speed / Quality；下悬浮窗支持防眩光阴影、一键复制译文与鼠标穿透锁定。" : "Top viewfinder defines the OCR/Vision region with instant Speed / Quality switch; bottom panel floats translations with anti-glare shadows, copy & click-through lock."}</div>
            </div>
            <div class="sub-box">The cabinet demands an immediate vote before Agnolia closes the Markian Sea corridor.</div>
            <img class="cap" src="data:image/png;base64,${capPng.toString("base64")}" />
            <img class="pan" src="data:image/png;base64,${panPng.toString("base64")}" />
          </body>`);
          const overlayPng = await comp.screenshot({ type: "png" });
          await comp.close();
          await sharp(overlayPng).webp({ quality: 90 }).toFile(path.join(outDir, `ui-overlay-${theme}-${lang}.webp`));
          if (theme === "dark" && lang === "en") socialCardPng = overlayPng;
        }
      }
    }

    // 4) Optional Social Preview 1280x640 PNG (only when --social-preview / env path given)
    if (socialCardPng && socialPreviewOut) {
      mkdirSync(path.dirname(socialPreviewOut), { recursive: true });
      const iconBuf = readFileSync(path.join(root, "src-tauri", "icons", "icon.png"));
      const sp = await browser.newPage({ viewport: { width: 1280, height: 640 }, deviceScaleFactor: 1 });
      await sp.setContent(`<!doctype html><meta charset="utf-8"><style>
        body {
          margin: 0; width: 1280px; height: 640px;
          background: radial-gradient(ellipse at 85% 15%, rgba(34,211,238,0.18), transparent 52%),
                      radial-gradient(ellipse at 12% 110%, rgba(168,85,247,0.22), transparent 55%),
                      #0b1120;
          color: #f8fafc; font-family: ${fonts};
          display: flex; align-items: center; justify-content: space-between; padding: 0 72px; box-sizing: border-box;
        }
        .left { width: 540px; }
        .brand { display: flex; align-items: center; gap: 20px; }
        .brand img { width: 88px; height: 88px; border-radius: 20px; box-shadow: 0 12px 32px rgba(0,0,0,0.5); }
        h1 { font-size: 64px; font-weight: 800; letter-spacing: -0.04em; margin: 0; }
        .zh { font-size: 28px; font-weight: 600; color: #e2e8f0; margin: 22px 0 10px; line-height: 1.38; }
        .en { font-size: 19px; color: #94a3b8; margin: 0; line-height: 1.4; }
        .right img { width: 540px; border-radius: 16px; border: 1px solid rgba(255,255,255,0.2); box-shadow: 0 24px 64px rgba(0,0,0,0.65); }
      </style>
      <body>
        <div class="left">
          <div class="brand">
            <img src="data:image/png;base64,${iconBuf.toString("base64")}" />
            <h1>OverlayTrans</h1>
          </div>
          <p class="zh">给没有中文的游戏、视觉小说和外语视频<br>实时加上中文翻译（Windows）</p>
          <p class="en">Live OCR, Vision & Local AI overlay translation for games & videos.</p>
        </div>
        <div class="right"><img src="data:image/png;base64,${socialCardPng.toString("base64")}" /></div>
      </body>`);
      const spPng = await sp.screenshot({ type: "png" });
      await sp.close();
      await sharp(spPng).png({ compressionLevel: 9 }).toFile(socialPreviewOut);
      console.log(`  Generated ${socialPreviewOut} (1280x640)`);
    }

    console.log("  Generated Playwright WebP screenshots in docs/assets/");
  } finally {
    if (browser) await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
}

async function main() {
  if (!existsSync(distDir)) {
    throw new Error("dist/ not found — run `npm run build` first.");
  }
  writeAllVectors();
  await captureScreenshots();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
