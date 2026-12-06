/** Fail release gates on leaked secrets, private workspace paths, or unfilled placeholders without printing secrets. */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SCAN_ROOTS = [
  "dist",
  "src",
  "src-tauri/src",
  "src-tauri/target/release/overlay-trans.exe",
  "src-tauri/target/release/bundle",
  "package.json",
  "src-tauri/tauri.conf.json",
  "README.md",
  "README.en.md",
  "CHANGELOG.md",
  "docs",
  "scripts",
  ".github",
].map((p) => resolve(ROOT, p));

const TOKEN_PATTERN =
  /(?<![A-Za-z0-9_-])(?:sk-[A-Za-z0-9_-]{20,}|AIza[0-9A-Za-z_-]{35}|gsk_[A-Za-z0-9]{20,}|re_[A-Za-z0-9_]{24,}|otk_[A-Za-z0-9_-]{20,})(?![A-Za-z0-9_-])/g;
const PRIVATE_PATH_PATTERN = new RegExp(
  `[A-Za-z]:[/\\\\]{1,2}(?:${["AI for fun", "aIfun"].join("|")})`,
  "gi",
);
const PLACEHOLDER_CHAR = String.fromCharCode(0x3010);

function isSyntheticToken(match) {
  if (/^re_[a-z_]+$/.test(match)) return true;
  return /(?:test[-_]?|demo[-_]?|0{10,}|A{16,}|x{16,})/i.test(match);
}

function files(path) {
  if (!existsSync(path)) return [];
  if (statSync(path).isFile()) return [path];
  return readdirSync(path, { withFileTypes: true }).flatMap((entry) =>
    files(resolve(path, entry.name)),
  );
}

const findings = [];
for (const path of SCAN_ROOTS.flatMap(files)) {
  const rel = relative(ROOT, path).replace(/\\/g, "/");
  const content = readFileSync(path).toString("latin1");
  for (const match of content.matchAll(TOKEN_PATTERN)) {
    if (!isSyntheticToken(match[0])) {
      findings.push({ path: rel, detail: `token-prefix @ byte ${match.index ?? 0}` });
    }
  }
  if (!rel.endsWith(".exe") && !rel.endsWith(".msi")) {
    const utf8 = readFileSync(path, "utf8");
    for (const match of utf8.matchAll(PRIVATE_PATH_PATTERN)) {
      findings.push({ path: rel, detail: `private-path @ char ${match.index ?? 0}` });
    }
    if (rel === "src/lib/trialTerms.ts" && utf8.includes(PLACEHOLDER_CHAR)) {
      findings.push({ path: rel, detail: "unfilled legal placeholder bracket" });
    }
  }
}

if (existsSync(resolve(ROOT, ".git"))) {
  try {
    const revExists = execFileSync("git", ["rev-parse", "--verify", "origin/main"], {
      cwd: ROOT,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    if (revExists) {
      const logDiff = execFileSync(
        "git",
        ["log", "--format=%H %s%n%b", "-p", "--unified=0", "origin/main..HEAD"],
        { cwd: ROOT, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
      );
      for (const match of logDiff.matchAll(TOKEN_PATTERN)) {
        if (!isSyntheticToken(match[0])) {
          findings.push({ path: "git:origin/main..HEAD", detail: `token-prefix @ char ${match.index ?? 0}` });
        }
      }
      for (const match of logDiff.matchAll(PRIVATE_PATH_PATTERN)) {
        findings.push({ path: "git:origin/main..HEAD", detail: `private-path @ char ${match.index ?? 0}` });
      }
    }
  } catch {
    // Skip git scan outside repository or shallow clones without origin/main.
  }
}

if (findings.length > 0) {
  console.error(`Release secret scan failed with ${findings.length} finding(s):`);
  for (const finding of findings) console.error(`  ${finding.path}: ${finding.detail}`);
  process.exit(1);
}
console.log("Release secret scan passed (no leaked tokens, private paths, or unfilled placeholders found).");
