//! Free trial: translation through the OverlayTrans trial gateway. Users
//! redeem a code for a token, and the gateway translates with DeepSeek under
//! the rules of the code: a daily limit and, for some codes, a total cap and
//! a validity period.
//!
//! The gateway address is compiled in from `OVERLAYTRANS_TRIAL_URL` (checked
//! in build.rs). A build without it offers no trial anywhere and contains no
//! gateway address. Requests, answers and error codes follow the gateway's
//! client contract (gateway 0.2.0). The total cap and the validity period
//! are optional in every answer, so a 0.1.0 gateway, which has neither,
//! still works.

use std::fmt;
use std::sync::OnceLock;
use std::time::Duration;

use serde::{Deserialize, Serialize};

/// Built-in default HTTPS gateway address for the 7-day free trial.
/// Can be overridden via `api.trial_url` or `OVERLAYTRANS_TRIAL_URL`.
pub const DEFAULT_TRIAL_URL: &str = "https://try.meetgloss.com/ot";

/// Gateway base URL from the build environment.
const TRIAL_URL: Option<&str> = option_env!("OVERLAYTRANS_TRIAL_URL");

pub(crate) const CHAT_PATH: &str = "/v1/chat/completions";
const REDEEM_PATH: &str = "/v1/redeem";
const USAGE_PATH: &str = "/v1/usage";

/// Required on translation requests: `zh`, `en` or `ja`.
pub(crate) const TARGET_HEADER: &str = "x-overlaytrans-target";
/// Optional on translation requests: `auto`, `en`, `ja` or `zh`.
pub(crate) const SOURCE_HEADER: &str = "x-overlaytrans-source";
const DAILY_LIMIT_HEADER: &str = "x-overlaytrans-daily-limit";
const REMAINING_HEADER: &str = "x-overlaytrans-remaining";
/// Sent only for tokens with a total cap.
const TOTAL_REMAINING_HEADER: &str = "x-overlaytrans-total-remaining";
const REQUEST_ID_HEADER: &str = "x-request-id";

/// The gateway keeps this many earlier user/assistant pairs as context and
/// drops the rest, so sending more only makes the request bigger.
pub(crate) const MAX_CONTEXT_PAIRS: usize = 3;

/// Client-side error codes, and the gateway codes this client acts on. Every
/// other code is passed on as the gateway's `error.code`.
pub(crate) mod code {
    /// This build has no trial gateway.
    pub const UNAVAILABLE: &str = "unavailable";
    /// No token has been redeemed yet (the gateway uses the same code when a
    /// request carries no token).
    pub const MISSING_TOKEN: &str = "missing_token";
    pub const INVALID_TOKEN: &str = "invalid_token";
    pub const TOKEN_DISABLED: &str = "token_disabled";
    /// The token is past its validity date. The gateway keeps it and the
    /// author can extend it, so unlike the two codes above it is not dropped.
    pub const TOKEN_EXPIRED: &str = "token_expired";
    /// The token's total translations are used up. There is no Retry-After:
    /// only the author can add more.
    pub const TOTAL_EXHAUSTED: &str = "trial_total_exhausted";
    /// The gateway could not be reached.
    pub const NETWORK: &str = "network";
    /// The gateway did not answer in time.
    pub const TIMEOUT: &str = "timeout";
    /// An error answer without the JSON error body (for example from the
    /// reverse proxy); the HTTP status is all there is.
    pub const HTTP_ERROR: &str = "http_error";
    /// A success answer that could not be read.
    pub const BAD_RESPONSE: &str = "bad_response";
    /// The stream stopped before a normal end (`finish_reason` other than
    /// `stop`, or no end at all).
    pub const INCOMPLETE: &str = "incomplete";
}

/// Gateway codes that mean the request itself was malformed: a bug here, not
/// something the user can fix.
const REQUEST_BUG_CODES: &[&str] = &[
    "invalid_json",
    "invalid_messages",
    "empty_text",
    "invalid_target",
    "invalid_source",
    "not_found",
    "method_not_allowed",
    "request_too_large",
];

/// Resolve gateway base URL: custom config override -> runtime env ->
/// compile-time env -> built-in default HTTPS gateway (`DEFAULT_TRIAL_URL`).
pub fn base_url() -> Option<String> {
    if let Ok(runtime) = std::env::var("OVERLAYTRANS_TRIAL_URL") {
        if let Ok(url) = normalize_base_url(&runtime) {
            return Some(url);
        }
    }
    static COMPILED: OnceLock<String> = OnceLock::new();
    let url = COMPILED.get_or_init(|| {
        TRIAL_URL
            .and_then(|raw| normalize_base_url(raw).ok())
            .unwrap_or_else(|| DEFAULT_TRIAL_URL.to_string())
    });
    Some(url.clone())
}

pub fn base_url_for_config(api: &crate::models::config::ApiConfig) -> Option<String> {
    if let Some(custom) = api.trial_url.as_deref() {
        if let Ok(url) = normalize_base_url(custom) {
            return Some(url);
        }
    }
    base_url()
}

pub fn apply_url_for_config(api: &crate::models::config::ApiConfig) -> String {
    let base = base_url_for_config(api).unwrap_or_else(|| DEFAULT_TRIAL_URL.to_string());
    format!("{base}/#apply")
}

/// Accept either a raw code (`OT-XXXX-...`) or a full invite URL containing
/// `#invite=...` / `?invite=...` / `?code=...` and extract the clean code.
pub fn extract_invite_code(raw: &str) -> String {
    let trimmed = raw.trim();
    if let Ok(parsed) = url::Url::parse(trimmed) {
        if let Some(frag) = parsed.fragment() {
            for part in frag.split('&') {
                if let Some((k, v)) = part.split_once('=') {
                    if k.eq_ignore_ascii_case("invite") || k.eq_ignore_ascii_case("code") {
                        return v.trim().to_string();
                    }
                }
            }
        }
        for (k, v) in parsed.query_pairs() {
            if k.eq_ignore_ascii_case("invite") || k.eq_ignore_ascii_case("code") {
                return v.trim().to_string();
            }
        }
    }
    for prefix in ["#invite=", "invite=", "#code=", "code="] {
        if let Some(idx) = trimmed.to_ascii_lowercase().find(prefix) {
            let after = &trimmed[idx + prefix.len()..];
            return after
                .split(&['&', '#', ' '][..])
                .next()
                .unwrap_or("")
                .trim()
                .to_string();
        }
    }
    trimmed.to_string()
}

/// Whether this build offers the free trial.
pub fn is_available() -> bool {
    base_url().is_some()
}

/// Checks a gateway base URL and returns it without a trailing slash. Only
/// https is accepted, except plain http to this computer for local testing.
pub(crate) fn normalize_base_url(raw: &str) -> Result<String, &'static str> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err("is empty");
    }
    let url = url::Url::parse(trimmed).map_err(|_| "is not a valid URL")?;
    let host = url.host_str().unwrap_or_default();
    let allowed = match url.scheme() {
        "https" => !host.is_empty(),
        "http" => host == "127.0.0.1" || host == "localhost",
        _ => false,
    };
    if !allowed {
        return Err("must use https (plain http is only for 127.0.0.1 or localhost)");
    }
    if !url.username().is_empty()
        || url.password().is_some()
        || url.query().is_some()
        || url.fragment().is_some()
    {
        return Err("must not contain credentials, a query or a fragment");
    }
    Ok(url.as_str().trim_end_matches('/').to_string())
}

/// `{base}{path}` for one of the gateway paths.
pub(crate) fn endpoint(base: &str, path: &str) -> String {
    format!("{}{path}", base.trim_end_matches('/'))
}

/// The allowance a trial answer reports (the `trial-usage` event).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct TrialQuota {
    pub daily_limit: u32,
    /// Translations left today; already counts the request that reported it.
    pub remaining: u32,
    /// Translations left in total, for a token with a total cap.
    #[serde(default)]
    pub total_remaining: Option<u32>,
}

/// `X-OverlayTrans-Daily-Limit` and `X-OverlayTrans-Remaining`, when both
/// are present and numeric, with `X-OverlayTrans-Total-Remaining` if sent.
pub(crate) fn quota_from_headers(headers: &reqwest::header::HeaderMap) -> Option<TrialQuota> {
    Some(TrialQuota {
        daily_limit: header_number(headers, DAILY_LIMIT_HEADER)?,
        remaining: header_number(headers, REMAINING_HEADER)?,
        total_remaining: header_number(headers, TOTAL_REMAINING_HEADER),
    })
}

/// `GET /v1/usage`: today's allowance and the rules of the token's code.
/// `total_limit` and `total_remaining` are null for a code without a total
/// cap, `expires_at` for one without a validity period. A 0.1.0 gateway
/// sends none of the four.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct TrialUsage {
    pub daily_limit: u32,
    /// Translations left today.
    pub remaining: u32,
    /// Lifetime cap on the token's translations.
    #[serde(default)]
    pub total_limit: Option<u32>,
    /// Translations over the token's lifetime so far.
    #[serde(default)]
    pub total_used: Option<u32>,
    #[serde(default)]
    pub total_remaining: Option<u32>,
    /// When the token stops working (RFC 3339, Beijing time).
    #[serde(default)]
    pub expires_at: Option<String>,
    /// Routing track assigned to this token (`"direct"` or `"mainland"`).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub route: Option<String>,
    /// Whether this token supports Quality (vision) translation on the gateway.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub supports_vision: Option<bool>,
}

fn header_number<T: std::str::FromStr>(
    headers: &reqwest::header::HeaderMap,
    name: &str,
) -> Option<T> {
    headers.get(name)?.to_str().ok()?.trim().parse().ok()
}

/// `X-Request-Id`, the value a user quotes when reporting a problem.
pub(crate) fn request_id(headers: &reqwest::header::HeaderMap) -> Option<String> {
    let value = headers.get(REQUEST_ID_HEADER)?.to_str().ok()?.trim();
    let plausible = !value.is_empty()
        && value.len() <= 64
        && value.chars().all(|c| c.is_ascii_alphanumeric() || c == '-');
    plausible.then(|| value.to_string())
}

/// A failure on the way to or from the trial gateway.
///
/// The frontend reads its text (`parseTrialError` in
/// src/lib/userFacingError.ts), so the shape is fixed: `Trial error <code>`,
/// followed by what is known out of
/// ` (HTTP <status>, limit <n>, retry after <s> s, request <id>, partial)`.
/// It never contains the token, the redeem code, the source text or a
/// translation.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TrialError {
    /// The gateway's `error.code`, or one of the client codes in [`code`].
    pub code: String,
    pub status: Option<u16>,
    /// The token's daily limit, sent with `trial_quota_exhausted`.
    pub daily_limit: Option<u32>,
    pub retry_after_secs: Option<u64>,
    pub request_id: Option<String>,
    /// Part of the translation had already arrived when the stream failed.
    pub partial: bool,
}

impl TrialError {
    pub(crate) fn new(code: &str) -> Self {
        Self {
            code: code.to_string(),
            status: None,
            daily_limit: None,
            retry_after_secs: None,
            request_id: None,
            partial: false,
        }
    }

    /// A request that got no answer.
    pub(crate) fn from_send_error(error: &reqwest::Error) -> Self {
        Self::new(if error.is_timeout() && !error.is_connect() {
            code::TIMEOUT
        } else {
            code::NETWORK
        })
    }

    /// An error answer: `{"error": {"code": …}}` when the gateway sent it,
    /// otherwise only the HTTP status.
    pub(crate) fn from_response(
        status: u16,
        headers: &reqwest::header::HeaderMap,
        body: &str,
    ) -> Self {
        #[derive(Deserialize)]
        struct Envelope {
            error: GatewayErrorBody,
        }
        let code = serde_json::from_str::<Envelope>(body)
            .ok()
            .and_then(|envelope| envelope.error.code)
            .and_then(|code| sanitize_code(&code));
        Self {
            code: code.unwrap_or_else(|| code::HTTP_ERROR.to_string()),
            status: Some(status),
            daily_limit: header_number(headers, DAILY_LIMIT_HEADER),
            retry_after_secs: header_number(headers, reqwest::header::RETRY_AFTER.as_str()),
            request_id: request_id(headers),
            partial: false,
        }
    }

    /// The error event a stream ends with when the gateway fails after it
    /// started answering.
    pub(crate) fn from_stream_event(error: GatewayErrorBody) -> Self {
        let code = error.code.as_deref().and_then(sanitize_code);
        Self::new(code.as_deref().unwrap_or(code::HTTP_ERROR))
    }

    pub(crate) fn with_request_id(mut self, request_id: Option<String>) -> Self {
        self.request_id = request_id;
        self
    }

    pub(crate) fn with_partial(mut self, partial: bool) -> Self {
        self.partial = partial;
        self
    }

    /// The token was refused for good: it is unknown or was disabled. An
    /// expired token is not refused for good (see [`Self::needs_the_author`]).
    pub fn rejects_token(&self) -> bool {
        self.status == Some(401)
            && matches!(
                self.code.as_str(),
                code::MISSING_TOKEN | code::INVALID_TOKEN | code::TOKEN_DISABLED
            )
    }

    /// The token ran out in a way that waiting does not fix: its total is
    /// used up or its validity date has passed. Only the author can add
    /// translations or extend it.
    pub fn needs_the_author(&self) -> bool {
        matches!(
            self.code.as_str(),
            code::TOTAL_EXHAUSTED | code::TOKEN_EXPIRED
        )
    }

    /// How long the gateway asked not to retry automatically.
    pub fn retry_after(&self) -> Option<Duration> {
        self.retry_after_secs.map(Duration::from_secs)
    }

    /// A malformed request, which only a bug in this client can cause.
    pub(crate) fn is_request_bug(&self) -> bool {
        REQUEST_BUG_CODES.contains(&self.code.as_str())
    }

    /// The trial error inside an error chain, if there is one.
    pub fn find(error: &anyhow::Error) -> Option<&TrialError> {
        error.downcast_ref::<TrialError>()
    }
}

impl fmt::Display for TrialError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "Trial error {}", self.code)?;
        let mut details = Vec::new();
        if let Some(status) = self.status {
            details.push(format!("HTTP {status}"));
        }
        if let Some(limit) = self.daily_limit {
            details.push(format!("limit {limit}"));
        }
        if let Some(seconds) = self.retry_after_secs {
            details.push(format!("retry after {seconds} s"));
        }
        if let Some(id) = &self.request_id {
            details.push(format!("request {id}"));
        }
        if self.partial {
            details.push("partial".to_string());
        }
        if !details.is_empty() {
            write!(f, " ({})", details.join(", "))?;
        }
        Ok(())
    }
}

impl std::error::Error for TrialError {}

/// `error` in the gateway's OpenAI-style error body. Only the code is read;
/// the message is meant for people and may change.
#[derive(Debug, Deserialize)]
pub(crate) struct GatewayErrorBody {
    #[serde(default)]
    pub code: Option<String>,
}

/// Codes are short snake_case words. Anything else is not trusted into the
/// error text.
fn sanitize_code(code: &str) -> Option<String> {
    let valid = !code.is_empty()
        && code.len() <= 64
        && code
            .chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '_');
    valid.then(|| code.to_string())
}

/// What a redeemed code gives. The token is a secret like an API key.
pub(crate) struct RedeemedToken {
    pub token: String,
    pub token_id: String,
    pub daily_limit: u32,
    /// Lifetime cap on the token's translations, if the code has one.
    pub total_limit: Option<u32>,
    /// When the token stops working, if the code has a validity period.
    pub expires_at: Option<String>,
    pub route: Option<String>,
    pub supports_vision: Option<bool>,
}

impl fmt::Debug for RedeemedToken {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("RedeemedToken")
            .field("token", &"<redacted>")
            .field("token_id", &self.token_id)
            .field("daily_limit", &self.daily_limit)
            .field("total_limit", &self.total_limit)
            .field("expires_at", &self.expires_at)
            .finish()
    }
}

/// `otk_` followed by 32 characters from `A–Z a–z 0–9 _ -`.
fn is_token(value: &str) -> bool {
    value.strip_prefix("otk_").is_some_and(|rest| {
        rest.len() == 32
            && rest
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
    })
}

/// Token IDs are shown in settings, so only short plain IDs are accepted.
fn is_token_id(value: &str) -> bool {
    !value.is_empty()
        && value.len() <= 64
        && value
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
}

/// An RFC 3339 timestamp such as `2026-10-31T14:23:05+08:00`. End dates are
/// shown in settings, so nothing else is passed on.
fn is_timestamp(value: &str) -> bool {
    /// `text` has the shape of `pattern`, where `0` stands for a digit.
    fn shaped(text: &str, pattern: &str) -> bool {
        text.len() == pattern.len()
            && text
                .bytes()
                .zip(pattern.bytes())
                .all(|(byte, expected)| match expected {
                    b'0' => byte.is_ascii_digit(),
                    _ => byte == expected,
                })
    }
    /// The two digits at `start`, already checked by `shaped`.
    fn two_digits(text: &str, start: usize) -> u32 {
        text[start..start + 2].parse().unwrap_or(u32::MAX)
    }

    let Some(head) = value.get(..19) else {
        return false;
    };
    if !shaped(head, "0000-00-00T00:00:00") {
        return false;
    }
    let fields_ok = (1..=12).contains(&two_digits(head, 5))
        && (1..=31).contains(&two_digits(head, 8))
        && two_digits(head, 11) <= 23
        && two_digits(head, 14) <= 59
        && two_digits(head, 17) <= 60;
    let mut rest = &value[19..];
    if let Some(fraction) = rest.strip_prefix('.') {
        let digits = fraction.bytes().take_while(u8::is_ascii_digit).count();
        if !(1..=9).contains(&digits) {
            return false;
        }
        rest = &fraction[digits..];
    }
    let offset_ok = rest == "Z"
        || (rest.starts_with(['+', '-'])
            && shaped(&rest[1..], "00:00")
            && two_digits(rest, 1) <= 23
            && two_digits(rest, 4) <= 59);
    fields_ok && offset_ok
}

/// An end date the gateway sent, if it is one.
fn checked_timestamp(value: Option<String>) -> Option<String> {
    value.filter(|value| is_timestamp(value))
}

/// `POST /v1/redeem`: exchanges a redeem code for a token.
pub(crate) async fn redeem(
    client: &reqwest::Client,
    base: &str,
    redeem_code: &str,
) -> Result<RedeemedToken, TrialError> {
    #[derive(Deserialize)]
    struct Answer {
        token: String,
        token_id: String,
        daily_limit: u32,
        #[serde(default)]
        total_limit: Option<u32>,
        #[serde(default)]
        expires_at: Option<String>,
        #[serde(default)]
        route: Option<String>,
        #[serde(default)]
        supports_vision: Option<bool>,
    }

    let clean_code = extract_invite_code(redeem_code);
    let response = client
        .post(endpoint(base, REDEEM_PATH))
        .json(&serde_json::json!({ "code": clean_code }))
        .send()
        .await
        .map_err(|error| TrialError::from_send_error(&error))?;
    let answer: Answer = read_json(response).await?;
    if !is_token(&answer.token) || !is_token_id(&answer.token_id) {
        return Err(TrialError::new(code::BAD_RESPONSE));
    }
    Ok(RedeemedToken {
        token: answer.token,
        token_id: answer.token_id,
        daily_limit: answer.daily_limit,
        total_limit: answer.total_limit,
        expires_at: checked_timestamp(answer.expires_at),
        route: answer.route,
        supports_vision: answer.supports_vision,
    })
}

/// `GET /v1/usage`: today's allowance of a token and the rules of its code.
pub(crate) async fn usage(
    client: &reqwest::Client,
    base: &str,
    token: &str,
) -> Result<TrialUsage, TrialError> {
    let response = client
        .get(endpoint(base, USAGE_PATH))
        .bearer_auth(token)
        .send()
        .await
        .map_err(|error| TrialError::from_send_error(&error))?;
    let usage: TrialUsage = read_json(response).await?;
    Ok(TrialUsage {
        expires_at: checked_timestamp(usage.expires_at),
        ..usage
    })
}

/// The JSON body of a success answer, or the gateway error.
async fn read_json<T: serde::de::DeserializeOwned>(
    response: reqwest::Response,
) -> Result<T, TrialError> {
    let status = response.status();
    let headers = response.headers().clone();
    let body = response.text().await.map_err(|error| {
        TrialError::from_send_error(&error).with_request_id(request_id(&headers))
    })?;
    if !status.is_success() {
        let error = TrialError::from_response(status.as_u16(), &headers, &body);
        log_request_bug(&error);
        return Err(error);
    }
    serde_json::from_str(&body)
        .map_err(|_| TrialError::new(code::BAD_RESPONSE).with_request_id(request_id(&headers)))
}

/// Malformed requests are a bug in this client, so they are logged (code and
/// request ID only).
pub(crate) fn log_request_bug(error: &TrialError) {
    if error.is_request_bug() {
        log::warn!(
            "Trial gateway rejected a malformed request: {} (request {})",
            error.code,
            error.request_id.as_deref().unwrap_or("unknown")
        );
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use reqwest::header::{HeaderMap, HeaderValue};
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    const TOKEN: &str = "otk_test_000000000000000000000000000";

    fn headers(pairs: &[(&'static str, &str)]) -> HeaderMap {
        let mut map = HeaderMap::new();
        for (name, value) in pairs {
            map.insert(*name, HeaderValue::from_str(value).unwrap());
        }
        map
    }

    /// Answers one request with `response` and hands back the raw request.
    async fn serve_once(response: String) -> (String, tokio::task::JoinHandle<String>) {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let address = listener.local_addr().unwrap();
        let handle = tokio::spawn(async move {
            let (mut socket, _) = listener.accept().await.unwrap();
            let mut request = Vec::new();
            let mut buffer = [0_u8; 4096];
            loop {
                let read = socket.read(&mut buffer).await.unwrap();
                request.extend_from_slice(&buffer[..read]);
                let text = String::from_utf8_lossy(&request).to_string();
                if let Some(end) = text.find("\r\n\r\n") {
                    let length = text[..end]
                        .lines()
                        .find_map(|line| {
                            let (name, value) = line.split_once(':')?;
                            name.eq_ignore_ascii_case("content-length")
                                .then(|| value.trim().parse::<usize>().ok())?
                        })
                        .unwrap_or(0);
                    if request.len() >= end + 4 + length {
                        break;
                    }
                }
                if read == 0 {
                    break;
                }
            }
            socket.write_all(response.as_bytes()).await.unwrap();
            socket.shutdown().await.unwrap();
            String::from_utf8_lossy(&request).to_string()
        });
        (format!("http://{address}"), handle)
    }

    fn json_response(status: &str, extra_headers: &str, body: &str) -> String {
        format!(
            "HTTP/1.1 {status}\r\nContent-Type: application/json\r\n{extra_headers}Content-Length: {}\r\nConnection: close\r\n\r\n{body}",
            body.len()
        )
    }

    #[test]
    fn base_url_accepts_https_and_loopback_http_only() {
        assert_eq!(
            normalize_base_url("https://trial.example.com/").unwrap(),
            "https://trial.example.com"
        );
        assert_eq!(
            normalize_base_url(" https://trial.example.com/gateway/ ").unwrap(),
            "https://trial.example.com/gateway"
        );
        assert_eq!(
            normalize_base_url("http://127.0.0.1:8787").unwrap(),
            "http://127.0.0.1:8787"
        );
        assert_eq!(
            normalize_base_url("http://localhost:8787/").unwrap(),
            "http://localhost:8787"
        );
        for rejected in [
            "",
            "   ",
            "trial.example.com",
            "http://trial.example.com",
            "http://127.0.0.1.example.com",
            "http://192.0.2.10:8787",
            "ftp://trial.example.com",
            "https://user:secret@trial.example.com",
            "https://trial.example.com/?key=1",
            "https://trial.example.com/#top",
        ] {
            assert!(normalize_base_url(rejected).is_err(), "{rejected:?}");
        }
    }

    #[test]
    fn endpoints_append_the_contract_paths() {
        assert_eq!(
            endpoint("https://trial.example.com", CHAT_PATH),
            "https://trial.example.com/v1/chat/completions"
        );
        assert_eq!(
            endpoint("https://trial.example.com/gateway/", REDEEM_PATH),
            "https://trial.example.com/gateway/v1/redeem"
        );
        assert_eq!(
            endpoint("http://127.0.0.1:8787", USAGE_PATH),
            "http://127.0.0.1:8787/v1/usage"
        );
    }

    fn test_client() -> reqwest::Client {
        reqwest::Client::builder().no_proxy().build().unwrap()
    }

    #[test]
    fn availability_follows_the_build_environment() {
        assert!(is_available());
        let resolved = base_url().expect("built-in or env trial URL should be present");
        assert!(!resolved.ends_with('/'));
        if let Some(configured) =
            option_env!("OVERLAYTRANS_TRIAL_URL").filter(|u| !u.trim().is_empty())
        {
            assert_eq!(resolved, normalize_base_url(configured).unwrap());
        } else if std::env::var("OVERLAYTRANS_TRIAL_URL").is_err() {
            assert_eq!(resolved, DEFAULT_TRIAL_URL);
        }

        let custom = crate::models::config::ApiConfig {
            trial_url: Some("https://custom-gateway.example/ot/".to_string()),
            ..Default::default()
        };
        assert_eq!(
            base_url_for_config(&custom).as_deref(),
            Some("https://custom-gateway.example/ot")
        );
    }

    #[test]
    fn error_codes_are_read_from_the_json_body() {
        let error = TrialError::from_response(
            429,
            &headers(&[
                ("retry-after", "3600"),
                ("x-overlaytrans-daily-limit", "300"),
                ("x-overlaytrans-remaining", "0"),
                ("x-request-id", "9c11a0989c0c"),
            ]),
            r#"{"error":{"message":"今天的 300 条试用额度已用完，北京时间 0 点后恢复","type":"rate_limit_error","param":null,"code":"trial_quota_exhausted"}}"#,
        );
        assert_eq!(error.code, "trial_quota_exhausted");
        assert_eq!(error.status, Some(429));
        assert_eq!(error.daily_limit, Some(300));
        assert_eq!(error.retry_after(), Some(Duration::from_secs(3600)));
        assert_eq!(error.request_id.as_deref(), Some("9c11a0989c0c"));
        assert_eq!(
            error.to_string(),
            "Trial error trial_quota_exhausted (HTTP 429, limit 300, retry after 3600 s, request 9c11a0989c0c)"
        );
        assert!(!error.rejects_token());
    }

    #[test]
    fn every_documented_code_survives_parsing() {
        for (status, code) in [
            (400, "invalid_json"),
            (400, "invalid_messages"),
            (400, "empty_text"),
            (400, "invalid_target"),
            (400, "invalid_source"),
            (400, "invalid_code"),
            (409, "code_already_redeemed"),
            (409, "code_used_up"),
            (401, "missing_token"),
            (401, "invalid_token"),
            (401, "token_disabled"),
            (401, "token_expired"),
            (404, "not_found"),
            (405, "method_not_allowed"),
            (413, "text_too_long"),
            (413, "request_too_large"),
            (429, "trial_quota_exhausted"),
            (429, "trial_total_exhausted"),
            (429, "rate_limited"),
            (503, "trial_budget_exhausted"),
            (503, "trial_paused"),
            (503, "upstream_overloaded"),
            (502, "upstream_error"),
            (502, "upstream_unreachable"),
            (504, "upstream_timeout"),
            (500, "internal_error"),
        ] {
            let body =
                format!(r#"{{"error":{{"message":"…","type":"x","param":null,"code":"{code}"}}}}"#);
            let error = TrialError::from_response(status, &HeaderMap::new(), &body);
            assert_eq!(error.code, code);
            assert_eq!(error.status, Some(status));
            assert_eq!(
                error.to_string(),
                format!("Trial error {code} (HTTP {status})")
            );
            assert_eq!(
                error.rejects_token(),
                status == 401 && code != "token_expired",
                "{code}"
            );
            assert_eq!(
                error.needs_the_author(),
                matches!(code, "trial_total_exhausted" | "token_expired"),
                "{code}"
            );
        }
    }

    #[test]
    fn gateway_0_2_0_codes_keep_the_token_and_say_whether_waiting_helps() {
        let total = TrialError::from_response(
            429,
            &headers(&[
                ("x-overlaytrans-daily-limit", "300"),
                ("x-overlaytrans-remaining", "120"),
                ("x-overlaytrans-total-remaining", "0"),
            ]),
            r#"{"error":{"message":"…","type":"rate_limit_error","param":null,"code":"trial_total_exhausted"}}"#,
        );
        assert_eq!(total.code, code::TOTAL_EXHAUSTED);
        assert_eq!(total.retry_after(), None);
        assert!(total.needs_the_author());
        assert!(!total.rejects_token());

        let expired = TrialError::from_response(
            401,
            &headers(&[("www-authenticate", "Bearer")]),
            r#"{"error":{"message":"…","type":"authentication_error","param":null,"code":"token_expired"}}"#,
        );
        assert_eq!(expired.code, code::TOKEN_EXPIRED);
        assert!(
            !expired.rejects_token(),
            "the gateway keeps an expired token"
        );
        assert!(expired.needs_the_author());

        let paused = TrialError::from_response(
            503,
            &headers(&[("retry-after", "3600")]),
            r#"{"error":{"message":"免费试用暂时停了，请留意作者的通知。","type":"server_error","param":null,"code":"trial_paused"}}"#,
        );
        assert_eq!(paused.code, "trial_paused");
        assert_eq!(paused.retry_after(), Some(Duration::from_secs(3600)));
        assert!(!paused.needs_the_author());
        assert!(!paused.rejects_token());
        assert_eq!(
            paused.to_string(),
            "Trial error trial_paused (HTTP 503, retry after 3600 s)"
        );

        // A client-side code never counts as the gateway's verdict.
        assert!(!TrialError::new(code::MISSING_TOKEN).needs_the_author());
    }

    #[test]
    fn bodies_without_a_code_fall_back_to_the_status() {
        for body in [
            "<html>502 Bad Gateway</html>",
            "",
            r#"{"error":{"message":"no code"}}"#,
            r#"{"error":{"code":"Not A Code; rm -rf"}}"#,
        ] {
            let error = TrialError::from_response(502, &HeaderMap::new(), body);
            assert_eq!(error.code, code::HTTP_ERROR, "{body}");
            assert_eq!(error.to_string(), "Trial error http_error (HTTP 502)");
        }
    }

    #[test]
    fn only_malformed_requests_count_as_client_bugs() {
        assert!(TrialError::new("invalid_target").is_request_bug());
        assert!(TrialError::new("invalid_json").is_request_bug());
        assert!(!TrialError::new("trial_quota_exhausted").is_request_bug());
        assert!(!TrialError::new("text_too_long").is_request_bug());
    }

    #[test]
    fn local_errors_carry_no_http_details() {
        assert_eq!(
            TrialError::new(code::UNAVAILABLE).to_string(),
            "Trial error unavailable"
        );
        assert!(!TrialError::new(code::MISSING_TOKEN).rejects_token());
        let partial = TrialError::new("upstream_error")
            .with_request_id(Some("abc123".to_string()))
            .with_partial(true);
        assert_eq!(
            partial.to_string(),
            "Trial error upstream_error (request abc123, partial)"
        );
    }

    #[test]
    fn errors_are_found_through_anyhow_context() {
        use anyhow::Context;
        let error = Err::<(), _>(anyhow::Error::new(TrialError::new("rate_limited")))
            .context("Translation failed")
            .unwrap_err();
        assert_eq!(TrialError::find(&error).unwrap().code, "rate_limited");
        assert!(format!("{error:#}").contains("Trial error rate_limited"));
        assert!(TrialError::find(&anyhow::anyhow!("API error 429: busy")).is_none());
    }

    #[test]
    fn quota_and_request_id_headers_are_parsed() {
        let map = headers(&[
            ("x-overlaytrans-daily-limit", "300"),
            ("x-overlaytrans-remaining", "287"),
            ("x-request-id", "9c11a0989c0c"),
        ]);
        assert_eq!(
            quota_from_headers(&map),
            Some(TrialQuota {
                daily_limit: 300,
                remaining: 287,
                total_remaining: None,
            })
        );
        assert_eq!(request_id(&map).as_deref(), Some("9c11a0989c0c"));
        assert_eq!(
            quota_from_headers(&headers(&[("x-overlaytrans-remaining", "1")])),
            None
        );
        assert_eq!(request_id(&headers(&[("x-request-id", "a b")])), None);
    }

    #[test]
    fn the_total_left_rides_along_with_the_daily_quota() {
        let capped = headers(&[
            ("x-overlaytrans-daily-limit", "300"),
            ("x-overlaytrans-remaining", "287"),
            ("x-overlaytrans-total-remaining", "1200"),
        ]);
        let quota = quota_from_headers(&capped).unwrap();
        assert_eq!(quota.total_remaining, Some(1200));
        assert_eq!(
            serde_json::to_value(quota).unwrap(),
            serde_json::json!({"daily_limit": 300, "remaining": 287, "total_remaining": 1200})
        );

        // Alone it says nothing about today; unreadable, it is left out.
        assert_eq!(
            quota_from_headers(&headers(&[("x-overlaytrans-total-remaining", "5")])),
            None
        );
        let garbled = headers(&[
            ("x-overlaytrans-daily-limit", "300"),
            ("x-overlaytrans-remaining", "287"),
            ("x-overlaytrans-total-remaining", "many"),
        ]);
        assert_eq!(quota_from_headers(&garbled).unwrap().total_remaining, None);
    }

    #[test]
    fn end_dates_must_be_rfc_3339_timestamps() {
        for valid in [
            "2026-10-31T14:23:05+08:00",
            "2026-10-31T00:00:00+08:00",
            "2026-10-31T06:23:05Z",
            "2026-10-31T14:23:05.123+08:00",
            "2026-12-31T23:59:60-05:30",
        ] {
            assert!(is_timestamp(valid), "{valid}");
        }
        for invalid in [
            "",
            "2026-10-31",
            "2026-10-31 14:23:05+08:00",
            "2026-10-31T14:23:05",
            "2026-10-31T14:23:05+0800",
            "2026-13-01T00:00:00+08:00",
            "2026-10-00T00:00:00+08:00",
            "2026-10-31T24:00:00+08:00",
            "2026-10-31T14:23:05.+08:00",
            "2026-10-31T14:23:05+08:00 <script>",
            "２０２６-10-31T14:23:05+08:00",
            "next Friday",
        ] {
            assert!(!is_timestamp(invalid), "{invalid}");
        }
        assert_eq!(checked_timestamp(Some("soon".to_string())), None);
        assert_eq!(checked_timestamp(None), None);
    }

    #[test]
    fn token_shapes_follow_the_contract() {
        assert!(is_token(TOKEN));
        assert!(!is_token("otk_short"));
        let wrong_prefix = format!("{}-{}", "sk", "test_000000000000000000000000000");
        assert!(!is_token(&wrong_prefix));
        assert!(!is_token("otk_test_0000000000000000000000000!0"));
        assert!(is_token_id("t_9b130ddfe9"));
        assert!(!is_token_id(""));
        assert!(!is_token_id("t_<script>"));
        let redeemed = RedeemedToken {
            token: TOKEN.to_string(),
            token_id: "t_1".to_string(),
            daily_limit: 300,
            total_limit: Some(1500),
            expires_at: Some("2026-10-31T14:23:05+08:00".to_string()),
            route: None,
            supports_vision: None,
        };
        let debug = format!("{redeemed:?}");
        assert!(!debug.contains(TOKEN), "{debug}");
        assert!(debug.contains("1500"), "{debug}");
    }

    #[tokio::test]
    async fn redeem_posts_the_code_and_returns_the_token() {
        // A 0.1.0 gateway: no total cap and no end date.
        let body = format!(r#"{{"token":"{TOKEN}","token_id":"t_9b130ddfe9","daily_limit":300}}"#);
        let (base, server) = serve_once(json_response("200 OK", "", &body)).await;
        let redeemed = redeem(&test_client(), &base, " OT-7KQ2-M9XD-4HPA-ZR3T ")
            .await
            .unwrap();
        let request = server.await.unwrap();
        assert!(request.starts_with("POST /v1/redeem HTTP/1.1"), "{request}");
        assert!(
            request.ends_with(r#"{"code":"OT-7KQ2-M9XD-4HPA-ZR3T"}"#),
            "{request}"
        );
        assert_eq!(redeemed.token, TOKEN);
        assert_eq!(redeemed.token_id, "t_9b130ddfe9");
        assert_eq!(redeemed.daily_limit, 300);
        assert_eq!(redeemed.total_limit, None);
        assert_eq!(redeemed.expires_at, None);
    }

    #[tokio::test]
    async fn redeem_returns_the_rules_of_the_code() {
        let body = format!(
            r#"{{"token":"{TOKEN}","token_id":"t_9b130ddfe9","daily_limit":300,"total_limit":1500,"expires_at":"2026-10-31T14:23:05+08:00"}}"#
        );
        let (base, server) = serve_once(json_response("200 OK", "", &body)).await;
        let redeemed = redeem(&test_client(), &base, "OT-7KQ2-M9XD-4HPA-ZR3T")
            .await
            .unwrap();
        server.await.unwrap();
        assert_eq!(redeemed.total_limit, Some(1500));
        assert_eq!(
            redeemed.expires_at.as_deref(),
            Some("2026-10-31T14:23:05+08:00")
        );

        // Explicit nulls mean the code has neither rule.
        let body = format!(
            r#"{{"token":"{TOKEN}","token_id":"t_9b130ddfe9","daily_limit":300,"total_limit":null,"expires_at":null}}"#
        );
        let (base, server) = serve_once(json_response("200 OK", "", &body)).await;
        let redeemed = redeem(&test_client(), &base, "OT-7KQ2-M9XD-4HPA-ZR3T")
            .await
            .unwrap();
        server.await.unwrap();
        assert_eq!(redeemed.total_limit, None);
        assert_eq!(redeemed.expires_at, None);
    }

    #[tokio::test]
    async fn redeem_reports_a_used_code() {
        let (base, server) = serve_once(json_response(
            "409 Conflict",
            "X-Request-Id: 0123456789ab\r\n",
            r#"{"error":{"message":"这个兑换码已经用过了","type":"invalid_request_error","param":null,"code":"code_already_redeemed"}}"#,
        ))
        .await;
        let error = redeem(&test_client(), &base, "OT-AAAA").await.unwrap_err();
        server.await.unwrap();
        assert_eq!(
            error.to_string(),
            "Trial error code_already_redeemed (HTTP 409, request 0123456789ab)"
        );
    }

    #[tokio::test]
    async fn redeem_reports_a_code_with_no_places_left() {
        let (base, server) = serve_once(json_response(
            "409 Conflict",
            "",
            r#"{"error":{"message":"这个邀请码的名额已经用完","type":"invalid_request_error","param":null,"code":"code_used_up"}}"#,
        ))
        .await;
        let error = redeem(&test_client(), &base, "OT-AAAA").await.unwrap_err();
        server.await.unwrap();
        assert_eq!(error.to_string(), "Trial error code_used_up (HTTP 409)");
    }

    #[tokio::test]
    async fn redeem_rejects_an_answer_without_a_valid_token() {
        let (base, server) = serve_once(json_response(
            "200 OK",
            "",
            r#"{"token":"not-a-token","token_id":"t_1","daily_limit":300}"#,
        ))
        .await;
        let error = redeem(&test_client(), &base, "OT-AAAA").await.unwrap_err();
        server.await.unwrap();
        assert_eq!(error.code, code::BAD_RESPONSE);
    }

    #[tokio::test]
    async fn usage_sends_the_token_and_reads_the_allowance() {
        // A 0.1.0 gateway: no total cap and no end date.
        let (base, server) = serve_once(json_response(
            "200 OK",
            "",
            r#"{"daily_limit":300,"used_today":13,"remaining":287,"resets_at":"2026-10-06T00:00:00+08:00"}"#,
        ))
        .await;
        let allowance = usage(&test_client(), &base, TOKEN).await.unwrap();
        let request = server.await.unwrap();
        assert!(request.starts_with("GET /v1/usage HTTP/1.1"), "{request}");
        assert!(
            request.to_ascii_lowercase().contains(&format!(
                "authorization: bearer {}",
                TOKEN.to_ascii_lowercase()
            )),
            "{request}"
        );
        assert_eq!(
            allowance,
            TrialUsage {
                daily_limit: 300,
                remaining: 287,
                total_limit: None,
                total_used: None,
                total_remaining: None,
                expires_at: None,
                route: None,
                supports_vision: None,
            }
        );
    }

    #[tokio::test]
    async fn usage_reads_the_total_and_the_end_date() {
        let (base, server) = serve_once(json_response(
            "200 OK",
            "",
            r#"{"daily_limit":300,"used_today":13,"remaining":287,"resets_at":"2026-10-06T00:00:00+08:00","total_limit":1500,"total_used":300,"total_remaining":1200,"expires_at":"2026-10-31T14:23:05+08:00"}"#,
        ))
        .await;
        let allowance = usage(&test_client(), &base, TOKEN).await.unwrap();
        server.await.unwrap();
        assert_eq!(
            allowance,
            TrialUsage {
                daily_limit: 300,
                remaining: 287,
                total_limit: Some(1500),
                total_used: Some(300),
                total_remaining: Some(1200),
                expires_at: Some("2026-10-31T14:23:05+08:00".to_string()),
                route: None,
                supports_vision: None,
            }
        );
        // The settings page gets the same names, nulls included.
        assert_eq!(
            serde_json::to_value(&allowance).unwrap(),
            serde_json::json!({
                "daily_limit": 300,
                "remaining": 287,
                "total_limit": 1500,
                "total_used": 300,
                "total_remaining": 1200,
                "expires_at": "2026-10-31T14:23:05+08:00",
            })
        );
    }

    #[tokio::test]
    async fn usage_without_a_cap_or_a_validity_period_reads_as_none() {
        let (base, server) = serve_once(json_response(
            "200 OK",
            "",
            r#"{"daily_limit":300,"used_today":0,"remaining":300,"resets_at":"2026-10-06T00:00:00+08:00","total_limit":null,"total_used":42,"total_remaining":null,"expires_at":"not a date"}"#,
        ))
        .await;
        let allowance = usage(&test_client(), &base, TOKEN).await.unwrap();
        server.await.unwrap();
        assert_eq!(allowance.total_limit, None);
        assert_eq!(allowance.total_used, Some(42));
        assert_eq!(allowance.total_remaining, None);
        assert_eq!(allowance.expires_at, None, "a malformed date is dropped");
    }

    #[tokio::test]
    async fn usage_reports_an_expired_token_without_refusing_it() {
        let (base, server) = serve_once(json_response(
            "401 Unauthorized",
            "WWW-Authenticate: Bearer\r\n",
            r#"{"error":{"message":"…","type":"authentication_error","param":null,"code":"token_expired"}}"#,
        ))
        .await;
        let error = usage(&test_client(), &base, TOKEN).await.unwrap_err();
        server.await.unwrap();
        assert_eq!(error.code, code::TOKEN_EXPIRED);
        assert_eq!(error.status, Some(401));
        assert!(!error.rejects_token());
    }

    #[tokio::test]
    async fn usage_reports_a_disabled_token() {
        let (base, server) = serve_once(json_response(
            "401 Unauthorized",
            "WWW-Authenticate: Bearer\r\n",
            r#"{"error":{"message":"这个试用令牌已停用","type":"authentication_error","param":null,"code":"token_disabled"}}"#,
        ))
        .await;
        let error = usage(&test_client(), &base, TOKEN).await.unwrap_err();
        server.await.unwrap();
        assert_eq!(error.code, code::TOKEN_DISABLED);
        assert!(error.rejects_token());
    }

    #[tokio::test]
    async fn unreachable_gateway_is_a_network_error() {
        let address = {
            let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
            listener.local_addr().unwrap()
        };
        let error = usage(&test_client(), &format!("http://{address}"), TOKEN)
            .await
            .unwrap_err();
        assert_eq!(error.to_string(), "Trial error network");
    }

    /// End-to-end check against a running gateway, through the address
    /// compiled into this build. With the gateway and its mock DeepSeek
    /// started as in the gateway README, create one code with the default
    /// limit and one with `--daily-limit 1`, then run:
    ///
    /// ```text
    /// OVERLAYTRANS_TRIAL_URL=http://127.0.0.1:8787 \
    /// OVERLAYTRANS_TRIAL_E2E_CODES=<code>,<one-a-day code> \
    ///   cargo test gateway_end_to_end -- --ignored
    /// ```
    #[tokio::test]
    #[ignore = "needs a running trial gateway and two unused redeem codes"]
    async fn gateway_end_to_end() {
        use crate::models::config::{
            ApiConfig, RemoteProviderId, SourceLang, TargetLang, TranslationMode, TrialCredential,
        };
        use crate::services::translate_online::{clear_cache, OnlineTranslator, StreamObserver};
        use std::sync::{Arc, Mutex};

        let base = base_url().expect("build with OVERLAYTRANS_TRIAL_URL set to the gateway");
        let codes = std::env::var("OVERLAYTRANS_TRIAL_E2E_CODES")
            .expect("OVERLAYTRANS_TRIAL_E2E_CODES=<code>,<one-a-day code>");
        let (code, one_a_day) = codes.split_once(',').expect("two codes");
        let client = crate::services::translate_online::http_client();

        let redeemed = redeem(client, &base, code).await.unwrap();
        assert!(redeemed.daily_limit > 1);
        let used = redeem(client, &base, code).await.unwrap_err();
        assert_eq!(used.code, "code_already_redeemed");
        let wrong = redeem(client, &base, "OT-0000-0000-0000-0000")
            .await
            .unwrap_err();
        assert_eq!(wrong.code, "invalid_code");
        let fresh = usage(client, &base, &redeemed.token).await.unwrap();
        assert_eq!(fresh.remaining, redeemed.daily_limit);
        // Both answers carry the rules of the code (none from a 0.1.0 gateway).
        assert_eq!(fresh.total_limit, redeemed.total_limit);
        assert_eq!(fresh.expires_at, redeemed.expires_at);
        assert_eq!(fresh.total_remaining, redeemed.total_limit);

        let api_for = |token: &str| ApiConfig {
            provider: RemoteProviderId::Trial,
            trial: Some(TrialCredential {
                token: token.to_string(),
                token_id: "t_e2e".to_string(),
                total_limit: None,
                expires_at: None,
                route: None,
                supports_vision: None,
            }),
            ..ApiConfig::default()
        };
        let quota_of = |allowance: &TrialUsage| TrialQuota {
            daily_limit: allowance.daily_limit,
            remaining: allowance.remaining,
            total_remaining: allowance.total_remaining,
        };
        let reported = Arc::new(Mutex::new(Vec::new()));
        let sink = reported.clone();
        let translator =
            OnlineTranslator::new().on_trial_quota(move |quota| sink.lock().unwrap().push(quota));
        let translate = |api: ApiConfig, text: String| {
            let translator = &translator;
            async move {
                let mut chunks = Vec::new();
                let outcome = translator
                    .translate_with_cache_and_glossary(
                        &text,
                        &[],
                        &api,
                        &SourceLang::En,
                        &TargetLang::Zh,
                        &TranslationMode::Speed,
                        None,
                        "",
                        StreamObserver {
                            on_chunk: |chunk: &str| chunks.push(chunk.to_string()),
                            is_current: || true,
                        },
                    )
                    .await;
                (outcome, chunks)
            }
        };
        clear_cache().await;

        let line = || "Press any key to continue".to_string();
        let (outcome, chunks) = translate(api_for(&redeemed.token), line()).await;
        let (text, _) = outcome.unwrap();
        assert!(text.contains("Press any key to continue"), "{text}");
        assert!(chunks.len() > 1, "the answer is streamed: {chunks:?}");
        assert_eq!(chunks.concat(), text);
        let after = usage(client, &base, &redeemed.token).await.unwrap();
        assert_eq!(after.remaining, redeemed.daily_limit - 1);
        assert_eq!(reported.lock().unwrap().last(), Some(&quota_of(&after)));

        // A repeated line comes from the cache and costs nothing.
        let (outcome, _) = translate(api_for(&redeemed.token), line()).await;
        assert_eq!(outcome.unwrap().0, text);
        let unchanged = usage(client, &base, &redeemed.token).await.unwrap();
        assert_eq!(unchanged, after);

        let (outcome, _) = translate(api_for(&redeemed.token), "字".repeat(1001)).await;
        let error = outcome.unwrap_err();
        assert_eq!(TrialError::find(&error).unwrap().code, "text_too_long");

        let unknown = format!("otk_{}", "A".repeat(32));
        let (outcome, _) = translate(api_for(&unknown), "Hello".to_string()).await;
        let error = outcome.unwrap_err();
        let refused = TrialError::find(&error).unwrap();
        assert_eq!(refused.code, "invalid_token");
        assert!(refused.rejects_token());

        let limited = redeem(client, &base, one_a_day).await.unwrap();
        assert_eq!(limited.daily_limit, 1);
        let (outcome, _) = translate(api_for(&limited.token), "First line".to_string()).await;
        outcome.unwrap();
        let (outcome, _) = translate(api_for(&limited.token), "Second line".to_string()).await;
        let error = outcome.unwrap_err();
        let spent = TrialError::find(&error).unwrap();
        assert_eq!(spent.code, "trial_quota_exhausted");
        assert_eq!(spent.status, Some(429));
        assert_eq!(spent.daily_limit, Some(1));
        assert!(spent.retry_after().is_some_and(|wait| wait.as_secs() > 0));
        assert!(!spent.needs_the_author());
        assert_eq!(
            reported.lock().unwrap().last().cloned().unwrap(),
            TrialQuota {
                daily_limit: 1,
                remaining: 0,
                total_remaining: None
            }
        );
    }

    #[test]
    fn extract_invite_code_parses_links_and_raw_codes() {
        assert_eq!(
            extract_invite_code("  OT-ABCD-EFGH-1234  "),
            "OT-ABCD-EFGH-1234"
        );
        assert_eq!(
            extract_invite_code("https://try.meetgloss.com/ot/#invite=OT-ABCD-EFGH-1234"),
            "OT-ABCD-EFGH-1234"
        );
        assert_eq!(
            extract_invite_code("https://try.meetgloss.com/ot/?invite=OT-9999-8888"),
            "OT-9999-8888"
        );
    }
}
