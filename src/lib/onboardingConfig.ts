import type { ApiConfig, AppConfig, PresetInfo, UiRegion } from "@/types/config";

/** The choices on the onboarding setup step ("trial" only in builds that offer it). */
export type SetupKind = "key" | "trial" | "local" | "unchanged";

export type OnboardingSelection =
  | { kind: "unchanged" }
  | { kind: "local" }
  | { kind: "key"; preset: PresetInfo; apiKey: string }
  // The code is redeemed later in Settings, after the terms are accepted.
  | { kind: "trial"; preset: PresetInfo };

/** What the key form on the setup step currently holds. */
export interface KeyDraft {
  preset?: PresetInfo;
  apiKey: string;
}

/**
 * True when the saved config can already translate (an API key or Local
 * mode), so a replayed guide offers to keep it instead of starting over.
 */
export function hasExistingSetup(config: AppConfig, trialOffered = true): boolean {
  if (config.translation.mode === "local") return true;
  if (config.api.provider !== "trial" && config.api.api_key.trim()) return true;
  if (trialOffered && config.api.provider === "trial" && config.api.trial?.token?.trim()) return true;
  return (
    config.translation.mode === "quality" &&
    config.api.vision.mode === "separate" &&
    config.api.vision.provider !== "trial" &&
    config.api.vision.api_key.trim() !== ""
  );
}

export function defaultSetupKind(config: AppConfig): SetupKind {
  return hasExistingSetup(config) ? "unchanged" : "key";
}

/**
 * The text API profile after entering a key for a preset. Staying on the saved
 * provider only replaces the key, so models and the Qwen site are kept.
 */
export function apiWithKey(current: ApiConfig, preset: PresetInfo, apiKey: string): ApiConfig {
  const key = apiKey.trim();
  if (current.provider === preset.id) return { ...current, api_key: key };
  return {
    ...current,
    provider: preset.id,
    qwen_region: preset.id === "qwen" ? "domestic" : null,
    base_url: "",
    api_key: key,
    text_model: preset.default_text_model,
    vlm_model: preset.default_vlm_model,
    custom_supports_vision: false,
  };
}

function withRegion(config: AppConfig, region: UiRegion | undefined): AppConfig {
  if (!region) return config;
  return { ...config, ui: { ...config.ui, region } };
}

/** Config saved when the guide is finished with "开始使用". */
export function applyOnboardingSelection(
  current: AppConfig,
  selection: OnboardingSelection,
  region?: UiRegion,
): AppConfig {
  if (selection.kind === "unchanged") return withRegion(current, region);

  if (selection.kind === "local") {
    return withRegion(
      { ...current, translation: { ...current.translation, mode: "local" } },
      region,
    );
  }

  const { preset } = selection;
  // Quality mode still works when the text provider stays the same or the
  // image service is configured on its own; anything else falls back to Speed.
  const keepQuality =
    current.translation.mode === "quality" &&
    (current.api.provider === preset.id || current.api.vision.mode === "separate");
  const apiKey = selection.kind === "key" ? selection.apiKey : "";
  return withRegion(
    {
      ...current,
      translation: { ...current.translation, mode: keepQuality ? "quality" : "speed" },
      api: apiWithKey(current.api, preset, apiKey),
    },
    region,
  );
}

/**
 * Config saved when the guide is skipped. Skipping keeps the current setup,
 * but a key the user already typed is saved with the provider it was typed for.
 */
export function applyOnboardingSkip(
  current: AppConfig,
  draft: KeyDraft,
  region?: UiRegion,
): AppConfig {
  const key = draft.apiKey.trim();
  const typedNewKey =
    !!draft.preset &&
    key !== "" &&
    (key !== current.api.api_key.trim() || draft.preset.id !== current.api.provider);
  const next = typedNewKey && draft.preset
    ? { ...current, api: apiWithKey(current.api, draft.preset, key) }
    : current;
  return withRegion(next, region);
}
