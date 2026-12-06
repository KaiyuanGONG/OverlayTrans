/// Normalize OCR whitespace without destroying legitimate Latin word spacing.
///
/// WinRT may insert spaces between individually recognized CJK words. We first
/// collapse arbitrary whitespace, then remove a space only when both adjacent
/// characters are CJK characters or CJK punctuation.
pub fn normalize_ocr_spacing(text: &str) -> String {
    let collapsed = text.split_whitespace().collect::<Vec<_>>().join(" ");
    if collapsed.is_empty() {
        return collapsed;
    }

    let chars: Vec<char> = collapsed.chars().collect();
    let mut result = String::with_capacity(collapsed.len());
    let mut previous_is_cjk = false;

    for (index, &ch) in chars.iter().enumerate() {
        if ch == ' ' && previous_is_cjk {
            let next_is_cjk = chars[index + 1..]
                .iter()
                .find(|next| !next.is_whitespace())
                .is_some_and(|next| is_cjk(*next));
            if next_is_cjk {
                continue;
            }
        }
        previous_is_cjk = is_cjk(ch);
        result.push(ch);
    }

    result
}

/// Normalize OCR text line by line: spacing inside each line is cleaned with
/// [`normalize_ocr_spacing`], empty lines are dropped and the remaining lines
/// are joined with `\n`. Line breaks carry meaning for subtitles (one line
/// per speaker or sentence), so they are kept for the translator.
pub fn normalize_ocr_lines(text: &str) -> String {
    text.lines()
        .map(normalize_ocr_spacing)
        .filter(|line| !line.is_empty())
        .collect::<Vec<_>>()
        .join("\n")
}

fn is_cjk(ch: char) -> bool {
    matches!(ch,
        '\u{4E00}'..='\u{9FFF}'   | // CJK Unified Ideographs
        '\u{3400}'..='\u{4DBF}'   | // CJK Extension A
        '\u{F900}'..='\u{FAFF}'   | // CJK Compatibility Ideographs
        '\u{3040}'..='\u{309F}'   | // Hiragana
        '\u{30A0}'..='\u{30FF}'   | // Katakana
        '\u{3000}'..='\u{303F}'   | // CJK symbols and punctuation
        '\u{FF00}'..='\u{FFEF}'     // Full-width forms
    )
}

#[cfg(test)]
mod tests {
    use super::{normalize_ocr_lines, normalize_ocr_spacing};

    #[test]
    fn line_normalization_keeps_line_breaks() {
        assert_eq!(
            normalize_ocr_lines("  Alice:  Hi   there \r\n\n 你 好 ， 世 界 \n"),
            "Alice: Hi there\n你好，世界"
        );
    }

    #[test]
    fn line_normalization_is_idempotent_and_drops_blank_text() {
        let once = normalize_ocr_lines("こ ん に ち は\n\n  \nworld  2");
        assert_eq!(once, "こんにちは\nworld 2");
        assert_eq!(normalize_ocr_lines(&once), once);
        assert_eq!(normalize_ocr_lines(" \n \t\n"), "");
    }

    #[test]
    fn removes_chinese_inter_word_spaces() {
        assert_eq!(normalize_ocr_spacing("你 好 ， 世 界 ！"), "你好，世界！");
    }

    #[test]
    fn removes_japanese_inter_word_spaces() {
        assert_eq!(
            normalize_ocr_spacing("こ ん に ち は 、 世 界"),
            "こんにちは、世界"
        );
    }

    #[test]
    fn preserves_latin_word_spaces() {
        assert_eq!(
            normalize_ocr_spacing("  hello   brave\nnew world  "),
            "hello brave new world"
        );
    }

    #[test]
    fn preserves_mixed_language_boundaries() {
        assert_eq!(
            normalize_ocr_spacing("Player 说: 你 好 world 2"),
            "Player 说: 你好 world 2"
        );
    }
}
