/**
 * Auto-mode sensitivity presets for TriggerConfig.change_threshold, the
 * perceptual-hash distance the capture area must exceed before it is
 * translated again (services/change_detector.rs). Lower means more sensitive.
 */
export const SENSITIVITY_LEVELS = ["high", "medium", "low"] as const;
export type SensitivityLevel = (typeof SENSITIVITY_LEVELS)[number];

export const SENSITIVITY_THRESHOLD: Record<SensitivityLevel, number> = {
  high: 2,
  medium: 4,
  low: 8,
};

/**
 * The preset closest to a stored threshold, so values saved by the old 1–20
 * slider still show a sensible choice. Ties go to "medium".
 */
export function sensitivityLevel(threshold: number): SensitivityLevel {
  if (threshold <= SENSITIVITY_THRESHOLD.high) return "high";
  if (threshold > 6) return "low";
  return "medium";
}
