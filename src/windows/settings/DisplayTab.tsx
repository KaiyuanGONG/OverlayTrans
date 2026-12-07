import { useLangStore } from "@/stores/langStore";
import type { AppConfig } from "@/types/config";
import { useState } from "react";
import { ColorSwatch, Row, SectionTitle, type ChangeHandler } from "./shared";

const FONT_PRESETS = [
  "Microsoft YaHei UI",
  "Microsoft YaHei",
  "SimHei",
  "NSimSun",
  "Consolas",
  "monospace",
];

export function DisplayTab({ config, onChange }: { config: AppConfig; onChange: ChangeHandler }) {
  const { t } = useLangStore();
  const [useCustomFont, setUseCustomFont] = useState(
    !FONT_PRESETS.includes(config.display.font_family),
  );

  return (
    <div>
      <SectionTitle>{t("display_section")}</SectionTitle>
      <Row label={t("display_bg_hue")}>
        <input
          type="range"
          min={0}
          max={360}
          value={config.display.bg_hue}
          onChange={(e) =>
            onChange("display", { ...config.display, bg_hue: Number(e.target.value) })
          }
        />
        {/* Same color the translation panel draws, without its opacity. */}
        <ColorSwatch color={`hsl(${config.display.bg_hue}, 28%, 18%)`} label={t("display_hue_swatch")} />
        <span className="text-sm text-slate-600 dark:text-slate-300 w-8">{config.display.bg_hue}</span>
      </Row>
      <Row label={t("display_bg_opacity")}>
        <input
          type="range"
          min={0}
          max={100}
          value={config.display.bg_opacity}
          onChange={(e) =>
            onChange("display", { ...config.display, bg_opacity: Number(e.target.value) })
          }
        />
        <span className="text-sm text-slate-600 dark:text-slate-300 w-10">{config.display.bg_opacity}%</span>
      </Row>
      <Row label={t("display_font_size")}>
        <input
          type="range"
          min={12}
          max={36}
          value={config.display.font_size}
          onChange={(e) =>
            onChange("display", { ...config.display, font_size: Number(e.target.value) })
          }
        />
        <span className="text-sm text-slate-600 dark:text-slate-300 w-8">{config.display.font_size}px</span>
      </Row>
      <Row label={t("display_font_color")}>
        <input
          type="color"
          value={config.display.font_color}
          className="w-8 h-8 rounded cursor-pointer"
          onChange={(e) =>
            onChange("display", { ...config.display, font_color: e.target.value })
          }
        />
      </Row>
      <Row label={t("display_font_family")}>
        <select
          className="bg-slate-200 dark:bg-slate-700 text-sm rounded px-2 py-1 max-w-[180px]"
          value={useCustomFont ? "__custom__" : config.display.font_family}
          onChange={(e) => {
            if (e.target.value === "__custom__") {
              setUseCustomFont(true);
            } else {
              setUseCustomFont(false);
              onChange("display", { ...config.display, font_family: e.target.value });
            }
          }}
        >
          {FONT_PRESETS.map((f) => (
            <option key={f} value={f}>{f}</option>
          ))}
          <option value="__custom__">{t("display_font_custom")}</option>
        </select>
      </Row>
      {useCustomFont && (
        <Row label="">
          <input
            key={config.display.font_family}
            className="bg-slate-200 dark:bg-slate-700 text-sm rounded px-2 py-1 w-48"
            defaultValue={config.display.font_family}
            placeholder="e.g. Arial"
            onBlur={(e) =>
              onChange("display", { ...config.display, font_family: e.target.value })
            }
          />
        </Row>
      )}
      <Row label={t("display_lock_passthrough")}>
        <input
          type="checkbox"
          checked={Boolean(config.display.lock_passthrough)}
          onChange={(e) =>
            onChange("display", { ...config.display, lock_passthrough: e.target.checked })
          }
        />
      </Row>
      <div className="mt-5 border-t border-slate-200 dark:border-slate-700/50 pt-4">
        <p className="mb-2 text-sm text-slate-600 dark:text-slate-300">{t("display_preview_title")}</p>
        <div
          data-testid="display-style-preview"
          className="min-h-20 rounded border border-slate-300 dark:border-white/10 p-4 transition-colors"
          style={{
            backgroundColor: `hsla(${config.display.bg_hue}, 28%, 18%, ${config.display.bg_opacity / 100})`,
            color: config.display.font_color,
            fontFamily: config.display.font_family,
            fontSize: `${config.display.font_size}px`,
          }}
        >
          {t("display_preview_text")}
        </div>
      </div>
    </div>
  );
}
