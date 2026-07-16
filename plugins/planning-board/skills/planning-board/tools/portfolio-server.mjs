// Portfolio board — one dashboard for every planning board on this machine.
// Reads the registry at ~/.claude/planning-boards.json and polls each board's API
// (falling back to its data files when the board server is down).
// Usage: node portfolio-server.mjs [port]   (default 4300; binds LAN too)
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { homedir, networkInterfaces } from "node:os";
import { join } from "node:path";

const REGISTRY = join(homedir(), ".claude", "planning-boards.json");
const PORT = Number(process.argv[2] || 4300);

async function loadRegistry() {
  try { return JSON.parse(await readFile(REGISTRY, "utf8")); } catch { return []; }
}
// The machine's LAN address, preferring real subnets over virtual adapters.
function lanIp() {
  const all = [];
  for (const addrs of Object.values(networkInterfaces()))
    for (const a of addrs || []) if (a.family === "IPv4" && !a.internal) all.push(a.address);
  return all.find(ip => ip.startsWith("192.168.") || ip.startsWith("10.")) || all[0] || null;
}
const jget = (port, path) =>
  fetch(`http://127.0.0.1:${port}${path}`, { signal: AbortSignal.timeout(1500) })
    .then(r => (r.ok ? r.json() : null)).catch(() => null);
const fileJson = async (dir, f) => {
  try { return JSON.parse(await readFile(join(dir, f), "utf8")); } catch { return null; }
};

async function boardStatus(b) {
  let threads = await jget(b.port, "/api/threads");
  const online = threads !== null;
  if (!online) threads = await fileJson(b.dir, "threads.json");
  threads = threads || {};
  const pending = Object.entries(threads)
    .filter(([, m]) => m.length && m[m.length - 1].who !== "Claude").map(([id]) => id);
  const presence = online ? await jget(b.port, "/api/presence") : null;
  const notes = (online ? await jget(b.port, "/api/notes") : await fileJson(b.dir, "notes.json")) || [];
  const topics = (online ? await jget(b.port, "/api/topics") : await fileJson(b.dir, "topics.json")) || [];
  let lastActivity = null;
  for (const msgs of Object.values(threads))
    for (const m of msgs) if (!lastActivity || m.ts > lastActivity) lastActivity = m.ts;
  let boardEdited = null;
  try { boardEdited = (await stat(join(b.dir, "index.html"))).mtimeMs; } catch {}
  return {
    short: b.short, name: b.name, port: b.port, stage: b.stage || "?",
    online, claudeLive: !!(presence && presence.live),
    pending, notes: notes.length, topics: topics.length,
    lastActivity, boardEdited,
  };
}

const PAGE = `<title>Planning Boards</title>
<style>
  :root { --bg:#F6F8FA; --card:#fff; --ink:#18202E; --soft:#4A5568; --faint:#8A94A6; --line:#DDE3EA;
          --accent:#0C8577; --accent-ink:#0A6B60; --accent-soft:#E0F1EE; --ok:#2F9E44; --warn:#C77D0A; --warn-soft:#FBF0DC; }
  @media (prefers-color-scheme: dark) {
    :root { --bg:#131922; --card:#1B222E; --ink:#E7ECF4; --soft:#AEB9C9; --faint:#6E7A8C; --line:#2B3545;
            --accent:#2FB8A3; --accent-ink:#52C9B7; --accent-soft:#1A3934; --ok:#58C06A; --warn:#E5A43C; --warn-soft:#3A2E17; }
  }
  * { box-sizing: border-box; }
  body { margin:0; background:var(--bg); color:var(--ink);
         font-family:"Segoe UI Variable Text","Segoe UI",system-ui,sans-serif; padding:2rem 1.4rem; }
  h1 { font-size:1.4rem; letter-spacing:-0.02em; margin:0 0 0.3rem; }
  .sub { color:var(--faint); font-size:0.82rem; margin:0 0 1.4rem; }
  .grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(330px,1fr)); gap:1rem; max-width:1200px; }
  .b { background:var(--card); border:1px solid var(--line); border-radius:10px; padding:1rem 1.1rem;
       display:flex; flex-direction:column; gap:0.5rem; color:inherit; }
  .b:hover { border-color:var(--accent); }
  .links { display:flex; gap:0.5rem; flex-wrap:wrap; }
  .links a { font:0.76rem "Cascadia Code",Consolas,monospace; text-decoration:none; color:var(--accent-ink);
             background:var(--accent-soft); border:1px solid var(--accent); border-radius:999px; padding:0.2rem 0.7rem; }
  .links a:hover { filter:brightness(1.08); }
  .links .tag { font-size:0.68rem; opacity:0.7; margin-right:0.25rem; }
  .row { display:flex; align-items:center; gap:0.6rem; }
  .short { font-weight:700; font-size:1.15rem; color:var(--accent-ink); }
  .name { color:var(--soft); font-size:0.85rem; }
  .stage { margin-left:auto; font:600 0.66rem "Cascadia Code",Consolas,monospace; letter-spacing:0.05em;
           text-transform:uppercase; color:var(--accent-ink); background:var(--accent-soft);
           border-radius:999px; padding:0.14rem 0.6rem; }
  .stats { display:flex; gap:1.2rem; flex-wrap:wrap; font-size:0.82rem; color:var(--soft); }
  .stats b { color:var(--ink); font-weight:600; }
  .pend { color:var(--warn); background:var(--warn-soft); border-radius:999px; padding:0.1rem 0.6rem; font-size:0.78rem; }
  .dot { width:8px; height:8px; border-radius:50%; background:var(--faint); }
  .dot.on { background:var(--ok); }
  .meta { font-size:0.74rem; color:var(--faint); font-family:"Cascadia Code",Consolas,monospace; }
  .empty { color:var(--faint); }
</style>
<h1>Planning Boards</h1>
<p class="sub">Every project board on this machine · refreshes automatically</p>
<div class="grid" id="grid"><p class="empty">Loading…</p></div>
<script>
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;" }[c]));
async function refresh() {
  try {
    const { lan, boards } = await (await fetch("/api/portfolio")).json();
    document.getElementById("grid").innerHTML = boards.length ? boards.map(b => {
      const port = Number(b.port) || 0;
      return \`
      <div class="b">
        <div class="row"><span class="short">\${esc(b.short)}</span><span class="stage">\${esc(b.stage)}</span></div>
        <div class="name">\${esc(b.name)}</div>
        <div class="links">
          <a href="http://localhost:\${port}" target="_blank" rel="noopener"><span class="tag">local</span>localhost:\${port}</a>
          \${lan ? \`<a href="http://\${esc(lan)}:\${port}" target="_blank" rel="noopener"><span class="tag">LAN</span>\${esc(lan)}:\${port}</a>\` : ""}
        </div>
        <div class="stats">
          <span><b>\${Number(b.topics)}</b> topics</span>
          <span><b>\${Number(b.notes)}</b> notes</span>
          \${b.pending.length ? \`<span class="pend">\${b.pending.length} awaiting Claude: \${esc(b.pending.join(", "))}</span>\` : "<span>all threads answered</span>"}
        </div>
        <div class="row meta">
          <span class="dot \${b.online ? "on" : ""}"></span> board \${b.online ? "online" : "offline"} :\${port}
          <span class="dot \${b.claudeLive ? "on" : ""}"></span> Claude \${b.claudeLive ? "listening" : "away"}
          \${b.lastActivity ? " · last msg " + new Date(b.lastActivity).toLocaleString([], {month:"short",day:"numeric",hour:"2-digit",minute:"2-digit"}) : ""}
        </div>
      </div>\`; }).join("") : '<p class="empty">No boards registered in ~/.claude/planning-boards.json yet.</p>';
  } catch {}
}
refresh(); setInterval(refresh, 15000);
</script>`;

createServer(async (req, res) => {
  try {
    const path = new URL(req.url, `http://${req.headers.host}`).pathname;
    if (path === "/api/portfolio") {
      const boards = await Promise.all((await loadRegistry()).map(boardStatus));
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ lan: lanIp(), boards }));
      return;
    }
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    res.end("<!doctype html>\n<meta charset=\"utf-8\">\n<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n" + PAGE);
  } catch (e) {
    res.writeHead(500); res.end(String(e));
  }
}).listen(PORT, "0.0.0.0", () => {
  console.log(`Portfolio → http://localhost:${PORT}`);
  for (const addrs of Object.values(networkInterfaces()))
    for (const a of addrs || [])
      if (a.family === "IPv4" && !a.internal) console.log(`  LAN     → http://${a.address}:${PORT}`);
});
