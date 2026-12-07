import { fill } from "@/i18n";
import { userFacingErrorKey } from "@/lib/userFacingError";
import { useLangStore } from "@/stores/langStore";
import type { AppConfig } from "@/types/config";
import { invoke } from "@tauri-apps/api/core";
import { Bug } from "lucide-react";
import { useState } from "react";
import { CaptureFrameSwatch, Row, SectionTitle, type ChangeHandler } from "./shared";

export function CaptureTab({ config, onChange }: { config: AppConfig; onChange: ChangeHandler }) {
  const { t } = useLangStore();
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<string | null>(null);

  const handlePreview = async () => {
    setPreviewLoading(true);
    try {
      const url = await invoke<string | null>("get_last_screenshot");
      setPreviewUrl(url ?? null);
    } catch (e) {
      console.error(e);
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleTestOcr = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const result = await invoke<string>("test_ocr_engine");
      setTestResult(fill(t("ocr_test_success"), { text: result }));
    } catch (e) {
      console.error("OCR test failed:", e);
      setTestResult(fill(t("ocr_test_error"), { reason: t(userFacingErrorKey(e, "translation")) }));
    } finally {
      setTesting(false);
    }
  };

  return (
    <div>
      <SectionTitle>{t("capture_section")}</SectionTitle>
      <Row label={t("capture_show_border")}>
        <input
          type="checkbox"
          checked={config.capture_region.show_border}
          onChange={(e) =>
            onChange("capture_region", { ...config.capture_region, show_border: e.target.checked })
          }
        />
      </Row>
      <Row label={t("capture_border_hue")}>
        <input
          type="range"
          min={0}
          max={360}
          value={config.capture_region.border_hue}
          onChange={(e) =>
            onChange("capture_region", { ...config.capture_region, border_hue: Number(e.target.value) })
          }
        />
        {/* Same color the capture frame's corner brackets use, without its opacity. */}
        <CaptureFrameSwatch color={`hsl(${config.capture_region.border_hue}, 90%, 55%)`} label={t("capture_hue_swatch")} />
        <span className="text-sm text-slate-600 dark:text-slate-300 w-8">{config.capture_region.border_hue}</span>
      </Row>
      <Row label={t("capture_border_opacity")}>
        <input
          type="range"
          min={0}
          max={100}
          value={config.capture_region.border_opacity}
          onChange={(e) =>
            onChange("capture_region", { ...config.capture_region, border_opacity: Number(e.target.value) })
          }
        />
        <span className="text-sm text-slate-600 dark:text-slate-300 w-10">{config.capture_region.border_opacity}%</span>
      </Row>

      <div className="mt-5 border-t border-slate-200 dark:border-slate-700/50 pt-4">
        <p className="text-sm text-slate-600 dark:text-slate-300 mb-2">{t("capture_preview_title")}</p>
        <button
          className="px-3 py-1.5 bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-sm rounded"
          onClick={handlePreview}
          disabled={previewLoading}
        >
          {t("capture_preview_btn")}
        </button>
        {previewUrl ? (
          <img
            src={previewUrl}
            alt="capture preview"
            className="mt-2 max-w-full rounded border border-slate-300 dark:border-slate-600"
          />
        ) : (
          <p className="mt-2 text-xs text-slate-400 dark:text-slate-500">{t("capture_no_preview")}</p>
        )}
      </div>

      {/* OCR self-test section (moved from OcrTab) */}
      <div className="mt-5 border-t border-slate-200 dark:border-slate-700/50 pt-4">
        <h3 className="text-sm font-semibold text-slate-500 dark:text-slate-400 mb-3">{t("ocr_section")}</h3>
        <p className="text-xs text-slate-500 dark:text-slate-400 mb-2">{t("ocr_winrt")}</p>
        <div className="mb-3 text-xs text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 p-2 rounded">
          {t("ocr_winrt_note")}
        </div>
        <button
          className="px-3 py-1.5 bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-sm rounded flex items-center gap-1.5"
          onClick={handleTestOcr}
          disabled={testing}
        >
          <Bug size={14} />
          {testing ? t("ocr_testing_btn") : t("ocr_test_btn")}
        </button>
        {testResult && <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{testResult}</p>}
      </div>
    </div>
  );
}
