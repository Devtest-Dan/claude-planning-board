// Start every registered planning board + the portfolio dashboard, upgrading
// each board to the latest skill template first (see upgrade-board.mjs — backup +
// smoke-check, failed boards are left untouched and reported).
// Run at Windows logon (Startup-folder VBS) or manually; safe to re-run.
// Health-aware: a port that answers non-200 is a stale/broken server (e.g. it
// survived a folder rename) — it is killed and relaunched. Launches are verified;
// "started" is only printed once the board actually answers 200.
import { spawn, execFileSync } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { upgradeBoard, loadRegistry } from "./upgrade-board.mjs";

const here = dirname(fileURLToPath(import.meta.url));

async function health(port) { // "ok" | "broken" | "down"
  try {
    const r = await fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(1500) });
    return r.ok ? "ok" : "broken";
  } catch { return "down"; }
}

function killPort(port) {
  port = Number(port);
  if (!Number.isInteger(port) || port <= 0) return;
  try {
    if (process.platform === "win32") {
      const out = execFileSync("netstat", ["-ano", "-p", "tcp"], { encoding: "utf8" });
      const pids = new Set();
      for (const line of out.split("\n")) {
        const m = line.match(new RegExp(`TCP\\s+\\S+:${port}\\s+\\S+\\s+LISTENING\\s+(\\d+)`));
        if (m && m[1] !== "0") pids.add(m[1]);
      }
      for (const pid of pids) execFileSync("taskkill", ["/PID", pid, "/F"], { stdio: "ignore" });
    } else {
      execFileSync("sh", ["-c", `lsof -ti:${port} | xargs -r kill`], { stdio: "ignore" });
    }
  } catch {}
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function launchVerified(label, script, port) {
  spawn(process.execPath, [script, String(port)], { detached: true, stdio: "ignore" }).unref();
  for (let i = 0; i < 10; i++) {
    await sleep(500);
    if (await health(port) === "ok") { console.log(`started :${port} (${label})`); return true; }
  }
  console.error(`WARNING :${port} (${label}) did not come up healthy — port held by a stale process, or the server crashed; check ${script}`);
  return false;
}

for (const b of loadRegistry()) {
  let up = null;
  try {
    up = upgradeBoard(b.dir);
    if (up.status !== "up-to-date")
      console.log(`:${b.port} (${b.short}) ${up.status} v${up.from} → v${up.to}${up.serverChanged ? " + server.mjs" : ""}`);
  } catch (e) {
    console.error(`:${b.port} (${b.short}) upgrade FAILED — ${e.message} (board untouched)`);
  }
  const st = await health(b.port);
  if (st === "ok" && !(up && up.serverChanged)) { console.log(`:${b.port} (${b.short}) already running`); continue; }
  if (st !== "down") {
    console.log(`:${b.port} (${b.short}) ${st === "broken" ? "answering but broken" : "restarting for server update"} — relaunching`);
    killPort(b.port);
    await sleep(300);
  }
  await launchVerified(b.short, join(b.dir, "server.mjs"), b.port);
}

const pst = await health(4300);
if (pst === "ok") console.log(":4300 (portfolio) already running");
else {
  if (pst === "broken") { killPort(4300); await sleep(300); }
  await launchVerified("portfolio", join(here, "portfolio-server.mjs"), 4300);
}
