import type { I18nKeys } from "@/i18n";
import type { PresetInfo, UiRegion } from "@/types/config";

/** Region after "auto" has been resolved. */
export type ResolvedRegion = "cn" | "intl";

/**
 * Time zones that put the user behind the mainland network. Hong Kong and
 * Macau are included on purpose: the overseas providers block them as well.
 * "PRC", "Hongkong" and "Asia/Macao" are the IANA backward-compatible names.
 */
const CN_TIME_ZONES = new Set([
  "Asia/Shanghai",
  "Asia/Chongqing",
  "Asia/Chungking",
  "Asia/Harbin",
  "Asia/Urumqi",
  "Asia/Kashgar",
  "Asia/Hong_Kong",
  "Asia/Macau",
  "Asia/Macao",
  "Hongkong",
  "PRC",
]);

function systemTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone ?? "";
  } catch {
    return "";
  }
}

export function resolveRegion(
  pref: UiRegion | undefined,
  timeZone: string = systemTimeZone(),
): ResolvedRegion {
  if (pref === "cn" || pref === "intl") return pref;
  return CN_TIME_ZONES.has(timeZone) ? "cn" : "intl";
}

/** A provider counts as reachable unless the backend says otherwise. */
export function isMainlandReachable(preset: PresetInfo): boolean {
  return preset.mainland_reachable !== false;
}

/** True when the user is in mainland China and the provider usually is not reachable there. */
export function needsOverseasNetwork(
  preset: PresetInfo | undefined,
  region: ResolvedRegion,
): boolean {
  return region === "cn" && !!preset && !isMainlandReachable(preset);
}

export type PresetGroupKey = "reachable" | "overseas" | "all" | "custom";

export interface PresetGroup {
  key: PresetGroupKey;
  /** Heading for the <optgroup>; null renders the options without a heading. */
  labelKey: I18nKeys | null;
  presets: PresetInfo[];
}

/**
 * Orders providers for a <select>. In mainland China the providers that work
 * without a proxy come first. The "custom" group is always last: it stands for
 * the free-form custom provider option, which is not a backend preset, and also
 * collects a "custom" entry if the backend ever sends one.
 */
export function groupPresets(presets: PresetInfo[], region: ResolvedRegion): PresetGroup[] {
  const named = presets.filter((preset) => preset.id !== "custom");
  const custom: PresetGroup = {
    key: "custom",
    labelKey: null,
    presets: presets.filter((preset) => preset.id === "custom"),
  };

  if (region === "intl") {
    return [{ key: "all", labelKey: null, presets: named }, custom];
  }

  const groups: PresetGroup[] = [
    {
      key: "reachable",
      labelKey: "region_group_reachable",
      presets: named.filter(isMainlandReachable),
    },
    {
      key: "overseas",
      labelKey: "region_group_overseas",
      presets: named.filter((preset) => !isMainlandReachable(preset)),
    },
  ];
  return [...groups.filter((group) => group.presets.length > 0), custom];
}

/** Presets in the order groupPresets displays them, without the custom entry. */
export function orderedPresets(presets: PresetInfo[], region: ResolvedRegion): PresetInfo[] {
  return groupPresets(presets, region)
    .filter((group) => group.key !== "custom")
    .flatMap((group) => group.presets);
}
