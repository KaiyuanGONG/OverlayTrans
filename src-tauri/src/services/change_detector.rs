/// Perceptual hash-based change detection.
///
/// Uses an 8×8 DoubleGradient image hash (img_hash) to compare consecutive frames.
/// Only triggers OCR/translation when the screen content meaningfully changes.
#[cfg(test)]
use image::RgbaImage;
use image::{DynamicImage, GrayImage};
use img_hash::{Hasher, HasherConfig, ImageHash};

fn double_gradient_hasher() -> Hasher {
    HasherConfig::new()
        .hash_alg(img_hash::HashAlg::DoubleGradient)
        .hash_size(8, 8)
        .to_hasher()
}

fn compute_luma_hash(gray: GrayImage) -> ImageHash {
    double_gradient_hasher().hash_image(&DynamicImage::ImageLuma8(gray))
}

fn compare_and_update(
    current: ImageHash,
    last_hash: &mut Option<ImageHash>,
    threshold: u32,
) -> bool {
    match last_hash.take() {
        None => {
            *last_hash = Some(current);
            true
        }
        Some(prev) => {
            let dist = prev.dist(&current);
            *last_hash = Some(current);
            dist > threshold
        }
    }
}

/// Fast BGRA change detection without allocating a full RGBA buffer.
/// Samples directly to a compact grayscale grid (<= 128×128) in a single pass.
pub fn has_changed_bgra(
    bgra: &[u8],
    width: u32,
    height: u32,
    last_hash: &mut Option<ImageHash>,
    threshold: u32,
) -> bool {
    if width == 0 || height == 0 || bgra.len() < (width as usize) * (height as usize) * 4 {
        return false;
    }

    let sample_w = width.min(128);
    let sample_h = height.min(128);
    let mut luma = Vec::with_capacity((sample_w * sample_h) as usize);
    let stride_x = width as usize;

    for sy in 0..sample_h as usize {
        let src_y = sy * (height as usize) / (sample_h as usize);
        let row_off = src_y * stride_x;
        for sx in 0..sample_w as usize {
            let src_x = sx * (width as usize) / (sample_w as usize);
            let idx = (row_off + src_x) * 4;
            let b = u32::from(bgra[idx]);
            let g = u32::from(bgra[idx + 1]);
            let r = u32::from(bgra[idx + 2]);
            luma.push(((77 * r + 150 * g + 29 * b) >> 8) as u8);
        }
    }

    let gray = GrayImage::from_raw(sample_w, sample_h, luma)
        .expect("sampled luma size matches sample dimensions");
    compare_and_update(compute_luma_hash(gray), last_hash, threshold)
}

/// Returns true if the image is significantly different from the cached hash.
///
/// `threshold` is the maximum Hamming distance to consider "same" (typically 4).
#[cfg(test)]
pub fn has_changed(img: &RgbaImage, last_hash: &mut Option<ImageHash>, threshold: u32) -> bool {
    let current = double_gradient_hasher().hash_image(img);
    compare_and_update(current, last_hash, threshold)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn identical_images_not_changed() {
        let img = RgbaImage::from_pixel(64, 64, image::Rgba([128, 64, 32, 255]));
        let mut last = None;
        assert!(has_changed(&img, &mut last, 4)); // first call always true
        assert!(!has_changed(&img, &mut last, 4)); // same image → not changed
    }

    #[test]
    fn clearly_different_images_are_changed() {
        let img_a = RgbaImage::from_pixel(64, 64, image::Rgba([0, 0, 0, 255]));
        let mut img_b = img_a.clone();
        for y in 24..40 {
            for x in 24..40 {
                img_b.put_pixel(x, y, image::Rgba([255, 255, 255, 255]));
            }
        }
        let mut last = None;
        assert!(has_changed(&img_a, &mut last, 4));
        assert!(has_changed(&img_b, &mut last, 0));
    }

    #[test]
    fn bgra_change_detection_tracks_identical_and_changed_frames() {
        let mut frame_a = vec![0u8; 256 * 256 * 4];
        for px in frame_a.chunks_exact_mut(4) {
            px[0] = 32;
            px[1] = 64;
            px[2] = 128;
            px[3] = 255;
        }
        let mut last = None;
        assert!(has_changed_bgra(&frame_a, 256, 256, &mut last, 4));
        assert!(!has_changed_bgra(&frame_a, 256, 256, &mut last, 4));

        let mut frame_b = frame_a.clone();
        for y in 80..180 {
            for x in 80..180 {
                let idx = (y * 256 + x) * 4;
                frame_b[idx] = 255;
                frame_b[idx + 1] = 255;
                frame_b[idx + 2] = 255;
            }
        }
        assert!(has_changed_bgra(&frame_b, 256, 256, &mut last, 0));
    }
}
