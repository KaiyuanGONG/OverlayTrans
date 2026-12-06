import { describe, expect, it } from "vitest";
import { DEFAULT_CONFIG } from "@/types/config";
import { SENSITIVITY_THRESHOLD, sensitivityLevel } from "@/lib/triggerSensitivity";

describe("trigger sensitivity", () => {
  it("maps the three choices to the stored thresholds", () => {
    expect(SENSITIVITY_THRESHOLD).toEqual({ high: 2, medium: 4, low: 8 });
  });

  it("shows the default threshold as the middle choice", () => {
    expect(sensitivityLevel(DEFAULT_CONFIG.trigger.change_threshold)).toBe("medium");
  });

  it.each([
    [1, "high"],
    [2, "high"],
    [3, "medium"],
    [4, "medium"],
    [6, "medium"],
    [7, "low"],
    [8, "low"],
    [20, "low"],
  ] as const)("shows a stored threshold of %i as %s", (threshold, level) => {
    expect(sensitivityLevel(threshold)).toBe(level);
  });
});
