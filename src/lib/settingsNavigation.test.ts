import { beforeEach, describe, expect, it, vi } from "vitest";

const invokeMock = vi.hoisted(() => vi.fn());
const emitMock = vi.hoisted(() => vi.fn());
vi.mock("@tauri-apps/api/core", () => ({ invoke: invokeMock }));
vi.mock("@tauri-apps/api/event", () => ({ emit: emitMock }));

import {
  openSettings,
  SETTINGS_TAB_EVENT,
  settingsTabForError,
  takeRequestedSettingsTab,
} from "@/lib/settingsNavigation";

beforeEach(() => {
  invokeMock.mockReset().mockResolvedValue(null);
  emitMock.mockReset().mockResolvedValue(undefined);
  localStorage.clear();
});

describe("settingsTabForError", () => {
  it.each([
    ["error_api_key_missing", "api"],
    ["error_api_key_invalid", "api"],
    ["error_image_key_missing", "api"],
    ["error_insufficient_balance", "api"],
    ["error_region_unsupported", "api"],
    ["error_model_not_found", "api"],
    ["error_network_unreachable", "api"],
    ["error_ocr_language", "translation"],
    ["error_local_runtime", "translation"],
    ["error_trial_quota_exhausted", "api"],
    ["error_trial_budget_exhausted", "api"],
    ["error_trial_no_token", "api"],
    ["error_trial_token_invalid", "api"],
    ["error_trial_token_disabled", "api"],
    ["error_trial_network", "api"],
    ["error_trial_unavailable", "api"],
  ])("sends %s to the %s tab", (key, tab) => {
    expect(settingsTabForError(key)).toBe(tab);
  });

  it.each([
    "error_request_timeout",
    "error_service_unavailable",
    "error_translation_generic",
    "error_trial_text_too_long",
    "error_trial_rate_limited",
    "error_trial_upstream",
    "error_trial_generic",
  ])(
    "leaves %s on the current tab",
    (key) => {
      expect(settingsTabForError(key)).toBeUndefined();
    },
  );
});

describe("openSettings", () => {
  it("asks an open settings window to switch tab and remembers it for a new one", async () => {
    await openSettings("api");
    expect(emitMock).toHaveBeenCalledWith(SETTINGS_TAB_EVENT, "api");
    expect(invokeMock).toHaveBeenCalledWith("show_settings_window");
    expect(takeRequestedSettingsTab()).toBe("api");
    expect(takeRequestedSettingsTab()).toBeNull();
  });

  it("just shows the window when no tab is requested", async () => {
    await openSettings();
    expect(emitMock).not.toHaveBeenCalled();
    expect(invokeMock).toHaveBeenCalledWith("show_settings_window");
    expect(takeRequestedSettingsTab()).toBeNull();
  });

  it("ignores an unknown stored tab", () => {
    localStorage.setItem("overlaytrans_settings_tab", "nonsense");
    expect(takeRequestedSettingsTab()).toBeNull();
  });
});
