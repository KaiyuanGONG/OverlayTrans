import { ProviderOptions } from "@/components/ProviderOptions";
import { TrialSection } from "@/components/TrialSection";
import { fill, type I18nKeys } from "@/i18n";
import {
  apiTestAvailable,
  type ApiTestResult,
  qualityCapability,
  resolvedVisionProfile,
  resolvePresetBaseUrl,
  selectProviderConfig,
  selectVisionProviderConfig,
} from "@/lib/configContract";
import { groupPresets, needsOverseasNetwork, resolveRegion } from "@/lib/region";
import { hasTrialToken, openTrialPortal, TRIAL_PROVIDER_ID } from "@/lib/trial";
import { userFacingErrorKey } from "@/lib/userFacingError";
import { useConfigStore } from "@/stores/configStore";
import { useLangStore } from "@/stores/langStore";
import type { AppConfig, PresetInfo, UiRegion } from "@/types/config";
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-shell";
import { ChevronDown, ExternalLink, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { Row, type ChangeHandler } from "./shared";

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
  const trialOffered = presets.some((preset) => preset.id === TRIAL_PROVIDER_ID);
  // A trial saved by a build that had one; presets load after the first render.
  const trialUnavailable = isTrial && presets.length > 0 && !trialOffered;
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

      {(trialOffered || isTrial) && (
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
            {trialOffered && (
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
          {trialOffered && (
            <button
              type="button"
              className="inline-flex items-center gap-1 rounded-md border border-indigo-300 bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-100 dark:border-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-200 dark:hover:bg-indigo-900/60"
              onClick={() => {
                void openTrialPortal();
              }}
            >
              {t("trial_apply_btn")} ↗
            </button>
          )}
        </div>
      )}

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
            !trialOffered ? (
              trialUnavailable && (
                <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-950/25 dark:text-amber-200">
                  {t("error_trial_unavailable")}
                </p>
              )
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
