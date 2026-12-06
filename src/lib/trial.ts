/**
 * Free trial: translation through the author's gateway after redeeming a
 * code. Builds without a gateway report it unavailable, and then the trial
 * appears nowhere. The gateway address never reaches the frontend.
 */
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-shell";
import { fill, getLocale, type I18nKeys, type LangCode } from "@/i18n";
import { selectProviderConfig } from "@/lib/configContract";
import type { TrialErrorDetails } from "@/lib/userFacingError";
import type { ApiConfig, PresetInfo } from "@/types/config";

export const TRIAL_PROVIDER_ID = "trial";
export const DEFAULT_TRIAL_URL = "https://try.meetgloss.com/ot";
export const DEFAULT_APPLY_URL = `${DEFAULT_TRIAL_URL}/#apply`;

/** Sent by the backend with the allowance each trial translation reports. */
export const TRIAL_USAGE_EVENT = "trial-usage";

/** The allowance a trial translation reports (TRIAL_USAGE_EVENT). */
export interface TrialQuota {
  daily_limit: number;
  remaining: number;
  /** Translations left in total, for a token with a total cap. */
  total_remaining?: number | null;
}

/**
 * The rules of a redeemed code besides the daily limit: a total cap and an
 * end date (RFC 3339, Beijing time). Null when the code has none of them,
 * and always from a gateway older than 0.2.0.
 */
export interface TrialRules {
  total_limit?: number | null;
  expires_at?: string | null;
  route?: string | null;
  supports_vision?: boolean | null;
}

/** What trial_usage returns: today's allowance and the rules of the code. */
export interface TrialUsage extends TrialRules {
  daily_limit: number;
  remaining: number;
  total_used?: number | null;
  total_remaining?: number | null;
}

/** What trial_redeem returns. The token itself stays in the backend. */
export interface TrialRedeemResult extends TrialRules {
  token_id: string;
  daily_limit: number;
  /** Revision of the config update that carries the new credential. */
  revision: number;
}

export type TrialEnd = "expired" | "used_up";

export interface TrialInfo {
  available: boolean;
  apply_url: string;
}

/** Extract an invite code from a raw code or a gateway #invite=/ ?invite= link. */
export function extractInviteCode(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return "";
  const hashOrQuery = /[?#&](?:invite|code)=([^&#\s]+)/i.exec(trimmed);
  if (hashOrQuery?.[1]) {
    try {
      return decodeURIComponent(hashOrQuery[1]).trim();
    } catch {
      return hashOrQuery[1].trim();
    }
  }
  return trimmed;
}

/** Validate an external trial portal URL, allowing HTTPS URLs only. */
export function safeApplyUrl(url: string | undefined, configuredTrialUrl?: string): string {
  const trimmed = url?.trim() ?? "";
  if (!trimmed || /[\u0000-\u001f\u007f]/.test(trimmed)) return DEFAULT_APPLY_URL;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return DEFAULT_APPLY_URL;
    const allowedOrigins = new Set<string>([new URL(DEFAULT_APPLY_URL).origin]);
    if (configuredTrialUrl?.trim()) {
      try {
        const configured = new URL(configuredTrialUrl.trim());
        if (configured.protocol === "https:") {
          allowedOrigins.add(configured.origin);
        }
      } catch {
        // Ignore malformed custom trial URL override.
      }
    }
    return allowedOrigins.has(parsed.origin) ? trimmed : DEFAULT_APPLY_URL;
  } catch {
    return DEFAULT_APPLY_URL;
  }
}

/** Gateway availability and trial application URL. Never rejects. */
export async function fetchTrialInfo(configuredTrialUrl?: string): Promise<TrialInfo> {
  try {
    const info = await invoke<{ available?: boolean; apply_url?: string }>("trial_info");
    if (info && typeof info.available === "boolean") {
      return {
        available: info.available,
        apply_url: safeApplyUrl(info.apply_url, configuredTrialUrl),
      };
    }
  } catch {
    // Fallback to unavailable when invoked outside Tauri or mocked.
  }
  return { available: false, apply_url: DEFAULT_APPLY_URL };
}

/** Whether this build offers the free trial. Never rejects. */
export async function fetchTrialAvailable(): Promise<boolean> {
  return (await fetchTrialInfo()).available;
}

/** Open the official 7-day free trial portal (HTTPS only). Never rejects. */
export async function openTrialPortal(configuredTrialUrl?: string): Promise<void> {
  const info = await fetchTrialInfo(configuredTrialUrl);
  await Promise.resolve(open(safeApplyUrl(info.apply_url, configuredTrialUrl))).catch(() => {});
}

/** Asks the gateway once; translations then report through TRIAL_USAGE_EVENT. */
export async function fetchTrialUsage(): Promise<TrialUsage> {
  return invoke<TrialUsage>("trial_usage");
}

/**
 * The usage after a translation reported `quota`. Translations do not
 * repeat the rules of the code, so those stay from the last usage answer.
 */
export function applyQuota(usage: TrialUsage | null, quota: TrialQuota): TrialUsage {
  return {
    ...usage,
    daily_limit: quota.daily_limit,
    remaining: quota.remaining,
    total_remaining: quota.total_remaining ?? usage?.total_remaining ?? null,
  };
}

/**
 * Whether the token has run out for good: from the gateway's error code when
 * the usage could not be read, otherwise from the usage itself.
 */
export function trialEnd(
  usage: TrialUsage | null,
  errorCode: string | null,
  now: number = Date.now(),
): TrialEnd | null {
  if (errorCode === "token_expired") return "expired";
  if (errorCode === "trial_total_exhausted") return "used_up";
  if (!usage) return null;
  const end = usage.expires_at ? Date.parse(usage.expires_at) : Number.NaN;
  if (!Number.isNaN(end) && end <= now) return "expired";
  if (usage.total_remaining === 0) return "used_up";
  return null;
}

/** A count in the UI language, with digit grouping: "1,200". */
export function formatCount(count: number, lang: LangCode): string {
  return count.toLocaleString(lang === "zh" ? "zh-CN" : "en-US");
}

// The trial counts its days in Beijing time.
const BEIJING = "Asia/Shanghai";

function beijingDay(moment: Date): { year: string; month: string; day: string } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: BEIJING,
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(moment);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? "";
  return { year: part("year"), month: part("month"), day: part("day") };
}

/**
 * The day a gateway time falls on in Beijing, in the UI language:
 * "10 月 31 日" or "October 31", with the year when it is not this year.
 * Null when the text is not a time.
 */
export function formatTrialDate(value: string, lang: LangCode, now: Date = new Date()): string | null {
  const time = Date.parse(value);
  if (Number.isNaN(time)) return null;
  const date = new Date(time);
  const day = beijingDay(date);
  const withYear = day.year !== beijingDay(now).year;
  if (lang === "zh") {
    const monthDay = `${day.month} 月 ${day.day} 日`;
    return withYear ? `${day.year} 年 ${monthDay}` : monthDay;
  }
  return new Intl.DateTimeFormat("en-US", {
    timeZone: BEIJING,
    month: "long",
    day: "numeric",
    ...(withYear ? { year: "numeric" as const } : {}),
  }).format(date);
}

/**
 * The allowance line in settings, without the parts the code does not have:
 * "今天还剩 287 / 300 条 · 总共还剩 1,200 条 · 有效期到 10 月 31 日". With only a
 * daily limit it still says when the day resets.
 */
export function trialUsageLine(usage: TrialUsage, lang: LangCode, now: Date = new Date()): string {
  const text = getLocale(lang);
  const today = {
    remaining: formatCount(usage.remaining, lang),
    limit: formatCount(usage.daily_limit, lang),
  };
  const parts: string[] = [];
  if (usage.total_remaining != null) {
    parts.push(fill(text.trial_usage_total, { remaining: formatCount(usage.total_remaining, lang) }));
  }
  const endDate = usage.expires_at ? formatTrialDate(usage.expires_at, lang, now) : null;
  if (endDate) parts.push(fill(text.trial_usage_expires, { date: endDate }));
  if (parts.length === 0) return fill(text.trial_usage_line, today);
  return [fill(text.trial_usage_today, today), ...parts].join(" · ");
}

/**
 * The text for a mapped error key, completed with what is known: the daily
 * limit from the error, the total and the end date from the rules of the
 * code (trial errors do not carry them). Without them the plain wording stays.
 */
export function trialErrorText(
  key: I18nKeys,
  lang: LangCode,
  details?: TrialErrorDetails | null,
  rules?: TrialRules | null,
): string {
  const text = getLocale(lang);
  if (key === "error_trial_total_exhausted_plain" && rules?.total_limit != null) {
    return fill(text.error_trial_total_exhausted, { total: formatCount(rules.total_limit, lang) });
  }
  if (key === "error_trial_token_expired_plain" && rules?.expires_at) {
    const date = formatTrialDate(rules.expires_at, lang);
    if (date) return fill(text.error_trial_token_expired, { date });
  }
  return fill(text[key], { limit: details?.dailyLimit ?? "" });
}

/** The provider name, in the UI language for the free trial. */
export function presetLabel(preset: PresetInfo, t: (key: I18nKeys) => string): string {
  return preset.id === TRIAL_PROVIDER_ID ? t("provider_trial") : preset.label;
}

export function hasTrialToken(api: ApiConfig): boolean {
  return !!api.trial?.token?.trim();
}

/**
 * The text profile offered when the trial is used up: Zhipu GLM with its
 * free default model. The user still has to paste a Zhipu API key.
 */
export async function zhipuFreeModelConfig(api: ApiConfig): Promise<ApiConfig | null> {
  const presets = await invoke<PresetInfo[]>("get_presets");
  const zhipu = presets.find((preset) => preset.id === "zhipu");
  return zhipu ? selectProviderConfig(api, zhipu) : null;
}
