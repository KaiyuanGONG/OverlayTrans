/**
 * SettingsPanel — themed settings window.
 * Groups: Trigger / Display / Capture / Translation / API / About
 *
 * Follows the app theme (system/light/dark). CaptureOverlay and TranslationPanel
 * are semi-transparent overlays on the game and intentionally keep dark glass style.
 */
import { useConfigStore } from "@/stores/configStore";
import { useLangStore } from "@/stores/langStore";
import { useThemeStore } from "@/stores/themeStore";
import brandSignal from "@/assets/brand/chameleon-signal.svg";
import { fill, LangCode, type I18nKeys } from "@/i18n";
import {
  apiTestAvailable,
  type ApiTestResult,
  qualityCapability,
  resolvedVisionProfile,
  resolvePresetBaseUrl,
  selectProviderConfig,
  selectVisionProviderConfig,
  showQualityUnavailableHint,
  SUPPORTED_SOURCE_LANGS,
  SUPPORTED_TARGET_LANGS,
} from "@/lib/configContract";
import { groupPresets, needsOverseasNetwork, resolveRegion, type ResolvedRegion } from "@/lib/region";
import {
  isSettingsTab,
  SETTINGS_TAB_EVENT,
  takeRequestedSettingsTab,
  type SettingsTab,
} from "@/lib/settingsNavigation";
import {
  SENSITIVITY_LEVELS,
  SENSITIVITY_THRESHOLD,
  sensitivityLevel,
} from "@/lib/triggerSensitivity";
import { userFacingErrorKey } from "@/lib/userFacingError";
import { MAX_GLOSSARY_FILE_BYTES, parseGlossaryText, PRESET_GLOSSARIES } from "@/lib/glossary";
import { fetchTrialAvailable, hasTrialToken, openTrialPortal, TRIAL_PROVIDER_ID } from "@/lib/trial";
import { ProviderOptions } from "@/components/ProviderOptions";
import { TrialSection } from "@/components/TrialSection";
import {
  AppConfig,
  LocalBackend,
  LocalModel,
  PresetInfo,
  SourceLang,
  TargetLang,
  ThemeMode,
  TranslationMode,
  UiRegion,
} from "@/types/config";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { open } from "@tauri-apps/plugin-shell";
import { useEffect, useRef, useState } from "react";
import {
  Keyboard,
  Palette,
  Scissors,
  Languages,
  Key,
  Info,
  RotateCcw,
  ExternalLink,
  Bug,
  ChevronDown,
  TriangleAlert,
} from "lucide-react";

type Tab = SettingsTab;

const ABOUT_LINKS = {
  repo: "https://github.com/KaiyuanGONG/OverlayTrans",
  issues: "https://github.com/KaiyuanGONG/OverlayTrans/issues",
};

export default function SettingsPanel() {
  const { config, isLoading, loadConfig, updateConfig, resetConfig } = useConfigStore();
  const { t, lang, setLang } = useLangStore();
  const { initFromConfig, setTheme } = useThemeStore();
  const [activeTab, setActiveTab] = useState<Tab>("trigger");
  const [saved, setSaved] = useState(false);
  const [presets, setPresets] = useState<PresetInfo[]>([]);
  const [trialAvailable, setTrialAvailable] = useState(false);

  // Initialize theme from config
  useEffect(() => {
    initFromConfig(config.ui?.theme ?? "system");
  }, []);

  // Sync theme when config changes
  useEffect(() => {
    setTheme(config.ui?.theme ?? "system");
  }, [config.ui?.theme, setTheme]);

  const TABS: { id: Tab; label: string; icon: React.ReactNode }[] = [
    { id: "trigger", label: t("tab_trigger"), icon: <Keyboard size={16} /> },
    { id: "display", label: t("tab_display"), icon: <Palette size={16} /> },
    { id: "capture", label: t("tab_capture"), icon: <Scissors size={16} /> },
    { id: "translation", label: t("tab_translation"), icon: <Languages size={16} /> },
    { id: "api", label: t("tab_api"), icon: <Key size={16} /> },
    { id: "about", label: t("tab_about"), icon: <Info size={16} /> },
  ];

  useEffect(() => {
    const win = getCurrentWindow();
    const unlistenClose = win.onCloseRequested(async (event) => {
      event.preventDefault();
      try {
        await win.hide();
      } catch (e) {
        console.error("Failed to hide settings window:", e);
      }
    });
    return () => {
      unlistenClose.then((f) => f());
    };
  }, []);

  // Error notices elsewhere can ask for the tab that fixes the problem.
  useEffect(() => {
    const requested = takeRequestedSettingsTab();
    if (requested) setActiveTab(requested);
    const unlisten = listen<string>(SETTINGS_TAB_EVENT, (event) => {
      takeRequestedSettingsTab();
      if (isSettingsTab(event.payload)) setActiveTab(event.payload);
    });
    return () => {
      void unlisten.then((stop) => stop());
    };
  }, []);

  useEffect(() => {
    void loadConfig();

    const loadPresets = async () => {
      try {
        const p = await invoke<PresetInfo[]>("get_presets");
        setPresets(p);
      } catch (e) {
        console.error("Failed to load presets:", e);
      }
    };
    void loadPresets();
    void fetchTrialAvailable().then(setTrialAvailable);
  }, []);

  const handleChange = async <K extends keyof AppConfig>(
    key: K,
    value: AppConfig[K]
  ) => {
    await updateConfig({ [key]: value });
    setSaved(true);
    setTimeout(() => setSaved(false), 1500);
  };

  return (
    <div className="flex h-screen bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-microsoft-yahei">
      {/* Sidebar */}
      <aside className="w-36 bg-slate-100 dark:bg-slate-950 flex flex-col pt-4 shrink-0 border-r border-slate-200 dark:border-slate-800">
        <div className="px-4 mb-4">
          <h1 className="text-base font-bold">{t("settings_title")}</h1>
          {saved && <span className="text-emerald-500 text-xs">{t("save_indicator")}</span>}
        </div>
        {TABS.map((tab) => (
          <button
            key={tab.id}
            className={`text-left px-4 py-2.5 text-sm transition-colors flex items-center gap-2 ${
              activeTab === tab.id
                ? "bg-brand-indigo text-white"
                : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-slate-800"
            }`}
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.icon}
            {tab.label}
          </button>
        ))}
        <div className="flex-1" />

        {/* Theme control belongs with other application-wide controls. */}
        <div className="mx-4 mb-2">
          <label className="mb-1 block text-xs text-slate-500 dark:text-slate-400" htmlFor="sidebar-theme">
            {t("theme_mode")}
          </label>
          <select
            id="sidebar-theme"
            className="w-full rounded bg-slate-200 px-2 py-1 text-xs dark:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
            value={config.ui.theme}
            disabled={isLoading}
            onChange={(event) => {
              const theme = event.target.value as ThemeMode;
              setTheme(theme);
              void handleChange("ui", { ...config.ui, theme });
            }}
          >
            <option value="system">{t("theme_system")}</option>
            <option value="light">{t("theme_light")}</option>
            <option value="dark">{t("theme_dark")}</option>
          </select>
        </div>

        {/* Language toggle */}
        <div className="px-4 mb-2 flex gap-1">
          {(["zh", "en"] as LangCode[]).map((code) => (
            <button
              key={code}
              onClick={() => setLang(code)}
              className={`flex-1 py-1 text-xs rounded transition-colors ${
                lang === code
                  ? "bg-brand-indigo text-white"
                  : "bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              {code === "zh" ? "中文" : "EN"}
            </button>
          ))}
        </div>

        <button
          className="mx-4 mb-2 px-3 py-1.5 text-sm bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 rounded transition-colors flex items-center gap-1.5"
          title={t("reset_windows_tip")}
          onClick={async () => {
            await invoke("reset_window_layout");
          }}
        >
          <RotateCcw size={14} />
          {t("reset_windows")}
        </button>
        <button
          className="mx-4 mb-4 px-3 py-1.5 text-sm bg-slate-200 dark:bg-slate-700 hover:bg-rose-500 dark:hover:bg-rose-600 rounded transition-colors disabled:cursor-not-allowed disabled:opacity-50"
          disabled={isLoading}
          onClick={async () => {
            if (confirm(t("reset_confirm"))) {
              await resetConfig();
            }
          }}
        >
          {t("reset_defaults")}
        </button>
      </aside>

      {/* Content */}
      <main className="flex-1 overflow-y-auto p-6">
        {isLoading ? (
          <div className="flex h-full items-center justify-center text-sm text-slate-500 dark:text-slate-400">
            {t("settings_loading")}
          </div>
        ) : <>
        {activeTab === "trigger" && (
          <TriggerTab config={config} onChange={handleChange} />
        )}
        {activeTab === "display" && (
          <DisplayTab config={config} onChange={handleChange} />
        )}
        {activeTab === "capture" && (
          <CaptureTab config={config} onChange={handleChange} />
        )}
        {activeTab === "translation" && (
          <TranslationTab config={config} onChange={handleChange} presets={presets} onOpenApi={() => setActiveTab("api")} />
        )}
        {activeTab === "api" && (
          <ApiTab config={config} onChange={handleChange} presets={presets} isLoading={isLoading} />
        )}
        {activeTab === "about" && <AboutTab trialAvailable={trialAvailable} />}
        </>}
      </main>
    </div>
  );
}

// --- Helpers ---

// --- Sub-components ---

type ChangeHandler = <K extends keyof AppConfig>(key: K, value: AppConfig[K]) => Promise<void>;

function SectionTitle({ children }: { children: React.ReactNode }) {
  return <h2 className="text-base font-semibold mb-4">{children}</h2>;
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between py-2.5 border-b border-slate-200 dark:border-slate-700/50">
      <span className="text-slate-600 dark:text-slate-300 text-sm">{label}</span>
      <div className="flex items-center gap-2">{children}</div>
    </div>
  );
}

/** A small square showing the color a hue slider currently produces. */
function ColorSwatch({ color, label }: { color: string; label: string }) {
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className="inline-block h-5 w-5 shrink-0 rounded border border-slate-300 dark:border-slate-600"
      style={{ backgroundColor: color }}
    />
  );
}

/** Corner bracket placement for the capture frame preview. */
const FRAME_SWATCH_BRACKETS = [
  "-left-px -top-px border-l-2 border-t-2 rounded-tl-[4px]",
  "-right-px -top-px border-r-2 border-t-2 rounded-tr-[4px]",
  "-left-px -bottom-px border-l-2 border-b-2 rounded-bl-[4px]",
  "-right-px -bottom-px border-r-2 border-b-2 rounded-br-[4px]",
];

/** A miniature of the capture box frame (hairline and corner brackets) in the chosen hue. */
function CaptureFrameSwatch({ color, label }: { color: string; label: string }) {
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className="relative inline-block h-5 w-7 shrink-0 rounded border border-slate-300 bg-slate-700 dark:border-slate-600 dark:bg-slate-800"
    >
      <span className="absolute inset-[2px] rounded-[4px] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.3)]">
        {FRAME_SWATCH_BRACKETS.map((position) => (
          <span
            key={position}
            className={`absolute h-1.5 w-1.5 ${position}`}
            style={{ borderColor: color }}
          />
        ))}
      </span>
    </span>
  );
}

export function TriggerTab({ config, onChange }: { config: AppConfig; onChange: ChangeHandler }) {
  const { t } = useLangStore();
  return (
    <div>
      <SectionTitle>{t("trigger_section")}</SectionTitle>
      <Row label={t("trigger_default_mode")}>
        <select
          className="bg-slate-200 dark:bg-slate-700 text-sm rounded px-2 py-1"
          value={config.trigger.mode}
          onChange={(e) =>
            onChange("trigger", { ...config.trigger, mode: e.target.value as "manual" | "auto" })
          }
        >
          <option value="manual">{t("trigger_mode_manual")}</option>
          <option value="auto">{t("trigger_mode_auto")}</option>
        </select>
      </Row>
      <Row label={t("trigger_hotkey")}>
        <HotkeyCapture
          value={config.trigger.hotkey}
          onChange={(key) => onChange("trigger", { ...config.trigger, hotkey: key })}
        />
      </Row>
      <Row label={t("trigger_interval")}>
        <input
          type="range"
          min={200}
          max={5000}
          step={100}
          value={config.trigger.auto_interval_ms}
          onChange={(e) =>
            onChange("trigger", { ...config.trigger, auto_interval_ms: Number(e.target.value) })
          }
        />
        <span className="text-slate-600 dark:text-slate-300 text-sm w-14 text-right">
          {config.trigger.auto_interval_ms}ms
        </span>
      </Row>
      <Row label={t("trigger_threshold")}>
        <div
          role="radiogroup"
          aria-label={t("trigger_threshold")}
          className="inline-flex rounded-lg bg-slate-200 p-1 dark:bg-slate-700"
        >
          {SENSITIVITY_LEVELS.map((level) => {
            const selected = sensitivityLevel(config.trigger.change_threshold) === level;
            return (
              <button
                key={level}
                type="button"
                role="radio"
                aria-checked={selected}
                className={`rounded-md px-3 py-1 text-xs transition-colors ${
                  selected
                    ? "bg-white font-medium text-slate-900 shadow-sm dark:bg-slate-500 dark:text-white"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
                }`}
                onClick={() =>
                  onChange("trigger", { ...config.trigger, change_threshold: SENSITIVITY_THRESHOLD[level] })
                }
              >
                {t(`trigger_sensitivity_${level}`)}
              </button>
            );
          })}
        </div>
      </Row>
      <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">{t("trigger_threshold_hint")}</p>
    </div>
  );
}

const FONT_PRESETS = [
  "Microsoft YaHei UI",
  "Microsoft YaHei",
  "SimHei",
  "NSimSun",
  "Consolas",
  "monospace",
];

function DisplayTab({ config, onChange }: { config: AppConfig; onChange: ChangeHandler }) {
  const { t } = useLangStore();
  const [useCustomFont, setUseCustomFont] = useState(
    !FONT_PRESETS.includes(config.display.font_family)
  );

  return (
    <div>
      <SectionTitle>{t("display_section")}</SectionTitle>
      <Row label={t("display_bg_hue")}>
        <input
          type="range"
          min={0}
          max={360}
          value={config.display.bg_hue}
          onChange={(e) =>
            onChange("display", { ...config.display, bg_hue: Number(e.target.value) })
          }
        />
        {/* Same color the translation panel draws, without its opacity. */}
        <ColorSwatch color={`hsl(${config.display.bg_hue}, 28%, 18%)`} label={t("display_hue_swatch")} />
        <span className="text-sm text-slate-600 dark:text-slate-300 w-8">{config.display.bg_hue}</span>
      </Row>
      <Row label={t("display_bg_opacity")}>
        <input
          type="range"
          min={0}
          max={100}
          value={config.display.bg_opacity}
          onChange={(e) =>
            onChange("display", { ...config.display, bg_opacity: Number(e.target.value) })
          }
        />
        <span className="text-sm text-slate-600 dark:text-slate-300 w-10">{config.display.bg_opacity}%</span>
      </Row>
      <Row label={t("display_font_size")}>
        <input
          type="range"
          min={12}
          max={36}
          value={config.display.font_size}
          onChange={(e) =>
            onChange("display", { ...config.display, font_size: Number(e.target.value) })
          }
        />
        <span className="text-sm text-slate-600 dark:text-slate-300 w-8">{config.display.font_size}px</span>
      </Row>
      <Row label={t("display_font_color")}>
        <input
          type="color"
          value={config.display.font_color}
          className="w-8 h-8 rounded cursor-pointer"
          onChange={(e) =>
            onChange("display", { ...config.display, font_color: e.target.value })
          }
        />
      </Row>
      <Row label={t("display_font_family")}>
        <select
          className="bg-slate-200 dark:bg-slate-700 text-sm rounded px-2 py-1 max-w-[180px]"
          value={useCustomFont ? "__custom__" : config.display.font_family}
          onChange={(e) => {
            if (e.target.value === "__custom__") {
              setUseCustomFont(true);
            } else {
              setUseCustomFont(false);
              onChange("display", { ...config.display, font_family: e.target.value });
            }
          }}
        >
          {FONT_PRESETS.map((f) => (
            <option key={f} value={f}>{f}</option>
          ))}
          <option value="__custom__">{t("display_font_custom")}</option>
        </select>
      </Row>
      {useCustomFont && (
        <Row label="">
          <input
            key={config.display.font_family}
            className="bg-slate-200 dark:bg-slate-700 text-sm rounded px-2 py-1 w-48"
            defaultValue={config.display.font_family}
            placeholder="e.g. Arial"
            onBlur={(e) =>
              onChange("display", { ...config.display, font_family: e.target.value })
            }
          />
        </Row>
      )}
      <Row label={t("display_lock_passthrough")}>
        <input
          type="checkbox"
          checked={Boolean(config.display.lock_passthrough)}
          onChange={(e) =>
            onChange("display", { ...config.display, lock_passthrough: e.target.checked })
          }
        />
      </Row>
      <div className="mt-5 border-t border-slate-200 dark:border-slate-700/50 pt-4">
        <p className="mb-2 text-sm text-slate-600 dark:text-slate-300">{t("display_preview_title")}</p>
        <div
          data-testid="display-style-preview"
          className="min-h-20 rounded border border-slate-300 dark:border-white/10 p-4 transition-colors"
          style={{
            backgroundColor: `hsla(${config.display.bg_hue}, 28%, 18%, ${config.display.bg_opacity / 100})`,
            color: config.display.font_color,
            fontFamily: config.display.font_family,
            fontSize: `${config.display.font_size}px`,
          }}
        >
          {t("display_preview_text")}
        </div>
      </div>
    </div>
  );
}

export function CaptureTab({ config, onChange }: { config: AppConfig; onChange: ChangeHandler }) {
  const { t } = useLangStore();
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<string | null>(null);

  const handlePreview = async () => {
    setPreviewLoading(true);
    try {
      const url = await invoke<string | null>("get_last_screenshot");
      setPreviewUrl(url ?? null);
    } catch (e) {
      console.error(e);
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleTestOcr = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const result = await invoke<string>("test_ocr_engine");
      setTestResult(fill(t("ocr_test_success"), { text: result }));
    } catch (e) {
      console.error("OCR test failed:", e);
      setTestResult(fill(t("ocr_test_error"), { reason: t(userFacingErrorKey(e, "translation")) }));
    } finally {
      setTesting(false);
    }
  };

  return (
    <div>
      <SectionTitle>{t("capture_section")}</SectionTitle>
      <Row label={t("capture_show_border")}>
        <input
          type="checkbox"
          checked={config.capture_region.show_border}
          onChange={(e) =>
            onChange("capture_region", { ...config.capture_region, show_border: e.target.checked })
          }
        />
      </Row>
      <Row label={t("capture_border_hue")}>
        <input
          type="range"
          min={0}
          max={360}
          value={config.capture_region.border_hue}
          onChange={(e) =>
            onChange("capture_region", { ...config.capture_region, border_hue: Number(e.target.value) })
          }
        />
        {/* Same color the capture frame's corner brackets use, without its opacity. */}
        <CaptureFrameSwatch color={`hsl(${config.capture_region.border_hue}, 90%, 55%)`} label={t("capture_hue_swatch")} />
        <span className="text-sm text-slate-600 dark:text-slate-300 w-8">{config.capture_region.border_hue}</span>
      </Row>
      <Row label={t("capture_border_opacity")}>
        <input
          type="range"
          min={0}
          max={100}
          value={config.capture_region.border_opacity}
          onChange={(e) =>
            onChange("capture_region", { ...config.capture_region, border_opacity: Number(e.target.value) })
          }
        />
        <span className="text-sm text-slate-600 dark:text-slate-300 w-10">{config.capture_region.border_opacity}%</span>
      </Row>

      <div className="mt-5 border-t border-slate-200 dark:border-slate-700/50 pt-4">
        <p className="text-sm text-slate-600 dark:text-slate-300 mb-2">{t("capture_preview_title")}</p>
        <button
          className="px-3 py-1.5 bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-sm rounded"
          onClick={handlePreview}
          disabled={previewLoading}
        >
          {t("capture_preview_btn")}
        </button>
        {previewUrl ? (
          <img
            src={previewUrl}
            alt="capture preview"
            className="mt-2 max-w-full rounded border border-slate-300 dark:border-slate-600"
          />
        ) : (
          <p className="mt-2 text-xs text-slate-400 dark:text-slate-500">{t("capture_no_preview")}</p>
        )}
      </div>

      {/* OCR self-test section (moved from OcrTab) */}
      <div className="mt-5 border-t border-slate-200 dark:border-slate-700/50 pt-4">
        <h3 className="text-sm font-semibold text-slate-500 dark:text-slate-400 mb-3">{t("ocr_section")}</h3>
        <p className="text-xs text-slate-500 dark:text-slate-400 mb-2">{t("ocr_winrt")}</p>
        <div className="mb-3 text-xs text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 p-2 rounded">
          {t("ocr_winrt_note")}
        </div>
        <button
          className="px-3 py-1.5 bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-sm rounded flex items-center gap-1.5"
          onClick={handleTestOcr}
          disabled={testing}
        >
          <Bug size={14} />
          {testing ? t("ocr_testing_btn") : t("ocr_test_btn")}
        </button>
        {testResult && <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{testResult}</p>}
      </div>
    </div>
  );
}

export function TranslationTab({
  config,
  onChange,
  presets,
  onOpenApi,
}: {
  config: AppConfig;
  onChange: ChangeHandler;
  presets: PresetInfo[];
  onOpenApi: () => void;
}) {
  const { t } = useLangStore();

  const mode = config.translation.mode ?? "speed";
  const sourceLang = config.translation.source_lang ?? "en";
  const targetLang = config.translation.target_lang ?? "zh";
  const glossaryEntries = config.translation.glossary_entries ?? [];
  const glossaryEnabled = Boolean(config.translation.glossary_enabled);
  const glossaryFileRef = useRef<HTMLInputElement>(null);
  const [glossaryError, setGlossaryError] = useState<string | null>(null);

  const qualityAvailable = qualityCapability(config.api, presets);

  // Speed and Local modes read the text with Windows OCR, which needs the
  // language pack. Only warn once the check says it is missing (or failed).
  const [ocrLang, setOcrLang] = useState<"checking" | "ok" | "missing" | "unknown">("checking");
  const needsOcr = mode === "speed" || mode === "local";

  useEffect(() => {
    if (!needsOcr || sourceLang === "auto") {
      setOcrLang("ok");
      return;
    }
    // Map source lang to BCP-47 tag
    const tagMap: Record<string, string> = { en: "en-US", ja: "ja-JP", zh: "zh-Hans" };
    const tag = tagMap[sourceLang];
    if (!tag) {
      setOcrLang("unknown");
      return;
    }
    let active = true;
    setOcrLang("checking");
    Promise.resolve(invoke<boolean>("check_ocr_language", { lang: tag }))
      .then((installed) => {
        if (active) setOcrLang(installed === false ? "missing" : installed ? "ok" : "unknown");
      })
      .catch(() => {
        if (active) setOcrLang("unknown");
      });
    return () => {
      active = false;
    };
  }, [sourceLang, needsOcr]);

  return (
    <div>
      <SectionTitle>{t("translation_section")}</SectionTitle>

      {/* Translation mode selector */}
      <Row label={t("translation_mode")}>
        <select
          className="bg-slate-200 dark:bg-slate-700 text-sm rounded px-2 py-1"
          value={mode}
          onChange={(e) =>
            onChange("translation", {
              ...config.translation,
              mode: e.target.value as TranslationMode,
            })
          }
        >
          <option value="speed">{t("mode_speed")}</option>
          <option value="quality" disabled={!qualityAvailable}>
            {qualityAvailable ? t("mode_quality") : t("mode_quality_no_vision")}
          </option>
          <option value="local">
            {t("mode_local")}
          </option>
        </select>
      </Row>

      {mode === "speed" && (
        <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 p-2 rounded">
          {t("mode_speed_desc")}
        </div>
      )}
      {showQualityUnavailableHint(mode, qualityAvailable) && (
        <div className="mt-1 text-xs text-amber-600 dark:text-amber-300 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-700 p-2 rounded">
          {t("mode_quality_no_vision_hint")}
          <button className="ml-2 underline" onClick={onOpenApi}>{t("mode_quality_open_api")}</button>
        </div>
      )}
      {mode === "quality" && qualityAvailable && (
        <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 p-2 rounded">
          {t("mode_quality_desc")}
        </div>
      )}
      {mode === "local" && (
        <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 p-2 rounded">
          {t("local_section_hint")}
        </div>
      )}

      {/* Source language */}
      <Row label={t("source_lang")}>
        <select
          className="bg-slate-200 dark:bg-slate-700 text-sm rounded px-2 py-1"
          value={sourceLang}
          onChange={(e) =>
            onChange("translation", {
              ...config.translation,
              source_lang: e.target.value as SourceLang,
            })
          }
        >
          {SUPPORTED_SOURCE_LANGS.map((source) => (
            <option key={source} value={source}>
              {t(source === "en" ? "lang_en" : source === "zh" ? "lang_zh" : "lang_ja")}
            </option>
          ))}
        </select>
      </Row>

      {/* Target language */}
      <Row label={t("target_lang")}>
        <select
          className="bg-slate-200 dark:bg-slate-700 text-sm rounded px-2 py-1"
          value={targetLang}
          onChange={(e) =>
            onChange("translation", {
              ...config.translation,
              target_lang: e.target.value as TargetLang,
            })
          }
        >
          {SUPPORTED_TARGET_LANGS.map((target) => (
            <option key={target} value={target}>
              {t(target === "en" ? "lang_en" : target === "zh" ? "lang_zh" : "lang_ja")}
            </option>
          ))}
        </select>
      </Row>

      {needsOcr && ocrLang === "missing" && (
        <div className="mt-1 text-xs text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-700 p-2 rounded">
          {t("ocr_lang_missing_hint")}
        </div>
      )}
      {needsOcr && ocrLang === "unknown" && sourceLang !== "en" && (
        <div className="mt-1 text-xs text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-700 p-2 rounded">
          {t("translation_winrt_lang_warn")}
        </div>
      )}

      <Row label={t("translation_context_size")}>
        <input
          type="range"
          min={1}
          max={20}
          value={config.translation.context_size}
          onChange={(e) =>
            onChange("translation", { ...config.translation, context_size: Number(e.target.value) })
          }
        />
        <span className="text-sm text-slate-600 dark:text-slate-300 w-6">{config.translation.context_size}</span>
      </Row>

      <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50/80 p-3 dark:border-slate-700 dark:bg-slate-800/45">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium text-slate-800 dark:text-slate-100">{t("glossary_section")}</span>
            <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[11px] text-slate-700 dark:bg-slate-700 dark:text-slate-200">
              {fill(t("glossary_count"), { count: glossaryEntries.length })}
            </span>
          </div>
          <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
            <input
              type="checkbox"
              checked={glossaryEnabled}
              onChange={(e) =>
                onChange("translation", { ...config.translation, glossary_enabled: e.target.checked })
              }
            />
            {t("glossary_enable")}
          </label>
        </div>
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <input
            ref={glossaryFileRef}
            type="file"
            accept=".csv,.json,.txt"
            className="hidden"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              if (file.size > MAX_GLOSSARY_FILE_BYTES) {
                setGlossaryError(t("glossary_file_too_large"));
                return;
              }
              try {
                const raw = await file.text();
                const parsed = parseGlossaryText(raw);
                if (parsed.length === 0) {
                  setGlossaryError(t("glossary_invalid"));
                  return;
                }
                setGlossaryError(null);
                await onChange("translation", {
                  ...config.translation,
                  glossary_enabled: true,
                  glossary_entries: parsed,
                });
              } catch {
                setGlossaryError(t("glossary_invalid"));
              }
            }}
          />
          <button
            type="button"
            className="rounded bg-slate-200 px-2.5 py-1 text-xs font-medium text-slate-800 hover:bg-slate-300 dark:bg-slate-700 dark:text-slate-100 dark:hover:bg-slate-600"
            onClick={() => glossaryFileRef.current?.click()}
          >
            {t("glossary_import")}
          </button>
          <button
            type="button"
            className="rounded bg-indigo-100 px-2.5 py-1 text-xs font-medium text-indigo-800 hover:bg-indigo-200 dark:bg-indigo-900/50 dark:text-indigo-200 dark:hover:bg-indigo-900"
            onClick={() => {
              setGlossaryError(null);
              void onChange("translation", {
                ...config.translation,
                glossary_enabled: true,
                glossary_entries: PRESET_GLOSSARIES.suzerain,
              });
            }}
          >
            {t("glossary_preset_suzerain")}
          </button>
          <button
            type="button"
            className="rounded bg-indigo-100 px-2.5 py-1 text-xs font-medium text-indigo-800 hover:bg-indigo-200 dark:bg-indigo-900/50 dark:text-indigo-200 dark:hover:bg-indigo-900"
            onClick={() => {
              setGlossaryError(null);
              void onChange("translation", {
                ...config.translation,
                glossary_enabled: true,
                glossary_entries: PRESET_GLOSSARIES.blue_prince,
              });
            }}
          >
            {t("glossary_preset_blue_prince")}
          </button>
          {glossaryEntries.length > 0 && (
            <button
              type="button"
              className="rounded px-2 py-1 text-xs text-rose-600 hover:bg-rose-100 dark:text-rose-300 dark:hover:bg-rose-900/30"
              onClick={() => {
                setGlossaryError(null);
                void onChange("translation", {
                  ...config.translation,
                  glossary_enabled: false,
                  glossary_entries: [],
                });
              }}
            >
              {t("glossary_clear")}
            </button>
          )}
        </div>
        {glossaryError && <p className="mt-1.5 text-xs text-rose-600 dark:text-rose-300">{glossaryError}</p>}
      </div>

      {/* Local engine settings only matter, and only show, in Local mode. */}
      {mode === "local" && (
        <div className="mt-6 border-t border-slate-200 dark:border-slate-700/50 pt-4">
          <h3 className="text-sm font-semibold text-slate-500 dark:text-slate-400 mb-3">{t("local_section")}</h3>

          <Row label={t("local_backend")}>
            <select
              className="bg-slate-200 dark:bg-slate-700 text-sm rounded px-2 py-1"
              value={config.local.backend}
              onChange={(e) =>
                onChange("local", {
                  ...config.local,
                  backend: e.target.value as LocalBackend,
                })
              }
            >
              <option value="bundled_llama_cpp">{t("local_backend_bundled")}</option>
              <option value="custom_loopback">{t("local_backend_custom")}</option>
            </select>
          </Row>

          {config.local.backend === "bundled_llama_cpp" && (
            <>
              <Row label={t("local_model")}>
                <select
                  className="bg-slate-200 dark:bg-slate-700 text-sm rounded px-2 py-1"
                  value={config.local.model}
                  onChange={(e) =>
                    onChange("local", {
                      ...config.local,
                      model: e.target.value as LocalModel,
                    })
                  }
                >
                  <option value="qwen3_1_7b">{t("local_model_qwen3_1_7b")}</option>
                  <option value="qwen3_4b">{t("local_model_qwen3_4b")}</option>
                  <option value="qwen3_8b">{t("local_model_qwen3_8b")}</option>
                </select>
              </Row>
              <Row label={t("local_threads_label")}>
                <select
                  aria-label={t("local_threads_label")}
                  className="bg-slate-200 dark:bg-slate-700 text-sm rounded px-2 py-1"
                  value={config.local.threads ? String(config.local.threads) : ""}
                  onChange={(e) =>
                    onChange("local", {
                      ...config.local,
                      threads: e.target.value ? Number(e.target.value) : null,
                    })
                  }
                >
                  <option value="">{t("local_threads_auto")}</option>
                  {[2, 4, 6, 8].map((count) => (
                    <option key={count} value={count}>
                      {count}
                    </option>
                  ))}
                </select>
              </Row>
              <LocalModelManager
                key={config.local.model}
                model={config.local.model}
                region={resolveRegion(config.ui?.region)}
              />
              <p className="ml-4 mt-2 text-xs text-slate-500 dark:text-slate-400">
                {t("local_resource_note")}
              </p>
            </>
          )}

          {config.local.backend === "custom_loopback" && (
            <>
              <Row label={t("local_custom_url")}>
                <input
                  className="bg-slate-200 dark:bg-slate-700 text-sm rounded px-2 py-1 w-64"
                  value={config.local.custom_base_url ?? ""}
                  onChange={(e) =>
                    onChange("local", {
                      ...config.local,
                      custom_base_url: e.target.value,
                    })
                  }
                  placeholder="http://localhost:8080/v1"
                />
              </Row>
              <Row label={t("local_custom_model")}>
                <input
                  className="bg-slate-200 dark:bg-slate-700 text-sm rounded px-2 py-1 w-64"
                  value={config.local.custom_model ?? ""}
                  onChange={(e) =>
                    onChange("local", {
                      ...config.local,
                      custom_model: e.target.value,
                    })
                  }
                  placeholder="my-llama-model"
                />
              </Row>
            </>
          )}

          <LocalRuntimeStatus backend={config.local.backend} model={config.local.model} />
        </div>
      )}
    </div>
  );
}

// ── Local model download/status components ──

interface LocalStatus {
  runtime_packaged: boolean;
  model_state: string;
  model_bytes: number;
  model_expected_bytes: number;
  download_progress: number;
  server_state: string;
  active_model: string | null;
  endpoint: string | null;
  last_error: string | null;
}

interface LocalModelProgress {
  model_id: string;
  downloaded: number;
  total: number;
  progress: number;
  done: boolean;
  error: string | null;
}

function LocalModelManager({ model, region }: { model: LocalModel; region: ResolvedRegion }) {
  const { t } = useLangStore();
  const [status, setStatus] = useState<LocalStatus | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const requestSeq = useRef(0);

  const refreshStatus = async () => {
    const seq = ++requestSeq.current;
    try {
      const s = await invoke<LocalStatus>("get_local_status", { model });
      if (seq === requestSeq.current) setStatus(s);
    } catch (e) {
      console.error("Failed to get local status:", e);
    }
  };

  useEffect(() => {
    void refreshStatus();
    const unlisten = listen<LocalModelProgress>("local-model-progress", (event) => {
      if (event.payload.model_id !== model) return;
      setProgress(event.payload.progress);
      setDownloading(!event.payload.done);
      if (event.payload.error) {
        console.error("Local model download failed:", event.payload.error);
        setError(t("error_local_operation"));
      }
      if (event.payload.done) void refreshStatus();
    });
    return () => {
      requestSeq.current += 1;
      void unlisten.then((stop) => stop());
    };
  }, [model]);

  const handleDownload = async () => {
    setDownloading(true);
    setProgress(0);
    setError(null);
    try {
      await invoke("download_local_model", { modelId: model, region });
      await refreshStatus();
    } catch (e) {
      console.error("Local model download failed:", e);
      setError(t(userFacingErrorKey(e, "local")));
    } finally {
      setDownloading(false);
    }
  };

  const handleDelete = async () => {
    try {
      await invoke("delete_local_model", { modelId: model });
      await refreshStatus();
    } catch (e) {
      console.error("Local model delete failed:", e);
      setError(t(userFacingErrorKey(e, "local")));
    }
  };

  const handleCancel = async () => {
    try {
      await invoke("cancel_local_model_download");
    } catch (e) {
      console.error("Cancel failed:", e);
    }
  };

  const isDownloaded = status?.model_state === "ready";
  const downloadedBytes = status?.model_bytes ?? 0;

  return (
    <div className="ml-4 mt-2 space-y-2">
      <div className="flex items-center gap-2">
        <span className="text-xs text-slate-500 dark:text-slate-400">
          {isDownloaded
            ? `${t("local_model_ready")} (${(downloadedBytes / 1073741824).toFixed(1)} GB)`
            : downloading
            ? `${t("local_model_downloading")} ${(progress * 100).toFixed(0)}%`
            : t("local_model_not_downloaded")}
        </span>
      </div>

      {downloading && (
        <div className="w-full bg-slate-200 dark:bg-slate-700 rounded h-2">
          <div
            className="bg-brand-indigo h-2 rounded transition-all"
            style={{ width: `${progress * 100}%` }}
          />
        </div>
      )}

      <div className="flex gap-2">
        {!isDownloaded && !downloading && (
          <button
            className="px-3 py-1 text-xs bg-brand-indigo hover:bg-indigo-600 text-white rounded"
            onClick={handleDownload}
          >
            {t("local_download_btn")}
          </button>
        )}
        {downloading && (
          <button
            className="px-3 py-1 text-xs bg-rose-500 hover:bg-rose-600 text-white rounded"
            onClick={handleCancel}
          >
            {t("local_cancel_btn")}
          </button>
        )}
        {isDownloaded && (
          <button
            className="px-3 py-1 text-xs bg-rose-500 hover:bg-rose-600 text-white rounded"
            onClick={handleDelete}
          >
            {t("local_delete_btn")}
          </button>
        )}
      </div>

      {error && (
        <p className="text-xs text-rose-500">{error}</p>
      )}
    </div>
  );
}

function LocalRuntimeStatus({ backend, model }: { backend: LocalBackend; model: LocalModel }) {
  const { t } = useLangStore();
  const [status, setStatus] = useState<LocalStatus | null>(null);
  const [testing, setTesting] = useState(false);
  const [starting, setStarting] = useState(false);
  const [testResult, setTestResult] = useState<string | null>(null);
  const [testIsError, setTestIsError] = useState(false);
  const lastLoggedRuntimeError = useRef<string | null>(null);
  const requestSeq = useRef(0);

  const refreshStatus = async () => {
    const seq = ++requestSeq.current;
    try {
      const s =
        backend === "bundled_llama_cpp"
          ? await invoke<LocalStatus>("get_local_status", { model })
          : await invoke<LocalStatus>("get_local_status");
      if (seq === requestSeq.current) setStatus(s);
    } catch (e) {
      console.error("Failed to get local status:", e);
    }
  };

  useEffect(() => {
    void refreshStatus();
    const interval = setInterval(refreshStatus, 5000);
    const unlisten = listen<LocalModelProgress>("local-model-progress", (event) => {
      if (event.payload.done && event.payload.model_id === model) {
        void refreshStatus();
      }
    });
    return () => {
      requestSeq.current += 1;
      clearInterval(interval);
      void unlisten.then((stop) => stop());
    };
  }, [backend, model]);

  useEffect(() => {
    if (status?.last_error && status.last_error !== lastLoggedRuntimeError.current) {
      console.error("Local runtime reported an error:", status.last_error);
      lastLoggedRuntimeError.current = status.last_error;
    }
  }, [status?.last_error]);

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    setTestIsError(false);
    try {
      const result = await invoke<string>("test_local_runtime");
      setTestResult(result);
    } catch (e) {
      console.error("Local runtime test failed:", e);
      setTestResult(t(userFacingErrorKey(e, "local")));
      setTestIsError(true);
    } finally {
      setTesting(false);
    }
  };

  const handleStart = async () => {
    setStarting(true);
    setTestResult(null);
    setTestIsError(false);
    try {
      await invoke(
        "start_local_runtime",
        backend === "bundled_llama_cpp" ? { model } : undefined,
      );
      await refreshStatus();
    } catch (e) {
      console.error("Local runtime start failed:", e);
      setTestResult(t(userFacingErrorKey(e, "local")));
      setTestIsError(true);
      await refreshStatus();
    } finally {
      setStarting(false);
    }
  };

  const handleStop = async () => {
    try {
      await invoke("stop_local_runtime");
      await refreshStatus();
    } catch (e) {
      console.error("Stop failed:", e);
    }
  };

  const stateColor: Record<string, string> = {
    stopped: "text-slate-400",
    starting: "text-amber-500",
    healthy: "text-emerald-500",
    stopping: "text-amber-500",
    failed: "text-rose-500",
  };

  return (
    <div className="mt-4 border-t border-slate-200 dark:border-slate-700/50 pt-3 space-y-2">
      <Row label={t("local_status_runtime")}>
        <span className={`text-sm ${stateColor[status?.server_state ?? "stopped"]}`}>
          {t(`local_server_${status?.server_state ?? "stopped"}` as any)}
        </span>
      </Row>

      {status?.active_model && (
        <Row label={t("local_active_model")}>
          <span className="text-sm text-slate-600 dark:text-slate-300">{status.active_model}</span>
        </Row>
      )}

      {status?.endpoint && (
        <Row label={t("local_endpoint")}>
          <span className="text-xs text-slate-500 dark:text-slate-400 font-mono">{status.endpoint}</span>
        </Row>
      )}

      {status?.last_error && (
        <div className="text-xs text-rose-500 bg-rose-50 dark:bg-rose-900/20 p-2 rounded">
          {t(userFacingErrorKey(status.last_error, "local"))}
        </div>
      )}

      {backend === "bundled_llama_cpp" && status && !status.runtime_packaged && (
        <div className="text-xs text-rose-500 bg-rose-50 dark:bg-rose-900/20 p-2 rounded">
          {t("local_runtime_missing")}
        </div>
      )}

      <div className="flex gap-2">
        {backend === "bundled_llama_cpp" &&
          status?.runtime_packaged &&
          status.model_state === "ready" &&
          (status.server_state === "stopped" || status.server_state === "failed") && (
            <button
              className="px-3 py-1 text-xs bg-brand-indigo hover:bg-indigo-600 text-white rounded disabled:opacity-50"
              onClick={handleStart}
              disabled={starting}
            >
              {starting ? t("local_starting_btn") : t("local_start_btn")}
            </button>
          )}
        <button
          className="px-3 py-1 text-xs bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 rounded"
          onClick={handleTest}
          disabled={testing || (backend === "bundled_llama_cpp" && status?.server_state !== "healthy")}
        >
          {testing ? t("local_testing_btn") : t("local_test_btn")}
        </button>
        {status?.server_state === "healthy" && (
          <button
            className="px-3 py-1 text-xs bg-rose-500 hover:bg-rose-600 text-white rounded"
            onClick={handleStop}
          >
            {t("local_stop_btn")}
          </button>
        )}
      </div>

      {testResult && (
        <p className={`text-xs ${testIsError ? "text-rose-500" : "text-emerald-500"}`}>
          {testResult}
        </p>
      )}
    </div>
  );
}

function imageModelLabel(model: string, t: (key: I18nKeys) => string): string {
  const suffix: Partial<Record<string, I18nKeys>> = {
    "qwen3.6-flash": "api_model_recommended",
    "qwen3.7-plus": "api_model_high_quality",
    "gemini-3.5-flash-lite": "api_model_recommended",
    "gemini-3.1-flash-lite": "api_model_low_cost",
    "gemini-3.5-flash": "api_model_high_quality",
  };
  const key = suffix[model];
  return key ? `${model} · ${t(key)}` : model;
}

export function ApiTab({
  config,
  onChange,
  presets,
  isLoading,
}: {
  config: AppConfig;
  onChange: ChangeHandler;
  presets: PresetInfo[];
  isLoading: boolean;
}) {
  const { t } = useLangStore();
  const { clearApiKey } = useConfigStore();
  const [testing, setTesting] = useState<"text" | "vision" | null>(null);
  const [textResult, setTextResult] = useState<ApiTestResult | null>(null);
  const [visionResult, setVisionResult] = useState<ApiTestResult | null>(null);
  const [textError, setTextError] = useState<string | null>(null);
  const [visionError, setVisionError] = useState<string | null>(null);
  // Image translation is optional, so its card starts as a one-line summary.
  const [visionOpen, setVisionOpen] = useState(false);

  const region = resolveRegion(config.ui?.region);
  const autoRegion = resolveRegion("auto");
  const currentProvider = config.api.provider;
  const selectedPreset = presets.find((p) => p.id === currentProvider);
  const isCustomProvider = currentProvider === "custom";
  const isTrial = currentProvider === TRIAL_PROVIDER_ID;
  // A trial saved by a build that had one; presets load after the first render.
  const trialUnavailable = isTrial && presets.length > 0 && !selectedPreset;
  const visionProfile = resolvedVisionProfile(config.api, presets);
  const qualityAvailable = qualityCapability(config.api, presets);
  const separateVision = config.api.vision.mode === "separate";
  const visionPreset = presets.find((p) => p.id === config.api.vision.provider);
  const isCustomVision = config.api.vision.provider === "custom";
  const visionPresets = presets.filter((preset) => preset.supports_vision);
  const qualityMode = config.translation.mode === "quality";
  const textKeyMissing = !config.api.api_key.trim();
  const visionIsTrial = visionProfile.provider === TRIAL_PROVIDER_ID;
  const visionKeyMissing = visionIsTrial ? !hasTrialToken(config.api) : !visionProfile.apiKey.trim();
  const visionReady = qualityAvailable && !visionKeyMissing;
  const visionSummary = fill(t("api_vision_summary"), {
    service: visionReady
      ? `${visionProfile.preset?.label ?? t("api_provider_custom_short")} · ${visionProfile.model}`
      : t("api_vision_not_configured"),
  });

  const handleProviderChange = (providerId: string) => {
    const preset = presets.find((p) => p.id === providerId);
    if (preset) {
      onChange("api", selectProviderConfig(config.api, preset));
    } else {
      onChange("api", {
        ...config.api,
        provider: "custom",
        api_key: "",
        qwen_region: null,
        base_url: "",
        text_model: config.api.text_model || "",
        vlm_model: "",
        custom_supports_vision: false,
      });
    }
  };

  const handleVisionProviderChange = (providerId: string) => {
    const preset = visionPresets.find((candidate) => candidate.id === providerId);
    if (preset) {
      onChange("api", selectVisionProviderConfig(config.api, preset));
      return;
    }
    onChange("api", {
      ...config.api,
      vision: {
        ...config.api.vision,
        mode: "separate",
        provider: "custom",
        qwen_region: null,
        base_url: "",
        api_key: "",
        model: "",
        custom_supports_vision: false,
      },
    });
  };

  const handleTest = async (kind: "text" | "vision") => {
    const provider = kind === "text" ? config.api.provider : visionProfile.provider;
    const apiKey = kind === "text" ? config.api.api_key : visionProfile.apiKey;
    const isTrialTest = provider === TRIAL_PROVIDER_ID && hasTrialToken(config.api);
    const setError = kind === "text" ? setTextError : setVisionError;
    const setResult = kind === "text" ? setTextResult : setVisionResult;
    if (!isTrialTest && !apiTestAvailable(isLoading, apiKey)) {
      setError(t("api_key_required_visible"));
      return;
    }
    setTesting(kind);
    setResult(null);
    setError(null);
    try {
      const result = await invoke<ApiTestResult>(
        kind === "text" ? "test_api_text" : "test_api_vlm",
        { api: config.api },
      );
      setResult(result);
    } catch (e) {
      console.error("API test failed:", e);
      setResult(null);
      setError(t(userFacingErrorKey(e, kind === "text" ? "api_text" : "api_vision")));
    } finally {
      setTesting(null);
    }
  };

  const resultLine = (result: ApiTestResult | null, error: string | null) => {
    if (error) return <p className="mt-2 text-xs text-rose-600 dark:text-rose-300">{fill(t("api_test_fail"), { reason: error })}</p>;
    if (!result) return null;
    return (
      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-emerald-600 dark:text-emerald-400">
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 font-medium text-emerald-700 dark:text-emerald-300">
          ✓ {fill(t("api_test_ready_badge"), { ms: result.latency_ms })}
        </span>
        <span>
          {fill(t("api_test_ok"), {
            provider: result.provider,
            model: result.model,
            ms: result.latency_ms,
            output: result.output,
          })}
        </span>
      </div>
    );
  };

  const keyLink = (preset: PresetInfo | undefined) => {
    const url = preset?.key_url;
    if (!url) return null;
    return (
      <button
        type="button"
        className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-300"
        onClick={() => void open(url)}
      >
        {t("api_get_key")}
        <ExternalLink size={12} aria-hidden="true" />
      </button>
    );
  };

  const overseasNote = (preset: PresetInfo | undefined) =>
    needsOverseasNetwork(preset, region) ? (
      <p className="flex items-start gap-1.5 border-b border-slate-200 py-2 text-xs text-amber-700 dark:border-slate-700/50 dark:text-amber-300">
        <TriangleAlert size={13} className="mt-px shrink-0" aria-hidden="true" />
        {t("region_unreachable_note")}
      </p>
    ) : null;

  // Say why a test button is greyed out instead of leaving it silent.
  const missingKeyReason = (missing: boolean) =>
    !isLoading && missing ? (
      <span className="text-xs text-slate-500 dark:text-slate-400">{t("api_test_needs_key")}</span>
    ) : null;

  const unsupportedVision = (
    <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-950/25 dark:text-amber-200">
      <p>{t(isTrial && !separateVision ? "api_vision_trial_unsupported" : "api_vision_unsupported")}</p>
      <button
        className="mt-2 font-medium underline"
        onClick={() => {
          setVisionOpen(true);
          onChange("api", { ...config.api, vision: { ...config.api.vision, mode: "separate" } });
        }}
      >
        {t("api_use_separate")}
      </button>
    </div>
  );

  const selectClass = "bg-slate-200 dark:bg-slate-700 text-sm rounded px-2 py-1 w-64";
  const inputClass = "bg-slate-200 dark:bg-slate-700 text-sm rounded px-2 py-1 w-64";
  const keyInputClass = "bg-slate-200 dark:bg-slate-700 text-sm rounded px-2 py-1 w-52";
  const cardClass = "rounded-xl border border-slate-200 bg-slate-50/80 p-4 dark:border-slate-700 dark:bg-slate-800/45";
  const clearKeyClass = "rounded px-2 py-1 text-xs text-rose-600 hover:bg-rose-100 dark:text-rose-300 dark:hover:bg-rose-900/30 disabled:opacity-40";

  return (
    <div>
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-base font-semibold">{t("api_section")}</h2>
        <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300" title={t("region_hint")}>
          {t("region_label")}
          <select
            className="rounded bg-slate-200 px-2 py-1 text-xs dark:bg-slate-700"
            value={config.ui?.region ?? "auto"}
            onChange={(e) => onChange("ui", { ...config.ui, region: e.target.value as UiRegion })}
          >
            <option value="auto">{fill(t("region_auto"), { region: t(autoRegion === "cn" ? "region_cn" : "region_intl") })}</option>
            <option value="cn">{t("region_cn")}</option>
            <option value="intl">{t("region_intl")}</option>
          </select>
        </label>
      </div>

      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/90 px-3 py-2 dark:border-slate-700 dark:bg-slate-800/50">
        <div className="inline-flex rounded-lg bg-slate-200 p-1 dark:bg-slate-700" role="group">
          <button
            type="button"
            className={`rounded-md px-3 py-1 text-xs transition-colors ${
              !isTrial
                ? "bg-white font-medium text-slate-900 shadow-sm dark:bg-slate-600 dark:text-white"
                : "text-slate-600 dark:text-slate-300"
            }`}
            onClick={() => {
              if (!isTrial) return;
              const fallbackPreset =
                presets.find((p) => p.id !== TRIAL_PROVIDER_ID && (region !== "cn" || p.mainland_reachable)) ??
                presets.find((p) => p.id !== TRIAL_PROVIDER_ID);
              if (fallbackPreset) handleProviderChange(fallbackPreset.id);
            }}
          >
            {t("api_mode_byok")}
          </button>
          {presets.some((p) => p.id === TRIAL_PROVIDER_ID) && (
            <button
              type="button"
              className={`rounded-md px-3 py-1 text-xs transition-colors ${
                isTrial
                  ? "bg-white font-medium text-slate-900 shadow-sm dark:bg-slate-600 dark:text-white"
                  : "text-slate-600 dark:text-slate-300"
              }`}
              onClick={() => {
                if (!isTrial) handleProviderChange(TRIAL_PROVIDER_ID);
              }}
            >
              {t("api_mode_trial")}
            </button>
          )}
        </div>
        <button
          type="button"
          className="inline-flex items-center gap-1 rounded-md border border-indigo-300 bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-100 dark:border-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-200 dark:hover:bg-indigo-900/60"
          onClick={() => {
            void openTrialPortal();
          }}
        >
          {t("trial_apply_btn")} ↗
        </button>
      </div>

      <div className="space-y-4">
        <section className={cardClass} aria-labelledby="api-text-card-title">
          <div className="mb-1">
            <h3 id="api-text-card-title" className="font-semibold text-slate-900 dark:text-slate-100">{t("api_text_card")}</h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{t("api_text_usage")}</p>
          </div>

          <Row label={t("api_text_provider")}>
            <select aria-label={t("api_text_provider")} className={selectClass} value={currentProvider} onChange={(e) => handleProviderChange(e.target.value)}>
              <ProviderOptions groups={groupPresets(presets, region)} t={t} customLabel={t("api_provider_custom")} />
            </select>
          </Row>
          {overseasNote(selectedPreset)}

          {currentProvider === "qwen" && (
            <Row label={t("api_qwen_region")}>
              <select aria-label={t("api_qwen_region")} className={selectClass} value={config.api.qwen_region ?? "domestic"} onChange={(e) => onChange("api", { ...config.api, qwen_region: e.target.value as "domestic" | "international", base_url: "" })}>
                <option value="domestic">{t("api_qwen_domestic")}</option>
                <option value="international">{t("api_qwen_international")}</option>
              </select>
            </Row>
          )}

          {isTrial ? (
            trialUnavailable ? (
              <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-950/25 dark:text-amber-200">
                {t("error_trial_unavailable")}
              </p>
            ) : (
              <>
                <Row label={t("api_text_model")}>
                  <span className="text-xs text-slate-500 dark:text-slate-400">{selectedPreset?.default_text_model}</span>
                </Row>
                <TrialSection api={config.api} isLoading={isLoading} />
              </>
            )
          ) : (
            <>
              <Row label={t("api_key_label")}>
                <input aria-label={t("api_key_label")} type="password" className={keyInputClass} value={config.api.api_key} onChange={(e) => onChange("api", { ...config.api, api_key: e.target.value })} placeholder={t("api_key_placeholder")} />
                {keyLink(selectedPreset)}
                <button className={clearKeyClass} disabled={isLoading || !config.api.api_key} onClick={async () => {
                  if (!confirm(t("api_clear_text_key_confirm"))) return;
                  await clearApiKey("text");
                  setTextResult(null);
                }}>{t("api_clear_key")}</button>
              </Row>

              <Row label={t("api_base_url")}>
                {isCustomProvider ? (
                  <input aria-label={t("api_base_url")} className={inputClass} value={config.api.base_url} onChange={(e) => onChange("api", { ...config.api, base_url: e.target.value })} placeholder="https://api.example.com" />
                ) : (
                  <span className="max-w-[300px] truncate text-xs text-slate-500 dark:text-slate-400">{resolvePresetBaseUrl(selectedPreset, config.api.qwen_region) || config.api.base_url}</span>
                )}
              </Row>

              <Row label={t("api_text_model")}>
                {selectedPreset?.text_models.length ? (
                  <select aria-label={t("api_text_model")} className={selectClass} value={selectedPreset.text_models.includes(config.api.text_model) ? config.api.text_model : "__custom__"} onChange={(e) => onChange("api", { ...config.api, text_model: e.target.value === "__custom__" ? "" : e.target.value })}>
                    {selectedPreset.text_models.map((model) => <option key={model} value={model}>{model}</option>)}
                    <option value="__custom__">{t("api_provider_custom")}</option>
                  </select>
                ) : (
                  <input aria-label={t("api_text_model")} className={inputClass} value={config.api.text_model} onChange={(e) => onChange("api", { ...config.api, text_model: e.target.value })} placeholder="model-name" />
                )}
              </Row>
              {selectedPreset && !selectedPreset.text_models.includes(config.api.text_model) && (
                <Row label=""><input aria-label={`${t("api_text_model")} custom`} className={inputClass} value={config.api.text_model} onChange={(e) => onChange("api", { ...config.api, text_model: e.target.value })} placeholder="model-name" /></Row>
              )}

              <div className="mt-3 flex items-center gap-3">
                <button className="rounded bg-brand-indigo px-3 py-1.5 text-sm text-white hover:bg-indigo-600 disabled:opacity-50" onClick={() => void handleTest("text")} disabled={testing !== null || !apiTestAvailable(isLoading, config.api.api_key)}>
                  {testing === "text" ? t("api_testing_text") : t("api_test_text")}
                </button>
                {missingKeyReason(textKeyMissing)}
              </div>
              {resultLine(textResult, textError)}
            </>
          )}
        </section>

        <section className={cardClass} aria-labelledby="api-vision-card-title">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h3 id="api-vision-card-title" className="font-semibold text-slate-900 dark:text-slate-100">{t("api_vision_card")}</h3>
              <p
                data-testid="api-vision-summary"
                className={`mt-0.5 truncate text-xs ${qualityMode && !visionReady ? "text-amber-700 dark:text-amber-300" : "text-slate-500 dark:text-slate-400"}`}
              >
                {visionSummary}
              </p>
            </div>
            <button
              type="button"
              aria-expanded={visionOpen}
              aria-controls="api-vision-details"
              className="flex shrink-0 items-center gap-1 rounded px-2 py-1 text-xs text-slate-600 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-700"
              onClick={() => setVisionOpen((value) => !value)}
            >
              {visionOpen ? t("api_vision_collapse") : t("api_vision_expand")}
              <ChevronDown size={14} className={`transition-transform ${visionOpen ? "rotate-180" : ""}`} aria-hidden="true" />
            </button>
          </div>

          {/* Collapsed: the warning only matters when Quality mode depends on it. */}
          {!visionOpen && qualityMode && !separateVision && !qualityAvailable && unsupportedVision}

          {visionOpen && (
            <div id="api-vision-details" className="mt-3">
              <div className="mb-3 inline-flex rounded-lg bg-slate-200 p-1 dark:bg-slate-700" role="group">
                {(["follow_text", "separate"] as const).map((mode) => (
                  <button key={mode} className={`rounded-md px-3 py-1.5 text-xs ${config.api.vision.mode === mode ? "bg-white font-medium text-slate-900 shadow-sm dark:bg-slate-600 dark:text-white" : "text-slate-600 dark:text-slate-300"}`} onClick={() => onChange("api", { ...config.api, vision: { ...config.api.vision, mode } })}>
                    {mode === "follow_text" ? t("api_vision_follow") : t("api_vision_separate")}
                  </button>
                ))}
              </div>

              {separateVision ? (
                <>
                  <Row label={t("api_vision_provider")}>
                    <select aria-label={t("api_vision_provider")} className={selectClass} value={config.api.vision.provider} onChange={(e) => handleVisionProviderChange(e.target.value)}>
                      <ProviderOptions groups={groupPresets(visionPresets, region)} t={t} customLabel={t("api_provider_custom")} />
                    </select>
                  </Row>
                  {overseasNote(visionPreset)}
                  {config.api.vision.provider === "qwen" && (
                    <Row label={t("api_qwen_region")}>
                      <select aria-label={`${t("api_qwen_region")} vision`} className={selectClass} value={config.api.vision.qwen_region ?? "domestic"} onChange={(e) => onChange("api", { ...config.api, vision: { ...config.api.vision, qwen_region: e.target.value as "domestic" | "international", base_url: "" } })}>
                        <option value="domestic">{t("api_qwen_domestic")}</option>
                        <option value="international">{t("api_qwen_international")}</option>
                      </select>
                    </Row>
                  )}
                  <Row label={t("api_key_label")}>
                    <input aria-label={t("api_key_label")} type="password" className={keyInputClass} value={config.api.vision.api_key} onChange={(e) => onChange("api", { ...config.api, vision: { ...config.api.vision, api_key: e.target.value } })} placeholder={t("api_key_placeholder")} />
                    {keyLink(visionPreset)}
                    <button className={clearKeyClass} disabled={isLoading || !config.api.vision.api_key} onClick={async () => {
                      if (!confirm(t("api_clear_vision_key_confirm"))) return;
                      await clearApiKey("vision");
                      setVisionResult(null);
                    }}>{t("api_clear_key")}</button>
                  </Row>
                  <Row label={t("api_base_url")}>
                    {isCustomVision ? (
                      <input aria-label={`${t("api_base_url")} vision`} className={inputClass} value={config.api.vision.base_url} onChange={(e) => onChange("api", { ...config.api, vision: { ...config.api.vision, base_url: e.target.value } })} placeholder="https://api.example.com" />
                    ) : (
                      <span className="max-w-[300px] truncate text-xs text-slate-500 dark:text-slate-400">{resolvePresetBaseUrl(visionPreset, config.api.vision.qwen_region) || config.api.vision.base_url}</span>
                    )}
                  </Row>
                  <Row label={t("api_vision_model")}>
                    {visionPreset?.vlm_models.length ? (
                      <select aria-label={t("api_vision_model")} className={selectClass} value={config.api.vision.model} onChange={(e) => onChange("api", { ...config.api, vision: { ...config.api.vision, model: e.target.value } })}>
                        {visionPreset.vlm_models.map((model) => <option key={model} value={model}>{imageModelLabel(model, t)}</option>)}
                      </select>
                    ) : (
                      <input aria-label={t("api_vision_model")} className={inputClass} value={config.api.vision.model} onChange={(e) => onChange("api", { ...config.api, vision: { ...config.api.vision, model: e.target.value } })} placeholder={t("api_vision_placeholder")} />
                    )}
                  </Row>
                  {isCustomVision && (
                    <Row label={t("api_custom_vision")}><input type="checkbox" checked={config.api.vision.custom_supports_vision} onChange={(e) => onChange("api", { ...config.api, vision: { ...config.api.vision, custom_supports_vision: e.target.checked } })} /></Row>
                  )}
                </>
              ) : qualityAvailable ? (
                <Row label={t("api_vision_model")}>
                  {selectedPreset?.vlm_models.length ? (
                    <select aria-label={t("api_vision_model")} className={selectClass} value={visionProfile.model} onChange={(e) => onChange("api", { ...config.api, vlm_model: e.target.value })}>
                      {selectedPreset.vlm_models.map((model) => <option key={model} value={model}>{imageModelLabel(model, t)}</option>)}
                    </select>
                  ) : (
                    <input aria-label={t("api_vision_model")} className={inputClass} value={config.api.vlm_model} onChange={(e) => onChange("api", { ...config.api, vlm_model: e.target.value })} placeholder={t("api_vision_placeholder")} />
                  )}
                </Row>
              ) : (
                unsupportedVision
              )}

              <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">{t("api_vision_service_fallback")}</p>
              {(separateVision || qualityAvailable) && (
                <>
                  <div className="mt-3 flex items-center gap-3">
                    <button
                      className="rounded bg-brand-violet px-3 py-1.5 text-sm text-white hover:bg-violet-600 disabled:opacity-50"
                      onClick={() => void handleTest("vision")}
                      disabled={
                        testing !== null ||
                        !qualityAvailable ||
                        (visionIsTrial
                          ? isLoading || !hasTrialToken(config.api)
                          : !apiTestAvailable(isLoading, visionProfile.apiKey))
                      }
                    >
                      {testing === "vision" ? t("api_testing_vision") : t("api_test_vision")}
                    </button>
                    {qualityAvailable && missingKeyReason(visionKeyMissing)}
                  </div>
                  {resultLine(visionResult, visionError)}
                </>
              )}

              <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                <button className="underline" onClick={() => open("https://help.aliyun.com/zh/model-studio/vision-model/")}>{t("api_qwen_docs")}</button>
                <button className="underline" onClick={() => open("https://ai.google.dev/gemini-api/docs/models")}>{t("api_gemini_docs")}</button>
              </div>
            </div>
          )}
        </section>
      </div>

      <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">{t("api_key_note")}</p>
    </div>
  );
}

// ---- Hotkey capture helper ----

function formatHotkey(e: KeyboardEvent): string {
  if (["Control", "Alt", "Shift", "Meta"].includes(e.key)) return "";
  const parts: string[] = [];
  if (e.ctrlKey) parts.push("Ctrl");
  if (e.altKey) parts.push("Alt");
  if (e.shiftKey) parts.push("Shift");
  if (e.metaKey) parts.push("Super");
  let key = e.code;
  if (key.startsWith("Key")) key = key.slice(3);
  else if (key.startsWith("Digit")) key = key.slice(5);
  else if (key.startsWith("Numpad")) key = `Numpad${key.slice(6)}`;
  parts.push(key);
  return parts.join("+");
}

function HotkeyCapture({
  value,
  onChange,
}: {
  value: string;
  onChange: (key: string) => void;
}) {
  const { t } = useLangStore();
  const [recording, setRecording] = useState(false);

  useEffect(() => {
    if (!recording) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const key = formatHotkey(e);
      if (key) {
        onChange(key);
        setRecording(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown, { capture: true });
    return () => window.removeEventListener("keydown", handleKeyDown, { capture: true });
  }, [recording, onChange]);

  return (
    <button
      className={`text-sm rounded px-3 py-1 w-32 text-center transition-colors ${
        recording
          ? "bg-brand-indigo text-white ring-2 ring-indigo-400"
          : "bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600"
      }`}
      onClick={() => setRecording(true)}
      onBlur={() => setRecording(false)}
    >
      {recording ? t("trigger_hotkey_recording") : value || t("trigger_hotkey_click")}
    </button>
  );
}

export function AboutTab({ trialAvailable }: { trialAvailable: boolean }) {
  const { t } = useLangStore();
  return (
    <div>
      <SectionTitle>{t("about_section")}</SectionTitle>
      <div className="space-y-3 text-sm text-slate-600 dark:text-slate-300">
        <div className="flex items-center gap-3">
          <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-slate-100 dark:bg-slate-950/40">
            <img
              src={brandSignal}
              alt=""
              className="h-full w-full scale-[1.65]"
              aria-hidden="true"
            />
          </div>
          <div>
            <p className="font-semibold text-slate-900 dark:text-white">OverlayTrans v3.1.1</p>
            <p>{t("about_description")}</p>
          </div>
        </div>
        <p>{t("about_for")}</p>
        <div className="flex gap-3 flex-wrap">
          <button
            className="px-3 py-1.5 bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 rounded flex items-center gap-1.5"
            onClick={() => open(ABOUT_LINKS.repo)}
          >
            <ExternalLink size={14} />
            {t("about_github")}
          </button>
          <button
            className="px-3 py-1.5 bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 rounded flex items-center gap-1.5"
            onClick={() => open(ABOUT_LINKS.issues)}
          >
            <Bug size={14} />
            {t("about_issues")}
          </button>
          <button
            className="px-3 py-1.5 bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 rounded flex items-center gap-1.5"
            onClick={async () => {
              await invoke("show_onboarding_window");
            }}
          >
            <RotateCcw size={14} />
            {t("about_replay_onboarding")}
          </button>
        </div>
        <div className="text-xs text-slate-400 dark:text-slate-500 mt-4 space-y-1">
          <p>{t("about_tech_stack")}</p>
          <p>{t("about_ocr_v3")}</p>
          <p>{t("about_translation_v3")}</p>
          {trialAvailable && <p>{t("about_trial_model")}</p>}
          <p>{t("about_license")}</p>
        </div>
      </div>
    </div>
  );
}
