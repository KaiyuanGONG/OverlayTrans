import { describe, expect, it } from "vitest";
import { fill, getLocale } from "@/i18n";

describe("concise UI copy contract", () => {
  it("keeps Chinese and English key sets identical", () => {
    expect(Object.keys(getLocale("en")).sort()).toEqual(
      Object.keys(getLocale("zh")).sort(),
    );
  });

  it("pins the approved high-visibility wording", () => {
    const zh = getLocale("zh");
    const en = getLocale("en");
    expect(zh.reset_defaults).toBe("重置设置");
    expect(zh.trigger_threshold).toBe("画面变化灵敏度");
    expect(zh.ocr_winrt).toBe("Windows 系统 OCR");
    expect(zh.mode_quality).toBe("质量模式");
    expect(zh.capture_status_ocr).toBe("识别中");
    expect(zh.capture_auto_label).toBe("自动");
    expect(zh.capture_no_preview).toBe("暂无预览，请先翻译一次");
    expect(zh.ob_start).toBe("开始使用");
    expect(en.reset_defaults).toBe("Reset settings");
    expect(en.mode_quality).toBe("Quality mode");
  });

  it("pins the plain-language copy from the UI review", () => {
    const zh = getLocale("zh");
    expect(zh.about_description).toBe("游戏与视频屏幕翻译");
    expect(zh.about_for).toBe("给视觉小说、游戏和外语视频做实时翻译。");
    expect(zh.ob_welcome_f1).toBe("记得前几句：人名、称呼前后一致");
    expect(zh.ob_welcome_f2).toBe("译文浮在游戏上，鼠标照常点游戏");
    expect(zh.ob_welcome_f4).toBe("用 Windows 自带的文字识别（日文要先装系统语言包）");
    expect(zh.api_text_usage).toBe("速度模式使用；图像翻译失败时也用它");
    expect(zh.api_base_url).toBe("接口地址");
    expect(zh.local_backend).toBe("本地翻译引擎");
    expect(zh.local_backend_custom).toBe("我自己的本地服务（如 Ollama）");
    expect(zh.local_section_hint).toBe("在你的电脑上翻译，文字不会发到网上。");
    expect(zh.local_model_qwen3_4b).toBe("标准模型（Qwen3 4B，下载 2.5 GB）");
    expect(zh.local_model_qwen3_8b).toBe("高质量模型（Qwen3 8B，下载 5.0 GB）");
    expect(zh.ob_usage_warn).toBe("游戏要设成“无边框窗口”或“窗口化”，独占全屏会挡住译文。");
    expect(zh.save_indicator).toBe("已自动保存");
  });

  it("avoids marketing phrasing and dash punchlines in Chinese copy", () => {
    const joined = Object.values(getLocale("zh")).join("\n");
    expect(joined).not.toMatch(/——|沉浸式|真正的|无缝|一站式|而生|不是[^\n]*而是/);
  });

  it("puts a space between Chinese and Latin letters or digits", () => {
    for (const [key, text] of Object.entries(getLocale("zh"))) {
      expect(text, key).not.toMatch(/[\u4e00-\u9fff][A-Za-z0-9{]|[A-Za-z0-9}][\u4e00-\u9fff]/);
    }
  });

  it("uses a typographic ellipsis and removes internal jargon", () => {
    for (const lang of ["zh", "en"] as const) {
      const joined = Object.values(getLocale(lang)).join("\n");
      expect(joined).not.toContain("...");
      expect(joined).not.toMatch(/\(VLM\)|（VLM|\(HSL|\(pHash|OCR识别|\bAUTO\b/);
    }
  });

  it("keeps the onboarding next label free of a duplicate arrow", () => {
    expect(getLocale("zh").ob_next).toBe("下一步");
    expect(getLocale("en").ob_next).toBe("Next");
  });
});

describe("placeholders", () => {
  it("uses the same {placeholders} in both languages", () => {
    const zh = getLocale("zh");
    const en = getLocale("en");
    const names = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    for (const key of Object.keys(zh) as (keyof typeof zh)[]) {
      expect(names(en[key]), key).toEqual(names(zh[key]));
    }
  });

  it("fills known placeholders and leaves unknown ones visible", () => {
    expect(fill("按 {hotkey} 翻译", { hotkey: "F8" })).toBe("按 F8 翻译");
    expect(fill("用时 {ms} ms", { ms: 612 })).toBe("用时 612 ms");
    expect(fill("{missing}", {})).toBe("{missing}");
  });
});
