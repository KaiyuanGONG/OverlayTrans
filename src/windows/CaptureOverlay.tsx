/**
 * CaptureOverlay — transparent always-on-top window that defines the capture region.
 *
 * Layout (a viewfinder):
 *     (● OverlayTrans  Ready)               (▶ Auto ⚙ ×)    ← title band = drag handle
 *   ╭─                                                 ─╮
 *
 *             center (mouse pass-through to game)
 *
 *   ╰─                                                 ─╯
 *
 * The title band itself is transparent and carries two toolbar pills. Below
 * it, a hairline and four corner brackets in the accent color mark the
 * capture area; nothing thicker is drawn, so the box stays light in
 * screenshots and recordings. The pills fade while the cursor is away.
 *
 * The Rust side polls cursor position and calls set_ignore_cursor_events
 * dynamically so only the border+title area intercepts mouse events. The
 * same poller reports `capture-hover`: over the click-through centre the
 * webview receives no mouse events, so it cannot tell by itself.
 *
 * Geometry constants are fetched from the backend (overlay_metrics.rs) —
 * the single source of truth. The center content area is measured via
 * getBoundingClientRect() and sent to the backend as physical-pixel insets
 * for precise OCR cropping.
 *
 * CaptureOverlay and TranslationPanel are semi-transparent overlays on top
 * of the game. They intentionally keep a dark glass style and do NOT follow
 * the app theme (system/light/dark). This is by design.
 */
import { useEffect, useCallback, useState, useRef, type CSSProperties } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useConfigStore } from "@/stores/configStore";
import { openSettings } from "@/lib/settingsNavigation";
import { useTranslationStore } from "@/stores/translationStore";
import { useLangStore } from "@/stores/langStore";
import { AppStatus } from "@/types/translation";
import { computePhysicalInsets } from "@/lib/overlayGeometry";
import { Play, Settings, X } from "lucide-react";

/** Overlay metrics from the Rust backend (overlay_metrics.rs). */
interface OverlayMetrics {
  border_px: number;
  title_h: number;
  handle_px: number;
  edge_px: number;
}

/** Status dot per pipeline state; the busy states pulse. */
const STATUS_DOT: Record<AppStatus, { color: string; pulse?: boolean; glow?: string }> = {
  idle: { color: "#94a3b8" },
  capturing: { color: "#fbbf24", pulse: true },
  ocr: { color: "#fbbf24", pulse: true },
  translating: { color: "#fbbf24", pulse: true },
  done: { color: "#34d399", glow: "0 0 6px rgba(52, 211, 153, 0.8)" },
  error: { color: "#fb7185" },
};

/** Pill opacity while the cursor is away from the capture box. */
const DIMMED_PILL_OPACITY = 0.45;

const PILL_CLASS =
  "flex h-[22px] items-center rounded-lg border border-white/15 bg-slate-900/[0.84] backdrop-blur-md " +
  "shadow-[0_4px_14px_rgba(0,0,0,0.4)] transition-opacity duration-200";

const BUTTON_CLASS =
  "inline-flex h-[18px] min-w-[20px] items-center justify-center rounded px-[5px] " +
  "text-[11px] leading-none transition-colors";
const GHOST_BUTTON_CLASS = `${BUTTON_CLASS} text-white/75 hover:bg-white/[0.12] hover:text-white`;

const FRAME_RADIUS_PX = 10;
const BRACKET_PX = 18;

/** Corner brackets sit 1px outside the frame so they cover both of its lines. */
const BRACKETS: { corner: string; style: CSSProperties }[] = [
  {
    corner: "top-left",
    style: { left: -1, top: -1, borderWidth: "3px 0 0 3px", borderTopLeftRadius: FRAME_RADIUS_PX },
  },
  {
    corner: "top-right",
    style: { right: -1, top: -1, borderWidth: "3px 3px 0 0", borderTopRightRadius: FRAME_RADIUS_PX },
  },
  {
    corner: "bottom-left",
    style: { left: -1, bottom: -1, borderWidth: "0 0 3px 3px", borderBottomLeftRadius: FRAME_RADIUS_PX },
  },
  {
    corner: "bottom-right",
    style: { right: -1, bottom: -1, borderWidth: "0 3px 3px 0", borderBottomRightRadius: FRAME_RADIUS_PX },
  },
];

export default function CaptureOverlay() {
  const { config, loadConfig, setTranslationMode } = useConfigStore();
  const { currentStatus, isAutoMode, setAutoMode } = useTranslationStore();
  const { t } = useLangStore();
  const [hasTranslated, setHasTranslated] = useState(false);
  const [metrics, setMetrics] = useState<OverlayMetrics | null>(null);
  // Fully visible until the cursor poller reports otherwise.
  const [hovered, setHovered] = useState(true);
  const ocrContentRef = useRef<HTMLDivElement>(null);

  const isLocalMode = config.translation.mode === "local";
  const isQualityMode = config.translation.mode === "quality";
  const handleToggleTranslationMode = async () => {
    if (isLocalMode) {
      try {
        await openSettings("translation");
      } catch (e) {
        console.error("Failed to open settings:", e);
      }
      return;
    }
    const nextMode = isQualityMode ? "speed" : "quality";
    try {
      await setTranslationMode(nextMode);
    } catch (e) {
      console.error("Failed to switch translation mode:", e);
    }
  };

  // Fetch overlay metrics from backend (single source of truth)
  useEffect(() => {
    invoke<OverlayMetrics>("get_overlay_metrics").then(setMetrics).catch(console.error);
  }, []);

  useEffect(() => {
    void loadConfig();
  }, []);

  useEffect(() => {
    setAutoMode(config.trigger.mode === "auto");
  }, [config.trigger.mode, setAutoMode]);

  // Listen for translation status events from Rust (generation-aware)
  useEffect(() => {
    const unlistenStatus = listen<{ status: string; generation: number }>(
      "translation-status",
      (ev) => {
        const { status, generation: gen } = ev.payload;
        useTranslationStore.getState().setStatus(status as AppStatus, gen);
        if (
          status === "done" &&
          useTranslationStore.getState().currentGeneration === gen
        ) {
          setHasTranslated(true);
        }
      },
    );
    const unlistenError = listen<{ error: string; generation: number }>(
      "translation-error",
      (ev) => {
        const { error, generation: gen } = ev.payload;
        useTranslationStore.getState().setStatus("error", gen, error);
      },
    );
    const unlistenAutoMode = listen<boolean>("auto-mode-changed", (ev) => {
      useTranslationStore.getState().setAutoMode(Boolean(ev.payload));
    });

    return () => {
      unlistenStatus.then((f) => f());
      unlistenError.then((f) => f());
      unlistenAutoMode.then((f) => f());
    };
  }, []);

  useEffect(() => {
    let active = true;
    let reported = false;
    const unlistenHover = listen<boolean>("capture-hover", (ev) => {
      reported = true;
      setHovered(Boolean(ev.payload));
    });
    // A report sent while this page was still loading never arrived, so ask
    // for the current state once the listener is in place.
    unlistenHover
      .then(() => invoke<boolean | null>("get_capture_hover"))
      .then((current) => {
        if (active && !reported && typeof current === "boolean") setHovered(current);
      })
      .catch(console.error);
    return () => {
      active = false;
      unlistenHover.then((f) => f());
    };
  }, []);

  const handleManualTrigger = useCallback(async () => {
    try {
      await invoke("trigger_translation_manual");
    } catch (e) {
      const msg = String(e);
      const store = useTranslationStore.getState();
      store.setStatus("error", store.currentGeneration, msg);
      console.error(msg);
    }
  }, []);

  useEffect(() => {
    const unlistenHotkey = listen<null>("hotkey-triggered", () => {
      handleManualTrigger();
    });
    return () => {
      unlistenHotkey.then((f) => f());
    };
  }, [handleManualTrigger]);

  const handleToggleAuto = useCallback(async () => {
    try {
      await invoke("set_trigger_mode", { mode: isAutoMode ? "manual" : "auto" });
    } catch (e) {
      console.error(e);
    }
  }, [isAutoMode]);

  const handleDrag = useCallback(async () => {
    await getCurrentWindow().startDragging();
  }, []);

  // Intercept the OS close event (e.g. Alt+F4) — hide instead of destroying.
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

  /**
   * Measure the center content area and persist capture region with
   * physical-pixel insets for precise OCR cropping.
   *
   * left/top use Math.ceil, right/bottom use Math.floor — this guarantees
   * the OCR crop is strictly inside the visible border.
   */
  const persistGeometry = useCallback(async () => {
    try {
      if (!metrics || !ocrContentRef.current) return;

      const win = getCurrentWindow();
      const [pos, size, innerPos] = await Promise.all([
        win.outerPosition(),
        win.outerSize(),
        win.innerPosition(),
      ]);
      const dpr = window.devicePixelRatio || 1;
      const rect = ocrContentRef.current.getBoundingClientRect();
      const measuredInsets = computePhysicalInsets(
        rect,
        { width: window.innerWidth, height: window.innerHeight },
        dpr,
        {
          clientOffsetX: innerPos.x - pos.x,
          clientOffsetY: innerPos.y - pos.y,
          outerWidth: size.width,
          outerHeight: size.height,
        },
      );

      await invoke("set_capture_region", {
        region: {
          x: pos.x,
          y: pos.y,
          width: size.width,
          height: size.height,
          measured_insets: measuredInsets,
        },
      });
    } catch (e) {
      console.error("Failed to persist capture window geometry:", e);
    }
  }, [metrics]);

  // Persist capture window geometry on drag/resize with debounce
  useEffect(() => {
    const win = getCurrentWindow();
    let timer: ReturnType<typeof setTimeout> | null = null;

    const schedulePersist = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(persistGeometry, 150);
    };

    const unlistenMoved = win.onMoved(() => schedulePersist());
    const unlistenResized = win.onResized(() => schedulePersist());

    // Re-register after every DPI transition so repeated monitor changes are observed.
    let mq: MediaQueryList | null = null;
    const handleDpiChange = () => {
      schedulePersist();
      mq?.removeEventListener("change", handleDpiChange);
      subscribeToCurrentDpi();
    };
    const subscribeToCurrentDpi = () => {
      mq = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
      mq.addEventListener("change", handleDpiChange);
    };
    subscribeToCurrentDpi();

    return () => {
      if (timer) clearTimeout(timer);
      unlistenMoved.then((f) => f());
      unlistenResized.then((f) => f());
      mq?.removeEventListener("change", handleDpiChange);
    };
  }, [persistGeometry]);

  // Re-measure when show_border changes
  useEffect(() => {
    const timer = setTimeout(persistGeometry, 50);
    return () => clearTimeout(timer);
  }, [config.capture_region.show_border, persistGeometry]);

  const borderPx = metrics?.border_px ?? 0;
  const titleH = metrics?.title_h ?? 0;
  const handlePx = metrics?.handle_px ?? 0;

  // Accent color of the corner brackets, from the configured hue.
  const hue = config.capture_region.border_hue;
  const opacity = config.capture_region.border_opacity / 100;
  const accent = `hsla(${hue}, 90%, 55%, ${opacity})`;
  const showBorder = config.capture_region.show_border;

  const statusLabel: Record<string, string> = {
    idle: t("capture_status_idle"),
    capturing: t("capture_status_capturing"),
    ocr: t("capture_status_ocr"),
    translating: t("capture_status_translating"),
    done: t("capture_status_done"),
    error: t("capture_status_error"),
  };
  const dot = STATUS_DOT[currentStatus] ?? STATUS_DOT.idle;

  // An error stays fully visible; otherwise the pills fade with the cursor away.
  const pillsDimmed = !hovered && currentStatus !== "error";
  const pillStyle: CSSProperties = { opacity: pillsDimmed ? DIMMED_PILL_OPACITY : 1 };

  return (
    <div
      className="relative flex flex-col w-full h-full"
      style={{ background: "transparent" }}
      onContextMenu={async (e) => {
        e.preventDefault();
        try {
          await invoke("show_settings_window");
        } catch (err) {
          console.error(err);
        }
      }}
    >
      {/* Title band / drag handle: transparent, holding the two pills. The
          padding keeps the pills clear of the top corner resize handles. */}
      <div
        className="flex items-center justify-between gap-2 cursor-move shrink-0"
        style={{ height: titleH, paddingLeft: handlePx, paddingRight: handlePx }}
        onMouseDown={handleDrag}
      >
        <div
          data-testid="capture-status-pill"
          className={`${PILL_CLASS} min-w-0 gap-1.5 pl-2 pr-1.5`}
          style={pillStyle}
        >
          <span
            data-testid="capture-status-dot"
            aria-hidden="true"
            className={`h-[7px] w-[7px] shrink-0 rounded-full${dot.pulse ? " status-pulsing" : ""}`}
            style={{ backgroundColor: dot.color, boxShadow: dot.glow }}
          />
          <span className="truncate text-[11px] font-semibold tracking-[0.02em] text-white/85">
            OverlayTrans
          </span>
          <span className="shrink-0 whitespace-nowrap text-[11px] text-white/60">
            {statusLabel[currentStatus] ?? currentStatus}
          </span>
        </div>

        <div
          data-testid="capture-toolbar"
          className={`${PILL_CLASS} shrink-0 gap-0.5 px-[3px]`}
          style={pillStyle}
        >
          {/* Manual trigger */}
          <button
            className={GHOST_BUTTON_CLASS}
            onClick={handleManualTrigger}
            onMouseDown={(e) => e.stopPropagation()}
            title={t("capture_manual_title")}
          >
            <Play size={11} strokeWidth={2.4} aria-hidden="true" />
          </button>

          {/* Auto mode toggle */}
          <button
            className={
              isAutoMode
                ? `${BUTTON_CLASS} bg-indigo-500/85 text-white hover:bg-indigo-500`
                : GHOST_BUTTON_CLASS
            }
            onClick={handleToggleAuto}
            onMouseDown={(e) => e.stopPropagation()}
            title={t("capture_auto_title")}
          >
            {isAutoMode ? t("capture_auto_label") : t("capture_manual_label")}
          </button>

          {/* One-click Speed <-> Quality switch (Local opens translation settings) */}
          <button
            data-testid="capture-mode-toggle"
            className={
              isLocalMode
                ? `${BUTTON_CLASS} bg-emerald-500/85 text-white hover:bg-emerald-500`
                : isQualityMode
                ? `${BUTTON_CLASS} bg-violet-500/85 text-white hover:bg-violet-500`
                : GHOST_BUTTON_CLASS
            }
            onClick={handleToggleTranslationMode}
            onMouseDown={(e) => e.stopPropagation()}
            title={isLocalMode ? t("panel_mode_local_title") : t("panel_mode_toggle_title")}
          >
            {isLocalMode ? t("panel_mode_local") : isQualityMode ? t("panel_mode_quality") : t("panel_mode_speed")}
          </button>

          {/* Settings button */}
          <button
            className={GHOST_BUTTON_CLASS}
            onClick={async () => {
              await invoke("show_settings_window");
            }}
            onMouseDown={(e) => e.stopPropagation()}
            title={t("capture_settings_title")}
          >
            <Settings size={11} strokeWidth={2.2} aria-hidden="true" />
          </button>

          {/* Hide button (restore from tray) */}
          <button
            className={GHOST_BUTTON_CLASS}
            onClick={async () => {
              await invoke("hide_main_windows");
            }}
            onMouseDown={(e) => e.stopPropagation()}
            title={t("capture_hide_title")}
          >
            <X size={11} strokeWidth={2.4} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Shell below the title band. The inner child is the exact OCR content
          rectangle, inset by the (transparent) border band while the frame shows. */}
      <div
        className="flex-1 flex items-center justify-center"
        style={{
          padding: showBorder ? `0 ${borderPx}px ${borderPx}px` : 0,
          background: "transparent",
          position: "relative",
        }}
      >
        <div
          ref={ocrContentRef}
          data-testid="capture-ocr-area"
          className="w-full h-full flex items-center justify-center"
        >
          {!hasTranslated && (
            <div className="flex flex-col items-center gap-1 pointer-events-none select-none">
              <p className="text-white/25 text-sm text-center">
                {t("capture_hint_line1")}
              </p>
              <p className="text-white/15 text-xs text-center">
                {t("capture_hint_line2")}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Viewfinder frame: an inner light hairline plus an outer dark one for
          light backgrounds, and the corner brackets. Inset 1px so the outer
          line stays inside the window. */}
      {metrics && showBorder && (
        <div
          data-testid="capture-frame"
          aria-hidden="true"
          className="absolute pointer-events-none"
          style={{
            top: titleH,
            left: 1,
            right: 1,
            bottom: 1,
            borderRadius: FRAME_RADIUS_PX,
            boxShadow: "inset 0 0 0 1px rgba(255, 255, 255, 0.3), 0 0 0 1px rgba(0, 0, 0, 0.18)",
          }}
        >
          {BRACKETS.map(({ corner, style }) => (
            <span
              key={corner}
              data-testid="capture-frame-bracket"
              className="absolute"
              style={{
                width: BRACKET_PX,
                height: BRACKET_PX,
                borderStyle: "solid",
                borderColor: accent,
                filter: "drop-shadow(0 0 3px rgba(0, 0, 0, 0.45))",
                ...style,
              }}
            />
          ))}
        </div>
      )}

      {/* Resize zones live at the actual window edges, not inside the OCR area.
          They are invisible; the frame's brackets mark the corners. */}
      {metrics &&
        (["NorthWest", "NorthEast", "SouthWest", "SouthEast"] as const).map((dir) => {
          const isNorth = dir.includes("North");
          const isWest = dir.includes("West");
          // Correct cursor per direction
          const cursor =
            dir === "NorthWest" || dir === "SouthEast" ? "nwse-resize" : "nesw-resize";
          return (
            <div
              key={dir}
              className="absolute"
              style={{
                width: metrics.handle_px,
                height: metrics.handle_px,
                cursor,
                top: isNorth ? 0 : undefined,
                bottom: isNorth ? undefined : 0,
                left: isWest ? 0 : undefined,
                right: isWest ? undefined : 0,
                zIndex: 10,
              }}
              onMouseDown={async (e) => {
                e.stopPropagation();
                await getCurrentWindow().startResizeDragging(dir as any);
              }}
            />
          );
        })}

      {metrics &&
        (
          [
            { dir: "East" as const, style: { top: metrics.handle_px, right: 0, bottom: metrics.handle_px, width: metrics.edge_px, cursor: "ew-resize" as const } },
            { dir: "West" as const, style: { top: metrics.handle_px, left: 0, bottom: metrics.handle_px, width: metrics.edge_px, cursor: "ew-resize" as const } },
            { dir: "South" as const, style: { left: metrics.handle_px, right: metrics.handle_px, bottom: 0, height: metrics.edge_px, cursor: "ns-resize" as const } },
          ]
        ).map(({ dir, style }) => (
          <div
            key={dir}
            className="absolute"
            style={{
              ...style,
              zIndex: 10,
            }}
            onMouseDown={async (e) => {
              e.stopPropagation();
              await getCurrentWindow().startResizeDragging(dir as any);
            }}
            />
        ))}
    </div>
  );
}
