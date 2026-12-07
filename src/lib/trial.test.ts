import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/plugin-shell", () => ({ open: vi.fn().mockResolvedValue(undefined) }));

import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-shell";
import { getLocale } from "@/i18n";
import {
  applyQuota,
  extractInviteCode,
  formatCount,
  formatTrialDate,
  openTrialPortal,
  safeApplyUrl,
  trialEnd,
  trialErrorText,
  trialUsageLine,
  type TrialUsage,
} from "@/lib/trial";

// Noon in Beijing; still the morning of the same day in UTC.
const NOW = new Date("2026-10-05T12:00:00+08:00");
const END = "2026-10-31T14:23:05+08:00";

function usage(extra: Partial<TrialUsage> = {}): TrialUsage {
  return {
    daily_limit: 300,
    remaining: 287,
    total_limit: null,
    total_used: 13,
    total_remaining: null,
    expires_at: null,
    ...extra,
  };
}

describe("free trial counts and dates", () => {
  it("groups digits in both languages", () => {
    expect(formatCount(1200, "zh")).toBe("1,200");
    expect(formatCount(1200, "en")).toBe("1,200");
    expect(formatCount(287, "zh")).toBe("287");
  });

  it("names the day a gateway time falls on in Beijing", () => {
    expect(formatTrialDate(END, "zh", NOW)).toBe("10 月 31 日");
    expect(formatTrialDate(END, "en", NOW)).toBe("October 31");
    // Shortly after midnight in Beijing, but still October 30 in UTC.
    expect(formatTrialDate("2026-10-31T00:30:00+08:00", "zh", NOW)).toBe("10 月 31 日");
    expect(formatTrialDate("2026-10-30T20:00:00Z", "en", NOW)).toBe("October 31");
  });

  it("adds the year when it is not this year", () => {
    expect(formatTrialDate("2027-01-05T10:00:00+08:00", "zh", NOW)).toBe("2027 年 1 月 5 日");
    expect(formatTrialDate("2027-01-05T10:00:00+08:00", "en", NOW)).toBe("January 5, 2027");
  });

  it("gives nothing for text that is not a time", () => {
    expect(formatTrialDate("soon", "zh", NOW)).toBeNull();
    expect(formatTrialDate("", "en", NOW)).toBeNull();
  });
});

describe("free trial usage line", () => {
  it("keeps the daily line for a code with only a daily limit", () => {
    expect(trialUsageLine(usage(), "zh", NOW)).toBe("今天还剩 287 / 300 条，北京时间 0 点重置");
    // A 0.1.0 gateway sends neither the total nor the end date.
    expect(trialUsageLine({ daily_limit: 300, remaining: 287 }, "en", NOW)).toBe(
      "287 of 300 translations left today, resets at midnight Beijing time",
    );
  });

  it("adds the total left and the end date when the code has them", () => {
    const capped = usage({ total_limit: 1500, total_used: 300, total_remaining: 1200, expires_at: END });
    expect(trialUsageLine(capped, "zh", NOW)).toBe(
      "今天还剩 287 / 300 条 · 总共还剩 1,200 条 · 有效期到 10 月 31 日",
    );
    expect(trialUsageLine(capped, "en", NOW)).toBe(
      "287 of 300 translations left today · 1,200 left in total · valid until October 31",
    );
  });

  it("leaves out the parts the code does not have", () => {
    expect(trialUsageLine(usage({ total_limit: 1500, total_remaining: 1200 }), "zh", NOW)).toBe(
      "今天还剩 287 / 300 条 · 总共还剩 1,200 条",
    );
    expect(trialUsageLine(usage({ expires_at: END }), "zh", NOW)).toBe(
      "今天还剩 287 / 300 条 · 有效期到 10 月 31 日",
    );
    expect(trialUsageLine(usage({ expires_at: "garbled" }), "zh", NOW)).toBe(
      "今天还剩 287 / 300 条，北京时间 0 点重置",
    );
  });
});

describe("free trial usage updates", () => {
  it("takes the counts from a translation and keeps the rules of the code", () => {
    const before = usage({ total_limit: 1500, total_used: 300, total_remaining: 1200, expires_at: END });
    expect(applyQuota(before, { daily_limit: 300, remaining: 286, total_remaining: 1199 })).toEqual({
      ...before,
      remaining: 286,
      total_remaining: 1199,
    });
    // An answer without the total keeps the last one known.
    expect(applyQuota(before, { daily_limit: 300, remaining: 286 }).total_remaining).toBe(1200);
  });

  it("starts from the translation when the usage has not been read", () => {
    expect(applyQuota(null, { daily_limit: 300, remaining: 286, total_remaining: null })).toEqual({
      daily_limit: 300,
      remaining: 286,
      total_remaining: null,
    });
  });
});

describe("free trial end", () => {
  const now = NOW.getTime();

  it("follows the gateway's code when the usage could not be read", () => {
    expect(trialEnd(null, "token_expired", now)).toBe("expired");
    expect(trialEnd(null, "trial_total_exhausted", now)).toBe("used_up");
    expect(trialEnd(null, "network", now)).toBeNull();
    expect(trialEnd(null, null, now)).toBeNull();
  });

  it("reads the end from the usage", () => {
    expect(trialEnd(usage({ expires_at: "2026-10-01T00:00:00+08:00" }), null, now)).toBe("expired");
    expect(trialEnd(usage({ expires_at: END }), null, now)).toBeNull();
    expect(trialEnd(usage({ total_limit: 1500, total_remaining: 0 }), null, now)).toBe("used_up");
    expect(trialEnd(usage({ total_limit: 1500, total_remaining: 1 }), null, now)).toBeNull();
    expect(trialEnd(usage(), null, now)).toBeNull();
  });
});

describe("free trial error text", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("names the total and the end date when the rules of the code are known", () => {
    const rules = { total_limit: 1500, expires_at: END };
    expect(trialErrorText("error_trial_total_exhausted_plain", "zh", null, rules)).toBe(
      "这个兑换码的 1,500 条额度已经用完。",
    );
    expect(trialErrorText("error_trial_token_expired_plain", "zh", null, rules)).toBe(
      "免费试用已经到期（10 月 31 日）。",
    );
    expect(trialErrorText("error_trial_total_exhausted_plain", "en", null, rules)).toBe(
      "All 1,500 translations of this redeem code are used up.",
    );
    expect(trialErrorText("error_trial_token_expired_plain", "en", null, rules)).toBe(
      "The free trial has expired (October 31).",
    );
  });

  it("keeps the plain wording when they are not", () => {
    expect(trialErrorText("error_trial_total_exhausted_plain", "zh", null, null)).toBe("这个兑换码的额度已经用完。");
    expect(trialErrorText("error_trial_total_exhausted_plain", "zh", null, { total_limit: null })).toBe(
      "这个兑换码的额度已经用完。",
    );
    expect(trialErrorText("error_trial_token_expired_plain", "zh", null, {})).toBe("免费试用已经到期。");
    expect(trialErrorText("error_trial_token_expired_plain", "zh", null, { expires_at: "soon" })).toBe(
      "免费试用已经到期。",
    );
  });

  it("fills the daily limit and leaves other messages as they are", () => {
    expect(
      trialErrorText("error_trial_quota_exhausted", "zh", {
        code: "trial_quota_exhausted",
        dailyLimit: 300,
        partial: false,
      }),
    ).toBe("今天的 300 条免费试用已经用完，北京时间 0 点后恢复。");
    expect(trialErrorText("error_trial_paused", "zh")).toBe("免费试用暂时停了，请留意作者的通知。");
    expect(trialErrorText("error_translation_generic", "en")).toBe(getLocale("en").error_translation_generic);
  });
});

describe("extractInviteCode", () => {
  it("extracts raw codes and #invite= URLs", () => {
    expect(extractInviteCode("  OT-ABCD-EFGH-1234  ")).toBe("OT-ABCD-EFGH-1234");
    expect(extractInviteCode("https://trial.example.com/ot/#invite=OT-ABCD-EFGH-1234")).toBe("OT-ABCD-EFGH-1234");
    expect(extractInviteCode("https://trial.example.com/ot/?invite=OT-1111-2222")).toBe("OT-1111-2222");
  });
});

describe("safeApplyUrl and openTrialPortal", () => {
  it("does not open a trial portal when the build is disabled", async () => {
    vi.mocked(open).mockClear();
    vi.mocked(invoke).mockResolvedValueOnce({ available: false, apply_url: "https://trial.example.com/#apply" });
    await openTrialPortal();
    expect(vi.mocked(open)).not.toHaveBeenCalled();
  });

  it("opens a valid HTTPS application link reported by an enabled build", async () => {
    const portal = "https://trial.example.com/custom/#apply";
    expect(safeApplyUrl(portal)).toBe(portal);
    expect(safeApplyUrl("file:///C:/Windows/win.ini")).toBeNull();
    expect(safeApplyUrl("javascript:alert(1)")).toBeNull();
    expect(safeApplyUrl("http://trial.example.com/#apply")).toBeNull();
    expect(safeApplyUrl("https://user:password@trial.example.com/#apply")).toBeNull();

    vi.mocked(invoke).mockResolvedValueOnce({ available: true, apply_url: "file:///C:/Windows/System32/cmd.exe" });
    await openTrialPortal();
    expect(vi.mocked(open)).not.toHaveBeenCalled();

    vi.mocked(invoke).mockResolvedValueOnce({ available: true, apply_url: portal });
    await openTrialPortal();
    expect(vi.mocked(open)).toHaveBeenLastCalledWith(portal);
  });
});
