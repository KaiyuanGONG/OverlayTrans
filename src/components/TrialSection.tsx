/**
 * Free-trial part of the API settings: the terms to agree to, the redeem
 * code form, and once a code is redeemed the token ID with today's allowance
 * and the code's total and end date, or that the token has run out.
 */
import { useEffect, useId, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { CircleAlert, ExternalLink } from "lucide-react";
import { useConfigStore } from "@/stores/configStore";
import { useLangStore } from "@/stores/langStore";
import { type I18nKeys } from "@/i18n";
import { parseTrialError, userFacingErrorKey } from "@/lib/userFacingError";
import {
  applyQuota,
  extractInviteCode,
  fetchTrialUsage,
  hasTrialToken,
  openTrialPortal,
  trialEnd,
  trialErrorText,
  trialUsageLine,
  TRIAL_USAGE_EVENT,
  type TrialQuota,
  type TrialUsage,
} from "@/lib/trial";
import { getTrialPrivacy, getTrialTerms, type LegalDocument } from "@/lib/trialTerms";
import type { ApiConfig } from "@/types/config";

// A refused token is dropped by the backend, which brings back the form;
// these say why.
const TOKEN_REFUSED = new Set<I18nKeys>(["error_trial_token_invalid", "error_trial_token_disabled"]);
// A token that ran out for good is kept (the author can extend it or add
// translations); the section says so next to the way out.
const TOKEN_ENDED = new Set(["token_expired", "trial_total_exhausted"]);

export function TrialSection({ api, isLoading }: { api: ApiConfig; isLoading: boolean }) {
  const { t, lang } = useLangStore();
  const redeemTrial = useConfigStore((state) => state.redeemTrial);
  const redeemed = hasTrialToken(api) ? api.trial ?? null : null;
  const tokenId = redeemed?.token_id ?? null;

  const [changing, setChanging] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [code, setCode] = useState("");
  const [redeeming, setRedeeming] = useState(false);
  const [formError, setFormError] = useState<I18nKeys | null>(null);
  const [usage, setUsage] = useState<TrialUsage | null>(null);
  const [usageError, setUsageError] = useState<I18nKeys | null>(null);
  const [endCode, setEndCode] = useState<string | null>(null);

  // Asked when the section appears (settings opened or the trial chosen) and
  // for each new token; translations then update it through the event.
  useEffect(() => {
    setUsage(null);
    setUsageError(null);
    setEndCode(null);
    if (!tokenId) return;
    let active = true;
    fetchTrialUsage()
      .then((answer) => {
        if (active) setUsage(answer);
      })
      .catch((error) => {
        if (!active) return;
        const gatewayCode = parseTrialError(error)?.code;
        if (gatewayCode && TOKEN_ENDED.has(gatewayCode)) {
          setEndCode(gatewayCode);
          return;
        }
        const key = userFacingErrorKey(error, "api_text");
        if (TOKEN_REFUSED.has(key)) setFormError(key);
        else setUsageError(key);
      });
    return () => {
      active = false;
    };
  }, [tokenId]);

  useEffect(() => {
    const unlisten = listen<TrialQuota>(TRIAL_USAGE_EVENT, (event) =>
      setUsage((current) => applyQuota(current, event.payload)),
    );
    return () => {
      void unlisten.then((stop) => stop());
    };
  }, []);

  const showForm = !redeemed || changing;
  const canRedeem = agreed && code.trim() !== "" && !redeeming && !isLoading;
  const end = trialEnd(usage, endCode);
  // The usage answer is the freshest; the stored credential still knows the
  // rules when the gateway only answers that the token expired.
  const rules = {
    total_limit: usage?.total_limit ?? redeemed?.total_limit ?? null,
    expires_at: usage?.expires_at ?? redeemed?.expires_at ?? null,
  };
  const endText =
    end === "expired"
      ? trialErrorText("error_trial_token_expired_plain", lang, null, rules)
      : end === "used_up"
      ? trialErrorText("error_trial_total_exhausted_plain", lang, null, rules)
      : null;

  const redeem = async () => {
    const normalized = extractInviteCode(code);
    if (!canRedeem || !normalized) return;
    setRedeeming(true);
    setFormError(null);
    try {
      await redeemTrial(normalized);
      setCode("");
      setChanging(false);
    } catch (error) {
      // The error text never contains the code or the token.
      console.error("Failed to redeem the trial code:", error);
      setFormError(userFacingErrorKey(error, "api_text"));
    } finally {
      setRedeeming(false);
    }
  };

  const route = usage?.route ?? redeemed?.route ?? null;
  const supportsVision = (usage?.supports_vision ?? redeemed?.supports_vision ?? true) === true;

  const buttonClass =
    "rounded bg-brand-indigo px-3 py-1.5 text-sm text-white hover:bg-indigo-600 disabled:opacity-50";
  const quietButtonClass =
    "rounded px-2 py-1 text-xs text-slate-600 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-700";

  return (
    <div className="mt-3 space-y-3" data-testid="trial-section">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-indigo-200/80 bg-indigo-50/70 px-3 py-2 text-xs dark:border-indigo-800/70 dark:bg-indigo-950/30">
        <span className="text-slate-700 dark:text-slate-200">{t("trial_no_key_desc")}</span>
        <button
          type="button"
          className="inline-flex shrink-0 items-center gap-1 rounded bg-brand-indigo px-2.5 py-1 font-medium text-white hover:bg-indigo-600"
          onClick={() => {
            void openTrialPortal(api.trial_url ?? undefined);
          }}
        >
          {t("trial_apply_btn")}
          <ExternalLink size={12} aria-hidden="true" />
        </button>
      </div>
      {showForm ? (
        <>
          <TrialConsent agreed={agreed} onAgreedChange={setAgreed} />
          <div className="flex items-center gap-2">
            <input
              aria-label={t("trial_code_label")}
              className="w-64 rounded bg-slate-200 px-2 py-1 font-mono text-sm dark:bg-slate-700"
              value={code}
              placeholder={t("trial_paste_placeholder")}
              autoComplete="off"
              spellCheck={false}
              disabled={redeeming}
              onChange={(event) => setCode(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") void redeem();
              }}
            />
            <button className={buttonClass} disabled={!canRedeem} onClick={() => void redeem()}>
              {redeeming ? t("trial_redeeming") : t("trial_redeem")}
            </button>
            {changing && (
              <button
                className={quietButtonClass}
                onClick={() => {
                  setChanging(false);
                  setCode("");
                  setFormError(null);
                }}
              >
                {t("trial_cancel")}
              </button>
            )}
          </div>
          {formError && (
            <p role="alert" className="text-xs text-rose-600 dark:text-rose-300">
              {t(formError)}
            </p>
          )}
        </>
      ) : (
        <div className="space-y-1.5 text-sm text-slate-600 dark:text-slate-300">
          <div className="flex flex-wrap items-center gap-2">
            <p>
              {t("trial_token_id")}
              <span className="ml-2 select-text font-mono text-xs">{redeemed.token_id}</span>
            </p>
            {route && (
              <span className="rounded-full border border-slate-300 bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200">
                {route === "mainland" ? t("trial_route_mainland") : t("trial_route_direct")}
              </span>
            )}
            {supportsVision && (
              <span className="rounded-full border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
                {t("trial_vision_supported")}
              </span>
            )}
          </div>
          {!endText && (
            <p data-testid="trial-usage">
              {usage ? trialUsageLine(usage, lang) : usageError ? t(usageError) : t("trial_usage_loading")}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            {endText && (
              <p
                role="status"
                data-testid="trial-ended"
                className="flex items-center gap-1.5 font-medium text-rose-600 dark:text-rose-300"
              >
                <CircleAlert size={14} className="shrink-0" aria-hidden="true" />
                {endText}
              </p>
            )}
            <button
              className={endText ? buttonClass : quietButtonClass}
              onClick={() => {
                setChanging(true);
                // Agreed when the current code was redeemed.
                setAgreed(true);
                setFormError(null);
              }}
            >
              {t("trial_change_code")}
            </button>
          </div>
        </div>
      )}
      <p className="text-xs text-slate-500 dark:text-slate-400">
        {supportsVision ? t("trial_text_and_vision") : t("trial_text_only")}
      </p>
    </div>
  );
}

function TrialConsent({
  agreed,
  onAgreedChange,
}: {
  agreed: boolean;
  onAgreedChange: (agreed: boolean) => void;
}) {
  const { t, lang } = useLangStore();
  const checkboxId = useId();
  const terms = getTrialTerms(lang);
  const privacy = getTrialPrivacy(lang);
  return (
    <div className="rounded-lg border border-slate-200 bg-white/70 p-3 text-xs text-slate-600 dark:border-slate-700 dark:bg-slate-900/40 dark:text-slate-300">
      <p className="text-sm font-medium text-slate-900 dark:text-slate-100">{t("trial_consent_title")}</p>
      <ul className="mt-1.5 list-disc space-y-1 pl-4">
        <li>{t("trial_consent_data")}</li>
        <li>{t("trial_consent_logs")}</li>
        <li>{t("trial_consent_limits")}</li>
      </ul>
      <details className="mt-2">
        <summary className="cursor-pointer text-indigo-600 hover:underline dark:text-indigo-300">
          {t("trial_consent_full")}
        </summary>
        <div className="mt-2 max-h-56 space-y-4 overflow-y-auto rounded border border-slate-200 p-2 dark:border-slate-700">
          <LegalText document={terms} lang={lang} />
          <LegalText document={privacy} lang={lang} />
        </div>
      </details>
      <div className="mt-2 flex items-start gap-2">
        <input
          id={checkboxId}
          type="checkbox"
          className="mt-0.5"
          checked={agreed}
          onChange={(event) => onAgreedChange(event.target.checked)}
        />
        <label htmlFor={checkboxId} className="text-slate-700 dark:text-slate-200">
          {t("trial_consent_agree")}
        </label>
      </div>
    </div>
  );
}

export function LegalText({ document, lang = "zh" }: { document: LegalDocument; lang?: string }) {
  return (
    <section className="select-text space-y-1.5" lang={lang === "en" ? "en" : "zh-CN"}>
      <h4 className="font-semibold text-slate-900 dark:text-slate-100">{document.title}</h4>
      <p className="text-slate-500 dark:text-slate-400">{document.updated}</p>
      {document.sections.map((section, index) => (
        <div key={index} className="space-y-1">
          {section.heading && <h5 className="font-medium text-slate-800 dark:text-slate-200">{section.heading}</h5>}
          {section.paragraphs.map((paragraph, line) => (
            <p key={line}>{paragraph}</p>
          ))}
          {section.items && (
            <ol className="list-decimal space-y-0.5 pl-5">
              {section.items.map((item, line) => (
                <li key={line}>{item}</li>
              ))}
            </ol>
          )}
        </div>
      ))}
    </section>
  );
}
