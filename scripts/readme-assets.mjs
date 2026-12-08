/**
 * Generates bilingual README showcase composites (real `dist/` overlay UI over
 * real game frames) and dark/light public-build Settings screenshots using the
 * production `dist/` bundle, Chrome/Edge headless CDP, and `sharp`.
 *
 * Usage:
 *   npm run build
 *   node scripts/readme-assets.mjs [--backdrops <dir>]
 *
 * When `--backdrops <dir>` (or `OVERLAYTRANS_BACKDROPS_DIR`) is provided and
 * contains `wa2.jpg`, `muramasa.jpg`, and `suzerain.jpg`, the live in-game
 * showcase WebPs are regenerated alongside the Settings screenshots.
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const distDir = path.join(root, "dist");
const outDir = path.join(root, "docs", "assets");
mkdirSync(outDir, { recursive: true });

const bdFlagIdx = process.argv.indexOf("--backdrops");
const backdropsDir =
  (bdFlagIdx !== -1 && process.argv[bdFlagIdx + 1]
    ? path.resolve(process.argv[bdFlagIdx + 1])
    : null) ||
  (process.env.OVERLAYTRANS_BACKDROPS_DIR
    ? path.resolve(process.env.OVERLAYTRANS_BACKDROPS_DIR)
    : null);

const fonts =
  '"Microsoft YaHei UI", "Segoe UI", "PingFang SC", "Noto Sans CJK SC", system-ui, -apple-system, sans-serif';

const PUBLIC_PRESETS = [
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
    label: "Qwen (通义千问)",
    base_url: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    text_models: ["qwen3.6-flash", "qwen3.6-plus", "qwen3.7-plus"],
    vlm_models: ["qwen3.6-flash", "qwen3.6-plus", "qwen3.7-plus"],
    default_text_model: "qwen3.6-flash",
    default_vlm_model: "qwen3.6-flash",
    supports_vision: true,
    qwen_international_base_url: "https://dashscope-intl.aliyuncs.com/compatible-mode/v1",
    mainland_reachable: true,
    key_url: "https://bailian.console.aliyun.com/cn-beijing/model/settings/api-key",
  },
  {
    id: "zhipu",
    label: "智谱 GLM（有免费模型）",
    base_url: "https://open.bigmodel.cn/api/paas/v4",
    text_models: ["glm-4-flash-250414", "glm-4.7-flash"],
    vlm_models: ["glm-4.6v-flash"],
    default_text_model: "glm-4-flash-250414",
    default_vlm_model: "glm-4.6v-flash",
    supports_vision: true,
    qwen_international_base_url: null,
    mainland_reachable: true,
    key_url: "https://bigmodel.cn/usercenter/proj-mgmt/apikeys",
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
    id: "groq",
    label: "Groq (快速推理)",
    base_url: "https://api.groq.com/openai/v1",
    text_models: ["openai/gpt-oss-20b", "openai/gpt-oss-120b"],
    vlm_models: [],
    default_text_model: "openai/gpt-oss-20b",
    default_vlm_model: "",
    supports_vision: false,
    qwen_international_base_url: null,
    mainland_reachable: false,
    key_url: "https://console.groq.com/keys",
  },
  {
    id: "openai",
    label: "OpenAI",
    base_url: "https://api.openai.com",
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

function findBrowserExecutable() {
  const candidates = [
    process.env.CHROME_PATH?.trim(),
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  ].filter(Boolean);
  const hit = candidates.find((p) => existsSync(p));
  if (!hit) {
    throw new Error("No Chrome/Edge executable found. Set CHROME_PATH to render README assets.");
  }
  return hit;
}

class CdpClient {
  constructor(proc, ws, userDataDir) {
    this.proc = proc;
    this.ws = ws;
    this.userDataDir = userDataDir;
    this.seq = 0;
    this.pending = new Map();
    this.eventWaiters = [];
    ws.addEventListener("message", (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(`${msg.error.code}: ${msg.error.message}`));
        else resolve(msg.result);
      } else if (msg.method) {
        for (let i = this.eventWaiters.length - 1; i >= 0; i--) {
          const w = this.eventWaiters[i];
          if (w.method === msg.method && (!w.sessionId || w.sessionId === msg.sessionId)) {
            this.eventWaiters.splice(i, 1);
            w.resolve(msg.params);
          }
        }
      }
    });
  }

  send(method, params = {}, sessionId) {
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(
        JSON.stringify(sessionId ? { id, method, params, sessionId } : { id, method, params }),
      );
    });
  }

  waitForEvent(method, sessionId, timeoutMs = 15000) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const idx = this.eventWaiters.findIndex((w) => w.resolve === wrappedResolve);
        if (idx !== -1) this.eventWaiters.splice(idx, 1);
        reject(new Error(`Timed out waiting for ${method}`));
      }, timeoutMs);
      const wrappedResolve = (params) => {
        clearTimeout(timer);
        resolve(params);
      };
      this.eventWaiters.push({ method, sessionId, resolve: wrappedResolve });
    });
  }

  async capturePage({
    url,
    html,
    width,
    height,
    dpr = 2,
    initScript,
    afterLoadJs,
    omitBackground = false,
    settleMs = 280,
  }) {
    const { targetId } = await this.send("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await this.send("Target.attachToTarget", { targetId, flatten: true });
    try {
      await this.send("Page.enable", {}, sessionId);
      await this.send("Runtime.enable", {}, sessionId);
      await this.send(
        "Emulation.setDeviceMetricsOverride",
        { width, height, deviceScaleFactor: dpr, mobile: false },
        sessionId,
      );
      if (omitBackground) {
        await this.send(
          "Emulation.setDefaultBackgroundColorOverride",
          { color: { r: 0, g: 0, b: 0, a: 0 } },
          sessionId,
        );
      }
      if (initScript) {
        await this.send(
          "Page.addScriptToEvaluateOnNewDocument",
          { source: initScript },
          sessionId,
        );
      }
      const loaded = this.waitForEvent("Page.loadEventFired", sessionId);
      if (html) {
        const { frameTree } = await this.send("Page.getFrameTree", {}, sessionId);
        await this.send("Page.setDocumentContent", { frameId: frameTree.frame.id, html }, sessionId);
      } else {
        await this.send("Page.navigate", { url }, sessionId);
      }
      await loaded;
      await this.send(
        "Runtime.evaluate",
        {
          expression: `document.fonts.ready.then(() => new Promise((r) => setTimeout(r, ${settleMs})))`,
          awaitPromise: true,
        },
        sessionId,
      );
      if (afterLoadJs) {
        await this.send(
          "Runtime.evaluate",
          {
            expression: `(async () => { ${afterLoadJs} })()`,
            awaitPromise: true,
          },
          sessionId,
        );
        await new Promise((r) => setTimeout(r, 240));
      }
      const { data } = await this.send("Page.captureScreenshot", { format: "png" }, sessionId);
      return Buffer.from(data, "base64");
    } finally {
      await this.send("Target.closeTarget", { targetId }).catch(() => {});
    }
  }

  async close() {
    try {
      this.ws.close();
    } catch {
      // ignore
    }
    const exited = new Promise((resolve) => this.proc.once("exit", resolve));
    try {
      this.proc.kill();
    } catch {
      // ignore
    }
    await Promise.race([exited, new Promise((r) => setTimeout(r, 1200))]);
    await new Promise((r) => setTimeout(r, 200));
    try {
      rmSync(this.userDataDir, { recursive: true, force: true });
    } catch {
      // Ignore transient Windows file locks on temporary Chrome profile
    }
  }
}

async function launchCdpBrowser() {
  const exe = findBrowserExecutable();
  const userDataDir = mkdtempSync(path.join(os.tmpdir(), "ot-readme-cdp-"));
  const proc = spawn(
    exe,
    [
      "--headless=new",
      "--disable-gpu",
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-background-networking",
      "--disable-extensions",
      "--remote-debugging-port=0",
      `--user-data-dir=${userDataDir}`,
      "about:blank",
    ],
    { stdio: ["ignore", "ignore", "pipe"] },
  );

  const wsUrl = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Timed out launching headless browser")), 15000);
    let buf = "";
    proc.stderr.on("data", (chunk) => {
      buf += chunk.toString();
      const match = /DevTools listening on (ws:\/\/\S+)/.exec(buf);
      if (match) {
        clearTimeout(timer);
        resolve(match[1]);
      }
    });
    proc.once("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`Browser exited early with code ${code}: ${buf}`));
    });
  });

  const ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve, { once: true });
    ws.addEventListener("error", (e) => reject(new Error(`CDP WebSocket error: ${e.message}`)), {
      once: true,
    });
  });

  return new CdpClient(proc, ws, userDataDir);
}

function suzerainGlossarySample() {
  const entries = [
    { source: "Gus Manger", target: "古斯·曼格", note: "农业与农村发展部长" },
    { source: "Rizia", target: "里齐亚" },
    { source: "Lespia", target: "莱斯皮亚" },
    { source: "Sordland", target: "索德兰" },
    { source: "Holsord", target: "霍尔索德" },
    { source: "Agnolia", target: "阿格诺利亚" },
  ];
  for (let i = 1; i <= 29; i += 1) {
    entries.push({ source: `Term${i}`, target: `术语${i}` });
  }
  return entries;
}

function tauriMockScript({
  label,
  lang,
  theme = "dark",
  tab = "",
  translationMode = "speed",
  triggerMode = "auto",
  sourceLang = "ja",
  targetLang = "zh",
  lockPassthrough = false,
  bgHue = 215,
  bgOpacity = 84,
  borderHue = 188,
  fontSize = 18,
  provider = "qwen",
  textModel = "qwen3.6-flash",
  vlmModel = "qwen3.6-flash",
  localModel = "qwen3_4b",
  glossaryEnabled = false,
  glossaryEntries = [],
  apiTestLatencyMs = 287,
  apiTestProvider = "Qwen",
  apiTestModel = "qwen3.6-flash",
  apiTestOutput = "你好，准备开始翻译。",
}) {
  const cfg = {
    version: 4,
    api: {
      provider,
      qwen_region: "domestic",
      base_url: "",
      api_key: "ot-placeholder-key",
      text_model: textModel,
      vlm_model: vlmModel,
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
      trial: null,
    },
    trigger: {
      mode: triggerMode,
      hotkey: "F8",
      auto_interval_ms: 500,
      change_threshold: 4,
    },
    translation: {
      mode: translationMode,
      source_lang: sourceLang,
      target_lang: targetLang,
      context_size: 5,
      glossary_enabled: glossaryEnabled,
      glossary_entries: glossaryEntries,
    },
    capture_region: {
      x: 120,
      y: 220,
      width: 620,
      height: 140,
      border_hue: borderHue,
      border_opacity: 100,
      show_border: true,
    },
    display: {
      x: 120,
      y: 380,
      width: 520,
      height: 180,
      bg_hue: bgHue,
      bg_opacity: bgOpacity,
      font_family: "Microsoft YaHei UI",
      font_size: fontSize,
      font_color: "#ffffff",
      lock_passthrough: lockPassthrough,
    },
    local: {
      backend: "bundled_llama_cpp",
      model: localModel,
      custom_base_url: null,
      custom_model: null,
      threads: 4,
    },
    ui: {
      theme,
      region: lang === "zh" ? "cn" : "intl",
      language: lang,
    },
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
          if (cmd === "get_presets") return Promise.resolve(${JSON.stringify(PUBLIC_PRESETS)});
          if (cmd === "check_ocr_language") return Promise.resolve(true);
          if (cmd === "trial_info") return Promise.resolve({ available: false, apply_url: null });
          if (cmd === "get_local_status") {
            return Promise.resolve({
              runtime_packaged: true,
              model_state: "ready",
              model_bytes: 2500000000,
              model_expected_bytes: 2500000000,
              download_progress: 100,
              server_state: "healthy",
              active_model: ${JSON.stringify(localModel)},
              endpoint: "http://127.0.0.1:41900/v1",
              last_error: null,
            });
          }
          if (cmd === "get_overlay_metrics") {
            return Promise.resolve({ border_px: 6, title_h: 24, handle_px: 16, edge_px: 8 });
          }
          if (cmd === "get_capture_hover") return Promise.resolve(true);
          if (cmd === "test_api_text") {
            return Promise.resolve({
              provider: ${JSON.stringify(apiTestProvider)},
              model: ${JSON.stringify(apiTestModel)},
              test_type: "text",
              latency_ms: ${apiTestLatencyMs},
              output: ${JSON.stringify(apiTestOutput)},
            });
          }
          return Promise.resolve(null);
        },
      };
    })();
  `;
}

async function generateSettingsScreenshots(cdp, url) {
  for (const theme of ["dark", "light"]) {
    for (const lang of ["zh", "en"]) {
      // 1) Settings -> API (public build: no trial UI, live test pass badge visible)
      const apiPng = await cdp.capturePage({
        url,
        width: 820,
        height: 820,
        dpr: 2,
        initScript: tauriMockScript({
          label: "settings",
          lang,
          theme,
          tab: "api",
          provider: "qwen",
          textModel: "qwen3.6-flash",
          vlmModel: "qwen3.6-flash",
          apiTestProvider: "Qwen",
          apiTestModel: "qwen3.6-flash",
          apiTestLatencyMs: 268,
          apiTestOutput: lang === "zh" ? "你好，准备开始翻译。" : "Hello, ready to translate.",
        }),
        afterLoadJs: `
          const buttons = [...document.querySelectorAll("button")];
          const testBtn = buttons.find((b) => /测试文本翻译|Test text/.test(b.textContent || ""));
          if (testBtn) testBtn.click();
          const expandBtn = buttons.find((b) => b.getAttribute("aria-controls") === "api-vision-details");
          if (expandBtn && expandBtn.getAttribute("aria-expanded") !== "true") expandBtn.click();
          await new Promise((r) => setTimeout(r, 300));
        `,
        settleMs: 320,
      });
      await sharp(apiPng)
        .resize(1280, 1280)
        .webp({ quality: 90 })
        .toFile(path.join(outDir, `ui-settings-api-${theme}-${lang}.webp`));

      // 2) Settings -> Translation (Local Qwen3-4B + Suzerain Glossary loaded)
      const transPng = await cdp.capturePage({
        url,
        width: 820,
        height: 980,
        dpr: 2,
        initScript: tauriMockScript({
          label: "settings",
          lang,
          theme,
          tab: "translation",
          translationMode: "local",
          sourceLang: "en",
          targetLang: "zh",
          localModel: "qwen3_4b",
          glossaryEnabled: true,
          glossaryEntries: suzerainGlossarySample(),
        }),
        settleMs: 320,
      });
      await sharp(transPng)
        .resize(1280, 1530)
        .webp({ quality: 90 })
        .toFile(path.join(outDir, `ui-settings-translation-${theme}-${lang}.webp`));
    }
  }
  console.log("  Generated Settings WebP screenshots in docs/assets/");
}

const SHOWCASE_SCENES = [
  {
    id: "vn",
    backdropFile: "wa2.jpg",
    mode: "speed",
    trigger: "auto",
    sourceLang: "ja",
    borderHue: 188,
    lockPassthrough: false,
    bgHue: 215,
    bgOpacity: 82,
    captureBox: { left: 162, top: 386, width: 700, height: 128 },
    panelBox: { left: 574, top: 28, width: 424, height: 126 },
    fontSize: { zh: 17, en: 16 },
    sourceText: "さっきまで思い出の中にいた\n懐かしい彼女たちと同じ制服姿の、懐かしくない彼女。",
    variants: {
      zh: {
        providerLabel: "DeepSeek",
        latencyMs: 287,
        ocrEngine: "winrt-ja-JP",
        targetText: "穿着和方才还在回忆里的她们相同的制服，却并不令人怀念的她。",
      },
      en: {
        providerLabel: "Gemini",
        latencyMs: 326,
        ocrEngine: "winrt-ja-JP",
        targetText:
          "She wore the same uniform as the girls I had just been reminiscing about—yet she brought no nostalgia at all.",
      },
    },
  },
  {
    id: "quality",
    backdropFile: "muramasa.jpg",
    mode: "quality",
    trigger: "manual",
    sourceLang: "ja",
    borderHue: 188,
    lockPassthrough: false,
    bgHue: 215,
    bgOpacity: 84,
    captureBox: { left: 326, top: 96, width: 356, height: 468 },
    panelBox: { left: 20, top: 26, width: 296, height: 162 },
    fontSize: { zh: 16, en: 15 },
    sourceText:
      "「しかし市民は警察に対して生活を明らかにする義務はありません。もし警察がそれを強要するなら基本的人権に対する侵害となります」",
    variants: {
      zh: {
        providerLabel: "Gemini",
        latencyMs: 725,
        ocrEngine: "vlm",
        targetText:
          "「不过，市民并没有义务向警方公开自己的私生活。如果警方强行要求，就构成对基本人权的侵害。」",
      },
      en: {
        providerLabel: "Gemini",
        latencyMs: 725,
        ocrEngine: "vlm",
        targetText:
          '"However, citizens have no obligation to disclose their private lives to the police. If the police compel them to do so, it constitutes an infringement of fundamental human rights."',
      },
    },
  },
  {
    id: "glossary",
    backdropFile: "suzerain.jpg",
    mode: "speed",
    trigger: "auto",
    sourceLang: "en",
    borderHue: 188,
    lockPassthrough: true,
    bgHue: 215,
    bgOpacity: 86,
    captureBox: { left: 312, top: 68, width: 372, height: 124 },
    panelBox: { left: 608, top: 368, width: 392, height: 168 },
    fontSize: { zh: 16, en: 16 },
    sourceText:
      'GUS MANGER: "We should attract more foreign direct investment. Mr. President, we saved the country from a full-on depression in 1952 and 1953 by signing lucrative trade deals with nations such as Rizia, Lespia, and Qinal."',
    variants: {
      zh: {
        providerLabel: "DeepSeek",
        latencyMs: 287,
        ocrEngine: "winrt-en-US",
        targetText:
          "古斯·曼格：「我们应当吸引更多外国直接投资。总统先生，1952 和 1953 年我们正是靠着与里齐亚、莱斯皮亚、基纳尔等国签下丰厚的贸易协定，才让国家免于全面萧条。」",
      },
      en: {
        providerLabel: "DeepSeek",
        latencyMs: 287,
        ocrEngine: "winrt-en-US",
        targetText:
          "古斯·曼格：「我们应当吸引更多外国直接投资。总统先生，1952 和 1953 年我们正是靠着与里齐亚、莱斯皮亚、基纳尔等国签下丰厚的贸易协定，才让国家免于全面萧条。」",
      },
    },
  },
];

async function generateGameShowcases(cdp, url) {
  if (!backdropsDir) {
    console.log("  Skipped game showcase composites (no --backdrops directory provided).");
    return;
  }

  for (const scene of SHOWCASE_SCENES) {
    const backdropPath = path.join(backdropsDir, scene.backdropFile);
    if (!existsSync(backdropPath)) {
      console.log(`  Skipped showcase-${scene.id} (missing ${scene.backdropFile}).`);
      continue;
    }

    const bgJpgBase64 = (
      await sharp(backdropPath)
        .resize(1024, 576, { fit: "cover" })
        .jpeg({ quality: 92 })
        .toBuffer()
    ).toString("base64");

    // Pre-render a blurred copy of the backdrop so TranslationPanel gets real glass blur
    // matching the underlying artwork without cross-window compositor artifacts.
    const blurredRegionPng = await sharp(backdropPath)
      .resize(1024, 576, { fit: "cover" })
      .extract({
        left: scene.panelBox.left,
        top: scene.panelBox.top,
        width: scene.panelBox.width,
        height: scene.panelBox.height,
      })
      .blur(12)
      .png()
      .toBuffer();

    for (const lang of ["zh", "en"]) {
      const variant = scene.variants[lang];
      const fontSize = scene.fontSize[lang];

      const capPng = await cdp.capturePage({
        url,
        width: scene.captureBox.width,
        height: scene.captureBox.height,
        dpr: 2,
        omitBackground: true,
        initScript: tauriMockScript({
          label: "capture",
          lang,
          translationMode: scene.mode,
          triggerMode: scene.trigger,
          sourceLang: scene.sourceLang,
          borderHue: scene.borderHue,
        }),
        afterLoadJs: `
          window.__OT_EMIT?.("translation-status", { status: "done", generation: 1 });
        `,
      });

      const panPng = await cdp.capturePage({
        url,
        width: scene.panelBox.width,
        height: scene.panelBox.height,
        dpr: 2,
        omitBackground: true,
        initScript: tauriMockScript({
          label: "translation",
          lang,
          translationMode: scene.mode,
          triggerMode: scene.trigger,
          sourceLang: scene.sourceLang,
          lockPassthrough: scene.lockPassthrough,
          bgHue: scene.bgHue,
          bgOpacity: scene.bgOpacity,
          fontSize,
        }),
        afterLoadJs: `
          window.__OT_EMIT?.("translation-status", { status: "done", generation: 1 });
          window.__OT_EMIT?.("translation-result", ${JSON.stringify({
            source: scene.sourceText,
            target: variant.targetText,
            ocr_engine: variant.ocrEngine,
            translation_engine: scene.mode,
            provider_label: variant.providerLabel,
            latency_ms: variant.latencyMs,
            generation: 1,
            trial: false,
            incomplete: false,
          })});
        `,
      });

      const roundedMask = Buffer.from(
        `<svg xmlns="http://www.w3.org/2000/svg" width="${scene.panelBox.width * 2}" height="${scene.panelBox.height * 2}"><rect width="100%" height="100%" rx="24" fill="#fff"/></svg>`,
      );
      const glassUnderlay = await sharp(blurredRegionPng)
        .resize(scene.panelBox.width * 2, scene.panelBox.height * 2)
        .composite([{ input: roundedMask, blend: "dest-in" }])
        .png()
        .toBuffer();

      const compPng = await cdp.capturePage({
        width: 1024,
        height: 576,
        dpr: 2,
        html: `<!doctype html><meta charset="utf-8"><style>
          * { box-sizing: border-box; }
          html, body { margin: 0; width: 1024px; height: 576px; overflow: hidden; background: #090d16; font-family: ${fonts}; }
          .stage { position: relative; width: 1024px; height: 576px; border-radius: 10px; overflow: hidden; }
          .bg { position: absolute; inset: 0; width: 1024px; height: 576px; object-fit: cover; display: block; }
          .glass { position: absolute; left: ${scene.panelBox.left}px; top: ${scene.panelBox.top}px; width: ${scene.panelBox.width}px; height: ${scene.panelBox.height}px; border-radius: 12px; }
          .cap { position: absolute; left: ${scene.captureBox.left}px; top: ${scene.captureBox.top}px; width: ${scene.captureBox.width}px; height: ${scene.captureBox.height}px; }
          .pan { position: absolute; left: ${scene.panelBox.left}px; top: ${scene.panelBox.top}px; width: ${scene.panelBox.width}px; height: ${scene.panelBox.height}px; }
          .frame-ring { position: absolute; inset: 0; border-radius: 10px; box-shadow: inset 0 0 0 1px rgba(255,255,255,0.14); pointer-events: none; }
        </style>
        <body>
          <div class="stage">
            <img class="bg" src="data:image/jpeg;base64,${bgJpgBase64}" />
            <img class="glass" src="data:image/png;base64,${glassUnderlay.toString("base64")}" />
            <img class="cap" src="data:image/png;base64,${capPng.toString("base64")}" />
            <img class="pan" src="data:image/png;base64,${panPng.toString("base64")}" />
            <div class="frame-ring"></div>
          </div>
        </body>`,
        settleMs: 120,
      });

      await sharp(compPng)
        .resize(1440, 810)
        .webp({ quality: 88 })
        .toFile(path.join(outDir, `showcase-${scene.id}-${lang}.webp`));
    }
    console.log(`  Generated showcase-${scene.id}-{zh,en}.webp`);
  }
}

async function main() {
  if (!existsSync(distDir)) {
    throw new Error("dist/ not found — run `npm run build` first.");
  }
  const { server, url } = await startStaticServer();
  let cdp;
  try {
    cdp = await launchCdpBrowser();
    await generateSettingsScreenshots(cdp, url);
    await generateGameShowcases(cdp, url);
  } finally {
    if (cdp) await cdp.close();
    await new Promise((resolve) => server.close(resolve));
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
