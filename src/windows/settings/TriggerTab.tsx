import {
  SENSITIVITY_LEVELS,
  SENSITIVITY_THRESHOLD,
  sensitivityLevel,
} from "@/lib/triggerSensitivity";
import { useLangStore } from "@/stores/langStore";
import type { AppConfig } from "@/types/config";
import { HotkeyCapture, Row, SectionTitle, type ChangeHandler } from "./shared";

export function TriggerTab({ config, onChange }: { config: AppConfig; onChange: ChangeHandler }) {
  const { t } = useLangStore();
  return (
    <div>
      <SectionTitle>{t("trigger_section")}</SectionTitle>
      <Row label={t("trigger_default_mode")}>
        <select
          className="bg-slate-200 dark:bg-slate-700 text-sm rounded px-2 py-1"
          value={config.trigger.mode}
          onChange={(e) =>
            onChange("trigger", { ...config.trigger, mode: e.target.value as "manual" | "auto" })
          }
        >
          <option value="manual">{t("trigger_mode_manual")}</option>
          <option value="auto">{t("trigger_mode_auto")}</option>
        </select>
      </Row>
      <Row label={t("trigger_hotkey")}>
        <HotkeyCapture
          value={config.trigger.hotkey}
          onChange={(key) => onChange("trigger", { ...config.trigger, hotkey: key })}
        />
      </Row>
      <Row label={t("trigger_interval")}>
        <input
          type="range"
          min={200}
          max={5000}
          step={100}
          value={config.trigger.auto_interval_ms}
          onChange={(e) =>
            onChange("trigger", { ...config.trigger, auto_interval_ms: Number(e.target.value) })
          }
        />
        <span className="text-slate-600 dark:text-slate-300 text-sm w-14 text-right">
          {config.trigger.auto_interval_ms}ms
        </span>
      </Row>
      <Row label={t("trigger_threshold")}>
        <div
          role="radiogroup"
          aria-label={t("trigger_threshold")}
          className="inline-flex rounded-lg bg-slate-200 p-1 dark:bg-slate-700"
        >
          {SENSITIVITY_LEVELS.map((level) => {
            const selected = sensitivityLevel(config.trigger.change_threshold) === level;
            return (
              <button
                key={level}
                type="button"
                role="radio"
                aria-checked={selected}
                className={`rounded-md px-3 py-1 text-xs transition-colors ${
                  selected
                    ? "bg-white font-medium text-slate-900 shadow-sm dark:bg-slate-500 dark:text-white"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
                }`}
                onClick={() =>
                  onChange("trigger", { ...config.trigger, change_threshold: SENSITIVITY_THRESHOLD[level] })
                }
              >
                {t(`trigger_sensitivity_${level}`)}
              </button>
            );
          })}
        </div>
      </Row>
      <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">{t("trigger_threshold_hint")}</p>
    </div>
  );
}
