import "@testing-library/jest-dom/vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getLocale } from "@/i18n";
import { useLangStore } from "@/stores/langStore";
import { DEFAULT_CONFIG, type AppConfig, type PresetInfo } from "@/types/config";
import { useConfigStore } from "@/stores/configStore";
import { AboutTab, ApiTab, CaptureTab, TranslationTab, TriggerTab } from "@/windows/SettingsPanel";

type Handler = (event: { payload: unknown }) => void;

const invokeMock = vi.hoisted(() => vi.fn());
const openMock = vi.hoisted(() => vi.fn());
const handlers = vi.hoisted(() => new Map<string, Handler>());
const zh = getLocale("zh");
vi.mock("@tauri-apps/api/core", () => ({ invoke: invokeMock }));
vi.mock("@tauri-apps/plugin-shell", () => ({ open: openMock }));
vi.mock("@tauri-apps/api/event", () => ({
  emit: vi.fn().mockResolvedValue(undefined),
  listen: vi.fn(async (event: string, handler: Handler) => {
    handlers.set(event, handler);
    return () => handlers.delete(event);
  }),
}));
vi.mock("@tauri-apps/api/window", () => ({
  getCurrentWindow: () => ({ close: vi.fn(), hide: vi.fn(), show: vi.fn() }),
}));
vi.mock("@/stores/themeStore", () => ({
  useThemeStore: () => ({ initFromConfig: vi.fn(), setTheme: vi.fn() }),
}));

const presets: PresetInfo[] = [
  {
    id: "deepseek", label: "DeepSeek", base_url: "https://api.deepseek.com",
    text_models: ["deepseek-flash"], vlm_models: [],
    default_text_model: "deepseek-flash", default_vlm_model: "",
    supports_vision: false, qwen_international_base_url: null,
    mainland_reachable: true, key_url: "https://platform.deepseek.com/api_keys",
  },
  {
    id: "qwen", label: "Qwen", base_url: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    text_models: ["qwen3.6-flash"],
    vlm_models: ["qwen3.6-flash", "qwen3.6-plus", "qwen3.7-plus"],
    default_text_model: "qwen3.6-flash", default_vlm_model: "qwen3.6-flash",
    supports_vision: true,
    qwen_international_base_url: "https://dashscope-intl.aliyuncs.com/compatible-mode/v1",
    mainland_reachable: true, key_url: "https://bailian.console.aliyun.com/?apiKey=1",
  },
  {
    id: "gemini", label: "Gemini",
    base_url: "https://generativelanguage.googleapis.com/v1beta/openai/",
    text_models: ["gemini-3.1-flash-lite"],
    vlm_models: ["gemini-3.1-flash-lite", "gemini-3.5-flash"],
    default_text_model: "gemini-3.1-flash-lite",
    default_vlm_model: "gemini-3.5-flash", supports_vision: true,
    qwen_international_base_url: null,
    mainland_reachable: false, key_url: "https://aistudio.google.com/apikey",
  },
  {
    id: "groq", label: "Groq", base_url: "https://api.groq.com/openai/v1",
    text_models: ["openai/gpt-oss-20b"], vlm_models: [],
    default_text_model: "openai/gpt-oss-20b", default_vlm_model: "",
    supports_vision: false, qwen_international_base_url: null,
    mainland_reachable: false, key_url: null,
  },
];

function configWith({
  api = {},
  vision = {},
  mode = "speed",
  region = "cn",
}: {
  api?: Partial<AppConfig["api"]>;
  vision?: Partial<AppConfig["api"]["vision"]>;
  mode?: AppConfig["translation"]["mode"];
  region?: "auto" | "cn" | "intl";
} = {}): AppConfig {
  return {
    ...DEFAULT_CONFIG,
    ui: { theme: "system", region },
    translation: { ...DEFAULT_CONFIG.translation, mode },
    api: {
      ...DEFAULT_CONFIG.api,
      ...api,
      vision: { ...DEFAULT_CONFIG.api.vision, ...vision },
    },
  };
}

function renderApi(config: AppConfig, onChange = vi.fn()) {
  render(<ApiTab config={config} onChange={onChange} presets={presets} isLoading={false} />);
  return onChange;
}

function expandImageCard() {
  fireEvent.click(screen.getByRole("button", { name: "展开" }));
}

beforeEach(() => {
  invokeMock.mockReset();
  openMock.mockReset();
  handlers.clear();
  useLangStore.getState().setLang("zh");
});

describe("API tab: text translation", () => {
  it("groups providers by mainland reachability and keeps the custom option last", () => {
    renderApi(configWith({ region: "cn" }));
    const select = screen.getByLabelText("文本服务商");
    const groups = within(select).getAllByRole("group");
    expect(groups.map((group) => group.getAttribute("label"))).toEqual(["中国大陆可直连", "需要境外网络"]);
    expect(within(groups[0]).getAllByRole("option").map((o) => o.textContent)).toEqual(["DeepSeek", "Qwen"]);
    expect(within(groups[1]).getAllByRole("option").map((o) => o.textContent)).toEqual(["Gemini", "Groq"]);
    const options = within(select).getAllByRole("option");
    expect(options[options.length - 1]).toHaveTextContent("自定义…");
  });

  it("lists providers without groups outside mainland China", () => {
    renderApi(configWith({ region: "intl" }));
    const select = screen.getByLabelText("文本服务商");
    expect(within(select).queryAllByRole("group")).toHaveLength(0);
    expect(within(select).getAllByRole("option").map((o) => o.textContent)).toEqual([
      "DeepSeek", "Qwen", "Gemini", "Groq", "自定义…",
    ]);
  });

  it("explains why the test button is disabled until a key is entered", () => {
    renderApi(configWith());
    expect(screen.getByRole("button", { name: "测试文本翻译" })).toBeDisabled();
    expect(screen.getByText("先填写 API Key")).toBeInTheDocument();
  });

  it("enables the test button without a reason once a key is entered", () => {
    renderApi(configWith({ api: { api_key: "sk-1" } }));
    expect(screen.getByRole("button", { name: "测试文本翻译" })).toBeEnabled();
    expect(screen.queryByText("先填写 API Key")).toBeNull();
  });

  it("notes when the chosen provider is usually blocked in mainland China", () => {
    renderApi(configWith({ api: { provider: "gemini" }, region: "cn" }));
    expect(screen.getByText("这家服务商在中国大陆通常无法直连，建议选 DeepSeek、通义千问或智谱")).toBeInTheDocument();
  });

  it("does not show the reachability note elsewhere or for reachable providers", () => {
    renderApi(configWith({ api: { provider: "gemini" }, region: "intl" }));
    expect(screen.queryByText(/通常无法直连/)).toBeNull();
  });

  it("opens the key page of the selected provider", () => {
    renderApi(configWith({ api: { provider: "qwen", text_model: "qwen3.6-flash" } }));
    fireEvent.click(screen.getByRole("button", { name: /获取 API Key/ }));
    expect(openMock).toHaveBeenCalledWith("https://bailian.console.aliyun.com/?apiKey=1");
  });

  it("hides the key link when the provider has no key page", () => {
    renderApi(configWith({ api: { provider: "groq", text_model: "openai/gpt-oss-20b" } }));
    expect(screen.queryByRole("button", { name: /获取 API Key/ })).toBeNull();
  });

  it("stores the region preference as a UI setting", () => {
    const onChange = renderApi(configWith({ region: "auto" }));
    fireEvent.change(screen.getByLabelText("地区"), { target: { value: "intl" } });
    expect(onChange).toHaveBeenCalledWith("ui", { theme: "system", region: "intl" });
  });
});

describe("API tab: image translation card", () => {
  it("starts collapsed to one summary row without warnings or doc links", () => {
    renderApi(configWith());
    expect(screen.getByText("图像翻译")).toBeInTheDocument();
    expect(screen.getByTestId("api-vision-summary")).toHaveTextContent("质量模式使用：未配置");
    expect(screen.queryByText("当前服务商不支持图像翻译")).toBeNull();
    expect(screen.queryByRole("button", { name: zh.api_use_separate })).toBeNull();
    expect(screen.queryByRole("button", { name: zh.api_qwen_docs })).toBeNull();
    expect(screen.getAllByLabelText("API Key")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "展开" })).toHaveAttribute("aria-expanded", "false");
  });

  it("shows the unsupported-provider warning and doc links once expanded", () => {
    renderApi(configWith());
    expandImageCard();
    expect(screen.getByText("当前服务商不支持图像翻译")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: zh.api_use_separate })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "收起" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("button", { name: zh.api_qwen_docs })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: zh.api_gemini_docs })).toBeInTheDocument();
  });

  it("shows the warning while collapsed when Quality mode depends on it", () => {
    renderApi(configWith({ mode: "quality" }));
    expect(screen.getByText("当前服务商不支持图像翻译")).toBeInTheDocument();
  });

  it("summarizes a working image service", () => {
    renderApi(configWith({
      api: { api_key: "sk-1" },
      vision: { mode: "separate", provider: "qwen", model: "qwen3.6-flash", api_key: "img-1" },
    }));
    expect(screen.getByTestId("api-vision-summary")).toHaveTextContent("质量模式使用：Qwen · qwen3.6-flash");
  });

  it("separate image provider list excludes non-vision presets", () => {
    renderApi(configWith({ vision: { mode: "separate" } }));
    expandImageCard();
    const select = screen.getByLabelText("图像服务商");
    expect(within(select).queryByRole("option", { name: /DeepSeek/ })).toBeNull();
    expect(within(select).queryByRole("option", { name: /Groq/ })).toBeNull();
    expect(screen.getAllByLabelText("API Key")).toHaveLength(2);
  });

  it("tests text and image profiles through different commands and result areas", async () => {
    const config = configWith({
      api: { api_key: "text-secret" },
      vision: { mode: "separate", api_key: "vision-secret" },
    });
    invokeMock
      .mockResolvedValueOnce({ provider: "DeepSeek", model: "deepseek-flash", test_type: "text", latency_ms: 1, output: "文本成功" })
      .mockResolvedValueOnce({ provider: "Qwen", model: "qwen3.6-flash", test_type: "vlm", latency_ms: 2, output: "图像成功" });
    renderApi(config);
    expandImageCard();

    fireEvent.click(screen.getByRole("button", { name: "测试文本翻译" }));
    await waitFor(() => expect(invokeMock).toHaveBeenCalledWith("test_api_text", { api: config.api }));
    fireEvent.click(screen.getByRole("button", { name: "测试图像翻译" }));
    await waitFor(() => expect(invokeMock).toHaveBeenCalledWith("test_api_vlm", { api: config.api }));
    expect(await screen.findByText(/文本成功/)).toBeInTheDocument();
    expect(await screen.findByText(/图像成功/)).toBeInTheDocument();
  });
});

describe("Trigger tab", () => {
  it("offers three sensitivity choices and stores their thresholds", () => {
    const onChange = vi.fn();
    render(<TriggerTab config={DEFAULT_CONFIG} onChange={onChange} />);
    const group = screen.getByRole("radiogroup", { name: "画面变化灵敏度" });
    expect(within(group).getAllByRole("radio").map((r) => r.textContent)).toEqual(["灵敏", "适中", "迟钝"]);
    expect(within(group).getByRole("radio", { name: "适中" })).toHaveAttribute("aria-checked", "true");
    expect(screen.queryByRole("slider", { name: /灵敏度/ })).toBeNull();

    fireEvent.click(within(group).getByRole("radio", { name: "迟钝" }));
    expect(onChange).toHaveBeenCalledWith("trigger", { ...DEFAULT_CONFIG.trigger, change_threshold: 8 });
    fireEvent.click(within(group).getByRole("radio", { name: "灵敏" }));
    expect(onChange).toHaveBeenCalledWith("trigger", { ...DEFAULT_CONFIG.trigger, change_threshold: 2 });
  });
});

describe("Capture tab", () => {
  it("previews the capture frame's corner brackets in the chosen hue", () => {
    const config = {
      ...DEFAULT_CONFIG,
      capture_region: { ...DEFAULT_CONFIG.capture_region, border_hue: 188, border_opacity: 40 },
    };
    render(<CaptureTab config={config} onChange={vi.fn()} />);
    const swatch = screen.getByRole("img", { name: zh.capture_hue_swatch });
    const expected = document.createElement("span");
    expected.style.borderColor = "hsl(188, 90%, 55%)";
    const brackets = swatch.querySelectorAll<HTMLElement>("span[style]");
    expect(brackets).toHaveLength(4);
    for (const bracket of brackets) expect(bracket.style.borderColor).toBe(expected.style.borderColor);
  });
});

describe("Translation tab", () => {
  beforeEach(() => {
    invokeMock.mockImplementation(async (cmd: string) => (cmd === "check_ocr_language" ? true : null));
  });

  it("hides the local engine settings unless Local mode is selected", async () => {
    render(<TranslationTab config={configWith({ mode: "speed" })} onChange={vi.fn()} presets={presets} onOpenApi={vi.fn()} />);
    await waitFor(() => expect(invokeMock).toHaveBeenCalledWith("check_ocr_language", { lang: "en-US" }));
    expect(screen.queryByText("本地翻译")).toBeNull();
  });

  it("shows the local engine settings in Local mode", async () => {
    render(<TranslationTab config={configWith({ mode: "local" })} onChange={vi.fn()} presets={presets} onOpenApi={vi.fn()} />);
    expect(await screen.findByText("本地翻译")).toBeInTheDocument();
  });

  it("shows cached 4B and Start button while the saved model is still 8B, even after the 8B query resolves", async () => {
    const missingStatus = {
      runtime_packaged: true,
      model_state: "not_downloaded",
      model_bytes: 0,
      model_expected_bytes: 5_027_783_488,
      download_progress: 0,
      server_state: "stopped",
      active_model: null,
      endpoint: null,
      last_error: null,
    };
    let resolve8B!: (status: typeof missingStatus) => void;
    const pending8B = new Promise<typeof missingStatus>((resolve) => {
      resolve8B = resolve;
    });
    invokeMock.mockImplementation(async (command: string, args?: { model?: string }) => {
      if (command === "check_ocr_language") return true;
      if (command !== "get_local_status") return null;
      if (args?.model === "qwen3_8b") return pending8B;
      if (args?.model === "qwen3_4b") {
        return {
          ...missingStatus,
          model_state: "ready",
          model_bytes: 2_497_280_256,
          model_expected_bytes: 2_497_280_256,
        };
      }
      return missingStatus;
    });

    const config4B = configWith({ mode: "local" });
    const config8B: AppConfig = { ...config4B, local: { ...config4B.local, model: "qwen3_8b" } };
    const props = { onChange: vi.fn(), presets, onOpenApi: vi.fn() };
    const { rerender } = render(<TranslationTab {...props} config={config8B} />);
    rerender(<TranslationTab {...props} config={config4B} />);
    expect(await screen.findByText("已下载 (2.3 GB)")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "启动引擎" })).toBeEnabled();

    await act(async () => resolve8B(missingStatus));
    expect(screen.getByText("已下载 (2.3 GB)")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "删除模型" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "启动引擎" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "下载模型" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "启动引擎" }));
    await waitFor(() =>
      expect(invokeMock).toHaveBeenCalledWith("start_local_runtime", { model: "qwen3_4b" }),
    );
  });

  it.each([
    ["cn", "cn"],
    ["intl", "intl"],
  ] as const)("downloads the local model with the resolved region (%s)", async (region, expected) => {
    render(<TranslationTab config={configWith({ mode: "local", region })} onChange={vi.fn()} presets={presets} onOpenApi={vi.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: "下载模型" }));
    await waitFor(() =>
      expect(invokeMock).toHaveBeenCalledWith("download_local_model", { modelId: "qwen3_4b", region: expected }),
    );
  });

  it("only warns about the OCR language pack when it is missing", async () => {
    invokeMock.mockImplementation(async (cmd: string) => (cmd === "check_ocr_language" ? false : null));
    const config = configWith();
    config.translation = { ...config.translation, source_lang: "ja" };
    render(<TranslationTab config={config} onChange={vi.fn()} presets={presets} onOpenApi={vi.fn()} />);
    expect(await screen.findByText(getLocale("zh").ocr_lang_missing_hint)).toBeInTheDocument();
  });

  it("stays quiet about the OCR language pack when it is installed", async () => {
    const config = configWith();
    config.translation = { ...config.translation, source_lang: "ja" };
    render(<TranslationTab config={config} onChange={vi.fn()} presets={presets} onOpenApi={vi.fn()} />);
    await waitFor(() => expect(invokeMock).toHaveBeenCalledWith("check_ocr_language", { lang: "ja-JP" }));
    expect(screen.queryByText(getLocale("zh").ocr_lang_missing_hint)).toBeNull();
    expect(screen.queryByText(getLocale("zh").translation_winrt_lang_warn)).toBeNull();
  });
});

const trialPreset: PresetInfo = {
  id: "trial", label: "免费试用（7 天体验）", base_url: "",
  text_models: ["deepseek-flash"], vlm_models: [],
  default_text_model: "deepseek-flash", default_vlm_model: "",
  supports_vision: false, qwen_international_base_url: null,
  mainland_reachable: true, key_url: null,
};
const TOKEN = "otk_test_000000000000000000000000000";

function trialConfig(redeemed = false, rules: { total_limit?: number; expires_at?: string } = {}): AppConfig {
  return configWith({
    api: {
      provider: "trial",
      text_model: "deepseek-flash",
      trial: redeemed ? { token: TOKEN, token_id: "t_9b130ddfe9", ...rules } : null,
    },
  });
}

const END = "2026-10-31T14:23:05+08:00";

/** A usage answer of gateway 0.2.0 for a code with a total cap and an end date. */
function cappedUsage(extra: Record<string, unknown> = {}) {
  return {
    daily_limit: 300,
    remaining: 287,
    total_limit: 1500,
    total_used: 300,
    total_remaining: 1200,
    expires_at: END,
    ...extra,
  };
}

function renderTrial(config: AppConfig, onChange = vi.fn()) {
  render(<ApiTab config={config} onChange={onChange} presets={[trialPreset, ...presets]} isLoading={false} />);
  return onChange;
}

describe("API tab: free trial", () => {
  beforeEach(() => {
    useConfigStore.setState({ config: trialConfig(), isLoading: false, error: null });
  });

  it("lists the trial first among the providers reachable from mainland China", () => {
    renderTrial(configWith({ region: "cn" }));
    const groups = within(screen.getByLabelText("文本服务商")).getAllByRole("group");
    expect(within(groups[0]).getAllByRole("option").map((o) => o.textContent)).toEqual([
      "免费试用（7 天体验）", "DeepSeek", "Qwen",
    ]);
  });

  it("hides the trial application controls in a build without a gateway", () => {
    render(<ApiTab config={configWith({ region: "cn" })} onChange={vi.fn()} presets={presets} isLoading={false} />);
    expect(screen.queryByRole("button", { name: /免费申请 7 天体验/ })).toBeNull();
    expect(screen.queryByRole("button", { name: zh.api_mode_trial })).toBeNull();
    expect(screen.getByLabelText("API Key")).toBeInTheDocument();
  });

  it("names the trial in the UI language", () => {
    useLangStore.getState().setLang("en");
    render(<ApiTab config={configWith({ region: "intl" })} onChange={vi.fn()} presets={[trialPreset, ...presets]} isLoading={false} />);
    expect(within(screen.getByLabelText("Text provider")).getAllByRole("option")[0]).toHaveTextContent("Free trial (7-day)");
  });

  it("selecting the trial clears the key and fixes the model", () => {
    const onChange = renderTrial(configWith({ api: { api_key: "sk-1" } }));
    fireEvent.change(screen.getByLabelText("文本服务商"), { target: { value: "trial" } });
    expect(onChange).toHaveBeenCalledWith("api", expect.objectContaining({
      provider: "trial", api_key: "", text_model: "deepseek-flash", vlm_model: "",
    }));
  });

  it("asks for consent and a code instead of an API key, endpoint or test", () => {
    renderTrial(trialConfig());
    expect(screen.getByText(zh.trial_consent_title)).toBeInTheDocument();
    expect(screen.queryByLabelText("API Key")).toBeNull();
    expect(screen.queryByText(zh.api_base_url)).toBeNull();
    expect(screen.queryByRole("button", { name: zh.api_test_text })).toBeNull();
    expect(screen.getByText("deepseek-flash")).toBeInTheDocument();

    const redeem = screen.getByRole("button", { name: zh.trial_redeem });
    expect(redeem).toBeDisabled();
    fireEvent.change(screen.getByLabelText(zh.trial_code_label), { target: { value: "OT-7KQ2-M9XD-4HPA-ZR3T" } });
    expect(redeem).toBeDisabled();
    fireEvent.click(screen.getByLabelText(zh.trial_consent_agree));
    expect(redeem).toBeEnabled();
  });

  it("keeps the full terms in both languages without placeholder markers", () => {
    renderTrial(trialConfig());
    fireEvent.click(screen.getByText(zh.trial_consent_full));
    expect(screen.getByText("OverlayTrans 免费试用服务协议")).toBeInTheDocument();
    expect(screen.getByText("OverlayTrans 免费试用隐私说明")).toBeInTheDocument();
    expect(screen.queryByText(/草稿/)).toBeNull();
    expect(screen.queryByText(/【/)).toBeNull();
  });

  it("redeems the code and then shows the token ID and today's allowance", async () => {
    let config = trialConfig();
    invokeMock.mockImplementation(async (cmd: string, args?: { code?: string }) => {
      if (cmd === "trial_redeem") {
        expect(args).toEqual({ code: "OT-7KQ2-M9XD-4HPA-ZR3T" });
        config = trialConfig(true);
        return { token_id: "t_9b130ddfe9", daily_limit: 300, revision: 1_000_000 };
      }
      if (cmd === "get_config") return config;
      if (cmd === "trial_usage") return { daily_limit: 300, remaining: 300 };
      return null;
    });
    const { rerender } = render(
      <ApiTab config={trialConfig()} onChange={vi.fn()} presets={[trialPreset, ...presets]} isLoading={false} />,
    );
    fireEvent.change(screen.getByLabelText(zh.trial_code_label), { target: { value: " OT-7KQ2-M9XD-4HPA-ZR3T " } });
    fireEvent.click(screen.getByLabelText(zh.trial_consent_agree));
    fireEvent.click(screen.getByRole("button", { name: zh.trial_redeem }));
    await waitFor(() => expect(useConfigStore.getState().config.api.trial?.token_id).toBe("t_9b130ddfe9"));

    rerender(<ApiTab config={useConfigStore.getState().config} onChange={vi.fn()} presets={[trialPreset, ...presets]} isLoading={false} />);
    expect(await screen.findByText("今天还剩 300 / 300 条，北京时间 0 点重置")).toBeInTheDocument();
    expect(screen.getByText("t_9b130ddfe9")).toBeInTheDocument();
    expect(document.body.textContent).not.toContain(TOKEN);
  });

  it("explains a refused code in plain words", async () => {
    invokeMock.mockImplementation(async (cmd: string) => {
      if (cmd === "trial_redeem") throw "Trial error code_already_redeemed (HTTP 409, request 0123456789ab)";
      if (cmd === "get_config") return trialConfig();
      return null;
    });
    renderTrial(trialConfig());
    fireEvent.change(screen.getByLabelText(zh.trial_code_label), { target: { value: "OT-AAAA" } });
    fireEvent.click(screen.getByLabelText(zh.trial_consent_agree));
    fireEvent.click(screen.getByRole("button", { name: zh.trial_redeem }));
    expect(await screen.findByRole("alert")).toHaveTextContent(zh.error_trial_code_used);
  });

  it("updates the allowance from translation events and offers another code", async () => {
    invokeMock.mockImplementation(async (cmd: string) =>
      cmd === "trial_usage" ? { daily_limit: 300, remaining: 287 } : null,
    );
    renderTrial(trialConfig(true));
    expect(await screen.findByText("今天还剩 287 / 300 条，北京时间 0 点重置")).toBeInTheDocument();
    expect(invokeMock).toHaveBeenCalledWith("trial_usage");

    act(() => handlers.get("trial-usage")?.({ payload: { daily_limit: 300, remaining: 286 } }));
    expect(screen.getByTestId("trial-usage")).toHaveTextContent("今天还剩 286 / 300 条");

    fireEvent.click(screen.getByRole("button", { name: zh.trial_change_code }));
    expect(screen.getByLabelText(zh.trial_consent_agree)).toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: zh.trial_cancel }));
    expect(screen.getByText("t_9b130ddfe9")).toBeInTheDocument();
  });

  it("says why the form is back when the gateway refused the token", async () => {
    invokeMock.mockImplementation(async (cmd: string) => {
      if (cmd === "trial_usage") throw "Trial error token_disabled (HTTP 401)";
      return null;
    });
    const { rerender } = render(
      <ApiTab config={trialConfig(true)} onChange={vi.fn()} presets={[trialPreset, ...presets]} isLoading={false} />,
    );
    await waitFor(() => expect(invokeMock).toHaveBeenCalledWith("trial_usage"));
    // The backend drops the refused token and publishes the config.
    rerender(<ApiTab config={trialConfig()} onChange={vi.fn()} presets={[trialPreset, ...presets]} isLoading={false} />);
    expect(await screen.findByRole("alert")).toHaveTextContent(zh.error_trial_token_disabled);
    expect(screen.getByLabelText(zh.trial_code_label)).toBeInTheDocument();
  });

  it("explains a code that no more people can redeem", async () => {
    invokeMock.mockImplementation(async (cmd: string) => {
      if (cmd === "trial_redeem") throw "Trial error code_used_up (HTTP 409, request 0123456789ab)";
      if (cmd === "get_config") return trialConfig();
      return null;
    });
    renderTrial(trialConfig());
    fireEvent.change(screen.getByLabelText(zh.trial_code_label), { target: { value: "OT-AAAA" } });
    fireEvent.click(screen.getByLabelText(zh.trial_consent_agree));
    fireEvent.click(screen.getByRole("button", { name: zh.trial_redeem }));
    expect(await screen.findByRole("alert")).toHaveTextContent("这个兑换码的名额已经用完");
  });

  describe("with the rules of gateway 0.2.0", () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2026-10-05T12:00:00+08:00"));
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it("adds the total left and the end date to today's allowance", async () => {
      invokeMock.mockImplementation(async (cmd: string) => (cmd === "trial_usage" ? cappedUsage() : null));
      renderTrial(trialConfig(true, { total_limit: 1500, expires_at: END }));
      expect(
        await screen.findByText("今天还剩 287 / 300 条 · 总共还剩 1,200 条 · 有效期到 10 月 31 日"),
      ).toBeInTheDocument();

      // A translation reports the counts; the end date stays.
      act(() =>
        handlers.get("trial-usage")?.({ payload: { daily_limit: 300, remaining: 286, total_remaining: 1199 } }),
      );
      expect(screen.getByTestId("trial-usage")).toHaveTextContent(
        "今天还剩 286 / 300 条 · 总共还剩 1,199 条 · 有效期到 10 月 31 日",
      );
      expect(screen.queryByTestId("trial-ended")).toBeNull();
      expect(screen.getByRole("button", { name: zh.trial_change_code })).toBeInTheDocument();
    });

    it("words the line in English too", async () => {
      useLangStore.getState().setLang("en");
      invokeMock.mockImplementation(async (cmd: string) => (cmd === "trial_usage" ? cappedUsage() : null));
      renderTrial(trialConfig(true));
      expect(
        await screen.findByText("287 of 300 translations left today · 1,200 left in total · valid until October 31"),
      ).toBeInTheDocument();
    });

    it("keeps an expired token and says so next to the way out", async () => {
      invokeMock.mockImplementation(async (cmd: string) => {
        if (cmd === "trial_usage") throw "Trial error token_expired (HTTP 401, request 0123456789ab)";
        return null;
      });
      // The gateway no longer says when; the stored credential still knows.
      renderTrial(trialConfig(true, { expires_at: END }));
      const ended = await screen.findByTestId("trial-ended");
      expect(ended).toHaveTextContent("免费试用已经到期（10 月 31 日）。");
      expect(screen.queryByTestId("trial-usage")).toBeNull();
      expect(screen.getByText("t_9b130ddfe9")).toBeInTheDocument();
      expect(screen.queryByLabelText(zh.trial_code_label)).toBeNull();

      const change = screen.getByRole("button", { name: zh.trial_change_code });
      expect(ended.parentElement).toContainElement(change);
      fireEvent.click(change);
      expect(screen.getByLabelText(zh.trial_code_label)).toBeInTheDocument();
    });

    it("says the token expired without a date when none is known", async () => {
      invokeMock.mockImplementation(async (cmd: string) => {
        if (cmd === "trial_usage") throw "Trial error token_expired (HTTP 401)";
        return null;
      });
      renderTrial(trialConfig(true));
      expect(await screen.findByTestId("trial-ended")).toHaveTextContent("免费试用已经到期。");
    });

    it("reads an end date that has passed as expired", async () => {
      invokeMock.mockImplementation(async (cmd: string) =>
        cmd === "trial_usage" ? cappedUsage({ expires_at: "2026-10-01T09:00:00+08:00" }) : null,
      );
      renderTrial(trialConfig(true));
      expect(await screen.findByTestId("trial-ended")).toHaveTextContent("免费试用已经到期（10 月 1 日）。");
    });

    it("says when the code's total is used up", async () => {
      invokeMock.mockImplementation(async (cmd: string) =>
        cmd === "trial_usage" ? cappedUsage({ total_used: 1500, total_remaining: 0 }) : null,
      );
      renderTrial(trialConfig(true));
      const ended = await screen.findByTestId("trial-ended");
      expect(ended).toHaveTextContent("这个兑换码的 1,500 条额度已经用完。");
      expect(ended.parentElement).toContainElement(screen.getByRole("button", { name: zh.trial_change_code }));
      expect(screen.queryByTestId("trial-usage")).toBeNull();
    });

    it("notices the last translation of the total", async () => {
      invokeMock.mockImplementation(async (cmd: string) =>
        cmd === "trial_usage" ? cappedUsage({ total_remaining: 1 }) : null,
      );
      renderTrial(trialConfig(true, { total_limit: 1500 }));
      expect(await screen.findByTestId("trial-usage")).toHaveTextContent("总共还剩 1 条");
      act(() =>
        handlers.get("trial-usage")?.({ payload: { daily_limit: 300, remaining: 286, total_remaining: 0 } }),
      );
      expect(screen.getByTestId("trial-ended")).toHaveTextContent("这个兑换码的 1,500 条额度已经用完。");
    });

    it("shows a 0.1.0 gateway's answer as before", async () => {
      invokeMock.mockImplementation(async (cmd: string) =>
        cmd === "trial_usage" ? { daily_limit: 300, remaining: 287 } : null,
      );
      renderTrial(trialConfig(true));
      expect(await screen.findByTestId("trial-usage")).toHaveTextContent("今天还剩 287 / 300 条，北京时间 0 点重置");
      act(() => handlers.get("trial-usage")?.({ payload: { daily_limit: 300, remaining: 286 } }));
      expect(screen.getByTestId("trial-usage")).toHaveTextContent("今天还剩 286 / 300 条，北京时间 0 点重置");
      expect(screen.queryByTestId("trial-ended")).toBeNull();
    });
  });

  it("tells image settings that Quality mode cannot use the trial", () => {
    invokeMock.mockResolvedValue({ daily_limit: 300, remaining: 300 });
    renderTrial(trialConfig(true));
    fireEvent.click(screen.getByRole("button", { name: "展开" }));
    expect(screen.getByText(zh.api_vision_trial_unsupported)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: zh.api_use_separate })).toBeInTheDocument();
  });

  it("says so when a saved trial is not offered by this build", () => {
    invokeMock.mockResolvedValue(null);
    render(<ApiTab config={trialConfig(true)} onChange={vi.fn()} presets={presets} isLoading={false} />);
    expect(screen.getByText(zh.error_trial_unavailable)).toBeInTheDocument();
    expect(screen.queryByTestId("trial-section")).toBeNull();
  });
});

describe("About tab", () => {
  const filing = "免费试用的译文由 DeepSeek 模型（deepseek-flash）生成，备案号 Beijing-DeepseekChat-202404280016。";

  it("names the trial model and its filing number only when the trial exists", () => {
    const { rerender } = render(<AboutTab trialAvailable={false} />);
    expect(screen.queryByText(filing)).toBeNull();
    rerender(<AboutTab trialAvailable />);
    expect(screen.getByText(filing)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/官方合作|官方授权/);
  });

  it("renders latency badge on test_api_text and switches BYOK to Trial tab", async () => {
    invokeMock.mockResolvedValueOnce({ provider: "DeepSeek", model: "deepseek-flash", test_type: "text", latency_ms: 218, output: "你好" });
    const { rerender } = render(
      <ApiTab config={configWith({ api: { api_key: "sk-1" } })} onChange={vi.fn()} presets={presets} isLoading={false} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "测试文本翻译" }));
    expect(await screen.findByText(/可用 · 218 ms/)).toBeInTheDocument();

    const onChange = vi.fn();
    rerender(<ApiTab config={configWith({ region: "cn" })} onChange={onChange} presets={[trialPreset, ...presets]} isLoading={false} />);
    invokeMock.mockResolvedValueOnce({ available: true, apply_url: "https://trial.example.com/ot/#apply" });
    fireEvent.click(screen.getByRole("button", { name: /免费申请 7 天体验/ }));
    await waitFor(() => expect(openMock).toHaveBeenCalledWith("https://trial.example.com/ot/#apply"));
    fireEvent.click(screen.getByRole("button", { name: zh.api_mode_trial }));
    expect(onChange).toHaveBeenCalledWith("api", expect.objectContaining({ provider: "trial" }));
  });

  it("supports qwen3_1_7b, threads selector, and Suzerain glossary preset in TranslationTab", async () => {
    invokeMock.mockImplementation(async (cmd: string) => (cmd === "check_ocr_language" ? true : null));
    const onChange = vi.fn();
    render(
      <TranslationTab
        config={configWith({ mode: "local" })}
        onChange={onChange}
        presets={presets}
        onOpenApi={vi.fn()}
      />,
    );
    expect(await screen.findByRole("option", { name: zh.local_model_qwen3_1_7b })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(zh.local_threads_label), { target: { value: "6" } });
    expect(onChange).toHaveBeenCalledWith("local", expect.objectContaining({ threads: 6 }));

    fireEvent.click(screen.getByRole("button", { name: zh.glossary_preset_suzerain }));
    expect(onChange).toHaveBeenCalledWith(
      "translation",
      expect.objectContaining({
        glossary_enabled: true,
        glossary_entries: expect.arrayContaining([
          expect.objectContaining({ source: "Anton Rayne", target: "安东·雷恩" }),
        ]),
      }),
    );
  });
});
