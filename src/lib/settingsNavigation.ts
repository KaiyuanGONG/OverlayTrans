import { invoke } from "@tauri-apps/api/core";
import { emit } from "@tauri-apps/api/event";

export const SETTINGS_TABS = ["trigger", "display", "capture", "translation", "api", "about"] as const;
export type SettingsTab = (typeof SETTINGS_TABS)[number];

/** Broadcast to an already open settings window. */
export const SETTINGS_TAB_EVENT = "overlaytrans-settings-tab";
/** Read by a settings window that is created after the request. */
const STORAGE_KEY = "overlaytrans_settings_tab";

// Error keys whose fix lives in the API tab. Kept as plain strings so keys
// added by the error mapping later still route without a type change here.
const API_ERROR_KEYS = new Set([
  "error_insufficient_balance",
  "error_region_unsupported",
  "error_model_not_found",
  "error_network_unreachable",
]);

// Free-trial errors that settings cannot fix: the text, the request rate or
// the translation service itself.
const TRIAL_ERRORS_WITHOUT_TAB = new Set([
  "error_trial_text_too_long",
  "error_trial_rate_limited",
  "error_trial_upstream",
  "error_trial_generic",
]);

export function isSettingsTab(value: unknown): value is SettingsTab {
  return typeof value === "string" && (SETTINGS_TABS as readonly string[]).includes(value);
}

/** The settings tab that can fix a mapped error, if there is one. */
export function settingsTabForError(errorKey: string): SettingsTab | undefined {
  if (errorKey === "error_ocr_language" || errorKey.startsWith("error_local_")) return "translation";
  if (errorKey.startsWith("error_trial_")) {
    return TRIAL_ERRORS_WITHOUT_TAB.has(errorKey) ? undefined : "api";
  }
  if (errorKey.startsWith("error_api_") || errorKey.startsWith("error_image_") || API_ERROR_KEYS.has(errorKey)) {
    return "api";
  }
  return undefined;
}

/** Shows the settings window, on the given tab when one is passed. */
export async function openSettings(tab?: SettingsTab): Promise<void> {
  if (tab) {
    try {
      localStorage.setItem(STORAGE_KEY, tab);
    } catch {
      // Storage can be unavailable; the event below still reaches an open window.
    }
    await emit(SETTINGS_TAB_EVENT, tab).catch(() => undefined);
  }
  await invoke("show_settings_window");
}

/** Returns and clears a tab requested before this settings window existed. */
export function takeRequestedSettingsTab(): SettingsTab | null {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    localStorage.removeItem(STORAGE_KEY);
    return isSettingsTab(value) ? value : null;
  } catch {
    return null;
  }
}
