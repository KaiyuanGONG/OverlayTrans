import { describe, expect, it } from "vitest";
import { DEFAULT_CONFIG, type AppConfig, type PresetInfo } from "@/types/config";
import {
  applyOnboardingSelection,
  applyOnboardingSkip,
  defaultSetupKind,
  hasExistingSetup,
} from "@/lib/onboardingConfig";

const qwenPreset: PresetInfo = {
  id: "qwen",
  label: "Qwen",
  base_url: "https://dashscope.aliyuncs.com/compatible-mode/v1",
  text_models: ["qwen3.6-flash"],
  vlm_models: ["qwen3-vl-flash"],
  default_text_model: "qwen3.6-flash",
  default_vlm_model: "qwen3-vl-flash",
  supports_vision: true,
  qwen_international_base_url: "https://dashscope-intl.aliyuncs.com/compatible-mode/v1",
};

const deepseekPreset: PresetInfo = {
  id: "deepseek",
  label: "DeepSeek",
  base_url: "https://api.deepseek.com",
  text_models: ["deepseek-flash"],
  vlm_models: [],
  default_text_model: "deepseek-flash",
  default_vlm_model: "",
  supports_vision: false,
};

function withConfig(patch: {
  api?: Partial<AppConfig["api"]>;
  vision?: Partial<AppConfig["api"]["vision"]>;
  mode?: AppConfig["translation"]["mode"];
}): AppConfig {
  return {
    ...DEFAULT_CONFIG,
    translation: { ...DEFAULT_CONFIG.translation, mode: patch.mode ?? DEFAULT_CONFIG.translation.mode },
    api: {
      ...DEFAULT_CONFIG.api,
      ...patch.api,
      vision: { ...DEFAULT_CONFIG.api.vision, ...patch.vision },
    },
  };
}

describe("hasExistingSetup", () => {
  it("is false for a fresh install, so the key option is preselected", () => {
    expect(hasExistingSetup(DEFAULT_CONFIG)).toBe(false);
    expect(defaultSetupKind(DEFAULT_CONFIG)).toBe("key");
  });

  it("offers to keep a saved key or Local mode", () => {
    expect(hasExistingSetup(withConfig({ api: { api_key: "sk-1" } }))).toBe(true);
    expect(hasExistingSetup(withConfig({ mode: "local" }))).toBe(true);
    expect(defaultSetupKind(withConfig({ mode: "local" }))).toBe("unchanged");
  });

  it("counts a separate image key only while Quality mode uses it", () => {
    const vision = { mode: "separate" as const, api_key: "img-key" };
    expect(hasExistingSetup(withConfig({ vision, mode: "quality" }))).toBe(true);
    expect(hasExistingSetup(withConfig({ vision, mode: "speed" }))).toBe(false);
  });

  it("ignores a key made of spaces", () => {
    expect(hasExistingSetup(withConfig({ api: { api_key: "   " } }))).toBe(false);
  });
});

describe("applyOnboardingSelection", () => {
  it("returns the saved config untouched when the user keeps it", () => {
    const current = withConfig({ api: { provider: "custom", base_url: "http://127.0.0.1:1234/v1" } });
    expect(applyOnboardingSelection(current, { kind: "unchanged" })).toBe(current);
  });

  it("switches to local mode without touching remote credentials", () => {
    const current = withConfig({ api: { provider: "gemini", api_key: "keep-me" } });
    const result = applyOnboardingSelection(current, { kind: "local" });

    expect(result.translation.mode).toBe("local");
    expect(result.api).toEqual(current.api);
  });

  it("applies the preset defaults and the trimmed key for a new provider", () => {
    const current = {
      ...withConfig({ api: { provider: "gemini", base_url: "https://old.example/v1" } }),
      display: { ...DEFAULT_CONFIG.display, font_size: 29 },
    };
    const result = applyOnboardingSelection(current, {
      kind: "key",
      preset: qwenPreset,
      apiKey: "  secret  ",
    });

    expect(result.translation.mode).toBe("speed");
    expect(result.api).toEqual({
      ...current.api,
      provider: "qwen",
      qwen_region: "domestic",
      base_url: "",
      api_key: "secret",
      text_model: qwenPreset.default_text_model,
      vlm_model: qwenPreset.default_vlm_model,
      custom_supports_vision: false,
    });
    expect(result.display.font_size).toBe(29);
  });

  it("only replaces the key when the provider stays the same", () => {
    const current = withConfig({
      api: { provider: "qwen", qwen_region: "international", text_model: "qwen3.7-plus", api_key: "old" },
      mode: "quality",
    });
    const result = applyOnboardingSelection(current, { kind: "key", preset: qwenPreset, apiKey: "new" });

    expect(result.api).toEqual({ ...current.api, api_key: "new" });
    expect(result.translation.mode).toBe("quality");
  });

  it("leaves Local mode when the user chooses an API key", () => {
    const current = withConfig({ mode: "local" });
    const result = applyOnboardingSelection(current, { kind: "key", preset: deepseekPreset, apiKey: "sk" });
    expect(result.translation.mode).toBe("speed");
  });

  it("drops Quality mode when the new text provider would also have to read images", () => {
    const current = withConfig({ api: { provider: "qwen" }, mode: "quality" });
    const result = applyOnboardingSelection(current, { kind: "key", preset: deepseekPreset, apiKey: "sk" });
    expect(result.translation.mode).toBe("speed");

    const separate = withConfig({ api: { provider: "qwen" }, vision: { mode: "separate" }, mode: "quality" });
    expect(
      applyOnboardingSelection(separate, { kind: "key", preset: deepseekPreset, apiKey: "sk" }).translation.mode,
    ).toBe("quality");
  });

  it("stores the region picked on the welcome step without touching the theme", () => {
    const current = { ...DEFAULT_CONFIG, ui: { theme: "dark" as const, region: "auto" as const } };
    const result = applyOnboardingSelection(current, { kind: "unchanged" }, "cn");
    expect(result.ui).toEqual({ theme: "dark", region: "cn" });
  });
});

describe("applyOnboardingSkip", () => {
  it("keeps everything when nothing was typed", () => {
    expect(applyOnboardingSkip(DEFAULT_CONFIG, { preset: deepseekPreset, apiKey: "  " })).toBe(DEFAULT_CONFIG);
  });

  it("saves a key the user already typed with its provider", () => {
    const result = applyOnboardingSkip(DEFAULT_CONFIG, { preset: qwenPreset, apiKey: " typed " });
    expect(result.api.provider).toBe("qwen");
    expect(result.api.api_key).toBe("typed");
    expect(result.api.text_model).toBe(qwenPreset.default_text_model);
    expect(result.translation).toEqual(DEFAULT_CONFIG.translation);
  });

  it("does not switch the translation mode while saving the typed key", () => {
    const current = withConfig({ mode: "local" });
    const result = applyOnboardingSkip(current, { preset: deepseekPreset, apiKey: "typed" });
    expect(result.translation.mode).toBe("local");
    expect(result.api.api_key).toBe("typed");
  });

  it("leaves a replayed setup alone when the form still shows the saved key", () => {
    const current = withConfig({
      api: { provider: "deepseek", api_key: "saved", text_model: "deepseek-pro" },
    });
    expect(applyOnboardingSkip(current, { preset: deepseekPreset, apiKey: "saved" })).toBe(current);
  });

  it("stores a region the user picked before skipping", () => {
    const result = applyOnboardingSkip(DEFAULT_CONFIG, { apiKey: "" }, "intl");
    expect(result.ui.region).toBe("intl");
    expect(result.api).toEqual(DEFAULT_CONFIG.api);
  });
});

describe("free trial", () => {
  const trialPreset: PresetInfo = {
    id: "trial",
    label: "免费试用（7 天体验）",
    base_url: "",
    text_models: ["deepseek-flash"],
    vlm_models: [],
    default_text_model: "deepseek-flash",
    default_vlm_model: "",
    supports_vision: false,
  };
  const credential = { token: "otk_test_000000000000000000000000000", token_id: "t_9b130ddfe9" };

  it("counts a redeemed trial as an existing setup", () => {
    const savedTrial = withConfig({ api: { provider: "trial", trial: credential } });
    expect(hasExistingSetup(savedTrial)).toBe(true);
    expect(hasExistingSetup(savedTrial, false)).toBe(false);
    expect(hasExistingSetup(withConfig({ api: { provider: "trial", trial: null } }))).toBe(false);
    // A credential kept after switching to another provider is not a setup.
    expect(hasExistingSetup(withConfig({ api: { provider: "deepseek", trial: credential } }))).toBe(false);
  });

  it("selects the trial as the text provider without a key", () => {
    const next = applyOnboardingSelection(
      withConfig({ api: { provider: "deepseek", api_key: "sk-old", trial: credential } }),
      { kind: "trial", preset: trialPreset },
    );
    expect(next.api).toMatchObject({
      provider: "trial",
      api_key: "",
      text_model: "deepseek-flash",
      vlm_model: "",
      trial: credential,
    });
    expect(next.translation.mode).toBe("speed");
  });
});
