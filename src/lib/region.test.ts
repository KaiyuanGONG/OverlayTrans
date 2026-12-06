import { describe, expect, it } from "vitest";
import { getLocale } from "@/i18n";
import type { PresetInfo } from "@/types/config";
import {
  groupPresets,
  needsOverseasNetwork,
  orderedPresets,
  resolveRegion,
} from "@/lib/region";

function preset(id: PresetInfo["id"], mainland_reachable?: boolean): PresetInfo {
  return {
    id,
    label: id,
    base_url: `https://${id}.example/v1`,
    text_models: [`${id}-text`],
    vlm_models: [],
    default_text_model: `${id}-text`,
    default_vlm_model: "",
    supports_vision: false,
    mainland_reachable,
  };
}

const presets = [
  preset("deepseek", true),
  preset("qwen", true),
  preset("zhipu", true),
  preset("gemini", false),
  preset("groq", false),
  preset("openai", false),
];

describe("resolveRegion", () => {
  it.each([
    "Asia/Shanghai",
    "Asia/Chongqing",
    "Asia/Chungking",
    "Asia/Harbin",
    "Asia/Urumqi",
    "Asia/Kashgar",
    "Asia/Hong_Kong",
    "Asia/Macau",
    "PRC",
  ])("treats %s as mainland China when the preference is auto", (timeZone) => {
    expect(resolveRegion("auto", timeZone)).toBe("cn");
    expect(resolveRegion(undefined, timeZone)).toBe("cn");
  });

  it.each(["Europe/Paris", "Asia/Tokyo", "Asia/Taipei", "America/New_York", "UTC", ""])(
    "treats %s as another region when the preference is auto",
    (timeZone) => {
      expect(resolveRegion("auto", timeZone)).toBe("intl");
    },
  );

  it("lets an explicit preference win over the time zone", () => {
    expect(resolveRegion("cn", "Europe/Paris")).toBe("cn");
    expect(resolveRegion("intl", "Asia/Shanghai")).toBe("intl");
  });

  it("falls back to the system time zone", () => {
    const expected = resolveRegion("auto", Intl.DateTimeFormat().resolvedOptions().timeZone);
    expect(resolveRegion("auto")).toBe(expected);
  });
});

describe("groupPresets", () => {
  it("splits providers by mainland reachability and keeps custom last", () => {
    const groups = groupPresets([...presets, preset("custom")], "cn");
    expect(groups.map((group) => group.key)).toEqual(["reachable", "overseas", "custom"]);
    expect(groups[0].presets.map((p) => p.id)).toEqual(["deepseek", "qwen", "zhipu"]);
    expect(groups[1].presets.map((p) => p.id)).toEqual(["gemini", "groq", "openai"]);
    expect(groups[2].presets.map((p) => p.id)).toEqual(["custom"]);
  });

  it("labels the mainland groups in plain words", () => {
    const zh = getLocale("zh");
    const [reachable, overseas] = groupPresets(presets, "cn");
    expect(zh[reachable.labelKey!]).toBe("中国大陆可直连");
    expect(zh[overseas.labelKey!]).toBe("需要境外网络");
  });

  it("counts a provider without reachability data as reachable", () => {
    const groups = groupPresets([preset("deepseek"), preset("gemini", false)], "cn");
    expect(groups[0].presets.map((p) => p.id)).toEqual(["deepseek"]);
    expect(groups[1].presets.map((p) => p.id)).toEqual(["gemini"]);
  });

  it("drops an empty group instead of rendering a bare heading", () => {
    const groups = groupPresets([preset("deepseek", true), preset("qwen", true)], "cn");
    expect(groups.map((group) => group.key)).toEqual(["reachable", "custom"]);
  });

  it("uses one unlabeled group outside mainland China", () => {
    const groups = groupPresets([preset("custom"), ...presets], "intl");
    expect(groups.map((group) => group.key)).toEqual(["all", "custom"]);
    expect(groups[0].labelKey).toBeNull();
    expect(groups[0].presets.map((p) => p.id)).toEqual(presets.map((p) => p.id));
  });

  it("lists presets in display order without the custom entry", () => {
    const mixed = [preset("gemini", false), preset("deepseek", true), preset("custom")];
    expect(orderedPresets(mixed, "cn").map((p) => p.id)).toEqual(["deepseek", "gemini"]);
    expect(orderedPresets(mixed, "intl").map((p) => p.id)).toEqual(["gemini", "deepseek"]);
  });
});

describe("needsOverseasNetwork", () => {
  it("flags blocked providers only for mainland users", () => {
    expect(needsOverseasNetwork(preset("gemini", false), "cn")).toBe(true);
    expect(needsOverseasNetwork(preset("gemini", false), "intl")).toBe(false);
    expect(needsOverseasNetwork(preset("deepseek", true), "cn")).toBe(false);
    expect(needsOverseasNetwork(undefined, "cn")).toBe(false);
  });
});
