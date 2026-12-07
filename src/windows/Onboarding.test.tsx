import "@testing-library/jest-dom/vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_CONFIG, type AppConfig, type PresetInfo } from "@/types/config";

const invokeMock = vi.hoisted(() => vi.fn());
const openMock = vi.hoisted(() => vi.fn());
const hideMock = vi.hoisted(() => vi.fn());
const windowListeners = vi.hoisted(() => ({ close: null as null | ((event: { preventDefault: () => void }) => void) }));

vi.mock("@tauri-apps/api/core", () => ({ invoke: invokeMock }));
vi.mock("@tauri-apps/plugin-shell", () => ({ open: openMock }));
vi.mock("@tauri-apps/api/event", () => ({
  emit: vi.fn().mockResolvedValue(undefined),
  listen: vi.fn().mockResolvedValue(() => {}),
}));
vi.mock("@tauri-apps/api/window", () => ({
  getCurrentWindow: () => ({
    hide: hideMock,
    onCloseRequested: async (handler: (event: { preventDefault: () => void }) => void) => {
      windowListeners.close = handler;
      return () => {};
    },
  }),
}));
vi.mock("@/stores/themeStore", () => ({
  useThemeStore: () => ({ initFromConfig: vi.fn(), setTheme: vi.fn() }),
}));

import Onboarding from "@/windows/Onboarding";
import { useConfigStore } from "@/stores/configStore";
import { useLangStore } from "@/stores/langStore";

function preset(
  id: PresetInfo["id"],
  label: string,
  model: string,
  mainland_reachable: boolean,
): PresetInfo {
  return {
    id,
    label,
    base_url: `https://${id}.example/v1`,
    text_models: [model],
    vlm_models: [],
    default_text_model: model,
    default_vlm_model: "",
    supports_vision: false,
    mainland_reachable,
    key_url: `https://${id}.example/keys`,
  };
}

const presets = [
  preset("deepseek", "DeepSeek", "deepseek-flash", true),
  preset("zhipu", "智谱 GLM（有免费模型）", "glm-4-flash", true),
  preset("gemini", "Gemini (Google)", "gemini-3.1-flash-lite", false),
];

let savedConfig: AppConfig;

function backend(overrides: Record<string, (args?: Record<string, unknown>) => unknown> = {}) {
  invokeMock.mockImplementation(async (cmd: string, args?: Record<string, unknown>) => {
    if (overrides[cmd]) return overrides[cmd](args);
    switch (cmd) {
      case "get_config":
        return savedConfig;
      case "get_presets":
        return presets;
      case "set_config":
        return 2;
      case "test_api_text":
        return { provider: "zhipu", model: "glm-4-flash", test_type: "text", latency_ms: 321, output: "你好" };
      case "get_local_status":
        return { model_state: "not_downloaded" };
      default:
        return null;
    }
  });
}

function configWith(patch: Partial<AppConfig> & { apiKey?: string } = {}): AppConfig {
  const { apiKey, ...rest } = patch;
  return {
    ...DEFAULT_CONFIG,
    ui: { theme: "light", region: "cn" },
    ...rest,
    api: { ...DEFAULT_CONFIG.api, ...rest.api, api_key: apiKey ?? rest.api?.api_key ?? "" },
  };
}

function savedWith(cmd: string) {
  const call = invokeMock.mock.calls.find(([name]) => name === cmd);
  return call?.[1] as Record<string, unknown> | undefined;
}

async function renderGuide() {
  render(<Onboarding />);
  await screen.findByText("欢迎使用 OverlayTrans");
  await waitFor(() => expect(invokeMock).toHaveBeenCalledWith("get_presets"));
  await waitFor(() => expect(useConfigStore.getState().isLoading).toBe(false));
}

async function goToSetup() {
  fireEvent.click(screen.getByRole("button", { name: "下一步" }));
  await screen.findByText("选择翻译方式");
  await screen.findByRole("option", { name: "DeepSeek" });
}

beforeEach(() => {
  invokeMock.mockReset();
  openMock.mockReset();
  hideMock.mockReset().mockResolvedValue(undefined);
  windowListeners.close = null;
  savedConfig = configWith();
  backend();
  useConfigStore.setState({ config: DEFAULT_CONFIG, isLoading: true, error: null });
  useLangStore.getState().setLang("zh");
});

describe("Onboarding setup step", () => {
  it("groups providers by reachability and warns about an overseas pick in mainland China", async () => {
    await renderGuide();
    await goToSetup();

    const select = screen.getByLabelText("服务商");
    const groups = within(select).getAllByRole("group");
    expect(groups.map((group) => group.getAttribute("label"))).toEqual(["中国大陆可直连", "需要境外网络"]);
    expect(within(groups[1]).getByRole("option", { name: "Gemini (Google)" })).toBeInTheDocument();
    expect(screen.getByText("使用 deepseek-flash 模型，之后可以在设置里换。")).toBeInTheDocument();
    expect(screen.queryByText(/通常无法直连/)).toBeNull();

    fireEvent.change(select, { target: { value: "gemini" } });
    expect(screen.getByText("这家服务商在中国大陆通常无法直连，建议选 DeepSeek、通义千问或智谱")).toBeInTheDocument();
    expect(screen.getByText("使用 gemini-3.1-flash-lite 模型，之后可以在设置里换。")).toBeInTheDocument();
  });

  it("opens the provider's key page", async () => {
    await renderGuide();
    await goToSetup();
    fireEvent.change(screen.getByLabelText("服务商"), { target: { value: "zhipu" } });
    fireEvent.click(screen.getByRole("button", { name: /获取 API Key/ }));
    expect(openMock).toHaveBeenCalledWith("https://zhipu.example/keys");
  });

  it("isolates typed API keys per provider so switching clears and never tests another provider's key", async () => {
    await renderGuide();
    await goToSetup();

    const providerSelect = screen.getByLabelText("服务商");
    const keyInput = screen.getByLabelText("API Key");
    const testButton = screen.getByRole("button", { name: "测试连接" });

    fireEvent.change(keyInput, { target: { value: "ds-secret-a" } });
    expect(keyInput).toHaveValue("ds-secret-a");
    expect(testButton).toBeEnabled();

    fireEvent.change(providerSelect, { target: { value: "zhipu" } });
    expect(keyInput).toHaveValue("");
    expect(testButton).toBeDisabled();

    fireEvent.change(providerSelect, { target: { value: "deepseek" } });
    expect(keyInput).toHaveValue("ds-secret-a");
    expect(testButton).toBeEnabled();
  });

  it("tests the profile it would save and reports success", async () => {
    await renderGuide();
    await goToSetup();

    const testButton = screen.getByRole("button", { name: "测试连接" });
    expect(testButton).toBeDisabled();
    expect(screen.getByText("先填写 API Key")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("服务商"), { target: { value: "zhipu" } });
    fireEvent.change(screen.getByLabelText("API Key"), { target: { value: "  zp-key  " } });
    fireEvent.click(screen.getByRole("button", { name: "测试连接" }));

    await waitFor(() =>
      expect(invokeMock).toHaveBeenCalledWith("test_api_text", {
        api: expect.objectContaining({ provider: "zhipu", api_key: "zp-key", text_model: "glm-4-flash" }),
      }),
    );
    expect(await screen.findByText("连接成功，用时 321 ms")).toBeInTheDocument();
    expect(screen.getByText(/可用 · 321 ms/)).toBeInTheDocument();
  });

  it("shows the mapped error when the key test fails", async () => {
    backend({
      test_api_text: () => {
        throw "request timed out after 30s";
      },
    });
    await renderGuide();
    await goToSetup();
    fireEvent.change(screen.getByLabelText("API Key"), { target: { value: "sk" } });
    fireEvent.click(screen.getByRole("button", { name: "测试连接" }));
    expect(await screen.findByText("请求超时，请重试")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "下一步" }));
    fireEvent.click(screen.getByRole("button", { name: "下一步" }));
    expect(
      await screen.findByText("连接测试没通过：请求超时，请重试。可以回到第 2 步检查 API Key。"),
    ).toBeInTheDocument();
  });

  it("offers to keep the saved setup only when there is one", async () => {
    await renderGuide();
    await goToSetup();
    expect(screen.queryByRole("radio", { name: /保持现有设置/ })).toBeNull();
    expect(screen.getByRole("radio", { name: /我有 API Key/ })).toHaveAttribute("aria-checked", "true");
  });

  it("preselects the saved setup when the guide is replayed", async () => {
    savedConfig = configWith({ apiKey: "sk-saved", onboarding_completed: true });
    await renderGuide();
    fireEvent.click(screen.getByRole("button", { name: "下一步" }));
    expect(await screen.findByRole("radio", { name: /保持现有设置/ })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByText("继续使用：DeepSeek · deepseek-flash")).toBeInTheDocument();
  });
});

describe("Onboarding completion", () => {
  async function walkToDone() {
    fireEvent.click(screen.getByRole("button", { name: "下一步" }));
    fireEvent.click(screen.getByRole("button", { name: "下一步" }));
    await screen.findByText("设置完成");
  }

  it("saves the chosen provider and key when finished", async () => {
    await renderGuide();
    await goToSetup();
    fireEvent.change(screen.getByLabelText("服务商"), { target: { value: "zhipu" } });
    fireEvent.change(screen.getByLabelText("API Key"), { target: { value: "zp-key" } });
    await walkToDone();
    expect(screen.getByText("翻译服务：智谱 GLM（有免费模型） · glm-4-flash")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "开始使用" }));
    await waitFor(() => expect(hideMock).toHaveBeenCalled());
    const saved = savedWith("set_config")?.config as AppConfig;
    expect(saved.api).toMatchObject({ provider: "zhipu", api_key: "zp-key", text_model: "glm-4-flash" });
    expect(saved.translation.mode).toBe("speed");
    expect(invokeMock).toHaveBeenCalledWith("set_onboarding_completed", { completed: true });
    expect(invokeMock).toHaveBeenCalledWith("show_main_windows");
  });

  it("reminds the user when no key was entered", async () => {
    await renderGuide();
    await goToSetup();
    await walkToDone();
    expect(screen.getByText("还没填 API Key。翻译前请到 设置 → API 设置 里填写。")).toBeInTheDocument();
  });

  it("switches to Local mode and points to the model download", async () => {
    await renderGuide();
    await goToSetup();
    fireEvent.click(screen.getByRole("radio", { name: /纯本地模式/ }));
    await walkToDone();
    expect(await screen.findByText("本地模式要先下载模型：设置 → 翻译引擎 → 下载模型。")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "开始使用" }));
    await waitFor(() => expect(hideMock).toHaveBeenCalled());
    expect((savedWith("set_config")?.config as AppConfig).translation.mode).toBe("local");
  });

  it("stores the region picked on the welcome step", async () => {
    await renderGuide();
    expect(screen.getByRole("radio", { name: "中国大陆" })).toHaveAttribute("aria-checked", "true");
    fireEvent.click(screen.getByRole("radio", { name: "其他地区" }));
    fireEvent.click(screen.getByRole("button", { name: "跳过引导" }));
    await waitFor(() => expect(hideMock).toHaveBeenCalled());
    expect((savedWith("set_config")?.config as AppConfig).ui.region).toBe("intl");
  });
});

describe("Skipping the guide", () => {
  it("changes nothing when nothing was entered", async () => {
    await renderGuide();
    fireEvent.click(screen.getByRole("button", { name: "跳过引导" }));
    await waitFor(() => expect(hideMock).toHaveBeenCalled());
    expect(savedWith("set_config")).toBeUndefined();
    expect(invokeMock).toHaveBeenCalledWith("set_onboarding_completed", { completed: true });
  });

  it("keeps a key the user already typed", async () => {
    await renderGuide();
    await goToSetup();
    fireEvent.change(screen.getByLabelText("服务商"), { target: { value: "zhipu" } });
    fireEvent.change(screen.getByLabelText("API Key"), { target: { value: "typed-key" } });
    fireEvent.click(screen.getByRole("button", { name: "跳过引导" }));

    await waitFor(() => expect(hideMock).toHaveBeenCalled());
    const saved = savedWith("set_config")?.config as AppConfig;
    expect(saved.api).toMatchObject({ provider: "zhipu", api_key: "typed-key" });
    expect(saved.translation).toEqual(savedConfig.translation);
  });

  it("never moves a saved key to another provider", async () => {
    // The saved provider is not offered by this backend, so its key must stay put.
    savedConfig = configWith({ api: { ...DEFAULT_CONFIG.api, provider: "qwen" }, apiKey: "sk-qwen" });
    await renderGuide();
    fireEvent.click(screen.getByRole("button", { name: "下一步" }));
    fireEvent.click(await screen.findByRole("radio", { name: /我有 API Key/ }));
    expect(await screen.findByLabelText("API Key")).toHaveValue("");

    fireEvent.click(screen.getByRole("button", { name: "跳过引导" }));
    await waitFor(() => expect(hideMock).toHaveBeenCalled());
    expect(savedWith("set_config")).toBeUndefined();
  });

  it("treats closing the window as skipping", async () => {
    await renderGuide();
    await goToSetup();
    fireEvent.change(screen.getByLabelText("API Key"), { target: { value: "typed-key" } });
    const preventDefault = vi.fn();
    await act(async () => {
      windowListeners.close?.({ preventDefault });
    });

    await waitFor(() => expect(hideMock).toHaveBeenCalled());
    expect(preventDefault).toHaveBeenCalled();
    expect((savedWith("set_config")?.config as AppConfig).api.api_key).toBe("typed-key");
  });

  it("stays open and says so when saving fails", async () => {
    backend({
      set_onboarding_completed: () => {
        throw new Error("disk full");
      },
    });
    await renderGuide();
    fireEvent.click(screen.getByRole("button", { name: "跳过引导" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("保存失败，请再试一次");
    expect(hideMock).not.toHaveBeenCalled();
  });
});

describe("Onboarding free trial", () => {
  const trialPreset: PresetInfo = {
    id: "trial",
    label: "免费试用（7 天体验）",
    base_url: "",
    text_models: ["deepseek-flash"],
    vlm_models: [],
    default_text_model: "deepseek-flash",
    default_vlm_model: "",
    supports_vision: false,
    mainland_reachable: true,
    key_url: null,
  };

  beforeEach(() => {
    backend({ get_presets: () => [trialPreset, ...presets] });
  });

  async function walkToDone() {
    fireEvent.click(screen.getByRole("button", { name: "下一步" }));
    fireEvent.click(screen.getByRole("button", { name: "下一步" }));
    await screen.findByText("设置完成");
  }

  it("offers the trial as its own choice and keeps it out of the key form", async () => {
    await renderGuide();
    await goToSetup();
    expect(screen.getByRole("radio", { name: /免费试用/ })).toHaveAttribute("aria-checked", "false");
    expect(screen.getByRole("radio", { name: /我有 API Key/ })).toHaveAttribute("aria-checked", "true");
    expect(within(screen.getByLabelText("服务商")).queryByRole("option", { name: /免费试用/ })).toBeNull();
  });

  it("saves the trial as the text provider and points to the redeem in Settings", async () => {
    await renderGuide();
    await goToSetup();
    fireEvent.click(screen.getByRole("radio", { name: /免费试用/ }));
    expect(screen.getByText(/到 设置 → API 设置 输入兑换码/)).toBeInTheDocument();
    expect(screen.queryByLabelText("API Key")).toBeNull();

    await walkToDone();
    expect(screen.getByText("还没输入兑换码。翻译前请到 设置 → API 设置 里兑换免费试用。")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "开始使用" }));
    await waitFor(() => expect(hideMock).toHaveBeenCalled());
    const saved = savedWith("set_config")?.config as AppConfig;
    expect(saved.api).toMatchObject({ provider: "trial", api_key: "", text_model: "deepseek-flash", vlm_model: "" });
    expect(saved.translation.mode).toBe("speed");
  });

  it("keeps a redeemed trial when the guide is replayed", async () => {
    savedConfig = configWith({
      onboarding_completed: true,
      api: {
        ...DEFAULT_CONFIG.api,
        provider: "trial",
        text_model: "deepseek-flash",
        trial: { token: "otk_test_000000000000000000000000000", token_id: "t_9b130ddfe9" },
      },
    });
    await renderGuide();
    fireEvent.click(screen.getByRole("button", { name: "下一步" }));
    expect(await screen.findByRole("radio", { name: /保持现有设置/ })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByText("继续使用：免费试用（7 天体验） · deepseek-flash")).toBeInTheDocument();
    // Four choices share one row, so the step still fits the window.
    const choices = screen.getByRole("radiogroup", { name: "选择翻译方式" });
    expect(within(choices).getAllByRole("radio")).toHaveLength(4);
    expect(choices).toHaveClass("grid-cols-4");
  });

  it("offers no trial when the build has none", async () => {
    backend();
    await renderGuide();
    await goToSetup();
    expect(screen.queryByRole("radio", { name: /免费试用/ })).toBeNull();
  });

  it("shows trial application CTA on the BYOK step and redeems pasted #invite= links inline", async () => {
    let redeemedCfg = savedConfig;
    backend({
      get_presets: () => [trialPreset, ...presets],
      trial_info: () => ({ available: true, apply_url: "https://trial.example.com/ot/#apply" }),
      trial_redeem: (args?: { code?: string }) => {
        expect(args).toEqual({ code: "OT-INVITE-9999" });
        redeemedCfg = {
          ...savedConfig,
          api: {
            ...savedConfig.api,
            provider: "trial",
            trial: { token: "otk_x", token_id: "t_inline1", route: "mainland", supports_vision: true },
          },
        };
        return { token_id: "t_inline1", daily_limit: 300, route: "mainland", supports_vision: true, revision: 500 };
      },
      get_config: () => redeemedCfg,
    });
    await renderGuide();
    await goToSetup();

    fireEvent.click(screen.getByRole("button", { name: /免费申请 7 天体验/ }));
    await waitFor(() => expect(openMock).toHaveBeenCalledWith("https://trial.example.com/ot/#apply"));

    fireEvent.click(screen.getByRole("button", { name: /粘贴邀请链接或兑换码/ }));
    fireEvent.change(screen.getByLabelText("兑换码"), {
      target: { value: "https://trial.example.com/ot/#invite=OT-INVITE-9999" },
    });
    fireEvent.click(screen.getByLabelText(/我已阅读并同意/));
    fireEvent.click(screen.getByRole("button", { name: "兑换" }));
    expect(await screen.findByText("t_inline1")).toBeInTheDocument();
  });
});
