export type AppStatus =
  | "idle"
  | "capturing"
  | "ocr"
  | "translating"
  | "done"
  | "error";

export interface TranslationEntry {
  id: string;
  timestamp: number;
  source_text: string;
  translated_text: string;
  ocr_engine: string;
  translation_engine: string;
  provider_label: string;
  latency_ms: number;
  /** Translated by the free trial: labeled as AI translation. */
  trial?: boolean;
  /** The trial stream stopped early; the text is the part that arrived. */
  incomplete?: boolean;
}

export interface TranslationResult {
  source: string;
  target: string;
  ocr_engine: string;
  translation_engine: string;
  provider_label: string;
  latency_ms: number;
  generation: number;
  /** Sent (true) only for free-trial translations. */
  trial?: boolean;
  /** Sent (true) only when a trial stream stopped early. */
  incomplete?: boolean;
}
