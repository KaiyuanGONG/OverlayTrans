import "@testing-library/jest-dom/vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_CONFIG } from "@/types/config";

type Handler = (event: { payload: unknown }) => void;

const invokeMock = vi.hoisted(() => vi.fn());
const emitMock = vi.hoisted(() => vi.fn());
const openMock = vi.hoisted(() => vi.fn());
const handlers = vi.hoisted(() => new Map<string, Handler>());

vi.mock("@tauri-apps/api/core", () => ({ invoke: invokeMock }));
vi.mock("@tauri-apps/plugin-shell", () => ({ open: openMock }));
vi.mock("@tauri-apps/api/event", () => ({
  emit: emitMock,
  listen: vi.fn(async (event: string, handler: Handler) => {
    handlers.set(event, handler);
    return () => handlers.delete(event);
  }),
}));
vi.mock("@tauri-apps/api/window", () => ({
  getCurrentWindow: () => ({
    onCloseRequested: vi.fn().mockResolvedValue(() => {}),
    onMoved: vi.fn().mockResolvedValue(() => {}),
    onResized: vi.fn().mockResolvedValue(() => {}),
    startDragging: vi.fn(),
  }),
}));

import TranslationPanel from "@/windows/TranslationPanel";
import { getLocale } from "@/i18n";
import { userFacingErrorKey } from "@/lib/userFacingError";
import { useLangStore } from "@/stores/langStore";
import { useTranslationStore } from "@/stores/translationStore";

function fire(event: string, payload: unknown) {
  act(() => {
    handlers.get(event)?.({ payload });
  });
}

function result(generation: number, target: string) {
  return {
    source: "source line",
    target,
    ocr_engine: "winrt-en-US",
    translation_engine: "speed",
    provider_label: "DeepSeek",
    latency_ms: 846,
    generation,
  };
}

async function renderPanel() {
  render(<TranslationPanel />);
  await waitFor(() => expect(handlers.has("translation-error")).toBe(true));
}

beforeEach(() => {
  handlers.clear();
  invokeMock.mockReset().mockImplementation(async (cmd: string) => (cmd === "get_config" ? DEFAULT_CONFIG : null));
  emitMock.mockReset().mockResolvedValue(undefined);
  openMock.mockReset().mockResolvedValue(undefined);
  localStorage.clear();
  useLangStore.getState().setLang("zh");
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

describe("TranslationPanel errors", () => {
  const backendError = "API Key 未配置";
  const expected = getLocale("zh")[userFacingErrorKey(backendError, "translation")];

  it("shows the mapped error in the panel body with a way to open settings", async () => {
    invokeMock.mockImplementation(async (cmd: string) => {
      if (cmd === "trial_info") {
        return { available: true, apply_url: "https://trial.example.com/ot/#apply" };
      }
      return cmd === "get_config" ? DEFAULT_CONFIG : null;
    });
    await renderPanel();
    fire("translation-status", { status: "error", generation: 1 });
    fire("translation-error", { error: backendError, generation: 1 });

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(expected);
    expect(alert).not.toHaveTextContent(backendError);

    fireEvent.click(screen.getByRole("button", { name: "去填 API Key" }));
    await waitFor(() => expect(invokeMock).toHaveBeenCalledWith("show_settings_window"));
    // The API key error is fixed on the API tab, so the settings window is asked to open it.
    expect(emitMock).toHaveBeenCalledWith("overlaytrans-settings-tab", "api");

    fireEvent.click(await screen.findByRole("button", { name: "免费申请 7 天体验" }));
    await waitFor(() => expect(openMock).toHaveBeenCalledWith("https://trial.example.com/ot/#apply"));
  });

  it("keeps the API key action without a trial when the build has no gateway", async () => {
    await renderPanel();
    fire("translation-status", { status: "error", generation: 1 });
    fire("translation-error", { error: backendError, generation: 1 });

    expect(await screen.findByRole("button", { name: "去填 API Key" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "免费申请 7 天体验" })).toBeNull();
  });

  it("brings the last translation back when the error is dismissed", async () => {
    await renderPanel();
    fire("translation-result", result(1, "第一句译文"));
    fire("translation-status", { status: "done", generation: 1 });
    fire("translation-status", { status: "error", generation: 2 });
    fire("translation-error", { error: backendError, generation: 2 });

    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.queryByText("第一句译文")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "关闭提示" }));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText("第一句译文")).toBeInTheDocument();
  });

  it("lets a retry stream over the error and clears it once the retry succeeds", async () => {
    await renderPanel();
    fire("translation-status", { status: "error", generation: 1 });
    fire("translation-error", { error: backendError, generation: 1 });
    expect(await screen.findByRole("alert")).toBeInTheDocument();

    fire("translation-status", { status: "translating", generation: 2 });
    fire("translation-chunk", { text: "重试中的", generation: 2 });
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText("重试中的")).toBeInTheDocument();

    fire("translation-result", result(2, "重试成功"));
    fire("translation-status", { status: "done", generation: 2 });
    expect(screen.getByText("重试成功")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("ignores an error from an older generation", async () => {
    await renderPanel();
    fire("translation-status", { status: "translating", generation: 3 });
    fire("translation-error", { error: backendError, generation: 2 });
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("TranslationPanel footer", () => {
  it("keeps the engine details out of sight until the panel is hovered", async () => {
    await renderPanel();
    fire("translation-result", result(1, "译文"));
    fire("translation-status", { status: "done", generation: 1 });
    const info = await screen.findByTestId("panel-tech-info");
    expect(info).toHaveTextContent("WinRT · DeepSeek · 846ms");
    expect(info).toHaveClass("opacity-0", "group-hover:opacity-100");
  });

  it("uses the configured hotkey in the idle hint", async () => {
    invokeMock.mockImplementation(async (cmd: string) =>
      cmd === "get_config" ? { ...DEFAULT_CONFIG, trigger: { ...DEFAULT_CONFIG.trigger, hotkey: "Ctrl+Q" } } : null,
    );
    await renderPanel();
    expect(await screen.findByText(/按 Ctrl\+Q 翻译/)).toBeInTheDocument();
  });
});

describe("TranslationPanel free trial", () => {
  const zh = getLocale("zh");
  const zhipuPreset = {
    id: "zhipu", label: "智谱 GLM（有免费模型）", base_url: "https://open.bigmodel.cn/api/paas/v4",
    text_models: ["glm-4-flash-250414", "glm-4.7-flash"], vlm_models: ["glm-4.6v-flash"],
    default_text_model: "glm-4-flash-250414", default_vlm_model: "glm-4.6v-flash",
    supports_vision: true, qwen_international_base_url: null, mainland_reachable: true,
    key_url: "https://bigmodel.cn/usercenter/proj-mgmt/apikeys",
  };
  const trialConfig = {
    ...DEFAULT_CONFIG,
    api: {
      ...DEFAULT_CONFIG.api,
      provider: "trial" as const,
      text_model: "deepseek-flash",
      trial: { token: "otk_test_000000000000000000000000000", token_id: "t_9b130ddfe9" },
    },
  };
  const quotaError =
    "Translation failed: Trial error trial_quota_exhausted (HTTP 429, limit 300, retry after 3600 s, request 0123456789ab)";

  function trialResult(generation: number, target: string, extra: Record<string, unknown> = {}) {
    return { ...result(generation, target), provider_label: "免费试用（7 天体验）", trial: true, ...extra };
  }

  it("labels trial translations as AI translation and nothing else", async () => {
    await renderPanel();
    fire("translation-result", result(1, "自己的 Key 译文"));
    expect(screen.queryByText(zh.panel_ai_label)).toBeNull();

    fire("translation-result", trialResult(2, "试用译文"));
    expect(screen.getByText("试用译文")).toBeInTheDocument();
    expect(screen.getByText(zh.panel_ai_label)).toBeInTheDocument();
    expect(screen.queryByText(zh.panel_incomplete)).toBeNull();
  });

  it("labels a streaming trial translation before it completes", async () => {
    invokeMock.mockImplementation(async (cmd: string) => (cmd === "get_config" ? trialConfig : null));
    await renderPanel();
    await waitFor(() => expect(invokeMock).toHaveBeenCalledWith("get_config"));
    await act(async () => {});
    fire("translation-status", { status: "translating", generation: 1 });
    fire("translation-chunk", { text: "按任意", generation: 1 });
    expect(screen.getByText(zh.panel_ai_label)).toBeInTheDocument();
  });

  it("keeps the part of a trial translation that arrived, marked incomplete", async () => {
    await renderPanel();
    fire("translation-result", trialResult(1, "按任意键", { incomplete: true }));
    expect(screen.getByText("按任意键")).toBeInTheDocument();
    expect(screen.getByText(zh.panel_ai_label)).toBeInTheDocument();
    expect(screen.getByText(zh.panel_incomplete)).toBeInTheDocument();
  });

  it("says the trial is used up and offers the user's own key or Zhipu GLM", async () => {
    await renderPanel();
    fire("translation-status", { status: "error", generation: 1 });
    fire("translation-error", { error: quotaError, generation: 1 });

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("今天的 300 条免费试用已经用完，北京时间 0 点后恢复。");
    expect(alert).not.toHaveTextContent("服务暂不可用");
    expect(alert).toHaveTextContent("请求编号：0123456789ab");
    expect(screen.queryByRole("button", { name: zh.panel_open_settings })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "使用自己的 API Key" }));
    await waitFor(() => expect(invokeMock).toHaveBeenCalledWith("show_settings_window"));
    expect(emitMock).toHaveBeenCalledWith("overlaytrans-settings-tab", "api");
  });

  it("uses the budget wording when the whole trial is used up for today", async () => {
    await renderPanel();
    fire("translation-status", { status: "error", generation: 1 });
    fire("translation-error", {
      error: "Translation failed: Trial error trial_budget_exhausted (HTTP 503, retry after 3600 s)",
      generation: 1,
    });
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("今天的免费试用总额度已经用完，北京时间 0 点后恢复。");
    expect(screen.getByRole("button", { name: "改用智谱 GLM 免费模型" })).toBeInTheDocument();
  });

  it("switches text translation to Zhipu GLM's free model and opens the API settings", async () => {
    invokeMock.mockImplementation(async (cmd: string) => {
      if (cmd === "get_config") return trialConfig;
      if (cmd === "get_presets") return [zhipuPreset];
      if (cmd === "set_config") return 1_000_000;
      return null;
    });
    await renderPanel();
    await waitFor(() => expect(invokeMock).toHaveBeenCalledWith("get_config"));
    fire("translation-status", { status: "error", generation: 1 });
    fire("translation-error", { error: quotaError, generation: 1 });

    fireEvent.click(await screen.findByRole("button", { name: "改用智谱 GLM 免费模型" }));
    await waitFor(() => expect(invokeMock).toHaveBeenCalledWith("show_settings_window"));
    const saved = invokeMock.mock.calls.find(([cmd]) => cmd === "set_config")?.[1] as {
      config: typeof trialConfig;
    };
    expect(saved.config.api).toMatchObject({
      provider: "zhipu",
      text_model: "glm-4-flash-250414",
      api_key: "",
      base_url: "",
    });
    expect(emitMock).toHaveBeenCalledWith("overlaytrans-settings-tab", "api");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  describe("when the code runs out for good or the trial is paused", () => {
    const usedUpButtons = () => {
      expect(screen.getByRole("button", { name: "使用自己的 API Key" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "改用智谱 GLM 免费模型" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: zh.panel_open_settings })).toBeNull();
    };

    async function failWith(error: string, rules: { total_limit?: number; expires_at?: string } = {}) {
      const config = { ...trialConfig, api: { ...trialConfig.api, trial: { ...trialConfig.api.trial, ...rules } } };
      invokeMock.mockImplementation(async (cmd: string) => (cmd === "get_config" ? config : null));
      await renderPanel();
      await waitFor(() => expect(invokeMock).toHaveBeenCalledWith("get_config"));
      await act(async () => {});
      fire("translation-status", { status: "error", generation: 1 });
      fire("translation-error", { error, generation: 1 });
      return screen.findByRole("alert");
    }

    beforeEach(() => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2026-10-05T12:00:00+08:00"));
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it("names the code's total when it is used up", async () => {
      const alert = await failWith(
        "Translation failed: Trial error trial_total_exhausted (HTTP 429, limit 300, request 0123456789ab)",
        { total_limit: 1500 },
      );
      expect(alert).toHaveTextContent("这个兑换码的 1,500 条额度已经用完。");
      expect(alert).toHaveTextContent("请求编号：0123456789ab");
      expect(alert).not.toHaveTextContent("今天");
      usedUpButtons();
    });

    it("says the code's total is used up without a number when it is unknown", async () => {
      const alert = await failWith("Translation failed: Trial error trial_total_exhausted (HTTP 429)");
      expect(alert).toHaveTextContent("这个兑换码的额度已经用完。");
      usedUpButtons();
    });

    it("names the day the trial expired", async () => {
      const alert = await failWith("Translation failed: Trial error token_expired (HTTP 401)", {
        expires_at: "2026-10-31T14:23:05+08:00",
      });
      expect(alert).toHaveTextContent("免费试用已经到期（10 月 31 日）。");
      expect(alert).not.toHaveTextContent(zh.error_trial_token_invalid);
      usedUpButtons();
    });

    it("says the trial expired without a date when none is known", async () => {
      const alert = await failWith("Trial error token_expired (HTTP 401)");
      expect(alert).toHaveTextContent("免费试用已经到期。");
      usedUpButtons();
    });

    it("says the author paused the trial", async () => {
      const alert = await failWith("Translation failed: Trial error trial_paused (HTTP 503, retry after 3600 s)");
      expect(alert).toHaveTextContent("免费试用暂时停了，请留意作者的通知。");
      expect(alert).not.toHaveTextContent(zh.error_service_unavailable);
      usedUpButtons();
    });

    it("words them in English too", async () => {
      useLangStore.getState().setLang("en");
      const alert = await failWith("Trial error trial_total_exhausted (HTTP 429)", { total_limit: 1500 });
      expect(alert).toHaveTextContent("All 1,500 translations of this redeem code are used up.");
      expect(screen.getByRole("button", { name: "Use my own API key" })).toBeInTheDocument();
    });
  });

  it("sends a refused trial token to the API settings", async () => {
    await renderPanel();
    fire("translation-status", { status: "error", generation: 1 });
    fire("translation-error", { error: "Trial error invalid_token (HTTP 401)", generation: 1 });
    expect(await screen.findByRole("alert")).toHaveTextContent(zh.error_trial_token_invalid);
    fireEvent.click(screen.getByRole("button", { name: zh.panel_open_settings }));
    await waitFor(() => expect(emitMock).toHaveBeenCalledWith("overlaytrans-settings-tab", "api"));
  });
});

describe("TranslationPanel overlay controls", () => {
  it("toggles Speed/Quality mode, lock click-through, and copies current translation", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    invokeMock.mockImplementation(async (cmd: string) => {
      if (cmd === "get_config") return DEFAULT_CONFIG;
      if (cmd === "set_translation_mode" || cmd === "set_lock_passthrough") return 2;
      return null;
    });
    await renderPanel();
    await waitFor(() => expect(invokeMock).toHaveBeenCalledWith("get_config"));
    await act(async () => {});

    fire("translation-result", result(1, "译文可复制"));
    fireEvent.click(screen.getByRole("button", { name: "复制译文" }));
    expect(writeText).toHaveBeenCalledWith("译文可复制");

    fireEvent.click(screen.getByTestId("panel-mode-toggle"));
    await waitFor(() =>
      expect(invokeMock).toHaveBeenCalledWith("set_translation_mode", { mode: "quality" }),
    );

    fireEvent.click(screen.getByTestId("panel-lock-toggle"));
    await waitFor(() =>
      expect(invokeMock).toHaveBeenCalledWith("set_lock_passthrough", { locked: true }),
    );
  });

  it("displays Local mode explicitly and opens translation settings instead of switching to Quality", async () => {
    const localConfig = {
      ...DEFAULT_CONFIG,
      translation: { ...DEFAULT_CONFIG.translation, mode: "local" as const },
    };
    invokeMock.mockImplementation(async (cmd: string) => {
      if (cmd === "get_config") return localConfig;
      return null;
    });
    await renderPanel();
    await waitFor(() => expect(invokeMock).toHaveBeenCalledWith("get_config"));
    await act(async () => {});

    const modeButton = screen.getByTestId("panel-mode-toggle");
    expect(modeButton).toHaveTextContent(getLocale("zh").panel_mode_local);

    fireEvent.click(modeButton);
    await waitFor(() => expect(invokeMock).toHaveBeenCalledWith("show_settings_window"));
    expect(emitMock).toHaveBeenCalledWith("overlaytrans-settings-tab", "translation");
    expect(invokeMock).not.toHaveBeenCalledWith("set_translation_mode", expect.anything());
    expect(invokeMock).not.toHaveBeenCalledWith("set_config", expect.anything());
  });
});
