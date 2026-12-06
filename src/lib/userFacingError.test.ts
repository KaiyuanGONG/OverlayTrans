import { describe, expect, it } from "vitest";
import { getLocale } from "@/i18n";
import {
  parseTrialError,
  qualityFallbackWarningKey,
  userFacingErrorKey,
} from "@/lib/userFacingError";

describe("userFacingErrorKey", () => {
  it.each([
    ["API Key 为空", "api_vision", "error_image_key_missing"],
    ["VLM 模型未配置", "api_vision", "error_image_model_missing"],
    ["provider does not support vision", "translation", "error_image_unsupported"],
    ["OCR language pack is not installed", "translation", "error_ocr_language"],
    ["request timed out after 30s", "api_text", "error_request_timeout"],
    ["HTTP 503 giant body", "translation", "error_service_unavailable"],
    ["llama server failed", "local", "error_local_runtime"],
  ] as const)("maps %s in %s", (message, context, expected) => {
    expect(userFacingErrorKey(message, context)).toBe(expected);
  });

  it.each([
    ["Translation failed: 未配置 API Key。请打开设置", "translation", "error_api_key_missing"],
    ["API Key 为空；请先在当前页面输入密钥。", "api_text", "error_api_key_missing"],
    [
      'Translation failed: API error 401: {"error":{"message":"Authentication Fails, Your api key: ****abcd is invalid"}}',
      "translation",
      "error_api_key_invalid",
    ],
    ['API error 401: {"error":{"message":"Invalid API Key","code":"invalid_api_key"}}', "api_text", "error_api_key_invalid"],
    ['API error 402: {"error":{"message":"Insufficient Balance"}}', "translation", "error_insufficient_balance"],
    ['API error 429: {"error":{"code":"1113","message":"您的账户已欠费，请充值后重试"}}', "translation", "error_insufficient_balance"],
    ["API error 400: Access denied, please make sure your account is in good standing. Arrearage", "api_text", "error_insufficient_balance"],
    ['API error 429: {"error":{"code":"credit_balance_exhausted"}}', "translation", "error_insufficient_balance"],
    ['API error 403: {"error":{"code":"unsupported_country_region_territory","message":"Country, region, or territory not supported"}}', "translation", "error_region_unsupported"],
    ["API error 400: User location is not supported for the API use.", "api_text", "error_region_unsupported"],
    ["API error 404: The model `gpt-old` does not exist or you do not have access to it.", "translation", "error_model_not_found"],
    ['API error 400: {"error":{"code":"1211","message":"模型不存在，请检查模型代码"}}', "api_text", "error_model_not_found"],
    [
      "Translation failed: Network error: error sending request for url (https://api.openai.com/v1/chat/completions): client error (Connect): dns error: failed to lookup address information",
      "translation",
      "error_network_unreachable",
    ],
    [
      "Network error: error sending request for url (https://api.groq.com/openai/v1/chat/completions): client error (Connect): operation timed out",
      "api_text",
      "error_network_unreachable",
    ],
    ["tcp connect error: Connection refused (os error 111)", "translation", "error_network_unreachable"],
    ["received fatal alert during TLS handshake", "translation", "error_network_unreachable"],
    [
      "Request timed out: error sending request for url (https://api.deepseek.com/v1/chat/completions): operation timed out",
      "translation",
      "error_request_timeout",
    ],
    ["error sending request for url (https://example.com/v1/chat/completions)", "translation", "error_network_unreachable"],
    ["API error 503: upstream overloaded", "translation", "error_service_unavailable"],
  ] as const)("maps provider failure %s in %s", (message, context, expected) => {
    expect(userFacingErrorKey(message, context)).toBe(expected);
  });

  it("does not report a rejected key as a missing key", () => {
    expect(userFacingErrorKey("API error 400: API key not valid. Please pass a valid API key.", "api_text"))
      .not.toBe("error_api_key_missing");
  });

  it("never explains Local-mode failures as an online provider problem", () => {
    expect(
      userFacingErrorKey(
        "Local translation failed: Failed to send local streaming request: error sending request for url (http://127.0.0.1:8080/v1/chat/completions): client error (Connect): tcp connect error: Connection refused (os error 111)",
        "translation",
      ),
    ).toBe("error_translation_generic");
    expect(userFacingErrorKey("Local API returned HTTP 404 Not Found", "translation"))
      .toBe("error_translation_generic");
    expect(
      userFacingErrorKey(
        "Download failed: network error: Failed to start download: error sending request for url (https://huggingface.co/x): dns error",
        "local",
      ),
    ).toBe("error_local_runtime");
  });

  it("never returns raw provider payloads", () => {
    expect(userFacingErrorKey("provider secret diagnostic payload", "translation"))
      .toBe("error_translation_generic");
  });

  it("localizes the known quality fallback warning", () => {
    expect(qualityFallbackWarningKey("图像翻译失败，已改用文本翻译：请求超时"))
      .toBe("warning_quality_fallback_timeout");
    expect(qualityFallbackWarningKey("unrelated warning")).toBeNull();
  });
});

describe("free trial errors", () => {
  it("reads every part of the backend's trial error text", () => {
    expect(
      parseTrialError(
        "Translation failed: Trial error trial_quota_exhausted (HTTP 429, limit 300, retry after 3600 s, request 9c11a0989c0c)",
      ),
    ).toEqual({
      code: "trial_quota_exhausted",
      status: 429,
      dailyLimit: 300,
      retryAfterSeconds: 3600,
      requestId: "9c11a0989c0c",
      partial: false,
    });
    expect(parseTrialError("Trial error upstream_error (request abc123, partial)")).toEqual({
      code: "upstream_error",
      requestId: "abc123",
      partial: true,
    });
    expect(parseTrialError("Trial error network")).toEqual({ code: "network", partial: false });
    expect(parseTrialError('API error 429: {"error":{"code":"trial_quota_exhausted"}}')).toBeNull();
  });

  it.each([
    ["Trial error trial_quota_exhausted (HTTP 429, limit 300, retry after 3600 s)", "error_trial_quota_exhausted"],
    ["Trial error trial_quota_exhausted (HTTP 429)", "error_trial_quota_exhausted_plain"],
    ["Trial error trial_budget_exhausted (HTTP 503, retry after 3600 s)", "error_trial_budget_exhausted"],
    ["Trial error trial_total_exhausted (HTTP 429, limit 300, request 0123456789ab)", "error_trial_total_exhausted_plain"],
    ["Trial error trial_total_exhausted (HTTP 429)", "error_trial_total_exhausted_plain"],
    ["Trial error token_expired (HTTP 401)", "error_trial_token_expired_plain"],
    ["Trial error trial_paused (HTTP 503, retry after 3600 s)", "error_trial_paused"],
    ["Trial error trial_paused (HTTP 503)", "error_trial_paused"],
    ["Trial error missing_token", "error_trial_no_token"],
    ["Trial error missing_token (HTTP 401)", "error_trial_token_invalid"],
    ["Trial error invalid_token (HTTP 401, request 0123456789ab)", "error_trial_token_invalid"],
    ["Trial error token_disabled (HTTP 401)", "error_trial_token_disabled"],
    ["Trial error text_too_long (HTTP 413)", "error_trial_text_too_long"],
    ["Trial error rate_limited (HTTP 429, retry after 42 s)", "error_trial_rate_limited"],
    ["Trial error upstream_overloaded (HTTP 503, retry after 5 s)", "error_trial_upstream"],
    ["Trial error upstream_error (HTTP 502)", "error_trial_upstream"],
    ["Trial error upstream_unreachable (HTTP 502)", "error_trial_upstream"],
    ["Trial error upstream_timeout (HTTP 504)", "error_trial_upstream"],
    ["Trial error invalid_code (HTTP 400)", "error_trial_code_invalid"],
    ["Trial error code_already_redeemed (HTTP 409)", "error_trial_code_used"],
    ["Trial error code_used_up (HTTP 409)", "error_trial_code_used_up"],
    ["Trial error unavailable", "error_trial_unavailable"],
    ["Trial error network", "error_trial_network"],
    ["Trial error timeout", "error_request_timeout"],
    ["Trial error http_error (HTTP 502)", "error_service_unavailable"],
    ["Trial error http_error (HTTP 429)", "error_trial_rate_limited"],
    ["Trial error http_error (HTTP 413)", "error_trial_generic"],
    ["Trial error internal_error (HTTP 500)", "error_service_unavailable"],
    ["Trial error invalid_target (HTTP 400)", "error_trial_generic"],
    ["Trial error bad_response", "error_trial_generic"],
    ["Trial error constructor", "error_trial_generic"],
  ] as const)("maps %s by its code, not by its HTTP status", (message, expected) => {
    for (const context of ["translation", "api_text", "api_vision"] as const) {
      expect(userFacingErrorKey(`Translation failed: ${message}`, context)).toBe(expected);
    }
  });

  it("finds the trial error at the end of a Quality fallback chain", () => {
    expect(
      userFacingErrorKey(
        "Quality translation failed: VLM translation failed: API error 503: busy; Speed fallback failed: Translation failed: Trial error trial_budget_exhausted (HTTP 503, retry after 100 s)",
        "translation",
      ),
    ).toBe("error_trial_budget_exhausted");
  });

  it("never reads an expired token or a used-up total as a refused key or a busy service", () => {
    for (const context of ["translation", "api_text", "api_vision"] as const) {
      expect(userFacingErrorKey("Trial error token_expired (HTTP 401)", context)).not.toBe("error_api_key_invalid");
      expect(userFacingErrorKey("Trial error trial_total_exhausted (HTTP 429)", context)).not.toMatch(
        /rate_limited|service_unavailable/,
      );
      expect(userFacingErrorKey("Trial error trial_paused (HTTP 503)", context)).not.toBe("error_service_unavailable");
    }
  });

  it("uses the agreed wording for the gateway 0.2.0 codes", () => {
    const zh = getLocale("zh");
    expect(zh.error_trial_total_exhausted).toBe("这个兑换码的 {total} 条额度已经用完。");
    expect(zh.error_trial_token_expired).toBe("免费试用已经到期（{date}）。");
    expect(zh.error_trial_paused).toBe("免费试用暂时停了，请留意作者的通知。");
    expect(zh.error_trial_code_used_up).toBe("这个兑换码的名额已经用完");
  });

  it("uses the contract wording for a spent allowance", () => {
    expect(getLocale("zh").error_trial_quota_exhausted).toBe(
      "今天的 {limit} 条免费试用已经用完，北京时间 0 点后恢复。",
    );
    expect(getLocale("zh").error_trial_budget_exhausted).toBe(
      "今天的免费试用总额度已经用完，北京时间 0 点后恢复。",
    );
  });
});
