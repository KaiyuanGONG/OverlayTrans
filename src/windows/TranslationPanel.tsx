/**
 * TranslationPanel — semi-transparent always-on-top floating window
 * that displays the current and recent translation results.
 */
import { useEffect, useCallback, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useConfigStore } from "@/stores/configStore";
import { useTranslationStore } from "@/stores/translationStore";
import { useLangStore } from "@/stores/langStore";
import { AppStatus, TranslationResult } from "@/types/translation";
import { WarningBanner } from "@/components/WarningBanner";
import { parseTrialError, qualityFallbackWarningKey, userFacingErrorKey } from "@/lib/userFacingError";
import { openSettings, settingsTabForError } from "@/lib/settingsNavigation";
import {
  fetchTrialAvailable,
  openTrialPortal,
  TRIAL_PROVIDER_ID,
  trialErrorText,
  zhipuFreeModelConfig,
} from "@/lib/trial";
import { fill, type I18nKeys } from "@/i18n";
import { Check, CircleAlert, Copy, Lock, LockOpen, Settings, X } from "lucide-react";

const SUBTITLE_SHADOW = "0 1px 2px rgba(0,0,0,0.92), 0 0 8px rgba(0,0,0,0.75)";

// The trial cannot translate for now: used up for today or for good,
// expired or paused. The notice offers other ways to translate.
const TRIAL_USED_UP = new Set<I18nKeys>([
  "error_trial_quota_exhausted",
  "error_trial_quota_exhausted_plain",
  "error_trial_budget_exhausted",
  "error_trial_total_exhausted_plain",
  "error_trial_token_expired_plain",
  "error_trial_paused",
]);

export default function TranslationPanel() {
  const { config, loadConfig, updateConfig, setLockPassthrough, setTranslationMode } = useConfigStore();
  const { history, currentStatus, lastError, addTranslation, setStatus, streamingText, isStreaming, startStreaming, appendChunk, warning, setWarning, clearWarning } =
    useTranslationStore();
  const { t, lang } = useLangStore();

  const [showHistory, setShowHistory] = useState(false);
  const [showSource, setShowSource] = useState(false);
  const [copied, setCopied] = useState(false);
  const [trialAvailable, setTrialAvailable] = useState(false);
  // Sticky error persists until dismissed or next successful translation
  const [stickyError, setStickyError] = useState<string | null>(null);
  const warningKey = warning ? qualityFallbackWarningKey(warning) : null;
  const errorKey = stickyError ? userFacingErrorKey(stickyError, "translation") : null;
  const trialError = stickyError ? parseTrialError(stickyError) : null;

  useEffect(() => {
    void loadConfig();
    void fetchTrialAvailable().then(setTrialAvailable);
  }, []);

  // Track sticky error
  useEffect(() => {
    if (lastError) setStickyError(lastError);
  }, [lastError]);
  useEffect(() => {
    if (currentStatus === "done") setStickyError(null);
  }, [currentStatus]);

  // Intercept the OS close event — hide instead of destroying.
  useEffect(() => {
    const win = getCurrentWindow();
    const unlistenClose = win.onCloseRequested(async (event) => {
      event.preventDefault();
      try {
        await invoke("hide_main_windows");
      } catch (e) {
        console.error("Failed to hide windows:", e);
      }
    });
    return () => {
      unlistenClose.then((f) => f());
    };
  }, []);

  useEffect(() => {
    const win = getCurrentWindow();
    let timer: ReturnType<typeof setTimeout> | null = null;

    const schedulePersist = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(async () => {
        try {
          const pos = await win.outerPosition();
          const size = await win.outerSize();
          await invoke("set_display_region", {
            region: {
              x: pos.x,
              y: pos.y,
              width: size.width,
              height: size.height,
            },
          });
        } catch (e) {
          console.error("Failed to persist translation window geometry:", e);
        }
      }, 150);
    };

    const unlistenMoved = win.onMoved(() => { schedulePersist(); });
    const unlistenResized = win.onResized(() => { schedulePersist(); });

    return () => {
      if (timer) clearTimeout(timer);
      unlistenMoved.then((f) => f());
      unlistenResized.then((f) => f());
    };
  }, []);

  // Listen for translation results from Rust backend (generation-aware)
  useEffect(() => {
    const unlistenResult = listen<TranslationResult & { generation: number }>(
      "translation-result",
      (ev) => {
        addTranslation(
          {
            id: crypto.randomUUID(),
            timestamp: Date.now(),
            source_text: ev.payload.source,
            translated_text: ev.payload.target,
            ocr_engine: ev.payload.ocr_engine,
            translation_engine: ev.payload.translation_engine,
            provider_label: ev.payload.provider_label,
            latency_ms: ev.payload.latency_ms,
            trial: ev.payload.trial === true,
            incomplete: ev.payload.incomplete === true,
          },
          ev.payload.generation ?? 0,
        );
      },
    );

    // Status events now carry { status, generation }
    const unlistenStatus = listen<{ status: string; generation: number }>(
      "translation-status",
      (ev) => {
        const { status, generation: gen } = ev.payload;
        setStatus(status as AppStatus, gen);
        if (status === "translating") {
          startStreaming(gen);
        }
      },
    );

    // Error events now carry { error, generation }
    const unlistenError = listen<{ error: string; generation: number }>(
      "translation-error",
      (ev) => {
        const { error, generation: gen } = ev.payload;
        setStatus("error", gen, error);
      },
    );

    // Chunk events now carry { text, generation }
    const unlistenChunk = listen<{ text: string; generation: number }>(
      "translation-chunk",
      (ev) => {
        const { text, generation: gen } = ev.payload;
        appendChunk(text, gen);
      },
    );

    // Warning events carry { message, generation }
    const unlistenWarning = listen<{ message: string; generation: number }>(
      "translation-warning",
      (ev) => {
        const { message, generation: gen } = ev.payload;
        setWarning(message, gen);
      },
    );

    return () => {
      unlistenResult.then((f) => f());
      unlistenStatus.then((f) => f());
      unlistenError.then((f) => f());
      unlistenChunk.then((f) => f());
      unlistenWarning.then((f) => f());
    };
  }, [addTranslation, setStatus, startStreaming, appendChunk, setWarning]);

  const handleDrag = useCallback(async () => {
    await getCurrentWindow().startDragging();
  }, []);

  const latest = history[0];
  // A retry that is already streaming text wins over the previous error.
  const showStreaming = isStreaming && !!streamingText;
  const showError = !!errorKey && !showStreaming;
  // Free-trial text is labeled as AI translation, while it streams too.
  const showAiLabel = showStreaming
    ? config.api.provider === TRIAL_PROVIDER_ID && config.translation.mode === "speed"
    : !showError && !!latest?.trial;
  const showIncomplete = !showStreaming && !showError && !!latest?.incomplete;

  const switchToZhipu = async () => {
    try {
      const api = await zhipuFreeModelConfig(useConfigStore.getState().config.api);
      if (api) {
        await updateConfig({ api });
        setStickyError(null);
      }
    } catch (err) {
      console.error("Failed to switch to Zhipu GLM:", err);
    }
    await openSettings("api").catch((err) => console.error("Failed to open settings:", err));
  };

  const errorActions = (key: I18nKeys) =>
    TRIAL_USED_UP.has(key)
      ? [
          {
            label: t("panel_trial_own_key"),
            onClick: () => {
              void openSettings("api").catch((err) => console.error("Failed to open settings:", err));
            },
          },
          { label: t("panel_trial_zhipu"), onClick: () => void switchToZhipu() },
        ]
      : key === "error_api_key_missing"
      ? [
          {
            label: t("panel_missing_key_cta_api"),
            onClick: () => {
              void openSettings("api").catch((err) => console.error("Failed to open settings:", err));
            },
          },
          ...(trialAvailable ? [{
            label: t("panel_missing_key_cta_trial"),
            onClick: () => {
              void openTrialPortal();
            },
          }] : []),
        ]
      : [
          {
            label: t("panel_open_settings"),
            onClick: () => {
              void openSettings(settingsTabForError(key)).catch((err) =>
                console.error("Failed to open settings:", err),
              );
            },
          },
        ];

  const isLocalMode = config.translation.mode === "local";
  const isQualityMode = config.translation.mode === "quality";
  const isLockedPassthrough = Boolean(config.display.lock_passthrough);
  const copyableText = (showStreaming ? streamingText : latest?.translated_text) ?? "";

  const handleToggleMode = () => {
    if (isLocalMode) {
      void openSettings("translation").catch((err) => console.error("Failed to open settings:", err));
      return;
    }
    const nextMode = isQualityMode ? "speed" : "quality";
    void setTranslationMode(nextMode).catch((err) => console.error("Failed to switch translation mode:", err));
  };

  const handleToggleLock = () => {
    void setLockPassthrough(!isLockedPassthrough).catch((err) => console.error("Failed to toggle click-through lock:", err));
  };

  const handleCopy = () => {
    if (!copyableText.trim()) return;
    Promise.resolve(navigator.clipboard?.writeText(copyableText))
      .then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      })
      .catch(() => {});
  };

  // Compute background from config
  const bgHue = config.display.bg_hue;
  const bgOpacity = config.display.bg_opacity / 100;
  const bgColor = `hsla(${bgHue}, 28%, 18%, ${bgOpacity})`;
  const topBarColor = `hsla(${bgHue}, 30%, 14%, ${Math.min(0.94, bgOpacity + 0.16)})`;
  const fontColor = config.display.font_color;
  const fontSize = config.display.font_size;
  const fontFamily = config.display.font_family;

  return (
    <div
      className="group flex flex-col w-full h-full rounded-xl overflow-hidden border border-white/15 backdrop-blur-md shadow-[0_8px_28px_rgba(0,0,0,0.45)]"
      style={{ background: bgColor }}
      onContextMenu={async (e) => {
        e.preventDefault();
        try {
          await invoke("show_settings_window");
        } catch (err) {
          console.error(err);
        }
      }}
    >
      {/* Drag handle / top bar (remains clickable when passthrough lock is on) */}
      <div
        className="flex items-center justify-between px-2 py-1 min-h-[30px] shrink-0 cursor-move border-b border-white/10"
        style={{ background: topBarColor }}
        onMouseDown={handleDrag}
      >
        <span className="text-white/70 text-xs font-medium tracking-wide select-none">OverlayTrans</span>
        <div className="flex gap-1 items-center">
          <StatusDot status={currentStatus} />
          <button
            data-testid="panel-mode-toggle"
            className={`text-[11px] px-1.5 py-0.5 rounded transition-colors ${
              isLocalMode
                ? "bg-emerald-500/80 text-white hover:bg-emerald-500"
                : isQualityMode
                ? "bg-violet-500/80 text-white hover:bg-violet-500"
                : "text-white/75 hover:text-white hover:bg-white/10"
            }`}
            onClick={(e) => {
              e.stopPropagation();
              handleToggleMode();
            }}
            onMouseDown={(e) => e.stopPropagation()}
            title={isLocalMode ? t("panel_mode_local_title") : t("panel_mode_toggle_title")}
          >
            {isLocalMode ? t("panel_mode_local") : isQualityMode ? t("panel_mode_quality") : t("panel_mode_speed")}
          </button>
          <button
            className="text-white/70 hover:text-white hover:bg-white/10 p-0.5 rounded disabled:opacity-35"
            disabled={!copyableText.trim()}
            onClick={(e) => {
              e.stopPropagation();
              handleCopy();
            }}
            onMouseDown={(e) => e.stopPropagation()}
            aria-label={copied ? t("panel_copied") : t("panel_copy")}
            title={copied ? t("panel_copied") : t("panel_copy")}
          >
            {copied ? <Check size={12} className="text-emerald-300" aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}
          </button>
          <button
            data-testid="panel-lock-toggle"
            className={`p-0.5 rounded transition-colors ${
              isLockedPassthrough
                ? "bg-amber-400/25 text-amber-200 hover:bg-amber-400/35"
                : "text-white/70 hover:text-white hover:bg-white/10"
            }`}
            onClick={(e) => {
              e.stopPropagation();
              handleToggleLock();
            }}
            onMouseDown={(e) => e.stopPropagation()}
            aria-pressed={isLockedPassthrough}
            aria-label={isLockedPassthrough ? t("panel_unlock_passthrough") : t("panel_lock_passthrough")}
            title={isLockedPassthrough ? t("panel_unlock_passthrough") : t("panel_lock_passthrough")}
          >
            {isLockedPassthrough ? <Lock size={12} aria-hidden="true" /> : <LockOpen size={12} aria-hidden="true" />}
          </button>
          {/* Source text toggle — feat 1 */}
          <button
            className={`text-xs px-1.5 rounded transition-colors ${
              showSource ? "text-white bg-white/20" : "text-white/75 hover:text-white hover:bg-white/10"
            }`}
            onClick={(e) => { e.stopPropagation(); setShowSource((v) => !v); }}
            onMouseDown={(e) => e.stopPropagation()}
            aria-pressed={showSource}
            title={t("panel_show_source")}
          >
            {t("panel_show_source")}
          </button>
          <button
            className="text-white/70 hover:text-white text-xs"
            onClick={async (e) => {
              e.stopPropagation();
              await invoke("show_settings_window");
            }}
            onMouseDown={(e) => e.stopPropagation()}
            aria-label={t("panel_settings")}
            title={t("panel_settings")}
          >
            <Settings size={12} aria-hidden="true" />
          </button>
          <button
            className="text-white/70 hover:text-white text-xs"
            onClick={async (e) => {
              e.stopPropagation();
              await invoke("hide_main_windows");
            }}
            onMouseDown={(e) => e.stopPropagation()}
            aria-label={t("panel_hide")}
            title={t("panel_hide")}
          >
            <X size={12} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Content area */}
      <div className="flex-1 overflow-hidden flex flex-col px-3 py-2 min-h-0">
        {/* Loading state */}
        {(currentStatus === "ocr" || currentStatus === "translating" || currentStatus === "capturing") && (
          <div className="flex items-center gap-2 mb-1 shrink-0">
            <span className="status-pulsing text-amber-400 text-xs">
              {currentStatus === "capturing"
                ? t("panel_capturing")
                : currentStatus === "ocr"
                ? t("panel_ocr")
                : t("panel_translating")}
            </span>
          </div>
        )}

        {/* Body: streaming text, else the last error, else the latest result. */}
        {showStreaming ? (
          <p
            className="selectable leading-snug shrink-0"
            style={{
              color: fontColor,
              fontSize: `${fontSize}px`,
              fontFamily,
              lineHeight: "1.42",
              textShadow: SUBTITLE_SHADOW,
            }}
          >
            {streamingText}
            <span className="inline-block w-0.5 h-4 ml-0.5 bg-current animate-pulse align-text-bottom" />
          </p>
        ) : showError && errorKey ? (
          <ErrorNotice
            message={trialErrorText(errorKey, lang, trialError, config.api.trial)}
            detail={trialError?.requestId ? fill(t("panel_request_id"), { id: trialError.requestId }) : null}
            actions={errorActions(errorKey)}
            dismissLabel={t("panel_error_dismiss")}
            onDismiss={() => setStickyError(null)}
          />
        ) : latest ? (
          <p
            className="selectable leading-snug shrink-0"
            style={{
              color: fontColor,
              fontSize: `${fontSize}px`,
              fontFamily,
              lineHeight: "1.42",
              textShadow: SUBTITLE_SHADOW,
            }}
          >
            {latest.translated_text}
          </p>
        ) : null}

        {(showAiLabel || showIncomplete) && (
          <div className="mt-1 flex shrink-0 gap-1.5 select-none">
            {showAiLabel && <span className={aiBadgeClass}>{t("panel_ai_label")}</span>}
            {showIncomplete && <span className={incompleteBadgeClass}>{t("panel_incomplete")}</span>}
          </div>
        )}

        {/* Source text (feat 1) */}
        {showSource && !showError && latest?.source_text && (
          <p
            className="selectable mt-1 shrink-0"
            style={{
              color: "rgba(255,255,255,0.72)",
              fontSize: `${Math.max(11, fontSize - 4)}px`,
              fontFamily,
              lineHeight: "1.35",
              textShadow: SUBTITLE_SHADOW,
            }}
          >
            {latest.source_text}
          </p>
        )}

        {!latest && currentStatus === "idle" && (
          <p className="text-white/60 text-sm select-none shrink-0">
            {fill(t("panel_idle"), { hotkey: config.trigger.hotkey || "F8" })}
          </p>
        )}

        {/* History list (feat 5 — now triggered by button below) */}
        {showHistory && history.length > 1 && (
          <div className="mt-2 flex-1 overflow-y-auto thin-scroll border-t border-white/10 pt-2 space-y-1">
            {history.slice(1).map((entry) => (
              <p
                key={entry.id}
                className="selectable text-white/65"
                style={{ fontSize: `${Math.max(12, fontSize - 4)}px`, fontFamily }}
              >
                {entry.translated_text}
                {entry.trial && <span className={`${aiBadgeClass} ml-1.5 align-middle`}>{t("panel_ai_label")}</span>}
                {entry.incomplete && (
                  <span className={`${incompleteBadgeClass} ml-1 align-middle`}>{t("panel_incomplete")}</span>
                )}
              </p>
            ))}
          </div>
        )}
      </div>

      {/* Bottom bar: technical details on hover + history toggle (feat 5) */}
      <div className="px-2 pb-1 flex items-center justify-between shrink-0">
        {latest ? (
          <span
            data-testid="panel-tech-info"
            className="text-white/75 text-xs opacity-0 transition-opacity group-hover:opacity-100"
          >
            {latest.translation_engine === "quality"
              ? `VLM · ${(latest.provider_label && latest.provider_label.trim()) || "Qwen"}`
              : latest.translation_engine === "local"
              ? `${(latest.provider_label && latest.provider_label.trim()) || "Local"}`
              : `WinRT · ${(latest.provider_label && latest.provider_label.trim()) || "DeepSeek"}`}{" "}
            · {latest.latency_ms}ms
          </span>
        ) : (
          <span />
        )}
        {history.length > 1 && (
          <button
            className="text-white/75 hover:text-white text-xs transition-colors select-none"
            onClick={() => setShowHistory((v) => !v)}
            onMouseDown={(e) => e.stopPropagation()}
            aria-expanded={showHistory}
          >
            {showHistory ? t("panel_history_hide") : t("panel_history_show")}
          </button>
        )}
      </div>

      {/* Sticky warning bar — not cleared by done/idle */}
      {warning && (
        <WarningBanner
          message={warningKey ? t(warningKey) : warning}
          dismissLabel={t("panel_error_dismiss")}
          onDismiss={clearWarning}
        />
      )}
    </div>
  );
}

const badgeBase = "rounded px-1.5 py-0.5 text-[11px] leading-none";
const aiBadgeClass = `${badgeBase} bg-white/15 text-white/80`;
const incompleteBadgeClass = `${badgeBase} bg-amber-400/20 text-amber-100`;

/**
 * The last error, shown in the panel body where the translation would be:
 * readable over any game, with the ways out next to it (the first one is the
 * main one). It stays until it is dismissed or the next translation succeeds.
 */
function ErrorNotice({
  message,
  detail,
  actions,
  dismissLabel,
  onDismiss,
}: {
  message: string;
  /** A secondary line, such as the request ID to quote in a report. */
  detail?: string | null;
  actions: { label: string; onClick: () => void }[];
  dismissLabel: string;
  onDismiss: () => void;
}) {
  return (
    <div role="alert" className="shrink-0 rounded-md border border-rose-300/40 bg-slate-950/80 px-3 py-2">
      <div className="flex items-start gap-2">
        <CircleAlert size={16} className="mt-0.5 shrink-0 text-rose-300" aria-hidden="true" />
        <p className="selectable flex-1 text-[15px] leading-snug text-white">{message}</p>
        <button
          className="shrink-0 rounded p-0.5 text-white/70 hover:bg-white/10 hover:text-white"
          onClick={onDismiss}
          onMouseDown={(e) => e.stopPropagation()}
          aria-label={dismissLabel}
          title={dismissLabel}
        >
          <X size={14} aria-hidden="true" />
        </button>
      </div>
      {detail && <p className="selectable ml-6 mt-1 text-xs text-white/60">{detail}</p>}
      <div className="ml-6 mt-1.5 flex flex-wrap gap-1.5">
        {actions.map((action, index) => (
          <button
            key={action.label}
            className={
              index === 0
                ? "rounded bg-white px-2.5 py-1 text-xs font-medium text-slate-900 hover:bg-rose-50"
                : "rounded bg-white/15 px-2.5 py-1 text-xs font-medium text-white hover:bg-white/25"
            }
            onClick={action.onClick}
            onMouseDown={(e) => e.stopPropagation()}
          >
            {action.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function StatusDot({ status }: { status: string }) {
  const colorMap: Record<string, string> = {
    idle: "bg-white/20",
    capturing: "bg-amber-400 status-pulsing",
    ocr: "bg-amber-400 status-pulsing",
    translating: "bg-brand-indigo status-pulsing",
    done: "bg-emerald-400",
    error: "bg-rose-400",
  };
  return (
    <span
      className={`inline-block h-2 w-2 shrink-0 self-center rounded-full ${colorMap[status] ?? "bg-white/20"}`}
    />
  );
}
