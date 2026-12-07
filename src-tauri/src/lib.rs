use tauri::{Emitter, Manager};

mod commands;
mod models;
mod services;
mod utils;

use commands::{capture, config, local, ocr, translate, trial};
use services::{emit_config_updated, AppState};

// Reading the fingerprint that build.rs derives from icons/icon.ico ties this
// crate's compilation to the ICO bytes, so `generate_context!` re-embeds the
// window/tray icon whenever the brand assets are regenerated.
const _: &str = env!("OVERLAYTRANS_ICON_FINGERPRINT");
const TRAY_ICON_BYTES: &[u8] = include_bytes!("../icons/32x32.png");

fn load_tray_icon() -> tauri::Result<tauri::image::Image<'static>> {
    tauri::image::Image::from_bytes(TRAY_ICON_BYTES)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // Must be registered first so a second launch exits before it can
        // create duplicate windows, tray icons, hotkeys or local runtimes.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            focus_existing_instance(app);
        }))
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_shell::init())
        .manage(AppState::new())
        .manage(TrayHandles::default())
        .invoke_handler(tauri::generate_handler![
            config::get_config,
            config::get_config_state,
            config::set_config,
            config::set_lock_passthrough,
            config::set_translation_mode,
            config::reset_config,
            config::clear_api_key,
            config::set_capture_region,
            config::set_display_region,
            config::set_onboarding_completed,
            config::get_presets,
            config::apply_startup_mode,
            config::set_trigger_mode,
            capture::trigger_translation_manual,
            capture::start_auto_mode,
            capture::stop_auto_mode,
            capture::get_last_screenshot,
            services::overlay_metrics::get_overlay_metrics,
            services::cursor_passthrough::get_capture_hover,
            ocr::test_ocr_engine,
            ocr::check_ocr_language,
            translate::test_api_text,
            translate::test_api_vlm,
            trial::trial_info,
            trial::trial_redeem,
            trial::trial_usage,
            local::get_local_status,
            local::download_local_model,
            local::cancel_local_model_download,
            local::delete_local_model,
            local::test_local_runtime,
            local::stop_local_runtime,
            local::start_local_runtime,
            show_settings_window,
            show_main_windows,
            hide_main_windows,
            show_onboarding_window,
            reset_window_layout,
            set_ui_language,
            quit_app,
        ])
        .setup(|app| {
            let handle = app.handle().clone();
            apply_runtime_icons(&handle);
            services::windows_shell::refresh_owned_shortcuts(&handle);
            match setup_tray(&handle) {
                Ok((tray, items)) => {
                    *handle.state::<TrayHandles>().items.blocking_lock() = Some(items);
                    // Keep tray handle alive for the whole process lifetime.
                    let _ = Box::leak(Box::new(tray));
                }
                Err(e) => log::warn!("Failed to setup tray icon: {e}"),
            }

            // Load config once on startup and read initial UI/runtime state.
            let (onboarding_needed, cfg) = tauri::async_runtime::block_on(async {
                let state = handle.state::<AppState>();
                state.load_config().await.unwrap_or_else(|e| {
                    log::warn!("Failed to load config, using defaults: {e}");
                });
                state.finish_initial_config_load();
                let cfg = state.config.lock().await.clone();
                (crate::models::config::onboarding_needed(&cfg), cfg)
            });

            if let Some(lang) = cfg.ui.language.as_deref() {
                update_tray_language(&handle, lang);
            }
            if cfg.translation.mode != crate::models::config::TranslationMode::Local {
                services::translate_online::prewarm_endpoint(&cfg.api.effective_base_url());
            }

            services::hotkey::register_hotkey(&handle, &cfg.trigger.hotkey);

            // Apply persisted geometry to overlay windows.
            apply_window_layout(&handle, &cfg);

            // Show the right windows
            if onboarding_needed {
                if let Some(w) = handle.get_webview_window("onboarding") {
                    let _ = w.show();
                } else {
                    // Fallback: onboarding window not found, show main windows
                    show_windows(&handle);
                }
            } else {
                show_windows(&handle);
            }

            let cursor_handle = handle.clone();
            tauri::async_runtime::spawn(async move {
                services::cursor_passthrough::start_polling(cursor_handle).await;
            });

            // Ensure runtime auto/manual state matches persisted config.
            if !onboarding_needed {
                let _ = tauri::async_runtime::block_on(async {
                    let state = handle.state::<AppState>();
                    config::apply_startup_mode(state, handle.clone()).await
                });
            }

            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while running OverlayTrans")
        .run(|app_handle, event| {
            if matches!(event, tauri::RunEvent::ExitRequested { .. }) {
                // Covers tray exit, command exit and OS shutdown paths. Block
                // briefly so the bundled child cannot outlive the app.
                tauri::async_runtime::block_on(async {
                    let state = app_handle.state::<AppState>();
                    let runtime = state.local_runtime.read().await;
                    runtime.stop(app_handle).await;
                });
            }
        });
}

fn focus_existing_instance(handle: &tauri::AppHandle) {
    // Preserve the user's current workflow when a dedicated window is open.
    for label in ["onboarding", "settings"] {
        if let Some(window) = handle.get_webview_window(label) {
            if window.is_visible().unwrap_or(false) {
                let _ = window.unminimize();
                let _ = window.set_focus();
                return;
            }
        }
    }

    show_windows(handle);
    if let Some(window) = handle.get_webview_window("translation") {
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

fn apply_runtime_icons(handle: &tauri::AppHandle) {
    let Some(icon) = handle.default_window_icon().cloned() else {
        return;
    };
    for label in ["settings", "onboarding", "capture", "translation"] {
        if let Some(window) = handle.get_webview_window(label) {
            let _ = window.set_icon(icon.clone());
        }
    }
}

fn show_windows(handle: &tauri::AppHandle) {
    for label in &["capture", "translation"] {
        if let Some(w) = handle.get_webview_window(label) {
            let _ = w.show();
        }
    }
}

fn hide_windows(handle: &tauri::AppHandle) {
    for label in &["capture", "translation"] {
        if let Some(w) = handle.get_webview_window(label) {
            let _ = w.hide();
        }
    }
}

fn any_main_window_visible(handle: &tauri::AppHandle) -> bool {
    ["capture", "translation"].iter().any(|label| {
        handle
            .get_webview_window(label)
            .and_then(|w| w.is_visible().ok())
            .unwrap_or(false)
    })
}

fn toggle_main_windows(handle: &tauri::AppHandle) {
    if any_main_window_visible(handle) {
        hide_windows(handle);
    } else {
        show_windows(handle);
    }
}

fn ensure_settings_window(handle: &tauri::AppHandle) -> tauri::Result<tauri::WebviewWindow> {
    if let Some(w) = handle.get_webview_window("settings") {
        return Ok(w);
    }

    tauri::WebviewWindowBuilder::new(
        handle,
        "settings",
        tauri::WebviewUrl::App("/#/settings".into()),
    )
    .title("OverlayTrans - Settings")
    .inner_size(720.0, 600.0)
    .resizable(false)
    .decorations(true)
    .transparent(false)
    .always_on_top(false)
    .skip_taskbar(false)
    .visible(false)
    .build()
}

fn ensure_onboarding_window(handle: &tauri::AppHandle) -> tauri::Result<tauri::WebviewWindow> {
    if let Some(window) = handle.get_webview_window("onboarding") {
        return Ok(window);
    }

    tauri::WebviewWindowBuilder::new(
        handle,
        "onboarding",
        tauri::WebviewUrl::App("/#/onboarding".into()),
    )
    .title("OverlayTrans - Welcome")
    .inner_size(680.0, 480.0)
    .center()
    .resizable(false)
    .decorations(true)
    .transparent(false)
    .always_on_top(true)
    .skip_taskbar(false)
    .visible(false)
    .build()
}

fn show_settings_window_impl(handle: &tauri::AppHandle) -> tauri::Result<()> {
    let w = ensure_settings_window(handle)?;
    if let Some(icon) = handle.default_window_icon().cloned() {
        let _ = w.set_icon(icon);
    }
    w.show()?;
    // Restore from minimized state — show() alone is a no-op on minimized windows.
    let _ = w.unminimize();
    w.set_focus()?;
    Ok(())
}

struct TrayMenuItems {
    show_main: tauri::menu::MenuItem<tauri::Wry>,
    translate_now: tauri::menu::MenuItem<tauri::Wry>,
    open_settings: tauri::menu::MenuItem<tauri::Wry>,
    quit: tauri::menu::MenuItem<tauri::Wry>,
}

#[derive(Default)]
pub struct TrayHandles {
    items: tokio::sync::Mutex<Option<TrayMenuItems>>,
}

fn tray_labels(lang: &str) -> (&'static str, &'static str, &'static str, &'static str) {
    if lang.eq_ignore_ascii_case("en") {
        ("Show Overlay", "Translate Now (F8)", "Settings", "Quit")
    } else {
        ("显示主窗口", "立即翻译 (F8)", "打开设置", "退出")
    }
}

pub fn update_tray_language(handle: &tauri::AppHandle, lang: &str) {
    let Some(state) = handle.try_state::<TrayHandles>() else {
        return;
    };
    let (show_txt, trans_txt, settings_txt, quit_txt) = tray_labels(lang);
    if let Ok(guard) = state.items.try_lock() {
        if let Some(items) = guard.as_ref() {
            let _ = items.show_main.set_text(show_txt);
            let _ = items.translate_now.set_text(trans_txt);
            let _ = items.open_settings.set_text(settings_txt);
            let _ = items.quit.set_text(quit_txt);
        }
    };
}

fn setup_tray(handle: &tauri::AppHandle) -> tauri::Result<(tauri::tray::TrayIcon, TrayMenuItems)> {
    use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
    use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};

    let (show_txt, trans_txt, settings_txt, quit_txt) = tray_labels("zh");
    let show_main = MenuItem::with_id(handle, "tray_show_main", show_txt, true, None::<&str>)?;
    let translate_now =
        MenuItem::with_id(handle, "tray_translate_now", trans_txt, true, None::<&str>)?;
    let open_settings = MenuItem::with_id(
        handle,
        "tray_open_settings",
        settings_txt,
        true,
        None::<&str>,
    )?;
    let separator = PredefinedMenuItem::separator(handle)?;
    let quit = MenuItem::with_id(handle, "tray_quit", quit_txt, true, None::<&str>)?;

    let menu = Menu::with_items(
        handle,
        &[
            &show_main,
            &translate_now,
            &open_settings,
            &separator,
            &quit,
        ],
    )?;

    let mut tray_builder = TrayIconBuilder::with_id("overlaytrans-tray")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "tray_show_main" => show_windows(app),
            "tray_translate_now" => {
                let _ = app.emit("hotkey-triggered", ());
            }
            "tray_open_settings" => {
                if let Err(e) = show_settings_window_impl(app) {
                    log::warn!("Failed to open settings window from tray: {e}");
                }
            }
            "tray_quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                let app = tray.app_handle();
                toggle_main_windows(app);
            }
        });

    // Tauri's default Windows icon is decoded from the first ICO frame (the
    // detailed 256 px artwork). Use the approved compact 32 px asset directly
    // so the tray does not downsample the large mark into an illegible glyph.
    tray_builder = tray_builder.icon(load_tray_icon()?);

    let tray = tray_builder.build(handle)?;
    Ok((
        tray,
        TrayMenuItems {
            show_main,
            translate_now,
            open_settings,
            quit,
        },
    ))
}

/// A window or monitor rectangle in physical desktop pixels.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct ScreenRect {
    x: i32,
    y: i32,
    width: u32,
    height: u32,
}

/// How much of a restored window, in physical pixels, must lie on one monitor
/// for its saved position to be kept: enough to see it and drag it back.
const MIN_VISIBLE_WIDTH: u32 = 80;
const MIN_VISIBLE_HEIGHT: u32 = 40;

/// Whether `monitor` shows at least `MIN_VISIBLE_WIDTH` x `MIN_VISIBLE_HEIGHT`
/// of `window`, or all of it in a dimension where the window is smaller.
fn shows_enough_of(monitor: ScreenRect, window: ScreenRect) -> bool {
    fn overlap(a_start: i32, a_len: u32, b_start: i32, b_len: u32) -> i64 {
        let start = i64::from(a_start).max(i64::from(b_start));
        let end =
            (i64::from(a_start) + i64::from(a_len)).min(i64::from(b_start) + i64::from(b_len));
        end - start
    }
    let need_width = i64::from(MIN_VISIBLE_WIDTH.min(window.width).max(1));
    let need_height = i64::from(MIN_VISIBLE_HEIGHT.min(window.height).max(1));
    overlap(window.x, window.width, monitor.x, monitor.width) >= need_width
        && overlap(window.y, window.height, monitor.y, monitor.height) >= need_height
}

/// Where to restore a window: its saved position while enough of it lies on
/// a connected monitor, otherwise `fallback` (the size is kept either way).
/// Without a monitor list the saved position is kept.
fn restored_position(
    saved: ScreenRect,
    fallback: (i32, i32),
    monitors: &[ScreenRect],
) -> (i32, i32) {
    if monitors.is_empty() || monitors.iter().any(|m| shows_enough_of(*m, saved)) {
        (saved.x, saved.y)
    } else {
        fallback
    }
}

fn connected_monitors(handle: &tauri::AppHandle) -> Vec<ScreenRect> {
    match handle.available_monitors() {
        Ok(monitors) => monitors
            .iter()
            .map(|m| ScreenRect {
                x: m.position().x,
                y: m.position().y,
                width: m.size().width,
                height: m.size().height,
            })
            .collect(),
        Err(e) => {
            log::warn!("Failed to list monitors, keeping saved window positions: {e}");
            Vec::new()
        }
    }
}

fn apply_window_layout(handle: &tauri::AppHandle, cfg: &crate::models::config::AppConfig) {
    use crate::models::config::{CaptureRegion, DisplayConfig};

    // A saved position can point at a monitor that has since been unplugged.
    let monitors = connected_monitors(handle);

    if let Some(w) = handle.get_webview_window("capture") {
        let region = &cfg.capture_region;
        let default = CaptureRegion::default();
        let (x, y) = restored_position(
            ScreenRect {
                x: region.x,
                y: region.y,
                width: region.width,
                height: region.height,
            },
            (default.x, default.y),
            &monitors,
        );
        let _ = w.set_position(tauri::PhysicalPosition::new(x, y));
        let _ = w.set_size(tauri::PhysicalSize::new(region.width, region.height));
    }

    if let Some(w) = handle.get_webview_window("translation") {
        let display = &cfg.display;
        let default = DisplayConfig::default();
        let (x, y) = restored_position(
            ScreenRect {
                x: display.x,
                y: display.y,
                width: display.width,
                height: display.height,
            },
            (default.x, default.y),
            &monitors,
        );
        let _ = w.set_position(tauri::PhysicalPosition::new(x, y));
        let _ = w.set_size(tauri::PhysicalSize::new(display.width, display.height));
    }
}

#[tauri::command]
async fn show_settings_window(handle: tauri::AppHandle) -> Result<(), String> {
    show_settings_window_impl(&handle).map_err(|e| e.to_string())
}

#[tauri::command]
async fn show_main_windows(handle: tauri::AppHandle) -> Result<(), String> {
    show_windows(&handle);
    Ok(())
}

#[tauri::command]
async fn hide_main_windows(handle: tauri::AppHandle) -> Result<(), String> {
    hide_windows(&handle);
    Ok(())
}

#[tauri::command]
async fn show_onboarding_window(handle: tauri::AppHandle) -> Result<(), String> {
    let window = ensure_onboarding_window(&handle).map_err(|e| e.to_string())?;
    if let Some(icon) = handle.default_window_icon().cloned() {
        let _ = window.set_icon(icon);
    }
    window.show().map_err(|e| e.to_string())?;
    let _ = window.unminimize();
    let _ = window.emit("onboarding-replay-requested", ());
    window.set_focus().map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
async fn reset_window_layout(
    state: tauri::State<'_, AppState>,
    handle: tauri::AppHandle,
) -> Result<(), String> {
    let _update_guard = state.config_update_mutex.lock().await;
    use crate::models::config::{CaptureRegion, DisplayConfig};
    let dc = CaptureRegion::default();
    let dd = DisplayConfig::default();
    {
        let mut cfg = state.config.lock().await;
        cfg.capture_region.x = dc.x;
        cfg.capture_region.y = dc.y;
        cfg.capture_region.width = dc.width;
        cfg.capture_region.height = dc.height;
        cfg.display.x = dd.x;
        cfg.display.y = dd.y;
        cfg.display.width = dd.width;
        cfg.display.height = dd.height;
    }
    state.save_config().await.map_err(|e| e.to_string())?;
    let cfg = state.config.lock().await.clone();
    apply_window_layout(&handle, &cfg);
    show_windows(&handle);
    emit_config_updated(&handle, &state, &cfg);
    Ok(())
}

#[tauri::command]
async fn set_ui_language(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    lang: String,
) -> Result<(), String> {
    let normalized = if lang.eq_ignore_ascii_case("en") {
        "en".to_string()
    } else {
        "zh".to_string()
    };
    update_tray_language(&app, &normalized);
    let _update_guard = state.config_update_mutex.lock().await;
    let changed = {
        let mut cfg = state.config.lock().await;
        if cfg.ui.language.as_deref() == Some(normalized.as_str()) {
            false
        } else {
            cfg.ui.language = Some(normalized);
            true
        }
    };
    if changed {
        state.save_config().await.map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
async fn quit_app(app: tauri::AppHandle, state: tauri::State<'_, AppState>) -> Result<(), String> {
    // Stop local runtime before exiting
    let runtime = state.local_runtime.read().await;
    runtime.stop(&app).await;
    drop(runtime);
    app.exit(0);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::{restored_position, ScreenRect, TRAY_ICON_BYTES};
    use image::GenericImageView;

    #[test]
    fn tray_labels_switch_between_zh_and_en() {
        let (show_zh, trans_zh, settings_zh, quit_zh) = super::tray_labels("zh");
        assert_eq!(show_zh, "显示主窗口");
        assert_eq!(trans_zh, "立即翻译 (F8)");
        assert_eq!(settings_zh, "打开设置");
        assert_eq!(quit_zh, "退出");

        let (show_en, trans_en, settings_en, quit_en) = super::tray_labels("en");
        assert_eq!(show_en, "Show Overlay");
        assert_eq!(trans_en, "Translate Now (F8)");
        assert_eq!(settings_en, "Settings");
        assert_eq!(quit_en, "Quit");
    }

    #[test]
    fn tray_uses_a_real_compact_32px_png() {
        let image = image::load_from_memory(TRAY_ICON_BYTES).expect("decode tray icon");
        assert_eq!((image.width(), image.height()), (32, 32));
    }

    const FALLBACK: (i32, i32) = (200, 200);

    fn rect(x: i32, y: i32, width: u32, height: u32) -> ScreenRect {
        ScreenRect {
            x,
            y,
            width,
            height,
        }
    }

    fn primary() -> ScreenRect {
        rect(0, 0, 1920, 1080)
    }

    /// A second monitor to the left of the primary one.
    fn left_monitor() -> ScreenRect {
        rect(-2560, -200, 2560, 1440)
    }

    #[test]
    fn keeps_a_window_on_a_connected_monitor() {
        let window = rect(300, 700, 640, 160);
        assert_eq!(
            restored_position(window, FALLBACK, &[primary()]),
            (300, 700)
        );

        let on_left = rect(-1800, 400, 640, 160);
        assert_eq!(
            restored_position(on_left, FALLBACK, &[primary(), left_monitor()]),
            (-1800, 400)
        );
    }

    #[test]
    fn moves_a_window_left_on_an_unplugged_monitor_to_the_default_position() {
        let on_left = rect(-1800, 400, 640, 160);
        assert_eq!(restored_position(on_left, FALLBACK, &[primary()]), FALLBACK);

        let beyond_right = rect(2100, 300, 720, 220);
        assert_eq!(
            restored_position(beyond_right, FALLBACK, &[primary()]),
            FALLBACK
        );
    }

    #[test]
    fn keeps_a_window_with_at_least_80_by_40_pixels_visible() {
        // Hanging off the right edge with exactly 80 px still on screen.
        assert_eq!(
            restored_position(rect(1840, 500, 640, 160), FALLBACK, &[primary()]),
            (1840, 500)
        );
        assert_eq!(
            restored_position(rect(1841, 500, 640, 160), FALLBACK, &[primary()]),
            FALLBACK
        );
        // Hanging off the top edge with exactly 40 px still on screen.
        assert_eq!(
            restored_position(rect(500, -120, 640, 160), FALLBACK, &[primary()]),
            (500, -120)
        );
        assert_eq!(
            restored_position(rect(500, -121, 640, 160), FALLBACK, &[primary()]),
            FALLBACK
        );
    }

    #[test]
    fn a_window_smaller_than_80_by_40_must_be_fully_visible() {
        let small = rect(1880, 500, 60, 30);
        assert_eq!(restored_position(small, FALLBACK, &[primary()]), FALLBACK);
        let inside = rect(1860, 1050, 60, 30);
        assert_eq!(
            restored_position(inside, FALLBACK, &[primary()]),
            (1860, 1050)
        );
    }

    #[test]
    fn keeps_a_window_across_two_monitors() {
        let across = rect(-500, 300, 640, 160);
        assert_eq!(
            restored_position(across, FALLBACK, &[primary(), left_monitor()]),
            (-500, 300)
        );
        // Only 140 px remain once the left monitor is gone, which is enough.
        assert_eq!(
            restored_position(across, FALLBACK, &[primary()]),
            (-500, 300)
        );
    }

    #[test]
    fn keeps_the_saved_position_when_no_monitor_is_known() {
        let window = rect(-1800, 400, 640, 160);
        assert_eq!(restored_position(window, FALLBACK, &[]), (-1800, 400));
    }

    #[test]
    fn extreme_saved_coordinates_do_not_overflow() {
        for window in [
            rect(i32::MAX, i32::MAX, u32::MAX, u32::MAX),
            rect(i32::MIN, i32::MIN, 640, 160),
            rect(-32000, -32000, 640, 160),
        ] {
            assert_eq!(restored_position(window, FALLBACK, &[primary()]), FALLBACK);
        }
    }
}
