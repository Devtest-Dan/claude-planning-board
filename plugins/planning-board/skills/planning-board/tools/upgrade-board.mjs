// Upgrade deployed planning boards to the skill's current template version.
// The canonical focus-strip block (and its board-tpl-version stamp) is extracted
// from templates/board.html and replaced-or-inserted into each board's index.html —
// generic machinery only, project DATA/sections are never touched. The patched page
// is smoke-checked (check-board.mjs) BEFORE the real file is replaced; a board that
// fails patching is left exactly as it was. server.mjs is converged on the template
// (its port comes from argv/env, so it is project-agnostic).
//
// Usage: node upgrade-board.mjs <planning-dir> [...more]
//        node upgrade-board.mjs --all         (every board in ~/.claude/planning-boards.json)
// Exit 0 = all boards ok/up-to-date; 1 = at least one board failed (that board untouched).
import { readFileSync, writeFileSync, copyFileSync, existsSync, unlinkSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { homedir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const TEMPLATE = join(here, "..", "templates", "board.html");
const TEMPLATE_SERVER = join(here, "..", "templates", "server.mjs");
const REGISTRY = join(homedir(), ".claude", "planning-boards.json");

// The self-contained focus block: from its banner comment to its IIFE close.
const BLOCK_RE = /\n\/\* ================= Focus strip[\s\S]*?\n\}\)\(\);\n/;
const VERSION_RE = /board-tpl-version:\s*(\d+)/;

const versionOf = html => { const m = html.match(VERSION_RE); return m ? +m[1] : 1; };

function canonicalBlock() {
  const tpl = readFileSync(TEMPLATE, "utf8");
  const m = tpl.match(BLOCK_RE);
  if (!m) throw new Error("templates/board.html is missing the focus-strip block");
  return m[0];
}

export function upgradeBoard(dir) {
  const page = join(dir, "index.html");
  const block = canonicalBlock();
  const html = readFileSync(page, "utf8");
  const from = versionOf(html), to = versionOf(block);
  const res = { dir, from, to, status: "up-to-date", pageChanged: false, serverChanged: false };

  if (from < to) {
    let next;
    if (BLOCK_RE.test(html)) next = html.replace(BLOCK_RE, block);
    else if (/<\/script>\s*$/.test(html)) next = html.replace(/<\/script>\s*$/, block + "</script>\n");
    else throw new Error("no trailing </script> anchor in index.html — board diverged, upgrade by hand");

    const tmp = page + ".upgrading";
    writeFileSync(tmp, next);
    const check = spawnSync(process.execPath, [join(here, "check-board.mjs"), tmp], { encoding: "utf8" });
    if (check.status !== 0) {
      unlinkSync(tmp);
      throw new Error("smoke check failed on patched page: " + (check.stderr || check.stdout || "").trim());
    }
    unlinkSync(tmp);
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    copyFileSync(page, join(dir, `index.html.bak-v${from}-${stamp}`));
    writeFileSync(page, next);
    res.status = "upgraded";
    res.pageChanged = true;
  }

  const srvPath = join(dir, "server.mjs");
  if (existsSync(srvPath)) {
    const tplSrv = readFileSync(TEMPLATE_SERVER, "utf8");
    if (readFileSync(srvPath, "utf8") !== tplSrv) {
      copyFileSync(srvPath, srvPath + ".bak");
      writeFileSync(srvPath, tplSrv);
      res.serverChanged = true;
      if (res.status === "up-to-date") res.status = "server-updated";
    }
  }
  return res;
}

export function loadRegistry() {
  try { return JSON.parse(readFileSync(REGISTRY, "utf8")); } catch { return []; }
}

function main() {
  const args = process.argv.slice(2);
  if (!args.length) { console.error("usage: node upgrade-board.mjs <planning-dir>... | --all"); process.exit(2); }
  const targets = args[0] === "--all"
    ? loadRegistry().map(b => ({ label: `${b.short} (:${b.port})`, dir: b.dir }))
    : args.map(d => ({ label: d, dir: d }));
  let failed = 0;
  for (const t of targets) {
    try {
      const r = upgradeBoard(t.dir);
      const detail = r.status === "upgraded" ? ` v${r.from} → v${r.to}` : ` (v${r.from})`;
      console.log(`${t.label} — ${r.status}${detail}${r.serverChanged ? " + server.mjs refreshed" : ""}`);
    } catch (e) {
      failed++;
      console.error(`${t.label} — FAILED: ${e.message} (board untouched)`);
    }
  }
  process.exit(failed ? 1 : 0);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) main();
