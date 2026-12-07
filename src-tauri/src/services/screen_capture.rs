/// Screen capture service.
///
/// Uses GDI BitBlt (reliable and simple) and exposes native opaque BGRA frames
/// directly so WinRT OCR and change detection avoid redundant channel swaps.
use anyhow::{Context, Result};
use image::{RgbImage, RgbaImage};

use crate::utils::image_processing::LogicalRect;

/// Captured screen region in top-down 32-bit BGRA format with opaque alpha (255).
#[derive(Clone, Debug)]
pub struct CapturedFrame {
    pub bgra: Vec<u8>,
    pub width: u32,
    pub height: u32,
}

impl AsRef<[u8]> for CapturedFrame {
    fn as_ref(&self) -> &[u8] {
        &self.bgra
    }
}

impl CapturedFrame {
    pub fn from_bgra(bgra: Vec<u8>, width: u32, height: u32) -> Result<Self> {
        let expected = (width as usize)
            .checked_mul(height as usize)
            .and_then(|px| px.checked_mul(4))
            .ok_or_else(|| anyhow::anyhow!("Captured frame dimensions overflow"))?;
        anyhow::ensure!(
            bgra.len() == expected,
            "Invalid BGRA buffer length: expected {expected}, got {}",
            bgra.len()
        );
        Ok(Self {
            bgra,
            width,
            height,
        })
    }

    /// Convert BGRA buffer to tightly-packed RGBA bytes (for screenshot preview / PNG).
    pub fn to_rgba_raw(&self) -> Vec<u8> {
        let mut rgba = Vec::with_capacity(self.bgra.len());
        for px in self.bgra.chunks_exact(4) {
            rgba.extend_from_slice(&[px[2], px[1], px[0], u8::MAX]);
        }
        rgba
    }

    pub fn to_rgba_image(&self) -> RgbaImage {
        let rgba = self.to_rgba_raw();
        RgbaImage::from_raw(self.width, self.height, rgba)
            .expect("CapturedFrame dimensions were already validated")
    }

    pub fn to_rgb_image(&self) -> RgbImage {
        let mut rgb = Vec::with_capacity((self.width as usize) * (self.height as usize) * 3);
        for px in self.bgra.chunks_exact(4) {
            rgb.extend_from_slice(&[px[2], px[1], px[0]]);
        }
        RgbImage::from_raw(self.width, self.height, rgb)
            .expect("CapturedFrame dimensions were already validated")
    }

    /// Encode screenshot for VLM (Quality mode).
    /// Downscales oversized frames proportionally so the long edge is at most
    /// `max_long_edge` (preserving crisp text via CatmullRom), and uses
    /// high-clarity JPEG (`q=88`) for larger regions to cut upload size/latency.
    pub fn encode_for_vlm(&self, max_long_edge: u32) -> Result<(Vec<u8>, &'static str)> {
        let long_edge = self.width.max(self.height);
        let (target_w, target_h) = if max_long_edge > 0 && long_edge > max_long_edge {
            let scale = f64::from(max_long_edge) / f64::from(long_edge);
            (
                ((f64::from(self.width) * scale).round() as u32).max(1),
                ((f64::from(self.height) * scale).round() as u32).max(1),
            )
        } else {
            (self.width, self.height)
        };

        let use_jpeg = (target_w as u64) * (target_h as u64) > 480 * 270;
        if use_jpeg {
            let mut rgb = self.to_rgb_image();
            if target_w != self.width || target_h != self.height {
                rgb = image::imageops::resize(
                    &rgb,
                    target_w,
                    target_h,
                    image::imageops::FilterType::CatmullRom,
                );
            }
            let mut out = Vec::new();
            let mut enc = image::codecs::jpeg::JpegEncoder::new_with_quality(&mut out, 88);
            enc.encode(rgb.as_raw(), target_w, target_h, image::ColorType::Rgb8)
                .map_err(|e| anyhow::anyhow!("JPEG encoding failed: {e}"))?;
            Ok((out, "image/jpeg"))
        } else {
            let mut rgba = self.to_rgba_image();
            if target_w != self.width || target_h != self.height {
                rgba = image::imageops::resize(
                    &rgba,
                    target_w,
                    target_h,
                    image::imageops::FilterType::CatmullRom,
                );
            }
            let mut out = Vec::new();
            {
                use image::ImageEncoder;
                let enc = image::codecs::png::PngEncoder::new(&mut out);
                enc.write_image(rgba.as_raw(), target_w, target_h, image::ColorType::Rgba8)
                    .map_err(|e| anyhow::anyhow!("PNG encoding failed: {e}"))?;
            }
            Ok((out, "image/png"))
        }
    }
}

/// Capture a region of the screen directly in native BGRA format (zero channel swaps).
pub async fn capture_region_bgra(region: LogicalRect) -> Result<CapturedFrame> {
    tokio::task::spawn_blocking(move || capture_gdi_bgra(region))
        .await
        .context("spawn_blocking panicked")?
}

#[cfg(windows)]
struct GdiCaptureGuard {
    hwnd: windows::Win32::Foundation::HWND,
    src_dc: windows::Win32::Graphics::Gdi::HDC,
    mem_dc: windows::Win32::Graphics::Gdi::HDC,
    bitmap: windows::Win32::Graphics::Gdi::HBITMAP,
    old_bmp: Option<windows::Win32::Graphics::Gdi::HGDIOBJ>,
}

#[cfg(windows)]
impl Drop for GdiCaptureGuard {
    fn drop(&mut self) {
        use windows::Win32::Graphics::Gdi::{DeleteDC, DeleteObject, ReleaseDC, SelectObject};
        unsafe {
            if let Some(old_bmp) = self.old_bmp.take() {
                let _ = SelectObject(self.mem_dc, old_bmp);
            }
            if !self.bitmap.is_invalid() {
                let _ = DeleteObject(self.bitmap);
            }
            if !self.mem_dc.is_invalid() {
                let _ = DeleteDC(self.mem_dc);
            }
            if !self.src_dc.is_invalid() {
                let _ = ReleaseDC(self.hwnd, self.src_dc);
            }
        }
    }
}

#[cfg(windows)]
fn capture_gdi_bgra(region: LogicalRect) -> Result<CapturedFrame> {
    use windows::Win32::Graphics::Gdi::{
        BitBlt, CreateCompatibleBitmap, CreateCompatibleDC, GetDC, SelectObject, BITMAPINFO,
        BITMAPINFOHEADER, DIB_RGB_COLORS, SRCCOPY,
    };
    use windows::Win32::UI::WindowsAndMessaging::GetDesktopWindow;

    // Coordinates are already physical desktop pixels.
    let phys_x = region.x;
    let phys_y = region.y;
    let phys_w = region.width as i32;
    let phys_h = region.height as i32;

    if phys_w <= 0 || phys_h <= 0 {
        anyhow::bail!("Capture region has zero size");
    }

    let pixel_bytes = (phys_w as usize)
        .checked_mul(phys_h as usize)
        .and_then(|pixels| pixels.checked_mul(4))
        .ok_or_else(|| anyhow::anyhow!("Capture dimensions overflow pixel buffer"))?;

    unsafe {
        let hwnd = GetDesktopWindow();
        let src_dc = GetDC(hwnd);
        if src_dc.is_invalid() {
            anyhow::bail!("GetDC failed");
        }
        let mut guard = GdiCaptureGuard {
            hwnd,
            src_dc,
            mem_dc: Default::default(),
            bitmap: Default::default(),
            old_bmp: None,
        };

        let mem_dc = CreateCompatibleDC(src_dc);
        if mem_dc.is_invalid() {
            anyhow::bail!("CreateCompatibleDC failed");
        }
        guard.mem_dc = mem_dc;

        let bitmap = CreateCompatibleBitmap(src_dc, phys_w, phys_h);
        if bitmap.is_invalid() {
            anyhow::bail!("CreateCompatibleBitmap failed");
        }
        guard.bitmap = bitmap;

        let old_bmp = SelectObject(mem_dc, bitmap);
        if old_bmp.is_invalid() {
            anyhow::bail!("SelectObject failed");
        }
        guard.old_bmp = Some(old_bmp);

        // Copy from screen into our in-memory bitmap
        BitBlt(
            mem_dc, 0, 0, phys_w, phys_h, src_dc, phys_x, phys_y, SRCCOPY,
        )
        .context("BitBlt failed")?;

        // Deselect the bitmap before GetDIBits as required by Win32 GDI.
        if let Some(prev) = guard.old_bmp.take() {
            let _ = SelectObject(mem_dc, prev);
        }

        // Prepare to read pixel data (BGRA top-down DIB)
        let bmi = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: phys_w,
                biHeight: -phys_h, // negative = top-down
                biPlanes: 1,
                biBitCount: 32,
                biCompression: 0, // BI_RGB
                biSizeImage: 0,
                biXPelsPerMeter: 0,
                biYPelsPerMeter: 0,
                biClrUsed: 0,
                biClrImportant: 0,
            },
            bmiColors: [Default::default()],
        };

        let mut pixels = vec![0u8; pixel_bytes];
        let copied_lines = windows::Win32::Graphics::Gdi::GetDIBits(
            mem_dc,
            bitmap,
            0,
            phys_h as u32,
            Some(pixels.as_mut_ptr() as *mut _),
            &bmi as *const _ as *mut _,
            DIB_RGB_COLORS,
        );
        if copied_lines == 0 || copied_lines != phys_h {
            anyhow::bail!("GetDIBits failed (copied {copied_lines}/{phys_h} scanlines)");
        }

        drop(guard);

        // Keep native BGRA layout for WinRT OCR; only force opaque alpha.
        for chunk in pixels.chunks_exact_mut(4) {
            chunk[3] = u8::MAX;
        }

        CapturedFrame::from_bgra(pixels, phys_w as u32, phys_h as u32)
    }
}

#[cfg(not(windows))]
fn capture_gdi_bgra(_region: LogicalRect) -> Result<CapturedFrame> {
    anyhow::bail!("Screen capture is only available on Windows")
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::GenericImageView;

    #[test]
    fn captured_frame_preserves_channels_without_double_copy() {
        // One BGRA pixel: B=10, G=20, R=30, A=255
        let frame = CapturedFrame::from_bgra(vec![10, 20, 30, 255], 1, 1).unwrap();
        let rgba = frame.to_rgba_image();
        assert_eq!(rgba.get_pixel(0, 0).0, [30, 20, 10, 255]);
    }

    #[test]
    fn encode_for_vlm_downscales_oversized_frames_to_jpeg() {
        let bgra = vec![200u8; 2560 * 1440 * 4];
        let frame = CapturedFrame::from_bgra(bgra, 2560, 1440).unwrap();
        let (bytes, mime) = frame.encode_for_vlm(1280).unwrap();
        assert_eq!(mime, "image/jpeg");
        assert_eq!(&bytes[..2], &[0xFF, 0xD8]);
        let decoded = image::load_from_memory(&bytes).unwrap();
        assert_eq!((decoded.width(), decoded.height()), (1280, 720));
    }

    #[test]
    fn encode_for_vlm_keeps_compact_regions_as_png() {
        let bgra = vec![128u8; 400 * 120 * 4];
        let frame = CapturedFrame::from_bgra(bgra, 400, 120).unwrap();
        let (bytes, mime) = frame.encode_for_vlm(1280).unwrap();
        assert_eq!(mime, "image/png");
        assert_eq!(&bytes[..8], b"\x89PNG\r\n\x1a\n");
    }
}
