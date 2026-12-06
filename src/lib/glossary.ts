import type { GlossaryEntry } from "@/types/config";

export type GlossaryPresetId = "suzerain" | "blue_prince";

const SUZERAIN_ENTRIES: GlossaryEntry[] = [
  { source: "Anton Rayne", target: "安东·雷恩", note: "主角，索德兰第 4 任总统" },
  { source: "Tarquin Soll", target: "塔尔昆·索尔", note: "前总统，制定 1929 年宪法" },
  { source: "Ewald Alphonso", target: "埃瓦尔德·阿方索", note: "前总统，USP 改革派" },
  { source: "Lileas Graf", target: "莉莉亚斯·格拉夫", note: "内政部长" },
  { source: "Gus Manger", target: "古斯·曼格", note: "农业与农村发展部长" },
  { source: "Symon Holl", target: "西蒙·霍尔", note: "经济部长" },
  { source: "Minister Wisci", target: "维斯奇部长", note: "外交部长" },
  { source: "Artor S. Wisci", target: "阿托尔·S·维斯奇", note: "共和运动领袖" },
  { source: "Katarina Horten", target: "卡塔琳娜·霍滕" },
  { source: "Bernard Circas", target: "伯纳德·西尔卡斯", note: "独立派议员、诗人" },
  { source: "Romus Toras", target: "罗穆斯·托拉斯", note: "里齐亚国王" },
  { source: "Sordland", target: "索德兰", note: "国名" },
  { source: "Republic of Sordland", target: "索德兰共和国" },
  { source: "Sordish", target: "索德兰" },
  { source: "Merkopa", target: "默科帕", note: "大陆名" },
  { source: "Rumburg", target: "鲁姆堡" },
  { source: "Agnolia", target: "阿格诺利亚" },
  { source: "Wehlen", target: "韦伦" },
  { source: "Lespia", target: "莱斯皮亚" },
  { source: "Valgsland", target: "瓦尔格斯兰" },
  { source: "Arcasia", target: "阿卡西亚" },
  { source: "United Contana", target: "联合康塔纳" },
  { source: "Rizia", target: "里齐亚" },
  { source: "Kingdom of Rizia", target: "里齐亚王国" },
  { source: "Holsord", target: "霍尔索德", note: "首都" },
  { source: "Lachaven", target: "拉哈文" },
  { source: "Arvory", target: "阿沃里" },
  { source: "Bergia", target: "贝尔吉亚" },
  { source: "United Sordland Party", target: "索德兰统一党" },
  { source: "USP", target: "统一党" },
  { source: "People's Freedom and Justice Party", target: "人民自由正义党" },
  { source: "National Front Party", target: "国民阵线党" },
  { source: "Grand National Assembly", target: "大国民议会" },
  { source: "Supreme Court", target: "最高法院" },
  { source: "Sordish ren", target: "索德兰伦", note: "货币单位" },
];

const BLUE_PRINCE_ENTRIES: GlossaryEntry[] = [
  { source: "Simon P. Jones", target: "西蒙·P·琼斯", note: "主角，冬青山继承人" },
  { source: "Herbert S. Sinclair", target: "赫伯特·S·辛克莱", note: "已故冬青山男爵" },
  { source: "Herbert Sinclair", target: "赫伯特·辛克莱" },
  { source: "Baron H. S. Sinclair", target: "辛克莱男爵" },
  { source: "Mary Matthew Jones", target: "玛丽·马修·琼斯", note: "儿童文学作家" },
  { source: "Mary Jones", target: "玛丽·琼斯" },
  { source: "Marion Marigold", target: "玛丽恩·马里戈尔德", note: "笔名" },
  { source: "Anne Babbage", target: "安妮·巴贝奇", note: "总管" },
  { source: "Hartley Ruota", target: "哈特利·鲁奥塔", note: "男仆" },
  { source: "Denny Revane", target: "丹尼·雷文", note: "园丁" },
  { source: "Mt. Holly", target: "冬青山", note: "庄园名" },
  { source: "Mount Holly", target: "冬青山" },
  { source: "Reddington", target: "雷丁顿" },
  { source: "Orindia", target: "奥林迪亚" },
  { source: "Fenn Aries", target: "芬恩艾瑞斯" },
  { source: "Arch Aries", target: "阿奇艾瑞斯" },
  { source: "Black Bridge", target: "黑桥" },
  { source: "Red Guard", target: "红色卫队" },
  { source: "Reddington Herald", target: "《雷丁顿先驱报》" },
  { source: "The History of Orindia", target: "《奥林迪亚史》" },
  { source: "Realm & Rune", target: "《王国与符文》" },
  { source: "The Red Prince", target: "《红色王子》" },
  { source: "The Blue Prince", target: "《蓝色王子》" },
  { source: "Red letters", target: "红色信件" },
  { source: "Blueprint", target: "蓝图" },
  { source: "Draft", target: "抽选", note: "房间蓝图抽选机制" },
  { source: "Steps", target: "步数" },
  { source: "Gems", target: "宝石" },
  { source: "Ivory Dice", target: "象牙骰子" },
  { source: "Allowance Token", target: "零用钱代币" },
  { source: "Magnifying Glass", target: "放大镜" },
  { source: "Sledge Hammer", target: "大锤" },
  { source: "Room 46", target: "46 号房间", note: "游戏核心目标房间" },
  { source: "Entrance Hall", target: "入口大厅" },
  { source: "Antechamber", target: "前室" },
  { source: "The Foundation", target: "地基" },
];

export const PRESET_GLOSSARIES: Record<GlossaryPresetId, GlossaryEntry[]> = {
  suzerain: SUZERAIN_ENTRIES,
  blue_prince: BLUE_PRINCE_ENTRIES,
};

function splitCsvRow(line: string): string[] {
  const cells: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      cells.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

export const MAX_GLOSSARY_FILE_BYTES = 1024 * 1024;
export const MAX_GLOSSARY_ENTRIES = 2000;
const MAX_TERM_CODE_POINTS = 120;
const MAX_NOTE_CODE_POINTS = 200;

function truncateCodePoints(value: string, max: number): string {
  const chars = [...value.trim()];
  return chars.length <= max ? chars.join("") : chars.slice(0, max).join("");
}

function normalizeEntries(items: GlossaryEntry[]): GlossaryEntry[] {
  const seen = new Set<string>();
  const normalized: GlossaryEntry[] = [];
  for (const item of items) {
    if (normalized.length >= MAX_GLOSSARY_ENTRIES) break;
    const source = truncateCodePoints(item.source, MAX_TERM_CODE_POINTS);
    const target = truncateCodePoints(item.target, MAX_TERM_CODE_POINTS);
    if (!source || !target) continue;
    const key = source.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const note = item.note ? truncateCodePoints(item.note, MAX_NOTE_CODE_POINTS) : "";
    normalized.push(note ? { source, target, note } : { source, target });
  }
  return normalized;
}

/**
 * Parse a glossary uploaded in JSON array/object format or CSV format
 * (including `_docs/presets/<game>/glossary.csv` with `#` comments and header).
 */
export function parseGlossaryText(raw: string): GlossaryEntry[] {
  const text = raw.replace(/^\uFEFF/, "").trim();
  if (!text) return [];

  if (text.startsWith("[") || text.startsWith("{")) {
    try {
      const parsed = JSON.parse(text) as unknown;
      const list = Array.isArray(parsed)
        ? parsed
        : parsed && typeof parsed === "object" && Array.isArray((parsed as { entries?: unknown }).entries)
        ? (parsed as { entries: unknown[] }).entries
        : null;
      if (!list) return [];
      const entries: GlossaryEntry[] = [];
      for (const row of list) {
        if (!row || typeof row !== "object") continue;
        const record = row as Record<string, unknown>;
        const source = typeof record.source === "string" ? record.source : "";
        const target = typeof record.target === "string" ? record.target : "";
        const note = typeof record.note === "string" ? record.note : undefined;
        entries.push({ source, target, note });
      }
      return normalizeEntries(entries);
    } catch {
      return [];
    }
  }

  const lines = text.split(/\r?\n/);
  let sourceIdx = 0;
  let targetIdx = 1;
  let noteIdx: number | null = 2;
  let headerSeen = false;
  const entries: GlossaryEntry[] = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const cells = splitCsvRow(line);
    if (cells.length < 2) continue;

    if (!headerSeen) {
      const lower = cells.map((cell) => cell.toLowerCase());
      const srcCol = lower.indexOf("source");
      const tgtCol = lower.indexOf("target");
      if (srcCol !== -1 && tgtCol !== -1) {
        sourceIdx = srcCol;
        targetIdx = tgtCol;
        const noteCol = lower.indexOf("note");
        noteIdx = noteCol !== -1 ? noteCol : null;
        headerSeen = true;
        continue;
      }
      headerSeen = true;
    }

    const source = cells[sourceIdx] ?? "";
    const target = cells[targetIdx] ?? "";
    const note = noteIdx !== null ? cells[noteIdx] : undefined;
    entries.push({ source, target, note });
  }

  return normalizeEntries(entries);
}
