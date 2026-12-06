fn main() {
    // `generate_context!` bakes the window/tray icon RGBA in at macro-expansion
    // time with no tracked input, so regenerated icons keep shipping stale
    // embedded pixels unless the crate itself recompiles. Exporting a
    // fingerprint that lib.rs reads via `env!` makes rustc re-expand the macro
    // whenever the ICO bytes change.
    println!("cargo:rerun-if-changed=icons/icon.ico");
    println!(
        "cargo:rustc-env=OVERLAYTRANS_ICON_FINGERPRINT={}",
        icon_fingerprint()
    );
    check_trial_url();
    tauri_build::build()
}

/// The free-trial gateway address is compiled in with `option_env!` (see
/// src/services/trial.rs). Rebuild when it changes, and stop a build whose
/// address the app would refuse at run time instead of shipping a build
/// without the trial.
fn check_trial_url() {
    println!("cargo:rerun-if-env-changed=OVERLAYTRANS_TRIAL_URL");
    let Ok(raw) = std::env::var("OVERLAYTRANS_TRIAL_URL") else {
        return;
    };
    let url = raw.trim();
    if url.is_empty() {
        return;
    }
    if let Err(problem) = trial_url_problem(url) {
        panic!("OVERLAYTRANS_TRIAL_URL {problem}: {url:?}");
    }
}

fn trial_url_problem(url: &str) -> Result<(), &'static str> {
    let (secure, rest) = if let Some(rest) = url.strip_prefix("https://") {
        (true, rest)
    } else if let Some(rest) = url.strip_prefix("http://") {
        (false, rest)
    } else {
        return Err("must start with https://");
    };
    if rest.contains(['?', '#', '@']) || rest.contains(char::is_whitespace) {
        return Err("must not contain a query, a fragment, credentials or spaces");
    }
    let authority = rest.split('/').next().unwrap_or_default();
    let host = authority.split(':').next().unwrap_or_default();
    if host.is_empty() {
        return Err("has no host");
    }
    if !secure && host != "127.0.0.1" && host != "localhost" {
        return Err("must use https (plain http is only for 127.0.0.1 or localhost)");
    }
    Ok(())
}

fn icon_fingerprint() -> String {
    let bytes = std::fs::read("icons/icon.ico").unwrap_or_default();
    let mut hash: u64 = 0xcbf2_9ce4_8422_2325;
    for byte in bytes {
        hash = (hash ^ u64::from(byte)).wrapping_mul(0x0100_0000_01b3);
    }
    format!("{hash:016x}")
}
