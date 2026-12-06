import type { I18nKeys } from "@/i18n";
import type { PresetGroup } from "@/lib/region";
import { presetLabel } from "@/lib/trial";

/**
 * <option>s for a provider <select>, one <optgroup> per labeled group from
 * groupPresets(). The custom option is rendered last, and only when the
 * caller passes a label for it.
 */
export function ProviderOptions({
  groups,
  t,
  customLabel,
}: {
  groups: PresetGroup[];
  t: (key: I18nKeys) => string;
  customLabel?: string;
}) {
  return (
    <>
      {groups.map((group) => {
        if (group.key === "custom") {
          return customLabel ? (
            <option key="custom" value="custom">
              {customLabel}
            </option>
          ) : null;
        }
        const options = group.presets.map((preset) => (
          <option key={preset.id} value={preset.id}>
            {presetLabel(preset, t)}
          </option>
        ));
        return group.labelKey ? (
          <optgroup key={group.key} label={t(group.labelKey)}>
            {options}
          </optgroup>
        ) : (
          options
        );
      })}
    </>
  );
}
