import { fill } from "@/i18n";
import {
  qualityCapability,
  showQualityUnavailableHint,
  SUPPORTED_SOURCE_LANGS,
  SUPPORTED_TARGET_LANGS,
} from "@/lib/configContract";
import { MAX_GLOSSARY_FILE_BYTES, parseGlossaryText, PRESET_GLOSSARIES } from "@/lib/glossary";
import { resolveRegion } from "@/lib/region";
import { useLangStore } from "@/stores/langStore";
import type {
  AppConfig,
  LocalBackend,
  LocalModel,
  PresetInfo,
  SourceLang,
  TargetLang,
  TranslationMode,
} from "@/types/config";
import { invoke } from "@tauri-apps/api/core";
import { useEffect, useRef, useState } from "react";
import { LocalModelManager, LocalRuntimeStatus } from "./LocalRuntimeControls";
import { Row, SectionTitle, type ChangeHandler } from "./shared";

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
          <option value="local">{t("mode_local")}</option>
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
