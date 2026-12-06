//! Auto-mode text stability: decides when OCR text in Speed and Local Auto
//! mode is ready to translate.
//!
//! Typewriter-style dialogue reveals a line over several samples, and OCR of
//! an unchanged line can still jitter by a character. Text is translated
//! only once it reads the same on two consecutive samples, and text that is
//! a near copy of the last translated line is ignored.

/// OCR text at least this similar to the last translated text counts as the
/// same line (OCR jitter), so it is not translated again.
pub const SAME_LINE_SIMILARITY: f64 = 0.9;

/// Every Nth Auto sample runs OCR even when the image hash reports no change,
/// so a change the coarse 8×8 hash missed is still caught (about 2 s at the
/// default 500 ms interval).
pub const FORCED_OCR_EVERY_SAMPLES: u64 = 4;

/// Fast confirmation cadence (ms) when a frame change was just seen or OCR is
/// holding pending typewriter text awaiting its second identical sample.
pub const AUTO_FAST_CONFIRM_INTERVAL_MS: u64 = 180;

/// Compute the sleep duration before the next Auto poll sample.
pub fn effective_auto_interval_ms(configured_ms: u64, fast_confirm: bool) -> u64 {
    let clamped = configured_ms.max(100);
    if fast_confirm {
        clamped.min(AUTO_FAST_CONFIRM_INTERVAL_MS)
    } else {
        clamped
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum AutoDecision {
    /// Nothing to translate: no text, or a near copy of the last translated
    /// text. Any pending text is dropped.
    Skip,
    /// New or still-changing text: keep it as pending and compare it with
    /// the next sample.
    Wait(String),
    /// The pending text was read again unchanged: translate it.
    Translate,
}

/// Decide what to do with the OCR text of one Auto sample. All inputs are
/// whitespace-normalized comparison keys.
pub fn decide(last_translated: Option<&str>, pending: Option<&str>, current: &str) -> AutoDecision {
    if current.trim().is_empty() {
        return AutoDecision::Skip;
    }
    if last_translated.is_some_and(|last| similarity(last, current) >= SAME_LINE_SIMILARITY) {
        return AutoDecision::Skip;
    }
    if pending == Some(current) {
        AutoDecision::Translate
    } else {
        AutoDecision::Wait(current.to_string())
    }
}

/// Whether an Auto sample needs OCR. Quality mode (`text_mode == false`)
/// follows the image hash only; Speed and Local also run OCR while a text is
/// waiting for confirmation and on every `FORCED_OCR_EVERY_SAMPLES`th sample.
pub fn should_ocr_sample(
    hash_changed: bool,
    text_mode: bool,
    has_pending: bool,
    sample: u64,
) -> bool {
    hash_changed || (text_mode && (has_pending || sample % FORCED_OCR_EVERY_SAMPLES == 0))
}

/// Character-level similarity in [0, 1]: one minus the Levenshtein distance
/// divided by the length of the longer text.
pub fn similarity(a: &str, b: &str) -> f64 {
    let a: Vec<char> = a.chars().collect();
    let b: Vec<char> = b.chars().collect();
    let longest = a.len().max(b.len());
    if longest == 0 {
        return 1.0;
    }
    1.0 - levenshtein(&a, &b) as f64 / longest as f64
}

fn levenshtein(a: &[char], b: &[char]) -> usize {
    let mut previous: Vec<usize> = (0..=b.len()).collect();
    let mut current = vec![0; b.len() + 1];
    for (i, left) in a.iter().enumerate() {
        current[0] = i + 1;
        for (j, right) in b.iter().enumerate() {
            let substitution = previous[j] + usize::from(left != right);
            current[j + 1] = substitution.min(previous[j + 1] + 1).min(current[j] + 1);
        }
        std::mem::swap(&mut previous, &mut current);
    }
    previous[b.len()]
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Feed consecutive OCR samples through `decide` the way the Auto loop
    /// does and return the texts that were translated.
    fn run(samples: &[&str]) -> Vec<String> {
        let mut last: Option<String> = None;
        let mut pending: Option<String> = None;
        let mut translated = Vec::new();
        for sample in samples {
            match decide(last.as_deref(), pending.as_deref(), sample) {
                AutoDecision::Skip => pending = None,
                AutoDecision::Wait(text) => pending = Some(text),
                AutoDecision::Translate => {
                    pending = None;
                    last = Some(sample.to_string());
                    translated.push(sample.to_string());
                }
            }
        }
        translated
    }

    #[test]
    fn empty_text_is_skipped() {
        assert_eq!(decide(None, None, ""), AutoDecision::Skip);
        assert_eq!(decide(None, Some("hello"), "   "), AutoDecision::Skip);
    }

    #[test]
    fn new_text_waits_for_a_second_identical_sample() {
        assert_eq!(
            decide(None, None, "Hello there"),
            AutoDecision::Wait("Hello there".to_string())
        );
        assert_eq!(
            decide(None, Some("Hello there"), "Hello there"),
            AutoDecision::Translate
        );
    }

    #[test]
    fn growing_text_keeps_waiting_while_pending_is_a_prefix() {
        assert_eq!(
            decide(None, Some("Hello"), "Hello wor"),
            AutoDecision::Wait("Hello wor".to_string())
        );
    }

    #[test]
    fn near_copies_of_the_last_translation_are_skipped() {
        let last = "The quick brown fox jumps over the lazy dog.";
        let jitter = "The quick brown fox jumps over the 1azy dog.";
        assert!(similarity(last, jitter) >= SAME_LINE_SIMILARITY);
        assert_eq!(decide(Some(last), None, jitter), AutoDecision::Skip);
        assert_eq!(decide(Some(last), Some(jitter), jitter), AutoDecision::Skip);
    }

    #[test]
    fn short_lines_must_match_exactly_to_count_as_the_same() {
        // One character in a short line is more than 10 % of it.
        assert_eq!(
            decide(Some("Yes."), None, "Yes!"),
            AutoDecision::Wait("Yes!".to_string())
        );
    }

    #[test]
    fn typewriter_dialogue_is_translated_once_when_complete() {
        let translated = run(&[
            "She",
            "She said",
            "She said that",
            "She said that it was fine.",
            "She said that it was fine.",
            "She said that it was fine.",
            "She said that it was flne.",
        ]);
        assert_eq!(translated, ["She said that it was fine."]);
    }

    #[test]
    fn the_next_line_is_translated_after_the_first() {
        let translated = run(&[
            "First line of dialogue.",
            "First line of dialogue.",
            "",
            "Second",
            "Second line, longer.",
            "Second line, longer.",
        ]);
        assert_eq!(
            translated,
            ["First line of dialogue.", "Second line, longer."]
        );
    }

    #[test]
    fn similarity_is_character_based_and_symmetric() {
        assert_eq!(similarity("", ""), 1.0);
        assert_eq!(similarity("abc", ""), 0.0);
        assert_eq!(similarity("你好世界", "你好世界"), 1.0);
        assert!((similarity("你好世界", "你好世间") - 0.75).abs() < 1e-9);
        assert_eq!(
            similarity("kitten", "sitting"),
            similarity("sitting", "kitten")
        );
        assert!((similarity("kitten", "sitting") - (1.0 - 3.0 / 7.0)).abs() < 1e-9);
    }

    #[test]
    fn quality_mode_follows_the_image_hash_only() {
        for sample in 0..8 {
            assert!(should_ocr_sample(true, false, false, sample));
            assert!(!should_ocr_sample(false, false, true, sample));
        }
    }

    #[test]
    fn text_modes_force_ocr_every_fourth_sample_and_while_pending() {
        let forced: Vec<u64> = (1..=12)
            .filter(|sample| should_ocr_sample(false, true, false, *sample))
            .collect();
        assert_eq!(forced, [4, 8, 12]);
        assert!(should_ocr_sample(false, true, true, 1));
        assert!(should_ocr_sample(true, true, false, 1));
    }

    #[test]
    fn fast_confirm_shortens_idle_poll_interval_without_dropping_below_min() {
        assert_eq!(effective_auto_interval_ms(500, false), 500);
        assert_eq!(effective_auto_interval_ms(500, true), 180);
        assert_eq!(effective_auto_interval_ms(120, true), 120);
        assert_eq!(effective_auto_interval_ms(40, false), 100);
    }
}
