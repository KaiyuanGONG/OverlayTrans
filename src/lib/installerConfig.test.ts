import { describe, expect, it } from "vitest";
import packageJson from "../../package.json";
import config from "../../src-tauri/tauri.conf.json";

describe("NSIS installer configuration", () => {
  it("keeps the version aligned across manifests", () => {
    expect(config.version).toBe("3.1.1");
    expect(packageJson.version).toBe("3.1.1");
  });

  it("packages a versioned shortcut icon and root MIT license without duplicating finish prompts", () => {
    expect(config.bundle.resources["icons/icon.ico"]).toBe("OverlayTrans-3.1.1.ico");
    expect(config.bundle.resources["../LICENSE"]).toBe("LICENSE.txt");
  });

  it("relies on the native finish-page desktop shortcut only", () => {
    // Tauri's NSIS template already offers a "Create desktop shortcut"
    // checkbox on the finish page and removes the shortcut on uninstall.
    // A custom hook would prompt the user twice.
    expect(config.bundle.windows.nsis).not.toHaveProperty("installerHooks");
  });
});
