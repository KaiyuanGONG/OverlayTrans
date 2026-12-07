/// Cursor pass-through polling for the capture overlay window.
///
/// Tauri 2.0 + WebView2 does not support region-based selective mouse
/// interception. We implement it by polling the cursor position and
/// dynamically calling set_ignore_cursor_events() based on whether the cursor
/// is in the "border zone" (should intercept) or "center zone" (pass through).
///
/// Reliability rules (the toggle must win the race against a mouse press):
/// - The interception zone is *pre-armed*: it extends `ARM_MARGIN_PX` beyond
///   every visible handle (including slightly outside the window), so
///   interception is already enabled by the time the cursor lands on a handle.
/// - While any mouse button is held the state is frozen — toggling
///   WS_EX_TRANSPARENT mid-gesture would break an in-flight drag/resize.
/// - Polling runs at ~120 fps to keep the arming latency below one frame of
///   typical mouse motion.
///
/// The same loop tells the capture window whether the cursor is over it
/// (`capture-hover`), so the overlay can fade its toolbars while the cursor
/// is away. The webview cannot tell by itself: over the click-through centre
/// it receives no mouse events at all.
///
/// Constants come from `overlay_metrics` — the single source of truth.
use std::sync::atomic::{AtomicBool, AtomicU8, Ordering};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};

use super::overlay_metrics::{BORDER_PX, EDGE_PX, HANDLE_PX, TITLE_H};

const POLL_INTERVAL_MS: u64 = 8; // ~120fps
/// Top interactive capsule height on the TranslationPanel when pass-through locked.
const TRANSLATION_TOP_BAR_PX: f64 = 34.0;
/// Extra CSS pixels around every interactive zone where interception is
/// armed early. Clicks in this ring are swallowed instead of passed to the
/// game — a deliberate trade for reliable resize grabs.
const ARM_MARGIN_PX: f64 = 12.0;

static LOCK_TRANSLATION_PASSTHROUGH: AtomicBool = AtomicBool::new(false);

pub fn set_translation_passthrough_locked(locked: bool) {
    LOCK_TRANSLATION_PASSTHROUGH.store(locked, Ordering::Relaxed);
}

/// Hit-test the top control bar on `translation` while locked to click-through.
fn should_intercept_translation_at(
    rel_x: i32,
    rel_y: i32,
    win_w: i32,
    win_h: i32,
    scale: f64,
    margin_px: f64,
) -> bool {
    if !cursor_near_window(rel_x, rel_y, win_w, win_h, scale, margin_px) {
        return false;
    }
    let bar_h = ((TRANSLATION_TOP_BAR_PX + margin_px) * scale).round() as i32;
    rel_y < bar_h
}

/// Event sent to the capture window when the cursor comes over it (`true`)
/// or leaves it (`false`). Sent only when the state changes.
const CAPTURE_HOVER_EVENT: &str = "capture-hover";

const HOVER_UNKNOWN: u8 = 0;
const HOVER_AWAY: u8 = 1;
const HOVER_OVER: u8 = 2;

/// Hover state last sent with `CAPTURE_HOVER_EVENT`.
static CAPTURE_HOVER: AtomicU8 = AtomicU8::new(HOVER_UNKNOWN);

fn last_capture_hover() -> Option<bool> {
    match CAPTURE_HOVER.load(Ordering::Relaxed) {
        HOVER_OVER => Some(true),
        HOVER_AWAY => Some(false),
        _ => None,
    }
}

fn set_last_capture_hover(hovered: Option<bool>) {
    let value = match hovered {
        Some(true) => HOVER_OVER,
        Some(false) => HOVER_AWAY,
        None => HOVER_UNKNOWN,
    };
    CAPTURE_HOVER.store(value, Ordering::Relaxed);
}

/// Tauri command: the hover state last sent with `capture-hover`, or `None`
/// before the first reading. The capture window asks once when it starts
/// listening, since an event sent while its page was loading is lost.
#[tauri::command]
pub fn get_capture_hover() -> Option<bool> {
    last_capture_hover()
}

/// Whether the cursor, at `rel_x`/`rel_y` physical pixels from the client
/// origin, lies over the window or within `margin_px` CSS pixels around it.
fn cursor_near_window(
    rel_x: i32,
    rel_y: i32,
    win_w: i32,
    win_h: i32,
    scale: f64,
    margin_px: f64,
) -> bool {
    let margin = (margin_px * scale).round() as i32;
    rel_x >= -margin && rel_y >= -margin && rel_x < win_w + margin && rel_y < win_h + margin
}

/// Hit-test the interactive (intercepting) region, inflated by `margin_px`
/// CSS pixels. `margin_px = 0.0` describes the exact visible handles; the
/// poller passes `ARM_MARGIN_PX` to pre-arm interception. Coordinates may lie
/// outside the client area (negative or beyond the size) when a margin is used.
fn should_intercept_at(
    rel_x: i32,
    rel_y: i32,
    win_w: i32,
    win_h: i32,
    scale: f64,
    margin_px: f64,
) -> bool {
    if !cursor_near_window(rel_x, rel_y, win_w, win_h, scale, margin_px) {
        return false;
    }

    let margin = (margin_px * scale).round() as i32;
    let title_h = (TITLE_H * scale).round() as i32 + margin;
    let handle_px = (HANDLE_PX * scale).round() as i32 + margin;
    let edge_px = (BORDER_PX.max(EDGE_PX) * scale).round() as i32 + margin;

    let near_left = rel_x < handle_px;
    let near_right = rel_x >= win_w - handle_px;
    let near_top = rel_y < handle_px;
    let near_bottom = rel_y >= win_h - handle_px;
    let in_corner = (near_left || near_right) && (near_top || near_bottom);

    let in_title = rel_y < title_h;
    let in_resize_edge = rel_x < edge_px || rel_x >= win_w - edge_px || rel_y >= win_h - edge_px;

    in_title || in_resize_edge || in_corner
}

fn should_apply_ignore_state(previous: Option<bool>, desired: bool) -> bool {
    previous != Some(desired)
}

const IDLE_REFRESH_TICKS: u8 = 30; // ~240ms at 8ms polling

#[derive(Default)]
struct IdlePollGuard {
    last_cursor: Option<(i32, i32)>,
    last_locked: bool,
    was_mouse_down: bool,
    idle_ticks: u8,
}

impl IdlePollGuard {
    fn on_mouse_down(&mut self) {
        self.was_mouse_down = true;
    }

    fn should_skip(&mut self, cursor: (i32, i32), locked: bool) -> bool {
        if self.last_cursor == Some(cursor)
            && self.last_locked == locked
            && !self.was_mouse_down
            && self.idle_ticks < IDLE_REFRESH_TICKS
        {
            self.idle_ticks += 1;
            return true;
        }
        self.last_cursor = Some(cursor);
        self.last_locked = locked;
        self.was_mouse_down = false;
        self.idle_ticks = 0;
        false
    }
}

pub async fn start_polling(app: AppHandle) {
    let mut last_ignore_state = None;
    let mut last_translation_ignore = None;
    let mut poll_guard = IdlePollGuard::default();
    loop {
        tokio::time::sleep(Duration::from_millis(POLL_INTERVAL_MS)).await;

        if mouse_button_down() {
            poll_guard.on_mouse_down();
            continue;
        }

        let cursor_physical = match get_cursor_pos() {
            Some(p) => p,
            None => continue,
        };

        let locked = LOCK_TRANSLATION_PASSTHROUGH.load(Ordering::Relaxed);
        if poll_guard.should_skip(cursor_physical, locked) {
            continue;
        }

        // 1) TranslationPanel click-through lock handling
        if let Some(trans_win) = app.get_webview_window("translation") {
            if !locked {
                if last_translation_ignore == Some(true)
                    && trans_win.set_ignore_cursor_events(false).is_ok()
                {
                    last_translation_ignore = Some(false);
                }
            } else if let (Ok(pos), Ok(size)) = (trans_win.inner_position(), trans_win.inner_size())
            {
                let scale = trans_win.scale_factor().unwrap_or(1.0);
                let rel_x = cursor_physical.0 - pos.x;
                let rel_y = cursor_physical.1 - pos.y;
                let (win_w, win_h) = (size.width as i32, size.height as i32);
                let intercept = should_intercept_translation_at(
                    rel_x,
                    rel_y,
                    win_w,
                    win_h,
                    scale,
                    ARM_MARGIN_PX,
                );
                let ignore = !intercept;
                if should_apply_ignore_state(last_translation_ignore, ignore)
                    && trans_win.set_ignore_cursor_events(ignore).is_ok()
                {
                    last_translation_ignore = Some(ignore);
                }
            }
        } else {
            last_translation_ignore = None;
        }

        // 2) CaptureOverlay border/center pass-through
        let Some(win) = app.get_webview_window("capture") else {
            last_ignore_state = None;
            set_last_capture_hover(None);
            continue;
        };

        // CSS resize handles live in the WebView client area, so hit testing
        // must use the matching physical client origin and size.
        let Ok(pos) = win.inner_position() else {
            continue;
        };
        let Ok(size) = win.inner_size() else { continue };

        let scale = win.scale_factor().unwrap_or(1.0);
        let rel_x = cursor_physical.0 - pos.x;
        let rel_y = cursor_physical.1 - pos.y;
        let (win_w, win_h) = (size.width as i32, size.height as i32);
        let should_intercept =
            should_intercept_at(rel_x, rel_y, win_w, win_h, scale, ARM_MARGIN_PX);

        // If in border → intercept (allow dragging/resizing/button clicks)
        // If in center → pass-through to game window below
        let ignore = !should_intercept;
        if should_apply_ignore_state(last_ignore_state, ignore)
            && win.set_ignore_cursor_events(ignore).is_ok()
        {
            last_ignore_state = Some(ignore);
        }

        let hovered = cursor_near_window(rel_x, rel_y, win_w, win_h, scale, ARM_MARGIN_PX);
        if last_capture_hover() != Some(hovered)
            && app.emit_to("capture", CAPTURE_HOVER_EVENT, hovered).is_ok()
        {
            set_last_capture_hover(Some(hovered));
        }
    }
}

#[cfg(windows)]
fn get_cursor_pos() -> Option<(i32, i32)> {
    use windows::Win32::Foundation::POINT;
    use windows::Win32::UI::WindowsAndMessaging::GetCursorPos;

    let mut pt = POINT::default();
    let ok = unsafe { GetCursorPos(&mut pt) };
    if ok.is_ok() {
        Some((pt.x, pt.y))
    } else {
        None
    }
}

#[cfg(not(windows))]
fn get_cursor_pos() -> Option<(i32, i32)> {
    None
}

#[cfg(windows)]
fn mouse_button_down() -> bool {
    use windows::Win32::UI::Input::KeyboardAndMouse::GetAsyncKeyState;

    // VK_LBUTTON / VK_RBUTTON report the physical buttons regardless of the
    // primary-button swap setting; either one held means a gesture may be
    // in flight.
    unsafe {
        (GetAsyncKeyState(0x01) as u16 & 0x8000) != 0
            || (GetAsyncKeyState(0x02) as u16 & 0x8000) != 0
    }
}

#[cfg(not(windows))]
fn mouse_button_down() -> bool {
    false
}

#[cfg(test)]
mod tests {
    use super::{
        cursor_near_window, should_apply_ignore_state, should_intercept_at, IdlePollGuard,
        ARM_MARGIN_PX, IDLE_REFRESH_TICKS,
    };
    use crate::services::overlay_metrics::{BORDER_PX, EDGE_PX, HANDLE_PX, TITLE_H};

    #[test]
    fn cursor_passthrough_uses_overlay_metrics_constants() {
        // Verify that the constants used by cursor_passthrough match the
        // single source of truth in overlay_metrics.
        assert_eq!(BORDER_PX, 6.0);
        assert_eq!(TITLE_H, 24.0);
        assert_eq!(HANDLE_PX, 16.0);
        assert_eq!(EDGE_PX, 8.0);
    }

    #[test]
    fn visible_edge_handle_is_fully_interactive() {
        assert!(should_intercept_at(7, 80, 200, 120, 1.0, 0.0));
        assert!(!should_intercept_at(8, 80, 200, 120, 1.0, 0.0));
    }

    #[test]
    fn corner_handles_are_anchored_to_window_corners() {
        assert!(should_intercept_at(15, 15, 200, 120, 1.0, 0.0));
        assert!(should_intercept_at(184, 104, 200, 120, 1.0, 0.0));
    }

    #[test]
    fn arm_margin_extends_interception_around_handles() {
        // Just inside the arming ring next to the west edge handle.
        assert!(should_intercept_at(19, 80, 200, 120, 1.0, ARM_MARGIN_PX));
        // The window center stays pass-through even with the margin applied.
        assert!(!should_intercept_at(100, 80, 200, 120, 1.0, ARM_MARGIN_PX));
    }

    #[test]
    fn arm_margin_covers_the_approach_from_outside_the_window() {
        // Slightly outside the south-east corner: interception pre-arms so a
        // fast click on the corner handle cannot fall through to the game.
        assert!(should_intercept_at(205, 125, 200, 120, 1.0, ARM_MARGIN_PX));
        // Far outside stays pass-through.
        assert!(!should_intercept_at(220, 140, 200, 120, 1.0, ARM_MARGIN_PX));
        assert!(!should_intercept_at(-20, 60, 200, 120, 1.0, ARM_MARGIN_PX));
    }

    #[test]
    fn strict_zone_rejects_coordinates_outside_the_client_area() {
        assert!(!should_intercept_at(-1, 50, 200, 120, 1.0, 0.0));
        assert!(!should_intercept_at(200, 50, 200, 120, 1.0, 0.0));
    }

    #[test]
    fn ignore_state_changes_are_applied_once() {
        assert!(should_apply_ignore_state(None, true));
        assert!(!should_apply_ignore_state(Some(true), true));
        assert!(should_apply_ignore_state(Some(true), false));
    }

    #[test]
    fn hover_covers_the_whole_window_including_the_click_through_centre() {
        for (x, y) in [(0, 0), (100, 80), (199, 119)] {
            assert!(cursor_near_window(x, y, 200, 120, 1.0, 0.0), "({x}, {y})");
            assert!(
                cursor_near_window(x, y, 200, 120, 1.0, ARM_MARGIN_PX),
                "({x}, {y})"
            );
        }
        // The centre passes clicks through but still counts as hovered.
        assert!(!should_intercept_at(100, 80, 200, 120, 1.0, ARM_MARGIN_PX));
    }

    #[test]
    fn hover_extends_by_the_arming_margin_on_every_side() {
        assert!(cursor_near_window(-12, 60, 200, 120, 1.0, ARM_MARGIN_PX));
        assert!(!cursor_near_window(-13, 60, 200, 120, 1.0, ARM_MARGIN_PX));
        assert!(cursor_near_window(100, -12, 200, 120, 1.0, ARM_MARGIN_PX));
        assert!(!cursor_near_window(100, -13, 200, 120, 1.0, ARM_MARGIN_PX));
        assert!(cursor_near_window(211, 60, 200, 120, 1.0, ARM_MARGIN_PX));
        assert!(!cursor_near_window(212, 60, 200, 120, 1.0, ARM_MARGIN_PX));
        assert!(cursor_near_window(100, 131, 200, 120, 1.0, ARM_MARGIN_PX));
        assert!(!cursor_near_window(100, 132, 200, 120, 1.0, ARM_MARGIN_PX));
        // Without a margin the window edge is exact.
        assert!(!cursor_near_window(-1, 60, 200, 120, 1.0, 0.0));
        assert!(!cursor_near_window(200, 60, 200, 120, 1.0, 0.0));
    }

    #[test]
    fn hover_margin_scales_with_the_monitor() {
        // 12 CSS px at 150 % are 18 physical px.
        assert!(cursor_near_window(-18, 60, 300, 180, 1.5, ARM_MARGIN_PX));
        assert!(!cursor_near_window(-19, 60, 300, 180, 1.5, ARM_MARGIN_PX));
        assert!(cursor_near_window(317, 179, 300, 180, 1.5, ARM_MARGIN_PX));
        assert!(!cursor_near_window(318, 179, 300, 180, 1.5, ARM_MARGIN_PX));
    }

    #[test]
    fn hover_is_off_far_from_the_window() {
        assert!(!cursor_near_window(
            -500,
            -500,
            200,
            120,
            1.0,
            ARM_MARGIN_PX
        ));
        assert!(!cursor_near_window(900, 60, 200, 120, 1.0, ARM_MARGIN_PX));
    }

    #[test]
    fn idle_poll_guard_skips_stationary_ticks_up_to_refresh_threshold() {
        let mut guard = IdlePollGuard::default();
        assert!(!guard.should_skip((100, 200), false));
        for _ in 0..IDLE_REFRESH_TICKS {
            assert!(guard.should_skip((100, 200), false));
        }
        // Periodic refresh after threshold, then skips again.
        assert!(!guard.should_skip((100, 200), false));
        assert!(guard.should_skip((100, 200), false));
    }

    #[test]
    fn idle_poll_guard_wakes_on_move_lock_change_or_mouse_release() {
        let mut guard = IdlePollGuard::default();
        assert!(!guard.should_skip((10, 20), false));
        assert!(guard.should_skip((10, 20), false));

        // Cursor movement evaluates immediately.
        assert!(!guard.should_skip((11, 20), false));
        assert!(guard.should_skip((11, 20), false));

        // Lock toggle evaluates immediately.
        assert!(!guard.should_skip((11, 20), true));
        assert!(guard.should_skip((11, 20), true));

        // Mouse release after a drag/resize evaluates immediately.
        guard.on_mouse_down();
        assert!(!guard.should_skip((11, 20), true));
        assert!(guard.should_skip((11, 20), true));
    }
}
