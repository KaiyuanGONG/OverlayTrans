import type { I18nKeys } from "@/i18n";

export type UserErrorContext =
  | "api_text"
  | "api_vision"
  | "translation"
  | "local";

// Provider HTTP failures are reported as "API error <status>: <body>".
function isProviderResponse(message: string): boolean {
  return message.includes("api error ");
}

// Local-mode failures can mention loopback connections or HTTP codes; they
// must not be explained as an online provider problem.
function isLocalFailure(message: string, context: UserErrorContext): boolean {
  return (
    context === "local" ||
    /\blocal (translation|api|stream|runtime)\b/.test(message)
  );
}

function isInvalidKey(message: string): boolean {
  return (
    /\b401\b/.test(message) ||
    message.includes("invalid api key") ||
    message.includes("authentication")
  );
}

function isInsufficientBalance(message: string): boolean {
  return (
    /\b402\b/.test(message) ||
    message.includes("insufficient balance") ||
    message.includes("余额不足") ||
    message.includes("欠费") ||
    message.includes("arrearage") ||
    message.includes("credit_balance_exhausted") ||
    message.includes("insufficient_quota")
  );
}

function isRegionUnsupported(message: string): boolean {
  return (
    message.includes("country, region, or territory not supported") ||
    message.includes("location is not supported") ||
    message.includes("unsupported_country_region_territory")
  );
}

function isModelNotFound(message: string): boolean {
  return (
    /\b404\b/.test(message) ||
    message.includes("model not found") ||
    message.includes("model_not_found") ||
    message.includes("does not exist") ||
    message.includes("模型不存在")
  );
}

function isUnreachable(message: string): boolean {
  return (
    message.includes("network error") ||
    message.includes("dns error") ||
    message.includes("connection refused") ||
    message.includes("tcp connect") ||
    message.includes("connect timeout") ||
    /\btls\b/.test(message)
  );
}

/**
 * A free-trial failure. The backend reports it as
 * "Trial error <code> (HTTP <status>, limit <n>, retry after <s> s, request <id>, partial)",
 * with only the known parts in parentheses (src-tauri/src/services/trial.rs).
 */
export interface TrialErrorDetails {
  /** The gateway's error.code, or a client code such as "network". */
  code: string;
  status?: number;
  dailyLimit?: number;
  retryAfterSeconds?: number;
  /** X-Request-Id, quoted when reporting a problem. */
  requestId?: string;
  partial: boolean;
}

const TRIAL_ERROR = /\bTrial error ([a-z0-9_]+)(?: \(([^)]*)\))?/;

export function parseTrialError(error: unknown): TrialErrorDetails | null {
  const match = TRIAL_ERROR.exec(String(error));
  if (!match) return null;
  const details: TrialErrorDetails = { code: match[1], partial: false };
  for (const part of (match[2] ?? "").split(", ")) {
    let value: RegExpExecArray | null;
    if ((value = /^HTTP (\d{3})$/.exec(part))) details.status = Number(value[1]);
    else if ((value = /^limit (\d+)$/.exec(part))) details.dailyLimit = Number(value[1]);
    else if ((value = /^retry after (\d+) s$/.exec(part))) details.retryAfterSeconds = Number(value[1]);
    else if ((value = /^request ([A-Za-z0-9-]+)$/.exec(part))) details.requestId = value[1];
    else if (part === "partial") details.partial = true;
  }
  return details;
}

// Gateway codes are mapped by code, never by HTTP status: a spent allowance
// is a 429 or a 503 but must not read as a busy service.
const TRIAL_ERROR_KEYS = new Map<string, I18nKeys>([
  ["trial_quota_exhausted", "error_trial_quota_exhausted"],
  ["trial_budget_exhausted", "error_trial_budget_exhausted"],
  // These errors carry neither the token's total nor its end date;
  // trialErrorText (lib/trial.ts) adds them when the code's rules are known.
  ["trial_total_exhausted", "error_trial_total_exhausted_plain"],
  ["token_expired", "error_trial_token_expired_plain"],
  ["trial_paused", "error_trial_paused"],
  ["invalid_token", "error_trial_token_invalid"],
  ["token_disabled", "error_trial_token_disabled"],
  ["text_too_long", "error_trial_text_too_long"],
  ["rate_limited", "error_trial_rate_limited"],
  ["invalid_code", "error_trial_code_invalid"],
  ["code_already_redeemed", "error_trial_code_used"],
  ["code_used_up", "error_trial_code_used_up"],
  ["unavailable", "error_trial_unavailable"],
  ["network", "error_trial_network"],
  ["timeout", "error_request_timeout"],
]);

export function trialErrorKey(details: TrialErrorDetails): I18nKeys {
  const { code, status } = details;
  if (code === "trial_quota_exhausted" && details.dailyLimit === undefined) {
    return "error_trial_quota_exhausted_plain";
  }
  // Without a status nothing was sent: no code has been redeemed yet.
  if (code === "missing_token") {
    return status === undefined ? "error_trial_no_token" : "error_trial_token_invalid";
  }
  const key = TRIAL_ERROR_KEYS.get(code);
  if (key) return key;
  if (code.startsWith("upstream_")) return "error_trial_upstream";
  // Answers without a readable code (for example from the proxy in front).
  if (status === 429) return "error_trial_rate_limited";
  if (status !== undefined && status >= 500) return "error_service_unavailable";
  return "error_trial_generic";
}

export function userFacingErrorKey(
  error: unknown,
  context: UserErrorContext,
): I18nKeys {
  const trial = parseTrialError(error);
  if (trial) return trialErrorKey(trial);
  const message = String(error).toLowerCase();
  if (
    !isProviderResponse(message) &&
    (message.includes("api key") || message.includes("api 密钥"))
  ) {
    return context === "api_vision"
      ? "error_image_key_missing"
      : "error_api_key_missing";
  }
  if (
    message.includes("vlm 模型") ||
    message.includes("图像模型") ||
    message.includes("image model")
  ) {
    return "error_image_model_missing";
  }
  if (
    message.includes("不支持视觉") ||
    message.includes("不支持图像") ||
    message.includes("does not support vision") ||
    message.includes("does not support image")
  ) {
    return "error_image_unsupported";
  }
  if (
    message.includes("language pack") ||
    message.includes("ocr pack") ||
    message.includes("ocr 包") ||
    message.includes("语言包")
  ) {
    return "error_ocr_language";
  }
  const remote = !isLocalFailure(message, context);
  if (remote) {
    if (isInvalidKey(message)) return "error_api_key_invalid";
    if (isInsufficientBalance(message)) return "error_insufficient_balance";
    if (isRegionUnsupported(message)) return "error_region_unsupported";
    if (isModelNotFound(message)) return "error_model_not_found";
    if (isUnreachable(message)) return "error_network_unreachable";
  }
  if (message.includes("timeout") || message.includes("timed out")) {
    return "error_request_timeout";
  }
  if (/\b(429|502|503|504)\b/.test(message) || message.includes("service unavailable")) {
    return "error_service_unavailable";
  }
  if (remote && message.includes("error sending request")) {
    return "error_network_unreachable";
  }
  if (context === "local") return "error_local_runtime";
  if (context === "api_text" || context === "api_vision") {
    return "error_api_test_generic";
  }
  return "error_translation_generic";
}

export function qualityFallbackWarningKey(warning: string): I18nKeys | null {
  if (!warning.includes("图像翻译失败，已改用文本翻译")) return null;
  if (warning.includes("请求超时")) return "warning_quality_fallback_timeout";
  if (warning.includes("服务暂不可用")) return "warning_quality_fallback_service";
  if (warning.includes("响应格式异常")) return "warning_quality_fallback_response";
  return "warning_quality_fallback_request";
}
