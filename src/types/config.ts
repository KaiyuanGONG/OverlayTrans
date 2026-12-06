export type TriggerMode = "manual" | "auto";
export type SourceLang = "auto" | "en" | "ja" | "zh";
export type TargetLang = "zh" | "en" | "ja";
export type TranslationMode = "speed" | "quality" | "local";

// V3 canonical remote provider IDs — must match Rust serde names.
// "trial" is offered only by builds with a free-trial gateway (trial_info).
export type RemoteProviderId =
  | "deepseek"
  | "qwen"
  | "zhipu"
  | "gemini"
  | "groq"
  | "openai"
  | "custom"
  | "trial";

// Keep ProviderId as alias for backward compat
export type ProviderId = RemoteProviderId;

export type QwenRegion = "domestic" | "international";
export type VisionProfileMode = "follow_text" | "separate";
export type ApiKeyScope = "text" | "vision";

export type LocalBackend = "bundled_llama_cpp" | "custom_loopback";
export type LocalModel = "qwen3_1_7b" | "qwen3_4b" | "qwen3_8b" | "custom";

export interface VisionApiConfig {
  mode: VisionProfileMode;
  provider: RemoteProviderId;
  qwen_region?: QwenRegion | null;
  base_url: string;
  api_key: string;
  model: string;
  custom_supports_vision: boolean;
}

/** What redeeming a free-trial code gives (Rust: TrialCredential). */
export interface TrialCredential {
  /** Secret like an API key: never shown. */
  token: string;
  /** Public ID, shown in settings and quoted when contacting the author. */
  token_id: string;
  /** Lifetime cap on the token's translations, if its code has one. */
  total_limit?: number | null;
  /** When the token stops working (RFC 3339), if its code has a validity period. */
  expires_at?: string | null;
  /** Gateway routing track (`"direct"` or `"mainland"`). */
  route?: string | null;
  /** Whether this token supports Quality (VLM) translation on the gateway. */
  supports_vision?: boolean | null;
}

export interface ApiConfig {
  provider: RemoteProviderId;
  qwen_region?: QwenRegion | null;
  base_url: string;
  api_key: string;
  text_model: string;
  vlm_model: string;
  custom_supports_vision: boolean;
  vision: VisionApiConfig;
  /** Optional custom gateway base URL overriding the built-in default. */
  trial_url?: string | null;
  /** Written only by the trial commands; absent until a code is redeemed. */
  trial?: TrialCredential | null;
}

export interface TriggerConfig {
  mode: TriggerMode;
  hotkey: string;
  auto_interval_ms: number;
  change_threshold: number;
}

export interface GlossaryEntry {
  source: string;
  target: string;
  note?: string | null;
}

export interface TranslationConfig {
  mode: TranslationMode;
  source_lang: SourceLang;
  target_lang: TargetLang;
  context_size: number;
  glossary_enabled?: boolean;
  glossary_entries?: GlossaryEntry[];
}

export interface CaptureRegion {
  x: number;
  y: number;
  width: number;
  height: number;
  border_hue: number;
  border_opacity: number;
  show_border: boolean;
  /** Measured physical-pixel insets [left, top, right, bottom] for OCR cropping. */
  measured_insets?: [number, number, number, number] | null;
}

export interface DisplayConfig {
  x: number;
  y: number;
  width: number;
  height: number;
  bg_hue: number;
  bg_opacity: number;
  font_family: string;
  font_size: number;
  font_color: string;
  lock_passthrough?: boolean;
}

export interface LocalConfig {
  backend: LocalBackend;
  model: LocalModel;
  custom_base_url?: string | null;
  custom_model?: string | null;
  threads?: number | null;
}

export type ThemeMode = "system" | "light" | "dark";

/** Where the user runs the app. "auto" is resolved on the frontend from the time zone. */
export type UiRegion = "auto" | "cn" | "intl";

export interface UiConfig {
  theme: ThemeMode;
  /** UI-only preference: groups providers by reachability. Never advances the generation. */
  region?: UiRegion;
  /** Persisted UI language synced to tray menu on startup/change. */
  language?: "zh" | "en" | null;
}

export interface AppConfig {
  version: number;
  api: ApiConfig;
  trigger: TriggerConfig;
  translation: TranslationConfig;
  capture_region: CaptureRegion;
  display: DisplayConfig;
  local: LocalConfig;
  ui: UiConfig;
  onboarding_completed: boolean;
  onboarding_revision: number;
}

export interface PresetInfo {
  id: RemoteProviderId;
  label: string;
  base_url: string;
  text_models: string[];
  vlm_models: string[];
  default_text_model: string;
  default_vlm_model: string;
  supports_vision: boolean;
  qwen_international_base_url?: string | null;
  /** Whether the endpoint is normally reachable from mainland China without a proxy. */
  mainland_reachable?: boolean;
  /** Page where users create an API key for this provider. */
  key_url?: string | null;
}

export const DEFAULT_CONFIG: AppConfig = {
  version: 4,
  api: {
    provider: "deepseek",
    qwen_region: null,
    base_url: "",
    api_key: "",
    text_model: "deepseek-flash",
    vlm_model: "",
    custom_supports_vision: false,
    vision: {
      mode: "follow_text",
      provider: "qwen",
      qwen_region: "domestic",
      base_url: "",
      api_key: "",
      model: "qwen3.6-flash",
      custom_supports_vision: false,
    },
  },
  trigger: {
    mode: "manual",
    hotkey: "F8",
    auto_interval_ms: 500,
    change_threshold: 4,
  },
  translation: {
    mode: "speed",
    source_lang: "en",
    target_lang: "zh",
    context_size: 5,
    glossary_enabled: false,
    glossary_entries: [],
  },
  capture_region: {
    x: 200,
    y: 200,
    width: 640,
    height: 160,
    border_hue: 188,
    border_opacity: 100,
    show_border: true,
  },
  display: {
    x: 180,
    y: 380,
    width: 720,
    height: 220,
    bg_hue: 205,
    bg_opacity: 72,
    font_family: "Microsoft YaHei UI",
    font_size: 18,
    font_color: "#ffffff",
    lock_passthrough: false,
  },
  local: {
    backend: "bundled_llama_cpp",
    model: "qwen3_4b",
    custom_base_url: null,
    custom_model: null,
    threads: null,
  },
  ui: {
    theme: "system",
    region: "auto",
  },
  onboarding_completed: false,
  onboarding_revision: 0,
};
