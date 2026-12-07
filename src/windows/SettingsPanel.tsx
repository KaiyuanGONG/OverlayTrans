/**
 * SettingsPanel — themed settings window.
 * Groups: Trigger / Display / Capture / Translation / API / About
 *
 * Follows the app theme (system/light/dark). CaptureOverlay and TranslationPanel
 * are semi-transparent overlays on the game and intentionally keep dark glass style.
 */
import { type LangCode } from "@/i18n";
import {
  isSettingsTab,
  SETTINGS_TAB_EVENT,
  takeRequestedSettingsTab,
  type SettingsTab,
} from "@/lib/settingsNavigation";
import { fetchTrialAvailable } from "@/lib/trial";
import { useConfigStore } from "@/stores/configStore";
import { useLangStore } from "@/stores/langStore";
import { useThemeStore } from "@/stores/themeStore";
import type { AppConfig, PresetInfo, ThemeMode } from "@/types/config";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Info, Key, Keyboard, Languages, Palette, RotateCcw, Scissors } from "lucide-react";
import { useEffect, useState } from "react";
import { AboutTab } from "./settings/AboutTab";
import { ApiTab } from "./settings/ApiTab";
import { CaptureTab } from "./settings/CaptureTab";
import { DisplayTab } from "./settings/DisplayTab";
import { TranslationTab } from "./settings/TranslationTab";
import { TriggerTab } from "./settings/TriggerTab";

export { AboutTab, ApiTab, CaptureTab, TranslationTab, TriggerTab };

type Tab = SettingsTab;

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
    value: AppConfig[K],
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
        ) : (
          <>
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
              <TranslationTab
                config={config}
                onChange={handleChange}
                presets={presets}
                onOpenApi={() => setActiveTab("api")}
              />
            )}
            {activeTab === "api" && (
              <ApiTab config={config} onChange={handleChange} presets={presets} isLoading={isLoading} />
            )}
            {activeTab === "about" && <AboutTab trialAvailable={trialAvailable} />}
          </>
        )}
      </main>
    </div>
  );
}
