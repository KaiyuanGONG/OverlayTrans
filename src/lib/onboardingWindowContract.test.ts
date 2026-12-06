import { describe, expect, it } from "vitest";
import onboardingSource from "../windows/Onboarding.tsx?raw";
import backendSource from "../../src-tauri/src/lib.rs?raw";
import tauriConfig from "../../src-tauri/tauri.conf.json";

describe("onboarding replay window lifecycle", () => {
  it("hides the reusable onboarding window instead of destroying it", () => {
    expect(onboardingSource).toContain("getCurrentWindow().hide()");
    expect(onboardingSource).not.toContain("getCurrentWindow().close()");
  });

  it("can recreate a missing window and resets an existing replay", () => {
    expect(backendSource).toContain("fn ensure_onboarding_window");
    expect(backendSource).toContain("onboarding-replay-requested");
  });

  it("keeps the 680x480 window the guide is laid out for, wherever it is created", () => {
    // Every onboarding step is designed to fit this logical size without scrolling.
    const configured = tauriConfig.app.windows.find((window) => window.label === "onboarding");
    expect(configured).toMatchObject({ width: 680, height: 480, resizable: false });
    const recreate = backendSource.match(/fn ensure_onboarding_window[\s\S]*?\.build\(\)/)?.[0] ?? "";
    expect(recreate).toContain(".inner_size(680.0, 480.0)");
  });
});
