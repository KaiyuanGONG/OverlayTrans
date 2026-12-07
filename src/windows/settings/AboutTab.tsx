import brandSignal from "@/assets/brand/chameleon-signal.svg";
import { useLangStore } from "@/stores/langStore";
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-shell";
import { Bug, ExternalLink, RotateCcw } from "lucide-react";
import { SectionTitle } from "./shared";

const ABOUT_LINKS = {
  repo: "https://github.com/KaiyuanGONG/OverlayTrans",
  issues: "https://github.com/KaiyuanGONG/OverlayTrans/issues",
};

export function AboutTab({ trialAvailable }: { trialAvailable: boolean }) {
  const { t } = useLangStore();
  return (
    <div>
      <SectionTitle>{t("about_section")}</SectionTitle>
      <div className="space-y-3 text-sm text-slate-600 dark:text-slate-300">
        <div className="flex items-center gap-3">
          <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-slate-100 dark:bg-slate-950/40">
            <img
              src={brandSignal}
              alt=""
              className="h-full w-full scale-[1.65]"
              aria-hidden="true"
            />
          </div>
          <div>
            <p className="font-semibold text-slate-900 dark:text-white">OverlayTrans v3.1.2</p>
            <p>{t("about_description")}</p>
          </div>
        </div>
        <p>{t("about_for")}</p>
        <div className="flex gap-3 flex-wrap">
          <button
            className="px-3 py-1.5 bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 rounded flex items-center gap-1.5"
            onClick={() => open(ABOUT_LINKS.repo)}
          >
            <ExternalLink size={14} />
            {t("about_github")}
          </button>
          <button
            className="px-3 py-1.5 bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 rounded flex items-center gap-1.5"
            onClick={() => open(ABOUT_LINKS.issues)}
          >
            <Bug size={14} />
            {t("about_issues")}
          </button>
          <button
            className="px-3 py-1.5 bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 rounded flex items-center gap-1.5"
            onClick={async () => {
              await invoke("show_onboarding_window");
            }}
          >
            <RotateCcw size={14} />
            {t("about_replay_onboarding")}
          </button>
        </div>
        <div className="text-xs text-slate-400 dark:text-slate-500 mt-4 space-y-1">
          <p>{t("about_tech_stack")}</p>
          <p>{t("about_ocr_v3")}</p>
          <p>{t("about_translation_v3")}</p>
          {trialAvailable && <p>{t("about_trial_model")}</p>}
          <p>{t("about_license")}</p>
        </div>
      </div>
    </div>
  );
}
