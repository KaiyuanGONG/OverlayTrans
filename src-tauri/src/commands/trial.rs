//! Commands for the free trial. The gateway client is in services/trial.rs;
//! this module stores the redeemed credential and acts on gateway answers
//! that concern it.

use std::time::{Duration, SystemTime};

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State};

use crate::models::config::{
    ApiConfig, AppConfig, RemoteProviderId, TranslationMode, TrialCredential,
};
use crate::services::trial::{self, TrialError, TrialQuota, TrialUsage};
use crate::services::{emit_config_updated, translate_online, AppState};

/// Sent with the allowance a trial translation reports ([`TrialQuota`]).
pub const TRIAL_USAGE_EVENT: &str = "trial-usage";

/// Longest Auto-mode pause honoured from a Retry-After header. The gateway's
/// longest wait is until the next Beijing midnight.
const MAX_PAUSE: Duration = Duration::from_secs(24 * 60 * 60);

#[derive(Debug, Clone, Serialize)]
pub struct TrialInfo {
    pub available: bool,
    pub apply_url: Option<String>,
}

/// Whether this build offers the free trial + application page URL.
#[tauri::command]
pub async fn trial_info(state: State<'_, AppState>) -> Result<TrialInfo, String> {
    let api = state.config.lock().await.api.clone();
    Ok(TrialInfo {
        available: trial::is_available(),
        apply_url: trial::apply_url_for_config(&api),
    })
}

#[derive(Debug, Clone, Serialize)]
pub struct TrialRedeemResult {
    pub token_id: String,
    pub daily_limit: u32,
    /// Lifetime cap on the token's translations, if the code has one.
    pub total_limit: Option<u32>,
    /// When the token stops working, if the code has a validity period.
    pub expires_at: Option<String>,
    /// Gateway routing track (`"direct"` or `"mainland"`).
    pub route: Option<String>,
    /// Whether this token supports Quality (VLM) mode.
    pub supports_vision: Option<bool>,
    /// Revision of the config-updated event that carries the new credential.
    pub revision: u64,
}

/// Redeems a code and stores the token where the API keys are kept, with
/// the rules of the code. The token is not returned to the frontend.
#[tauri::command]
pub async fn trial_redeem(
    state: State<'_, AppState>,
    app: AppHandle,
    code: String,
) -> Result<TrialRedeemResult, String> {
    let api_snapshot = state.config.lock().await.api.clone();
    let base = trial::base_url_for_config(&api_snapshot)
        .ok_or_else(|| TrialError::new(trial::code::UNAVAILABLE).to_string())?;
    let redeemed = trial::redeem(translate_online::http_client(), &base, &code)
        .await
        .map_err(|error| error.to_string())?;
    translate_online::prewarm_endpoint(&base);
    let credential = TrialCredential {
        token: redeemed.token,
        token_id: redeemed.token_id.clone(),
        total_limit: redeemed.total_limit,
        expires_at: redeemed.expires_at.clone(),
        route: redeemed.route.clone(),
        supports_vision: redeemed.supports_vision,
    };
    let revision = store_credential(&app, &state, credential).await?;
    Ok(TrialRedeemResult {
        token_id: redeemed.token_id,
        daily_limit: redeemed.daily_limit,
        total_limit: redeemed.total_limit,
        expires_at: redeemed.expires_at,
        route: redeemed.route,
        supports_vision: redeemed.supports_vision,
        revision,
    })
}

/// Today's allowance of the stored token and the rules of its code. A token
/// the gateway refuses for good is removed, so the settings page asks for a
/// new code; an expired one is kept, because the author can extend it.
#[tauri::command]
pub async fn trial_usage(state: State<'_, AppState>, app: AppHandle) -> Result<TrialUsage, String> {
    let api_snapshot = state.config.lock().await.api.clone();
    let base = trial::base_url_for_config(&api_snapshot)
        .ok_or_else(|| TrialError::new(trial::code::UNAVAILABLE).to_string())?;
    let credential = api_snapshot
        .trial
        .clone()
        .ok_or_else(|| TrialError::new(trial::code::MISSING_TOKEN).to_string())?;
    match trial::usage(translate_online::http_client(), &base, &credential.token).await {
        Ok(usage) => {
            remember_code_rules(&app, &state, &credential, &usage).await;
            Ok(usage)
        }
        Err(error) => {
            if error.rejects_token() {
                forget_refused_credential(&app, &state, &credential).await;
            }
            Err(error.to_string())
        }
    }
}

/// Saves a newly redeemed credential (replacing any earlier one) with the
/// same save-then-publish order as the other config commands.
async fn store_credential(
    app: &AppHandle,
    state: &AppState,
    credential: TrialCredential,
) -> Result<u64, String> {
    let _update_guard = state.config_update_mutex.lock().await;
    let mut snapshot = state.config.lock().await.clone();
    snapshot.api.trial = Some(credential);
    state
        .save_config_snapshot(&snapshot)
        .await
        .map_err(|e| format!("Failed to save config: {e}"))?;
    *state.config.lock().await = snapshot.clone();
    Ok(emit_config_updated(app, state, &snapshot))
}

/// Drops a credential the gateway refused, unless another code has been
/// redeemed since the refused request was sent.
async fn forget_refused_credential(app: &AppHandle, state: &AppState, refused: &TrialCredential) {
    let _update_guard = state.config_update_mutex.lock().await;
    let mut snapshot = state.config.lock().await.clone();
    if !snapshot
        .api
        .trial
        .as_ref()
        .is_some_and(|stored| stored.token == refused.token)
    {
        return;
    }
    snapshot.api.trial = None;
    if let Err(error) = state.save_config_snapshot(&snapshot).await {
        log::warn!("Failed to save config after the trial token was refused: {error}");
        return;
    }
    *state.config.lock().await = snapshot.clone();
    emit_config_updated(app, state, &snapshot);
}

/// Saves the total cap and the end date a usage answer reports when they
/// changed (the author can add translations or extend a token), so that the
/// translation panel names the current ones and a paused Auto mode tries
/// again. Nothing is written when another code has been redeemed since the
/// request was sent.
async fn remember_code_rules(
    app: &AppHandle,
    state: &AppState,
    asked_for: &TrialCredential,
    usage: &TrialUsage,
) {
    let _update_guard = state.config_update_mutex.lock().await;
    let mut snapshot = state.config.lock().await.clone();
    let Some(stored) = snapshot
        .api
        .trial
        .as_mut()
        .filter(|stored| stored.token == asked_for.token)
    else {
        return;
    };
    if !apply_code_rules(stored, usage) {
        return;
    }
    if let Err(error) = state.save_config_snapshot(&snapshot).await {
        log::warn!("Failed to save config after the trial code rules changed: {error}");
        return;
    }
    *state.config.lock().await = snapshot.clone();
    emit_config_updated(app, state, &snapshot);
}

/// Copies the rules of a usage answer into the credential. False when it
/// already had them.
fn apply_code_rules(credential: &mut TrialCredential, usage: &TrialUsage) -> bool {
    if credential.total_limit == usage.total_limit
        && credential.expires_at == usage.expires_at
        && credential.route == usage.route
        && credential.supports_vision == usage.supports_vision
    {
        return false;
    }
    credential.total_limit = usage.total_limit;
    credential.expires_at = usage.expires_at.clone();
    credential.route = usage.route.clone();
    credential.supports_vision = usage.supports_vision;
    true
}

/// Publishes every allowance a trial answer reports, for
/// `OnlineTranslator::on_trial_quota`.
pub(crate) fn quota_reporter(app: &AppHandle) -> impl Fn(TrialQuota) + Send + Sync + 'static {
    let app = app.clone();
    move |quota| {
        let _ = app.emit(TRIAL_USAGE_EVENT, quota);
    }
}

/// Auto mode sends no trial request while a pause holds: until the gateway's
/// Retry-After has passed, or, when waiting does not help (a used-up total,
/// an expired token), with no end time. Changing the provider, the mode or
/// the token ends any pause, and so do new rules for the token (the author
/// added translations or extended it) and restarting Auto mode. Manual
/// translations are never paused.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct TrialPause {
    /// `None` when only a change ends the pause.
    until: Option<SystemTime>,
    /// The credential, with its rules, that the failed request was sent with.
    credential: TrialCredential,
}

impl TrialPause {
    pub(crate) fn holds(&self, config: &AppConfig) -> bool {
        self.until.map_or(true, |until| SystemTime::now() < until)
            && config.translation.mode != TranslationMode::Local
            && config.api.provider == RemoteProviderId::Trial
            && config.api.trial.as_ref() == Some(&self.credential)
    }
}

/// What a failed translation means for the trial.
#[derive(Debug, Default, PartialEq, Eq)]
pub(crate) struct TrialFailure {
    /// The gateway refused this token for good; it is removed.
    pub forget: Option<TrialCredential>,
    /// Auto mode should not ask again for a while, or until something changes.
    pub pause: Option<TrialPause>,
}

/// `used` is the API profile the failed request was sent with.
pub(crate) fn classify_failure(
    used: &ApiConfig,
    error: &anyhow::Error,
    now: SystemTime,
) -> TrialFailure {
    let mut outcome = TrialFailure::default();
    if used.provider != RemoteProviderId::Trial {
        return outcome;
    }
    let (Some(trial_error), Some(credential)) = (TrialError::find(error), used.trial.as_ref())
    else {
        return outcome;
    };
    if trial_error.rejects_token() {
        outcome.forget = Some(credential.clone());
    } else if trial_error.needs_the_author() {
        // No Retry-After, and the token is kept: asking again on every new
        // line would only get the same answer.
        outcome.pause = Some(TrialPause {
            until: None,
            credential: credential.clone(),
        });
    } else if let Some(wait) = trial_error.retry_after() {
        outcome.pause = now
            .checked_add(wait.min(MAX_PAUSE))
            .map(|until| TrialPause {
                until: Some(until),
                credential: credential.clone(),
            });
    }
    outcome
}

/// Applies [`classify_failure`]: removes a refused credential and returns
/// the Auto-mode pause, if any.
pub(crate) async fn after_failed_translation(
    app: &AppHandle,
    used: &ApiConfig,
    error: &anyhow::Error,
) -> Option<TrialPause> {
    let outcome = classify_failure(used, error, SystemTime::now());
    if let Some(refused) = &outcome.forget {
        let state = app.state::<AppState>();
        forget_refused_credential(app, &state, refused).await;
    }
    outcome.pause
}

/// The part of a trial translation that arrived before its stream failed,
/// when there is any to show as an incomplete result.
pub(crate) fn partial_translation<'a>(error: &anyhow::Error, streamed: &'a str) -> Option<&'a str> {
    let trial_error = TrialError::find(error)?;
    (trial_error.partial && !streamed.trim().is_empty()).then_some(streamed)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn credential(token_id: &str) -> TrialCredential {
        TrialCredential {
            token: "otk_test_000000000000000000000000000".to_string(),
            token_id: token_id.to_string(),
            total_limit: None,
            expires_at: None,
            route: None,
            supports_vision: None,
        }
    }

    fn usage(total_limit: Option<u32>, expires_at: Option<&str>) -> TrialUsage {
        TrialUsage {
            daily_limit: 300,
            remaining: 287,
            total_limit,
            total_used: Some(300),
            total_remaining: total_limit.map(|limit| limit - 300),
            expires_at: expires_at.map(str::to_string),
            route: None,
            supports_vision: None,
        }
    }

    fn trial_api() -> ApiConfig {
        ApiConfig {
            provider: RemoteProviderId::Trial,
            trial: Some(credential("t_9b130ddfe9")),
            ..ApiConfig::default()
        }
    }

    fn trial_config() -> AppConfig {
        AppConfig {
            api: trial_api(),
            ..AppConfig::default()
        }
    }

    fn failure(error: TrialError) -> anyhow::Error {
        use anyhow::Context;
        Err::<(), _>(anyhow::Error::new(error))
            .context("Translation failed")
            .unwrap_err()
    }

    fn gateway_error(status: u16, code: &str, retry_after: Option<u64>) -> TrialError {
        let mut error = TrialError::new(code);
        error.status = Some(status);
        error.retry_after_secs = retry_after;
        error
    }

    #[test]
    fn refused_tokens_are_forgotten_without_pausing() {
        for code in ["invalid_token", "token_disabled", "missing_token"] {
            let outcome = classify_failure(
                &trial_api(),
                &failure(gateway_error(401, code, None)),
                SystemTime::now(),
            );
            assert_eq!(outcome.forget, Some(credential("t_9b130ddfe9")), "{code}");
            assert_eq!(outcome.pause, None);
        }
    }

    #[test]
    fn retry_after_pauses_auto_mode_for_the_same_token_only() {
        let now = SystemTime::now();
        for (status, code) in [
            (429, "trial_quota_exhausted"),
            (503, "trial_budget_exhausted"),
            (503, "trial_paused"),
            (429, "rate_limited"),
            (503, "upstream_overloaded"),
        ] {
            let outcome = classify_failure(
                &trial_api(),
                &failure(gateway_error(status, code, Some(60))),
                now,
            );
            assert_eq!(outcome.forget, None);
            let pause = outcome.pause.expect(code);
            assert!(pause.holds(&trial_config()), "{code}");

            let mut other_token = trial_config();
            other_token.api.trial = Some(credential("t_other"));
            assert!(!pause.holds(&other_token));

            let mut other_provider = trial_config();
            other_provider.api.provider = RemoteProviderId::Zhipu;
            assert!(!pause.holds(&other_provider));

            let mut local_mode = trial_config();
            local_mode.translation.mode = TranslationMode::Local;
            assert!(!pause.holds(&local_mode));
        }
    }

    #[test]
    fn pauses_end_when_their_time_is_up() {
        let outcome = classify_failure(
            &trial_api(),
            &failure(gateway_error(429, "rate_limited", Some(0))),
            SystemTime::now(),
        );
        assert!(!outcome.pause.unwrap().holds(&trial_config()));
    }

    #[test]
    fn absurd_retry_after_is_capped_at_a_day() {
        let now = SystemTime::now();
        let outcome = classify_failure(
            &trial_api(),
            &failure(gateway_error(429, "rate_limited", Some(u64::MAX))),
            now,
        );
        assert_eq!(outcome.pause.unwrap().until, Some(now + MAX_PAUSE));
    }

    #[test]
    fn a_used_up_total_stops_auto_mode_until_something_changes() {
        let mut api = trial_api();
        api.trial.as_mut().unwrap().total_limit = Some(1500);
        let mut config = trial_config();
        config.api = api.clone();

        // No Retry-After: waiting does not help.
        let outcome = classify_failure(
            &api,
            &failure(gateway_error(429, "trial_total_exhausted", None)),
            SystemTime::now(),
        );
        assert_eq!(outcome.forget, None);
        let pause = outcome.pause.expect("Auto mode stops asking");
        assert_eq!(pause.until, None);
        assert!(pause.holds(&config));

        let mut other_token = config.clone();
        other_token.api.trial = Some(credential("t_other"));
        assert!(!pause.holds(&other_token));

        let mut other_provider = config.clone();
        other_provider.api.provider = RemoteProviderId::Zhipu;
        assert!(!pause.holds(&other_provider));

        let mut local_mode = config.clone();
        local_mode.translation.mode = TranslationMode::Local;
        assert!(!pause.holds(&local_mode));

        // The author added translations, as a usage answer reported.
        let mut more = config.clone();
        more.api.trial.as_mut().unwrap().total_limit = Some(3000);
        assert!(!pause.holds(&more));
    }

    #[test]
    fn an_expired_token_is_kept_and_auto_mode_stops_asking() {
        let mut api = trial_api();
        api.trial.as_mut().unwrap().expires_at = Some("2026-10-31T14:23:05+08:00".to_string());
        let mut config = trial_config();
        config.api = api.clone();

        let outcome = classify_failure(
            &api,
            &failure(gateway_error(401, "token_expired", None)),
            SystemTime::now(),
        );
        assert_eq!(outcome.forget, None, "the author can extend the token");
        let pause = outcome.pause.expect("Auto mode stops asking");
        assert_eq!(pause.until, None);
        assert!(pause.holds(&config));

        // The author extended the token, as a usage answer reported.
        let mut extended = config.clone();
        extended.api.trial.as_mut().unwrap().expires_at =
            Some("2026-11-30T14:23:05+08:00".to_string());
        assert!(!pause.holds(&extended));

        // A newly redeemed code ends it too.
        let mut redeemed = config.clone();
        redeemed.api.trial = Some(TrialCredential {
            token: "otk_AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA".to_string(),
            ..credential("t_new")
        });
        assert!(!pause.holds(&redeemed));
    }

    #[test]
    fn usage_answers_refresh_the_stored_code_rules() {
        // A 0.1.0 gateway, or a code without rules: nothing to write.
        let mut stored = credential("t_9b130ddfe9");
        assert!(!apply_code_rules(&mut stored, &usage(None, None)));
        assert_eq!(stored, credential("t_9b130ddfe9"));

        let rules = usage(Some(1500), Some("2026-10-31T14:23:05+08:00"));
        assert!(apply_code_rules(&mut stored, &rules));
        assert_eq!(stored.total_limit, Some(1500));
        assert_eq!(
            stored.expires_at.as_deref(),
            Some("2026-10-31T14:23:05+08:00")
        );
        assert_eq!(stored.token_id, "t_9b130ddfe9");
        assert!(!apply_code_rules(&mut stored, &rules), "unchanged");

        let extended = usage(Some(3000), Some("2026-11-30T14:23:05+08:00"));
        assert!(apply_code_rules(&mut stored, &extended));
        assert_eq!(stored.total_limit, Some(3000));
        assert_eq!(
            stored.expires_at.as_deref(),
            Some("2026-11-30T14:23:05+08:00")
        );
    }

    #[test]
    fn errors_without_retry_after_or_from_other_providers_change_nothing() {
        let quiet = classify_failure(
            &trial_api(),
            &failure(gateway_error(413, "text_too_long", None)),
            SystemTime::now(),
        );
        assert_eq!(quiet, TrialFailure::default());

        let mut deepseek = trial_api();
        deepseek.provider = RemoteProviderId::DeepSeek;
        let other = classify_failure(
            &deepseek,
            &failure(gateway_error(401, "invalid_token", None)),
            SystemTime::now(),
        );
        assert_eq!(other, TrialFailure::default());

        let plain = classify_failure(
            &trial_api(),
            &anyhow::anyhow!("API error 429: busy"),
            SystemTime::now(),
        );
        assert_eq!(plain, TrialFailure::default());
    }

    #[test]
    fn only_partial_trial_failures_keep_what_arrived() {
        let partial = failure(TrialError::new("upstream_error").with_partial(true));
        assert_eq!(partial_translation(&partial, "按任意键"), Some("按任意键"));
        assert_eq!(partial_translation(&partial, "  "), None);

        let whole = failure(TrialError::new("upstream_error"));
        assert_eq!(partial_translation(&whole, "按任意键"), None);
        assert_eq!(
            partial_translation(&anyhow::anyhow!("Stream read error"), "按任意键"),
            None
        );
    }

    #[tokio::test]
    async fn trial_info_matches_the_build() {
        let info = TrialInfo {
            available: trial::is_available(),
            apply_url: trial::apply_url_for_config(&crate::models::config::ApiConfig::default()),
        };
        assert_eq!(info.available, info.apply_url.is_some());
        if let Some(apply_url) = info.apply_url {
            assert!(apply_url.ends_with("/#apply"));
        }
    }
}
