import "@testing-library/jest-dom/vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_CONFIG, type AppConfig } from "@/types/config";

type Handler = (event: { payload: unknown }) => void;

const invokeMock = vi.hoisted(() => vi.fn());
const handlers = vi.hoisted(() => new Map<string, Handler>());
const windowMock = vi.hoisted(() => ({
  onCloseRequested: vi.fn(),
  onMoved: vi.fn(),
  onResized: vi.fn(),
  startDragging: vi.fn(),
  startResizeDragging: vi.fn(),
  outerPosition: vi.fn(),
  innerPosition: vi.fn(),
  outerSize: vi.fn(),
}));

vi.mock("@tauri-apps/api/core", () => ({ invoke: invokeMock }));
vi.mock("@tauri-apps/api/event", () => ({
  emit: vi.fn(async () => {}),
  listen: vi.fn(async (event: string, handler: Handler) => {
    handlers.set(event, handler);
    return () => handlers.delete(event);
  }),
}));
vi.mock("@tauri-apps/api/window", () => ({ getCurrentWindow: () => windowMock }));

import CaptureOverlay from "@/windows/CaptureOverlay";
import { useConfigStore } from "@/stores/configStore";
import { useLangStore } from "@/stores/langStore";
import { useTranslationStore } from "@/stores/translationStore";

const METRICS = { border_px: 6, title_h: 24, handle_px: 16, edge_px: 8 };

let savedConfig: AppConfig = DEFAULT_CONFIG;
let hoverReading: () => Promise<boolean | null> = async () => null;

function fire(event: string, payload: unknown) {
  act(() => {
    handlers.get(event)?.({ payload });
  });
}

async function renderOverlay(config: AppConfig = DEFAULT_CONFIG) {
  savedConfig = config;
  render(<CaptureOverlay />);
  // Metrics, config and the hover listener all arrive asynchronously.
  const titleBand = (await screen.findByTestId("capture-toolbar")).parentElement!;
  await waitFor(() => expect(titleBand).toHaveStyle({ height: "24px" }));
  await waitFor(() => expect(useConfigStore.getState().isLoading).toBe(false));
  await waitFor(() => expect(invokeMock).toHaveBeenCalledWith("get_capture_hover"));
}

const pills = () => [screen.getByTestId("capture-status-pill"), screen.getByTestId("capture-toolbar")];

beforeEach(() => {
  handlers.clear();
  hoverReading = async () => null;
  invokeMock.mockReset().mockImplementation(async (cmd: string) => {
    switch (cmd) {
      case "get_overlay_metrics":
        return METRICS;
      case "get_config":
        return savedConfig;
      case "get_capture_hover":
        return hoverReading();
      default:
        return null;
    }
  });
  for (const fn of [windowMock.onCloseRequested, windowMock.onMoved, windowMock.onResized]) {
    fn.mockReset().mockResolvedValue(() => {});
  }
  windowMock.startDragging.mockReset().mockResolvedValue(undefined);
  windowMock.startResizeDragging.mockReset().mockResolvedValue(undefined);
  windowMock.outerPosition.mockReset().mockResolvedValue({ x: 0, y: 0 });
  windowMock.innerPosition.mockReset().mockResolvedValue({ x: 0, y: 0 });
  windowMock.outerSize.mockReset().mockResolvedValue({ width: 640, height: 160 });
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
  );
  localStorage.clear();
  useLangStore.getState().setLang("zh");
  useConfigStore.setState({ config: DEFAULT_CONFIG, isLoading: true, error: null });
  useTranslationStore.setState({
    history: [],
    currentStatus: "idle",
    lastError: null,
    isAutoMode: false,
    streamingText: "",
    isStreaming: false,
    currentGeneration: 0,
    warning: null,
  });
});

describe("CaptureOverlay status pill", () => {
  it.each([
    ["idle", "就绪", "rgb(148, 163, 184)", false],
    ["capturing", "截图中", "rgb(251, 191, 36)", true],
    ["ocr", "识别中", "rgb(251, 191, 36)", true],
    ["translating", "翻译中", "rgb(251, 191, 36)", true],
    ["done", "完成", "rgb(52, 211, 153)", false],
    ["error", "错误", "rgb(251, 113, 133)", false],
  ])("shows %s with its label and dot color", async (status, label, color, pulses) => {
    await renderOverlay();
    fire("translation-status", { status, generation: 1 });

    const pill = screen.getByTestId("capture-status-pill");
    expect(pill).toHaveTextContent(`OverlayTrans${label}`);
    const dot = screen.getByTestId("capture-status-dot");
    expect(dot).toHaveStyle({ backgroundColor: color });
    expect(dot.classList.contains("status-pulsing")).toBe(pulses);
  });

  it("gives the done dot a soft glow", async () => {
    await renderOverlay();
    fire("translation-status", { status: "done", generation: 1 });
    expect(screen.getByTestId("capture-status-dot").style.boxShadow).toContain("6px");
  });
});

describe("CaptureOverlay hover dimming", () => {
  it("stays fully visible until the cursor poller reports", async () => {
    await renderOverlay();
    for (const pill of pills()) expect(pill).toHaveStyle({ opacity: "1" });
  });

  it("fades both pills while the cursor is away and restores them on return", async () => {
    await renderOverlay();
    fire("capture-hover", false);
    for (const pill of pills()) expect(pill).toHaveStyle({ opacity: "0.45" });
    fire("capture-hover", true);
    for (const pill of pills()) expect(pill).toHaveStyle({ opacity: "1" });
  });

  it("keeps the pills fully visible during an error", async () => {
    await renderOverlay();
    fire("capture-hover", false);
    fire("translation-status", { status: "error", generation: 1 });
    for (const pill of pills()) expect(pill).toHaveStyle({ opacity: "1" });
    fire("translation-status", { status: "done", generation: 2 });
    for (const pill of pills()) expect(pill).toHaveStyle({ opacity: "0.45" });
  });

  it("asks for the current state once, for reports sent before the page listened", async () => {
    hoverReading = async () => false;
    await renderOverlay();
    await waitFor(() => {
      for (const pill of pills()) expect(pill).toHaveStyle({ opacity: "0.45" });
    });
    expect(invokeMock.mock.calls.filter(([cmd]) => cmd === "get_capture_hover")).toHaveLength(1);
  });

  it("lets a live report win over a slower initial reading", async () => {
    let resolveReading: (value: boolean) => void = () => {};
    hoverReading = () => new Promise((resolve) => (resolveReading = resolve));
    await renderOverlay();
    fire("capture-hover", true);
    await act(async () => resolveReading(false));
    for (const pill of pills()) expect(pill).toHaveStyle({ opacity: "1" });
  });
});

describe("CaptureOverlay frame", () => {
  it("draws the hairline and four corner brackets in the accent color", async () => {
    await renderOverlay({
      ...DEFAULT_CONFIG,
      capture_region: { ...DEFAULT_CONFIG.capture_region, border_hue: 188, border_opacity: 80 },
    });
    const frame = await screen.findByTestId("capture-frame");
    expect(frame.style.boxShadow).toContain("inset");
    expect(frame.style.top).toBe("24px");
    const brackets = screen.getAllByTestId("capture-frame-bracket");
    expect(brackets).toHaveLength(4);
    const accent = document.createElement("span");
    accent.style.color = "hsla(188, 90%, 55%, 0.8)";
    for (const bracket of brackets) {
      expect(bracket.style.borderColor).toBe(accent.style.color);
      expect(bracket.style.width).toBe("18px");
    }
  });

  it("keeps the OCR area inside the 6px band while the frame shows", async () => {
    await renderOverlay();
    const shell = screen.getByTestId("capture-ocr-area").parentElement!;
    expect(shell.style.padding).toBe("0px 6px 6px");
    expect(shell.style.border).toBe("");
  });

  it("hides the hairline and brackets without the border but keeps the pills", async () => {
    await renderOverlay({
      ...DEFAULT_CONFIG,
      capture_region: { ...DEFAULT_CONFIG.capture_region, show_border: false },
    });
    expect(screen.queryByTestId("capture-frame")).toBeNull();
    expect(screen.queryAllByTestId("capture-frame-bracket")).toHaveLength(0);
    expect(screen.getByTestId("capture-status-pill")).toBeInTheDocument();
    expect(screen.getByTestId("capture-toolbar")).toBeInTheDocument();
    // As before, the OCR area then reaches the window edges below the title band.
    expect(screen.getByTestId("capture-ocr-area").parentElement!.style.padding).toBe("0px");
  });
});

describe("CaptureOverlay controls", () => {
  it("moves the window from the pills but not from their buttons", async () => {
    await renderOverlay();
    fireEvent.mouseDown(screen.getByTestId("capture-status-pill"));
    fireEvent.mouseDown(screen.getByTestId("capture-toolbar"));
    expect(windowMock.startDragging).toHaveBeenCalledTimes(2);

    for (const button of screen.getAllByRole("button")) fireEvent.mouseDown(button);
    expect(windowMock.startDragging).toHaveBeenCalledTimes(2);
  });

  it("keeps the toolbar actions", async () => {
    await renderOverlay();
    fireEvent.click(screen.getByTitle("手动翻译（F8）"));
    fireEvent.click(screen.getByTitle("切换自动模式"));
    fireEvent.click(screen.getByTitle("设置"));
    fireEvent.click(screen.getByTitle("隐藏窗口"));
    await waitFor(() => {
      expect(invokeMock).toHaveBeenCalledWith("trigger_translation_manual");
      expect(invokeMock).toHaveBeenCalledWith("set_trigger_mode", { mode: "auto" });
      expect(invokeMock).toHaveBeenCalledWith("show_settings_window");
      expect(invokeMock).toHaveBeenCalledWith("hide_main_windows");
    });
  });

  it("highlights the mode toggle while Auto is on", async () => {
    await renderOverlay({ ...DEFAULT_CONFIG, trigger: { ...DEFAULT_CONFIG.trigger, mode: "auto" } });
    const toggle = screen.getByTitle("切换自动模式");
    await waitFor(() => expect(toggle).toHaveTextContent("自动"));
    expect(toggle.className).toContain("bg-indigo-500/85");
    fire("auto-mode-changed", false);
    expect(toggle).toHaveTextContent("手动");
    expect(toggle.className).not.toContain("bg-indigo-500");
  });

  it("toggles Speed and Quality mode from the capture toolbar", async () => {
    await renderOverlay();
    const modeBtn = screen.getByTestId("capture-mode-toggle");
    expect(modeBtn).toHaveTextContent("Speed");
    fireEvent.click(modeBtn);
    await waitFor(() =>
      expect(invokeMock).toHaveBeenCalledWith("set_translation_mode", { mode: "quality" }),
    );
  });

  it("displays Local mode explicitly and opens translation settings instead of switching online", async () => {
    await renderOverlay({ ...DEFAULT_CONFIG, translation: { ...DEFAULT_CONFIG.translation, mode: "local" } });
    const modeBtn = screen.getByTestId("capture-mode-toggle");
    expect(modeBtn).toHaveTextContent("本地");
    fireEvent.click(modeBtn);
    await waitFor(() => expect(invokeMock).toHaveBeenCalledWith("show_settings_window"));
    expect(invokeMock).not.toHaveBeenCalledWith("set_translation_mode", expect.anything());
    expect(invokeMock).not.toHaveBeenCalledWith("set_config", expect.anything());
  });
});
