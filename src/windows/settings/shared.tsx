import { useLangStore } from "@/stores/langStore";
import type { AppConfig } from "@/types/config";
import { useEffect, useState, type ReactNode } from "react";

export type ChangeHandler = <K extends keyof AppConfig>(
  key: K,
  value: AppConfig[K],
) => Promise<void>;

export function SectionTitle({ children }: { children: ReactNode }) {
  return <h2 className="text-base font-semibold mb-4">{children}</h2>;
}

export function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between py-2.5 border-b border-slate-200 dark:border-slate-700/50">
      <span className="text-slate-600 dark:text-slate-300 text-sm">{label}</span>
      <div className="flex items-center gap-2">{children}</div>
    </div>
  );
}

/** A small square showing the color a hue slider currently produces. */
export function ColorSwatch({ color, label }: { color: string; label: string }) {
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className="inline-block h-5 w-5 shrink-0 rounded border border-slate-300 dark:border-slate-600"
      style={{ backgroundColor: color }}
    />
  );
}

/** Corner bracket placement for the capture frame preview. */
const FRAME_SWATCH_BRACKETS = [
  "-left-px -top-px border-l-2 border-t-2 rounded-tl-[4px]",
  "-right-px -top-px border-r-2 border-t-2 rounded-tr-[4px]",
  "-left-px -bottom-px border-l-2 border-b-2 rounded-bl-[4px]",
  "-right-px -bottom-px border-r-2 border-b-2 rounded-br-[4px]",
];

/** A miniature of the capture box frame (hairline and corner brackets) in the chosen hue. */
export function CaptureFrameSwatch({ color, label }: { color: string; label: string }) {
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className="relative inline-block h-5 w-7 shrink-0 rounded border border-slate-300 bg-slate-700 dark:border-slate-600 dark:bg-slate-800"
    >
      <span className="absolute inset-[2px] rounded-[4px] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.3)]">
        {FRAME_SWATCH_BRACKETS.map((position) => (
          <span
            key={position}
            className={`absolute h-1.5 w-1.5 ${position}`}
            style={{ borderColor: color }}
          />
        ))}
      </span>
    </span>
  );
}

function formatHotkey(e: KeyboardEvent): string {
  if (["Control", "Alt", "Shift", "Meta"].includes(e.key)) return "";
  const parts: string[] = [];
  if (e.ctrlKey) parts.push("Ctrl");
  if (e.altKey) parts.push("Alt");
  if (e.shiftKey) parts.push("Shift");
  if (e.metaKey) parts.push("Super");
  let key = e.code;
  if (key.startsWith("Key")) key = key.slice(3);
  else if (key.startsWith("Digit")) key = key.slice(5);
  else if (key.startsWith("Numpad")) key = `Numpad${key.slice(6)}`;
  parts.push(key);
  return parts.join("+");
}

export function HotkeyCapture({
  value,
  onChange,
}: {
  value: string;
  onChange: (key: string) => void;
}) {
  const { t } = useLangStore();
  const [recording, setRecording] = useState(false);

  useEffect(() => {
    if (!recording) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const key = formatHotkey(e);
      if (key) {
        onChange(key);
        setRecording(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown, { capture: true });
    return () => window.removeEventListener("keydown", handleKeyDown, { capture: true });
  }, [recording, onChange]);

  return (
    <button
      className={`text-sm rounded px-3 py-1 w-32 text-center transition-colors ${
        recording
          ? "bg-brand-indigo text-white ring-2 ring-indigo-400"
          : "bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600"
      }`}
      onClick={() => setRecording(true)}
      onBlur={() => setRecording(false)}
    >
      {recording ? t("trigger_hotkey_recording") : value || t("trigger_hotkey_click")}
    </button>
  );
}
