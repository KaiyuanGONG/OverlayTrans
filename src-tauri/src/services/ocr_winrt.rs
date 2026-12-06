/// Windows Native OCR via WinRT Windows.Media.Ocr.OcrEngine.
///
/// Advantages:
/// - Zero additional download (uses system-built-in engine)
/// - Very fast: typically < 100ms on modern hardware
///
/// Supported languages (requires corresponding Windows language pack):
/// - English  ("en-US")
/// - Japanese ("ja-JP")
/// - Simplified Chinese ("zh-Hans")
///
/// Limitations:
/// - Requires the relevant language pack installed
/// - Struggles with artistic/styled fonts (Galgame art fonts)
use anyhow::{Context, Result};
use image::RgbaImage;

use crate::models::ocr_result::OcrResult;

/// Recognize text directly from opaque top-down BGRA pixels (no channel swap).
pub async fn recognize_bgra(
    bgra: Vec<u8>,
    width: u32,
    height: u32,
    lang_tag: &str,
) -> Result<OcrResult> {
    let lang_tag = lang_tag.to_string();
    tokio::task::spawn_blocking(move || recognize_bgra_sync(&bgra, width, height, &lang_tag))
        .await
        .context("spawn_blocking panicked in ocr_winrt::recognize_bgra")?
}

/// Check if the WinRT OCR engine is available for the given BCP-47 language tag.
#[cfg(windows)]
pub fn is_available_for(lang_tag: &str) -> bool {
    cached_engine(lang_tag).is_ok()
}

#[cfg(windows)]
fn cached_engine(lang_tag: &str) -> Result<windows::Media::Ocr::OcrEngine> {
    use std::collections::HashMap;
    use std::sync::{Mutex, OnceLock};
    use windows::{core::HSTRING, Globalization::Language, Media::Ocr::OcrEngine};

    static ENGINE_CACHE: OnceLock<Mutex<HashMap<String, OcrEngine>>> = OnceLock::new();
    let cache = ENGINE_CACHE.get_or_init(|| Mutex::new(HashMap::new()));
    let key = lang_tag.to_ascii_lowercase();

    if let Ok(guard) = cache.lock() {
        if let Some(engine) = guard.get(&key) {
            return Ok(engine.clone());
        }
    }

    let lang = Language::CreateLanguage(&HSTRING::from(lang_tag))?;
    let engine = OcrEngine::TryCreateFromLanguage(&lang)
        .context("Failed to create WinRT OCR engine — language pack may not be installed")?;

    if let Ok(mut guard) = cache.lock() {
        guard.insert(key, engine.clone());
    }
    Ok(engine)
}

#[cfg(not(windows))]
pub fn is_available_for(_lang_tag: &str) -> bool {
    false
}

#[cfg(windows)]
fn recognize_bgra_sync(bgra: &[u8], width: u32, height: u32, lang_tag: &str) -> Result<OcrResult> {
    use std::time::Instant;
    use windows::Media::Ocr::OcrEngine;

    let start = Instant::now();
    let engine = cached_engine(lang_tag)?;
    let drop_furigana = is_japanese(lang_tag);

    let mut text = recognize_bgra_text(&engine, bgra, width, height, drop_furigana)?;

    // Small subtitle strips are often too low-resolution for WinRT OCR;
    // one retry at twice the size recovers many of them.
    if text.is_empty() {
        let max_dimension = OcrEngine::MaxImageDimension().unwrap_or(0);
        if let Some((up_w, up_h)) = upscale_size(width, height, max_dimension) {
            let mut rgba = Vec::with_capacity(bgra.len());
            for px in bgra.chunks_exact(4) {
                rgba.extend_from_slice(&[px[2], px[1], px[0], u8::MAX]);
            }
            if let Some(img) = RgbaImage::from_raw(width, height, rgba) {
                let upscaled = image::imageops::resize(
                    &img,
                    up_w,
                    up_h,
                    image::imageops::FilterType::Triangle,
                );
                let up_bgra = rgba_to_opaque_bgra(upscaled.as_raw());
                match recognize_bgra_text(&engine, &up_bgra, up_w, up_h, drop_furigana) {
                    Ok(retried) => text = retried,
                    Err(e) => log::debug!("Upscaled OCR retry failed: {e:#}"),
                }
            }
        }
    }

    let latency_ms = start.elapsed().as_millis() as u64;

    Ok(OcrResult {
        text,
        confidences: Vec::new(), // WinRT doesn't expose per-word confidence
        boxes: Vec::new(),
        engine: format!("winrt-{lang_tag}"),
        latency_ms,
    })
}

/// Run one OCR pass directly from opaque BGRA bytes.
#[cfg(windows)]
fn recognize_bgra_text(
    engine: &windows::Media::Ocr::OcrEngine,
    bgra: &[u8],
    width: u32,
    height: u32,
    drop_furigana: bool,
) -> Result<String> {
    let bitmap = software_bitmap_bgra(bgra, width, height)?;
    let result = engine.RecognizeAsync(&bitmap)?.get()?;

    let mut lines = Vec::new();
    for line in result.Lines()? {
        let mut words = Vec::new();
        for word in line.Words()? {
            let rect = word.BoundingRect()?;
            words.push(OcrWordBox {
                text: word.Text()?.to_string(),
                x: rect.X,
                y: rect.Y,
                width: rect.Width,
                height: rect.Height,
            });
        }
        lines.push(words);
    }
    Ok(build_text(lines, drop_furigana))
}

/// Copy opaque BGRA bytes directly into a `SoftwareBitmap` (zero channel swap or PNG).
#[cfg(windows)]
fn software_bitmap_bgra(
    bgra: &[u8],
    width: u32,
    height: u32,
) -> Result<windows::Graphics::Imaging::SoftwareBitmap> {
    use windows::{
        Graphics::Imaging::{BitmapPixelFormat, SoftwareBitmap},
        Storage::Streams::DataWriter,
    };

    let width = i32::try_from(width).context("OCR image is too wide")?;
    let height = i32::try_from(height).context("OCR image is too tall")?;

    let writer = DataWriter::new()?;
    writer.WriteBytes(bgra)?;
    let buffer = writer.DetachBuffer()?;

    Ok(SoftwareBitmap::CreateCopyFromBuffer(
        &buffer,
        BitmapPixelFormat::Bgra8,
        width,
        height,
    )?)
}

#[cfg(not(windows))]
fn recognize_bgra_sync(
    _bgra: &[u8],
    _width: u32,
    _height: u32,
    _lang_tag: &str,
) -> Result<OcrResult> {
    anyhow::bail!("WinRT OCR is only available on Windows")
}

// ── Text assembly (platform independent, unit-tested everywhere) ──────────

/// Words lower than this fraction of the median word height may be ruby
/// (furigana) in Japanese text.
const RUBY_HEIGHT_RATIO: f32 = 0.6;

/// Frames shorter than this get one more OCR pass at twice the size when
/// the first pass finds no text.
const SMALL_IMAGE_HEIGHT: u32 = 200;

/// One recognized word and its bounding box in image pixels.
#[derive(Debug, Clone, PartialEq)]
#[cfg_attr(not(windows), allow(dead_code))]
struct OcrWordBox {
    text: String,
    x: f32,
    y: f32,
    width: f32,
    height: f32,
}

#[cfg_attr(not(windows), allow(dead_code))]
impl OcrWordBox {
    fn bottom(&self) -> f32 {
        self.y + self.height
    }

    fn horizontal_overlap(&self, other: &OcrWordBox) -> f32 {
        (self.x + self.width).min(other.x + other.width) - self.x.max(other.x)
    }

    fn vertical_overlap(&self, other: &OcrWordBox) -> f32 {
        self.bottom().min(other.bottom()) - self.y.max(other.y)
    }
}

#[cfg_attr(not(windows), allow(dead_code))]
fn is_japanese(lang_tag: &str) -> bool {
    lang_tag
        .split('-')
        .next()
        .is_some_and(|language| language.eq_ignore_ascii_case("ja"))
}

#[cfg_attr(not(windows), allow(dead_code))]
fn median(values: &[f32]) -> Option<f32> {
    if values.is_empty() {
        return None;
    }
    let mut sorted = values.to_vec();
    sorted.sort_by(f32::total_cmp);
    let middle = sorted.len() / 2;
    Some(if sorted.len() % 2 == 0 {
        (sorted[middle - 1] + sorted[middle]) / 2.0
    } else {
        sorted[middle]
    })
}

/// Whether `word` is furigana: lower than `RUBY_HEIGHT_RATIO` × the median
/// word height, not part of a row of full-size text (so 。、ー and small kana
/// inside a sentence are kept), and sitting directly above full-size text.
#[cfg_attr(not(windows), allow(dead_code))]
fn is_ruby(word: &OcrWordBox, min_full_height: f32, full_size: &[&OcrWordBox]) -> bool {
    if word.height >= min_full_height {
        return false;
    }
    let inside_text_row = full_size
        .iter()
        .any(|base| word.vertical_overlap(base) > 0.5 * word.height);
    if inside_text_row {
        return false;
    }
    full_size.iter().any(|base| {
        word.horizontal_overlap(base) > 0.0
            && word.bottom() <= base.y + 0.25 * base.height
            && base.y - word.bottom() <= 0.5 * base.height
    })
}

/// Drop furigana words; lines left empty disappear when the text is joined.
#[cfg_attr(not(windows), allow(dead_code))]
fn drop_ruby_words(lines: &mut [Vec<OcrWordBox>]) {
    let heights: Vec<f32> = lines
        .iter()
        .flatten()
        .map(|word| word.height)
        .filter(|height| height.is_finite() && *height > 0.0)
        .collect();
    let Some(median_height) = median(&heights) else {
        return;
    };
    let min_full_height = RUBY_HEIGHT_RATIO * median_height;
    let full_size: Vec<&OcrWordBox> = lines
        .iter()
        .flatten()
        .filter(|word| word.height >= min_full_height)
        .collect();
    let ruby: Vec<Vec<bool>> = lines
        .iter()
        .map(|words| {
            words
                .iter()
                .map(|word| is_ruby(word, min_full_height, &full_size))
                .collect()
        })
        .collect();
    for (words, flags) in lines.iter_mut().zip(ruby) {
        let mut flags = flags.into_iter();
        words.retain(|_| !flags.next().unwrap_or(false));
    }
}

/// Join each line's words with a space, normalize CJK spacing, drop empty
/// lines and join the lines with `\n`.
#[cfg_attr(not(windows), allow(dead_code))]
fn join_lines(lines: &[Vec<OcrWordBox>]) -> String {
    lines
        .iter()
        .map(|words| {
            let line = words
                .iter()
                .map(|word| word.text.as_str())
                .collect::<Vec<_>>()
                .join(" ");
            crate::utils::text::normalize_ocr_spacing(&line)
        })
        .filter(|line| !line.is_empty())
        .collect::<Vec<_>>()
        .join("\n")
}

/// Text of one OCR result. `drop_furigana` is set for Japanese.
#[cfg_attr(not(windows), allow(dead_code))]
fn build_text(mut lines: Vec<Vec<OcrWordBox>>, drop_furigana: bool) -> String {
    if drop_furigana {
        drop_ruby_words(&mut lines);
    }
    join_lines(&lines)
}

/// Size for the 2× retry, or `None` when the frame is tall enough or the
/// result would exceed the engine's maximum dimension (0 = unknown).
#[cfg_attr(not(windows), allow(dead_code))]
fn upscale_size(width: u32, height: u32, max_dimension: u32) -> Option<(u32, u32)> {
    if width == 0 || height == 0 || height >= SMALL_IMAGE_HEIGHT {
        return None;
    }
    let (width, height) = (width.checked_mul(2)?, height.checked_mul(2)?);
    let fits = max_dimension == 0 || (width <= max_dimension && height <= max_dimension);
    fits.then_some((width, height))
}

/// RGBA pixels to opaque BGRA. Screen captures can carry a zero alpha byte,
/// which must not make the bitmap transparent.
#[cfg_attr(not(windows), allow(dead_code))]
fn rgba_to_opaque_bgra(rgba: &[u8]) -> Vec<u8> {
    let mut bgra = Vec::with_capacity(rgba.len());
    for pixel in rgba.chunks_exact(4) {
        bgra.extend_from_slice(&[pixel[2], pixel[1], pixel[0], u8::MAX]);
    }
    bgra
}

#[cfg(test)]
mod tests {
    use super::*;

    fn word(text: &str, x: f32, y: f32, width: f32, height: f32) -> OcrWordBox {
        OcrWordBox {
            text: text.to_string(),
            x,
            y,
            width,
            height,
        }
    }

    /// A row of single-character words, each `size` px wide, starting at x=0.
    fn row(chars: &str, y: f32, size: f32) -> Vec<OcrWordBox> {
        chars
            .chars()
            .enumerate()
            .map(|(index, ch)| word(&ch.to_string(), index as f32 * size, y, size, size))
            .collect()
    }

    #[test]
    fn median_handles_odd_even_and_empty_input() {
        assert_eq!(median(&[]), None);
        assert_eq!(median(&[3.0, 1.0, 2.0]), Some(2.0));
        assert_eq!(median(&[4.0, 1.0, 3.0, 2.0]), Some(2.5));
    }

    #[test]
    fn lines_keep_their_breaks_and_lose_cjk_spaces() {
        let lines = vec![
            vec![
                word("Alice:", 0.0, 0.0, 60.0, 20.0),
                word("Hi", 70.0, 0.0, 20.0, 20.0),
            ],
            vec![],
            row("你好，世界", 30.0, 20.0),
        ];
        let text = build_text(lines, false);
        assert_eq!(text, "Alice: Hi\n你好，世界");
        assert_eq!(crate::utils::text::normalize_ocr_lines(&text), text);
    }

    #[test]
    fn furigana_line_above_kanji_is_dropped() {
        // かんじ (14 px) sits 4 px above 漢字 (30 px).
        let lines = vec![
            vec![
                word("か", 2.0, 32.0, 14.0, 14.0),
                word("ん", 18.0, 32.0, 14.0, 14.0),
                word("じ", 34.0, 32.0, 14.0, 14.0),
            ],
            row("漢字を読む", 50.0, 30.0),
        ];
        assert_eq!(build_text(lines, true), "漢字を読む");
    }

    #[test]
    fn furigana_merged_into_the_base_line_is_dropped() {
        let mut line = row("漢字です", 50.0, 30.0);
        line.insert(0, word("かん", 4.0, 33.0, 22.0, 13.0));
        line.insert(1, word("じ", 34.0, 33.0, 13.0, 13.0));
        assert_eq!(build_text(vec![line], true), "漢字です");
    }

    #[test]
    fn small_glyphs_inside_a_sentence_are_kept() {
        // っ, ー and 。 have small ink boxes but sit inside the text row.
        let mut line = row("ちょ", 50.0, 30.0);
        line.push(word("っ", 60.0, 62.0, 30.0, 16.0));
        line.push(word("と", 90.0, 50.0, 30.0, 30.0));
        line.push(word("ゲ", 120.0, 50.0, 30.0, 30.0));
        line.push(word("ー", 150.0, 63.0, 30.0, 3.0));
        line.push(word("ム", 180.0, 50.0, 30.0, 30.0));
        line.push(word("。", 210.0, 70.0, 10.0, 9.0));
        assert_eq!(build_text(vec![line], true), "ちょっとゲーム。");
    }

    #[test]
    fn small_glyphs_ending_the_previous_line_are_kept() {
        // Tight line spacing: the 。 of line one sits just above line two.
        let mut first = row("はい", 0.0, 30.0);
        first.push(word("。", 60.0, 20.0, 10.0, 9.0));
        let second = row("行きます", 34.0, 30.0);
        assert_eq!(build_text(vec![first, second], true), "はい。\n行きます");
    }

    #[test]
    fn an_ellipsis_line_is_not_mistaken_for_furigana() {
        let ellipsis = vec![word("……", 0.0, 12.0, 60.0, 4.0)];
        let next = row("そうか", 45.0, 30.0);
        assert_eq!(build_text(vec![ellipsis, next], true), "……\nそうか");
    }

    #[test]
    fn furigana_filter_only_runs_for_japanese() {
        let lines = vec![
            vec![word("small", 0.0, 32.0, 40.0, 10.0)],
            vec![word("Large", 0.0, 46.0, 60.0, 30.0)],
            vec![word("text", 70.0, 46.0, 50.0, 30.0)],
        ];
        assert_eq!(build_text(lines, false), "small\nLarge\ntext");
        assert!(is_japanese("ja-JP"));
        assert!(is_japanese("JA"));
        assert!(!is_japanese("en-US"));
        assert!(!is_japanese("zh-Hans"));
    }

    #[test]
    fn upscale_retry_is_limited_to_short_frames_within_engine_limits() {
        assert_eq!(upscale_size(640, 150, 2600), Some((1280, 300)));
        assert_eq!(upscale_size(640, 199, 0), Some((1280, 398)));
        assert_eq!(upscale_size(640, 200, 2600), None);
        assert_eq!(upscale_size(1400, 120, 2600), None);
        assert_eq!(upscale_size(0, 120, 2600), None);
        assert_eq!(upscale_size(640, 0, 2600), None);
    }

    #[test]
    fn rgba_is_reordered_to_opaque_bgra() {
        assert_eq!(
            rgba_to_opaque_bgra(&[1, 2, 3, 0, 10, 20, 30, 255]),
            [3, 2, 1, 255, 30, 20, 10, 255]
        );
    }
}
