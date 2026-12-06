import { describe, expect, it } from "vitest";
import { MAX_GLOSSARY_ENTRIES, parseGlossaryText, PRESET_GLOSSARIES } from "@/lib/glossary";

describe("glossary parser and presets", () => {
  it("parses preset CSV files with comment headers and quotes", () => {
    const csv = [
      "# 待校对",
      "source,target,type,note,source_url",
      'Anton Rayne,安东·雷恩,character,"第 4 任总统, 改革派",https://example.com',
      "USP,统一党,faction,政党缩写,https://example.com",
      "USP,重复词条,faction,should dedup,https://example.com",
    ].join("\n");

    expect(parseGlossaryText(csv)).toEqual([
      { source: "Anton Rayne", target: "安东·雷恩", note: "第 4 任总统, 改革派" },
      { source: "USP", target: "统一党", note: "政党缩写" },
    ]);
  });

  it("parses JSON array and { entries } objects", () => {
    const json = JSON.stringify({
      entries: [
        { source: "Mt. Holly", target: "冬青山", note: "庄园名" },
        { source: "Room 46", target: "46 号房间" },
      ],
    });
    expect(parseGlossaryText(json)).toEqual([
      { source: "Mt. Holly", target: "冬青山", note: "庄园名" },
      { source: "Room 46", target: "46 号房间" },
    ]);
  });

  it("includes curated Suzerain and Blue Prince starter glossaries", () => {
    expect(PRESET_GLOSSARIES.suzerain.length).toBeGreaterThanOrEqual(30);
    expect(PRESET_GLOSSARIES.blue_prince.length).toBeGreaterThanOrEqual(30);
    expect(PRESET_GLOSSARIES.suzerain.some((e) => e.source === "Anton Rayne" && e.target === "安东·雷恩")).toBe(true);
    expect(PRESET_GLOSSARIES.blue_prince.some((e) => e.source === "Mt. Holly" && e.target === "冬青山")).toBe(true);
  });

  it("caps normalized entries and truncates oversized fields by code points", () => {
    const longSource = "A".repeat(150);
    const longTarget = "译".repeat(150);
    const longNote = "N".repeat(250);
    const rows = [
      { source: longSource, target: longTarget, note: longNote },
      ...Array.from({ length: MAX_GLOSSARY_ENTRIES + 50 }, (_, idx) => ({
        source: `term-${idx}`,
        target: `词-${idx}`,
      })),
    ];
    const parsed = parseGlossaryText(JSON.stringify(rows));
    expect(parsed).toHaveLength(MAX_GLOSSARY_ENTRIES);
    expect([...parsed[0].source]).toHaveLength(120);
    expect([...parsed[0].target]).toHaveLength(120);
    expect([...(parsed[0].note ?? "")]).toHaveLength(200);
  });
});
