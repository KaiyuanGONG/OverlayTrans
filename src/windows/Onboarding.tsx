/**
 * Onboarding — four-step first-run guide.
 * Steps: Welcome (language, region) → Setup (API key or Local mode) → Usage → Done
 *
 * Laid out for the fixed 680x480 logical-pixel window: no step may need to
 * scroll, at 100 % or 150 % scaling. Theme-aware: follows system/light/dark.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { open } from "@tauri-apps/plugin-shell";
import { useConfigStore } from "@/stores/configStore";
import { useLangStore } from "@/stores/langStore";
import { useThemeStore } from "@/stores/themeStore";
import { fill, type I18nKeys, type LangCode } from "@/i18n";
import type { AppConfig, PresetInfo, ProviderId } from "@/types/config";
import type { ApiTestResult } from "@/lib/configContract";
import {
  apiWithKey,
  applyOnboardingSelection,
  applyOnboardingSkip,
  defaultSetupKind,
  hasExistingSetup,
  type OnboardingSelection,
  type SetupKind,
} from "@/lib/onboardingConfig";
import {
  groupPresets,
  needsOverseasNetwork,
  orderedPresets,
  resolveRegion,
  type ResolvedRegion,
} from "@/lib/region";
import { userFacingErrorKey } from "@/lib/userFacingError";
import { hasTrialToken, openTrialPortal, presetLabel, TRIAL_PROVIDER_ID, extractInviteCode } from "@/lib/trial";
import { getTrialPrivacy, getTrialTerms } from "@/lib/trialTerms";
import { LegalText } from "@/components/TrialSection";
import { ProviderOptions } from "@/components/ProviderOptions";
import brandSignal from "@/assets/brand/chameleon-signal.svg";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CircleAlert,
  CircleCheck,
  ExternalLink,
  Gift,
  HardDrive,
  KeyRound,
  Monitor,
  Rocket,
  RotateCcw,
  TriangleAlert,
} from "lucide-react";

type Translate = (key: I18nKeys) => string;

type TestState =
  | { status: "idle" }
  | { status: "testing" }
  | { status: "ok"; latencyMs: number }
  | { status: "error"; messageKey: I18nKeys };

const TOTAL_STEPS = 4;
const LAST_STEP = TOTAL_STEPS - 1;

export default function Onboarding() {
  const { config, loadConfig, redeemTrial } = useConfigStore();
  const { t, lang, setLang } = useLangStore();
  const { initFromConfig } = useThemeStore();

  const [step, setStep] = useState(0);
  const [presets, setPresets] = useState<PresetInfo[]>([]);
  const [region, setRegion] = useState<ResolvedRegion>(() => resolveRegion(config.ui?.region));
  const [regionTouched, setRegionTouched] = useState(false);
  const [setupKind, setSetupKind] = useState<SetupKind>("key");
  const [providerId, setProviderId] = useState<ProviderId | null>(null);
  const [apiKey, setApiKey] = useState("");
  // True while the key field shows the key saved for the saved provider.
  const [keyIsSaved, setKeyIsSaved] = useState(false);
  const [test, setTest] = useState<TestState>({ status: "idle" });
  const testRun = useRef(0);
  const keyDrafts = useRef<Partial<Record<ProviderId, string>>>({});
  const [inviteCode, setInviteCode] = useState("");
  const [inviteAgreed, setInviteAgreed] = useState(false);
  const [redeeming, setRedeeming] = useState(false);
  const [inviteError, setInviteError] = useState<I18nKeys | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);

  const resetForm = useCallback((current: AppConfig) => {
    testRun.current += 1;
    keyDrafts.current = {};
    setStep(0);
    setRegion(resolveRegion(current.ui?.region));
    setRegionTouched(false);
    setSetupKind(defaultSetupKind(current));
    // Only providers with an API key belong in the key form.
    const savedProvider =
      current.api.provider === "custom" || current.api.provider === TRIAL_PROVIDER_ID
        ? null
        : current.api.provider;
    setProviderId(savedProvider);
    setApiKey(savedProvider ? current.api.api_key : "");
    setKeyIsSaved(Boolean(savedProvider && current.api.api_key));
    setTest({ status: "idle" });
    setInviteCode("");
    setInviteAgreed(false);
    setRedeeming(false);
    setInviteError(null);
    setSaving(false);
    setSaveFailed(false);
  }, []);

  const reload = useCallback(async () => {
    await loadConfig();
    resetForm(useConfigStore.getState().config);
  }, [loadConfig, resetForm]);

  useEffect(() => {
    void reload();
    void invoke<PresetInfo[]>("get_presets")
      .then((items) => setPresets(items.filter((item) => item.id !== "custom")))
      .catch((error) => console.error("Failed to load provider presets:", error));
  }, []);

  useEffect(() => {
    initFromConfig(config.ui?.theme ?? "system");
  }, [config.ui?.theme, initFromConfig]);

  useEffect(() => {
    const unlisten = listen("onboarding-replay-requested", () => {
      void reload();
    });
    return () => {
      void unlisten.then((dispose) => dispose());
    };
  }, [reload]);

  // The trial needs no key; it is a choice of its own when the build offers it.
  const keyPresets = presets.filter((preset) => preset.id !== TRIAL_PROVIDER_ID);
  const trialPreset = presets.find((preset) => preset.id === TRIAL_PROVIDER_ID);

  // A saved key only belongs in the form while its provider is on the list.
  useEffect(() => {
    if (keyIsSaved && keyPresets.length > 0 && !keyPresets.some((preset) => preset.id === providerId)) {
      setApiKey("");
      setKeyIsSaved(false);
    }
  }, [keyIsSaved, presets, providerId]);

  const canKeep = hasExistingSetup(config, !!trialPreset);
  const kind: SetupKind =
    (setupKind === "unchanged" && !canKeep) || (setupKind === "trial" && !trialPreset) ? "key" : setupKind;
  const groups = groupPresets(keyPresets, region);
  const choices = orderedPresets(keyPresets, region);
  const selectedPreset = choices.find((preset) => preset.id === providerId) ?? choices[0];
  const hotkey = config.trigger.hotkey || "F8";

  const selection = (): OnboardingSelection => {
    if (kind === "local") return { kind: "local" };
    if (kind === "trial") return trialPreset ? { kind: "trial", preset: trialPreset } : { kind: "unchanged" };
    if (kind === "unchanged" || !selectedPreset) return { kind: "unchanged" };
    return { kind: "key", preset: selectedPreset, apiKey };
  };

  const resetTest = () => {
    testRun.current += 1;
    setTest({ status: "idle" });
  };

  const changeProvider = (next: ProviderId) => {
    if (next === selectedPreset?.id) return;
    if (selectedPreset && !keyIsSaved) {
      keyDrafts.current[selectedPreset.id] = apiKey;
    }
    setProviderId(next);
    resetTest();
    const draft = keyDrafts.current[next];
    if (draft !== undefined) {
      setApiKey(draft);
      setKeyIsSaved(false);
      return;
    }
    const saved = useConfigStore.getState().config.api;
    if (next === saved.provider && saved.api_key) {
      setApiKey(saved.api_key);
      setKeyIsSaved(true);
      return;
    }
    setApiKey("");
    setKeyIsSaved(false);
  };

  const changeKey = (value: string) => {
    if (selectedPreset) {
      keyDrafts.current[selectedPreset.id] = value;
    }
    setApiKey(value);
    setKeyIsSaved(false);
    resetTest();
  };

  const redeemInvite = async () => {
    const code = extractInviteCode(inviteCode);
    if (!code || !inviteAgreed || redeeming) return;
    setRedeeming(true);
    setInviteError(null);
    try {
      await redeemTrial(code);
      setInviteCode("");
    } catch (error) {
      console.error("Failed to redeem invite in onboarding:", error);
      setInviteError(userFacingErrorKey(error, "api_text"));
    } finally {
      setRedeeming(false);
    }
  };

  const runTest = async () => {
    if (!selectedPreset || !apiKey.trim()) return;
    const run = ++testRun.current;
    setTest({ status: "testing" });
    // Test exactly the profile that "开始使用" would save.
    const api = apiWithKey(useConfigStore.getState().config.api, selectedPreset, apiKey);
    try {
      const result = await invoke<ApiTestResult>("test_api_text", { api });
      if (run === testRun.current) setTest({ status: "ok", latencyMs: result.latency_ms });
    } catch (error) {
      console.error("API test failed:", error);
      if (run === testRun.current) {
        setTest({ status: "error", messageKey: userFacingErrorKey(error, "api_text") });
      }
    }
  };

  const finish = async (how: "finish" | "skip" | "close") => {
    if (saving) return;
    setSaving(true);
    setSaveFailed(false);
    try {
      const current = useConfigStore.getState().config;
      const pickedRegion = regionTouched ? region : undefined;
      const next = how === "finish"
        ? applyOnboardingSelection(current, selection(), pickedRegion)
        : applyOnboardingSkip(
            current,
            // Only a key typed in this session counts; the prefilled one is already saved.
            { preset: selectedPreset, apiKey: keyIsSaved ? "" : apiKey },
            pickedRegion,
          );
      if (next !== current) await invoke("set_config", { config: next });
      await invoke("set_onboarding_completed", { completed: true });
      await invoke("show_main_windows");
      await invoke("apply_startup_mode");
      await getCurrentWindow().hide();
    } catch (error) {
      console.error("Failed to finish onboarding:", error);
      if (how === "close") {
        await getCurrentWindow().hide().catch(() => undefined);
      } else {
        setSaveFailed(true);
      }
    } finally {
      setSaving(false);
    }
  };

  // Closing the window counts as skipping, so a typed key is not lost.
  const finishRef = useRef(finish);
  finishRef.current = finish;
  useEffect(() => {
    const unlisten = getCurrentWindow().onCloseRequested((event) => {
      event.preventDefault();
      void finishRef.current("close");
    });
    return () => {
      void unlisten.then((dispose) => dispose());
    };
  }, []);

  const isLast = step === LAST_STEP;

  return (
    <div className="flex h-screen flex-col bg-white font-microsoft-yahei text-slate-900 select-none dark:bg-slate-900 dark:text-slate-100">
      <header
        className="flex h-14 shrink-0 items-center gap-3 px-6 text-white"
        style={{ background: "linear-gradient(135deg, #22D3EE 0%, #6366F1 50%, #A855F7 100%)" }}
      >
        <div className="h-9 w-9 shrink-0 overflow-hidden rounded-lg bg-slate-950/20 shadow">
          <img src={brandSignal} alt="" aria-hidden="true" className="h-full w-full scale-[1.65]" />
        </div>
        <span className="text-base font-bold drop-shadow-sm">OverlayTrans</span>
        <span className="ml-auto text-xs font-medium text-white/90">
          {t("ob_step")} {step + 1} {t("ob_of")} {TOTAL_STEPS}
        </span>
      </header>

      <div className="h-1 w-full shrink-0 bg-slate-200 dark:bg-slate-800">
        <div
          className="h-1 transition-all duration-300"
          style={{
            width: `${((step + 1) / TOTAL_STEPS) * 100}%`,
            background: "linear-gradient(90deg, #22D3EE, #6366F1, #A855F7)",
          }}
        />
      </div>

      <main data-testid="onboarding-content" className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
        {step === 0 && (
          <WelcomeStep
            lang={lang}
            setLang={setLang}
            region={region}
            setRegion={(next) => {
              setRegion(next);
              setRegionTouched(true);
            }}
            t={t}
          />
        )}
        {step === 1 && (
          <SetupStep
            t={t}
            lang={lang}
            kind={kind}
            setKind={setSetupKind}
            canKeep={canKeep}
            trialOffered={!!trialPreset}
            keepSummary={serviceSummary(config, presets, t)}
            groups={groups}
            preset={selectedPreset}
            model={selectedPreset ? apiWithKey(config.api, selectedPreset, apiKey).text_model : ""}
            region={region}
            onProvider={changeProvider}
            apiKey={apiKey}
            onKey={changeKey}
            test={test}
            onTest={() => void runTest()}
            trialRedeemed={hasTrialToken(config.api)}
            trialTokenId={config.api.trial?.token_id ?? null}
            inviteCode={inviteCode}
            onInviteCode={setInviteCode}
            inviteAgreed={inviteAgreed}
            onInviteAgreed={setInviteAgreed}
            redeeming={redeeming}
            inviteError={inviteError}
            onRedeemInvite={() => void redeemInvite()}
          />
        )}
        {step === 2 && <UsageStep t={t} hotkey={hotkey} />}
        {step === 3 && (
          <DoneStep
            t={t}
            hotkey={hotkey}
            kind={kind}
            hasKey={apiKey.trim() !== ""}
            trialRedeemed={hasTrialToken(config.api)}
            testError={kind === "key" && test.status === "error" ? test.messageKey : null}
            service={
              kind === "unchanged"
                ? serviceSummary(config, presets, t)
                : kind === "local"
                ? t("mode_local")
                : kind === "trial" && trialPreset
                ? `${presetLabel(trialPreset, t)} · ${trialPreset.default_text_model}`
                : selectedPreset
                ? `${selectedPreset.label} · ${apiWithKey(config.api, selectedPreset, apiKey).text_model}`
                : ""
            }
          />
        )}
      </main>

      <footer className="flex shrink-0 items-center justify-between gap-3 border-t border-slate-200 px-6 py-3 dark:border-slate-800">
        {isLast ? (
          <span />
        ) : (
          <button
            type="button"
            className="text-sm text-slate-500 transition-colors hover:text-slate-800 disabled:opacity-50 dark:text-slate-400 dark:hover:text-slate-200"
            disabled={saving}
            onClick={() => void finish("skip")}
          >
            {t("ob_skip")}
          </button>
        )}
        <div className="flex items-center gap-2">
          {saveFailed && (
            <span role="alert" className="text-xs text-rose-600 dark:text-rose-300">
              {t("ob_save_failed")}
            </span>
          )}
          {step > 0 && (
            <button
              type="button"
              className="flex items-center gap-1 rounded-lg bg-slate-200 px-4 py-1.5 text-sm transition-colors hover:bg-slate-300 dark:bg-slate-700 dark:hover:bg-slate-600"
              onClick={() => setStep((current) => current - 1)}
            >
              <ArrowLeft size={14} aria-hidden="true" />
              {t("ob_prev")}
            </button>
          )}
          {isLast ? (
            <button
              type="button"
              className="flex items-center gap-1.5 rounded-lg px-5 py-1.5 text-sm font-semibold text-white transition-opacity disabled:opacity-60"
              style={{ background: "linear-gradient(135deg, #6366F1, #A855F7)" }}
              disabled={saving}
              onClick={() => void finish("finish")}
            >
              <Rocket size={14} aria-hidden="true" />
              {t("ob_start")}
            </button>
          ) : (
            <button
              type="button"
              className="flex items-center gap-1 rounded-lg bg-brand-indigo px-4 py-1.5 text-sm text-white transition-colors hover:bg-indigo-600"
              onClick={() => setStep((current) => current + 1)}
            >
              {t("ob_next")}
              <ArrowRight size={14} aria-hidden="true" />
            </button>
          )}
        </div>
      </footer>
    </div>
  );
}

/** "DeepSeek · deepseek-flash" for the saved config, or the Local mode name. */
function serviceSummary(config: AppConfig, presets: PresetInfo[], t: Translate): string {
  if (config.translation.mode === "local") return t("mode_local");
  const preset = presets.find((candidate) => candidate.id === config.api.provider);
  const provider = preset ? presetLabel(preset, t) : t("api_provider_custom_short");
  return config.api.text_model ? `${provider} · ${config.api.text_model}` : provider;
}

const choiceBase =
  "rounded-lg border text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-indigo";
const choiceOn =
  "border-brand-indigo bg-brand-indigo/10 text-indigo-700 dark:border-indigo-400 dark:bg-brand-indigo/20 dark:text-indigo-200";
const choiceOff =
  "border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-slate-600";

// ---- Step 1: Welcome, language and region ----

function WelcomeStep({
  lang,
  setLang,
  region,
  setRegion,
  t,
}: {
  lang: LangCode;
  setLang: (lang: LangCode) => void;
  region: ResolvedRegion;
  setRegion: (region: ResolvedRegion) => void;
  t: Translate;
}) {
  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold">{t("ob_welcome_title")}</h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{t("ob_welcome_desc")}</p>
        </div>
        <div className="flex shrink-0 gap-1">
          {(["zh", "en"] as LangCode[]).map((code) => (
            <button
              key={code}
              type="button"
              aria-pressed={lang === code}
              onClick={() => setLang(code)}
              className={`rounded px-3 py-1 text-xs transition-colors ${
                lang === code
                  ? "bg-brand-indigo text-white"
                  : "bg-slate-200 text-slate-600 hover:text-slate-900 dark:bg-slate-700 dark:text-slate-300 dark:hover:text-white"
              }`}
            >
              {code === "zh" ? "中文" : "EN"}
            </button>
          ))}
        </div>
      </div>

      <section aria-labelledby="ob-region-label">
        <p id="ob-region-label" className="text-sm font-medium">
          {t("ob_region_label")}
        </p>
        <div role="radiogroup" aria-labelledby="ob-region-label" className="mt-2 grid grid-cols-2 gap-2">
          {(["cn", "intl"] as const).map((code) => (
            <button
              key={code}
              type="button"
              role="radio"
              aria-checked={region === code}
              className={`${choiceBase} flex items-center gap-2 px-3 py-2 text-sm ${region === code ? choiceOn : choiceOff}`}
              onClick={() => setRegion(code)}
            >
              <span
                aria-hidden="true"
                className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                  region === code ? "border-brand-indigo bg-brand-indigo" : "border-slate-400 dark:border-slate-500"
                }`}
              >
                {region === code && <span className="h-1.5 w-1.5 rounded-full bg-white" />}
              </span>
              {t(code === "cn" ? "region_cn" : "region_intl")}
            </button>
          ))}
        </div>
        <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">{t("ob_region_hint")}</p>
      </section>

      <ul className="space-y-2">
        {(["ob_welcome_f1", "ob_welcome_f2", "ob_welcome_f4"] as const).map((key) => (
          <li key={key} className="flex gap-2 text-sm text-slate-700 dark:text-slate-300">
            <Check size={16} className="mt-0.5 shrink-0 text-brand-indigo dark:text-indigo-400" aria-hidden="true" />
            <span>{t(key)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ---- Step 2: Translation service ----

function SetupStep({
  t,
  lang,
  kind,
  setKind,
  canKeep,
  trialOffered,
  keepSummary,
  groups,
  preset,
  model,
  region,
  onProvider,
  apiKey,
  onKey,
  test,
  onTest,
  trialRedeemed,
  trialTokenId,
  inviteCode,
  onInviteCode,
  inviteAgreed,
  onInviteAgreed,
  redeeming,
  inviteError,
  onRedeemInvite,
}: {
  t: Translate;
  lang: LangCode;
  kind: SetupKind;
  setKind: (kind: SetupKind) => void;
  canKeep: boolean;
  trialOffered: boolean;
  keepSummary: string;
  groups: ReturnType<typeof groupPresets>;
  preset: PresetInfo | undefined;
  model: string;
  region: ResolvedRegion;
  onProvider: (id: ProviderId) => void;
  apiKey: string;
  onKey: (value: string) => void;
  test: TestState;
  onTest: () => void;
  trialRedeemed: boolean;
  trialTokenId: string | null;
  inviteCode: string;
  onInviteCode: (value: string) => void;
  inviteAgreed: boolean;
  onInviteAgreed: (agreed: boolean) => void;
  redeeming: boolean;
  inviteError: I18nKeys | null;
  onRedeemInvite: () => void;
}) {
  const options: { kind: SetupKind; icon: ReactNode; title: I18nKeys; desc: I18nKeys }[] = [
    { kind: "key", icon: <KeyRound size={15} />, title: "ob_setup_key", desc: "ob_setup_key_desc" },
  ];
  if (trialOffered) {
    options.push({ kind: "trial", icon: <Gift size={15} />, title: "ob_setup_trial", desc: "ob_setup_trial_desc" });
  }
  options.push({ kind: "local", icon: <HardDrive size={15} />, title: "ob_setup_local", desc: "ob_setup_local_desc" });
  if (canKeep) {
    options.push({ kind: "unchanged", icon: <RotateCcw size={15} />, title: "ob_setup_unchanged", desc: "ob_setup_unchanged_desc" });
  }
  const keyUrl = preset?.key_url;
  const hasKey = apiKey.trim() !== "";
  const fieldClass =
    "rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm outline-none focus:border-brand-indigo focus:ring-2 focus:ring-brand-indigo/30 dark:border-slate-600 dark:bg-slate-800";

  return (
    <div className="space-y-3">
      <h2 className="text-xl font-bold" id="ob-setup-title">
        {t("ob_setup_title")}
      </h2>

      <div
        role="radiogroup"
        aria-labelledby="ob-setup-title"
        className={`grid gap-2 ${
          options.length === 4 ? "grid-cols-4" : options.length === 3 ? "grid-cols-3" : "grid-cols-2"
        }`}
      >
        {options.map((option) => (
          <button
            key={option.kind}
            type="button"
            role="radio"
            aria-checked={kind === option.kind}
            className={`${choiceBase} px-3 py-2 ${kind === option.kind ? choiceOn : choiceOff}`}
            onClick={() => setKind(option.kind)}
          >
            <span className="flex items-center gap-1.5 text-sm font-medium">
              <span aria-hidden="true" className="shrink-0">{option.icon}</span>
              {t(option.title)}
            </span>
            <span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">{t(option.desc)}</span>
          </button>
        ))}
      </div>

      {kind === "key" && (
        <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/60">
          <div className="flex items-center gap-3">
            <label htmlFor="onboarding-provider" className="w-16 shrink-0 text-sm text-slate-600 dark:text-slate-300">
              {t("ob_setup_provider")}
            </label>
            <select
              id="onboarding-provider"
              value={preset?.id ?? ""}
              onChange={(event) => onProvider(event.target.value as ProviderId)}
              className={`${fieldClass} w-64`}
            >
              <ProviderOptions groups={groups} t={t} />
            </select>
            {keyUrl && (
              <button
                type="button"
                className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-indigo-600 hover:underline dark:text-indigo-300"
                onClick={() => void open(keyUrl)}
              >
                {t("api_get_key")}
                <ExternalLink size={13} aria-hidden="true" />
              </button>
            )}
          </div>
          {model && (
            <p className="pl-[76px] text-xs text-slate-500 dark:text-slate-400">{fill(t("ob_setup_model"), { model })}</p>
          )}
          {needsOverseasNetwork(preset, region) && (
            <p className="flex items-start gap-1.5 pl-[76px] text-xs text-amber-700 dark:text-amber-300">
              <TriangleAlert size={13} className="mt-px shrink-0" aria-hidden="true" />
              {t("region_unreachable_note")}
            </p>
          )}
          <div className="flex items-center gap-3">
            <label htmlFor="onboarding-api-key" className="w-16 shrink-0 text-sm text-slate-600 dark:text-slate-300">
              {t("api_key_label")}
            </label>
            <input
              id="onboarding-api-key"
              type="password"
              value={apiKey}
              onChange={(event) => onKey(event.target.value)}
              className={`${fieldClass} min-w-0 flex-1`}
              placeholder={t("api_key_placeholder")}
              autoComplete="off"
              spellCheck={false}
            />
            <button
              type="button"
              className="shrink-0 rounded-lg bg-brand-indigo px-3 py-1.5 text-sm text-white transition-colors hover:bg-indigo-600 disabled:cursor-not-allowed disabled:opacity-50"
              disabled={!hasKey || test.status === "testing"}
              title={hasKey ? undefined : t("api_test_needs_key")}
              onClick={onTest}
            >
              {test.status === "testing" ? t("ob_testing") : t("ob_test")}
            </button>
          </div>
          <div className="min-h-[18px] pl-[76px] text-xs" aria-live="polite">
            {!hasKey ? (
              <span className="text-slate-500 dark:text-slate-400">{t("api_test_needs_key")}</span>
            ) : test.status === "ok" ? (
              <span className="flex flex-wrap items-center gap-2 text-emerald-700 dark:text-emerald-400">
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 font-medium text-emerald-700 dark:text-emerald-300">
                  <CircleCheck size={12} aria-hidden="true" />
                  ✓ {fill(t("api_test_ready_badge"), { ms: test.latencyMs })}
                </span>
                <span>{fill(t("ob_test_ok"), { ms: test.latencyMs })}</span>
              </span>
            ) : test.status === "error" ? (
              <span className="flex items-start gap-1.5 text-rose-700 dark:text-rose-300">
                <CircleAlert size={13} className="mt-px shrink-0" aria-hidden="true" />
                {t(test.messageKey)}
              </span>
            ) : null}
          </div>
          {trialOffered && (
            <div className="mt-1 flex flex-wrap items-center justify-between gap-2 rounded-md border border-indigo-200/80 bg-indigo-50/80 px-2.5 py-1.5 text-xs dark:border-indigo-700/60 dark:bg-indigo-950/35">
              <span className="text-slate-700 dark:text-slate-200">{t("trial_no_key_prompt")}</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  className="inline-flex items-center gap-1 font-semibold text-indigo-700 hover:underline dark:text-indigo-300"
                  onClick={() => {
                    void openTrialPortal();
                  }}
                >
                  {t("trial_apply_btn")}
                  <ExternalLink size={12} aria-hidden="true" />
                </button>
                <span className="text-slate-300 dark:text-slate-600">/</span>
                <button
                  type="button"
                  className="text-indigo-700 hover:underline dark:text-indigo-300"
                  onClick={() => setKind("trial")}
                >
                  {t("trial_enter_code_link")}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {kind === "trial" && (
        <div className="space-y-2 rounded-lg border border-indigo-500/30 bg-indigo-500/10 p-3 text-xs text-indigo-950 dark:text-indigo-100">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm">{t("ob_setup_trial_hint")}</p>
            <button
              type="button"
              className="inline-flex shrink-0 items-center gap-1 rounded bg-brand-indigo px-2.5 py-1 text-xs font-medium text-white hover:bg-indigo-600"
              onClick={() => {
                void openTrialPortal();
              }}
            >
              {t("trial_apply_btn")}
              <ExternalLink size={12} aria-hidden="true" />
            </button>
          </div>
          {trialRedeemed ? (
            <p className="flex items-center gap-1.5 font-medium text-emerald-700 dark:text-emerald-300">
              <CircleCheck size={14} aria-hidden="true" />
              {t("trial_token_id")} <span className="font-mono">{trialTokenId}</span>
            </p>
          ) : (
            <div className="space-y-1.5 pt-1">
              <div className="flex items-center gap-2">
                <input
                  aria-label={t("trial_code_label")}
                  className={`${fieldClass} min-w-0 flex-1 font-mono text-xs`}
                  value={inviteCode}
                  placeholder={t("trial_paste_placeholder")}
                  onChange={(event) => onInviteCode(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") onRedeemInvite();
                  }}
                />
                <button
                  type="button"
                  className="shrink-0 rounded-lg bg-brand-indigo px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-600 disabled:opacity-50"
                  disabled={!inviteAgreed || !extractInviteCode(inviteCode) || redeeming}
                  onClick={onRedeemInvite}
                >
                  {redeeming ? t("trial_redeeming") : t("trial_redeem")}
                </button>
              </div>
              <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={inviteAgreed}
                  onChange={(event) => onInviteAgreed(event.target.checked)}
                />
                <span>{t("trial_consent_agree")}</span>
              </label>
              <details className="text-[11px] text-slate-600 dark:text-slate-300">
                <summary className="cursor-pointer text-indigo-700 hover:underline dark:text-indigo-300">
                  {t("trial_consent_full")}
                </summary>
                <div className="mt-1.5 max-h-36 space-y-3 overflow-y-auto rounded border border-slate-200 bg-white/80 p-2 dark:border-slate-700 dark:bg-slate-900/60">
                  <LegalText document={getTrialTerms(lang)} lang={lang} />
                  <LegalText document={getTrialPrivacy(lang)} lang={lang} />
                </div>
              </details>
              {inviteError && (
                <p role="alert" className="text-xs text-rose-600 dark:text-rose-300">
                  {t(inviteError)}
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {kind === "local" && (
        <p className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-800 dark:text-emerald-200">
          {t("ob_setup_local_hint")}
        </p>
      )}

      {kind === "unchanged" && (
        <p className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-200">
          {fill(t("ob_setup_unchanged_hint"), { service: keepSummary })}
        </p>
      )}
    </div>
  );
}

// ---- Step 3: Usage ----

function UsageStep({ t, hotkey }: { t: Translate; hotkey: string }) {
  return (
    <div className="space-y-3">
      <h2 className="text-xl font-bold">{t("ob_usage_title")}</h2>
      <StepCard number="1" title={t("ob_usage_step1")} sub={t("ob_usage_step1b")} />
      <StepCard number="2" title={fill(t("ob_usage_step2"), { hotkey })} sub={t("ob_usage_step2b")} />
      <p className="flex items-start gap-2 rounded-lg border border-amber-300/70 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/30 dark:text-amber-200">
        <Monitor size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
        {t("ob_usage_warn")}
      </p>
    </div>
  );
}

function StepCard({ number, title, sub }: { number: string; title: string; sub: string }) {
  return (
    <div className="flex gap-3 rounded-lg bg-slate-100 p-3 dark:bg-slate-800">
      <span
        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
        style={{ background: "linear-gradient(135deg, #6366F1, #A855F7)" }}
      >
        {number}
      </span>
      <div>
        <p className="text-sm font-medium">{title}</p>
        <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">{sub}</p>
      </div>
    </div>
  );
}

// ---- Step 4: Done ----

function DoneStep({
  t,
  hotkey,
  kind,
  hasKey,
  trialRedeemed,
  testError,
  service,
}: {
  t: Translate;
  hotkey: string;
  kind: SetupKind;
  hasKey: boolean;
  trialRedeemed: boolean;
  /** Mapped error of a failed key test on the setup step. */
  testError: I18nKeys | null;
  service: string;
}) {
  const [localReady, setLocalReady] = useState<boolean | null>(null);

  useEffect(() => {
    if (kind !== "local") return;
    let active = true;
    invoke<{ model_state: string }>("get_local_status")
      .then((status) => active && setLocalReady(status.model_state === "ready"))
      .catch(() => active && setLocalReady(false));
    return () => {
      active = false;
    };
  }, [kind]);

  const reminder: string | null =
    kind === "key" && !hasKey
      ? t("ob_done_no_key")
      : kind === "trial" && !trialRedeemed
      ? t("ob_done_trial_code")
      : testError
      ? fill(t("ob_done_test_failed"), { reason: t(testError) })
      : kind === "local" && localReady === false
      ? t("ob_done_need_model")
      : null;
  // Wait for the model check instead of flashing "ready" first.
  const checking = kind === "local" && localReady === null;

  return (
    <div className="space-y-3">
      <h2 className="text-xl font-bold">{t("ob_done_title")}</h2>
      <p className="text-sm text-slate-700 dark:text-slate-300">{fill(t("ob_done_desc"), { hotkey })}</p>

      {reminder ? (
        <p
          role="status"
          className="flex items-start gap-2 rounded-lg border border-amber-300/70 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/30 dark:text-amber-200"
        >
          <TriangleAlert size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          {reminder}
        </p>
      ) : (
        service && !checking && (
          <p className="flex items-center gap-2 text-sm text-emerald-700 dark:text-emerald-400">
            <CircleCheck size={16} className="shrink-0" aria-hidden="true" />
            {fill(t("ob_done_service"), { service })}
          </p>
        )
      )}

      <ul className="space-y-1.5 rounded-lg bg-slate-100 p-3 text-sm text-slate-700 dark:bg-slate-800 dark:text-slate-300">
        {(["ob_done_tip1", "ob_done_tip2", "ob_done_tip3", "ob_done_tip4"] as const).map((key) => (
          <li key={key}>{t(key)}</li>
        ))}
      </ul>
    </div>
  );
}
