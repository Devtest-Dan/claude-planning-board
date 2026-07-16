// Regenerate the skill's templates from the reference deployment (your live board).
// Usage: node sync-template.mjs <path-to-live-planning-dir>
// Copies index.html/server.mjs from the live board and re-applies every
// genericization ({{PLACEHOLDER}} markers) so project content never leaks
// into the templates. Run after evolving the live board; then verify:
// zero project-specific strings, placeholders present, JS parses.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const src = process.argv[2];
if (!src) { console.error("usage: node sync-template.mjs <path-to-live-planning-dir>"); process.exit(2); }
const out = join(here, "..", "templates");

function replaceOnce(html, re, replacement, label) {
  // Throw only when the anchor is absent — an already-generic source making the
  // replacement a no-op is fine (e.g. server.mjs converged on the template).
  if (!re.test(html)) throw new Error(`sync failed: ${label} not matched`);
  return html.replace(re, replacement);
}

/* ---------- board.html ---------- */
let html = readFileSync(join(src, "index.html"), "utf8");

html = replaceOnce(html, /<title>.*?<\/title>/, "<title>{{PROJECT_SHORT}} — Planning Board</title>", "title");

html = replaceOnce(html,
  /<span class="cat">[^<]*<\/span>\s*<span class="sub">[^<]*<\/span>/,
  `<span class="cat">{{PROJECT_SHORT}}</span>\n    <span class="sub">{{PROJECT_TAGLINE — the full project name, or a short descriptive phrase if the name IS the short name}} · Planning Board</span>`,
  "wordmark");

html = replaceOnce(html,
  /<h1>[\s\S]*?<\/h1>\s*<p class="lede">[\s\S]*?<\/p>/,
  `<h1>{{PROJECT_NAME}}</h1>
    <p class="lede">
      {{PROJECT_LEDE — 3-6 sentences: what the project is, who it serves, the core loop. Bold the
      load-bearing phrases with strong tags.}}
    </p>`,
  "h1+lede");

html = replaceOnce(html,
  /<p class="meta-note">[\s\S]*?<\/p>/,
  `<p class="meta-note">
      How we work: raise an item ID in chat ("decide Q4", "add idea: …") and Claude updates this board — Open
      items move to Decided with the rationale kept. <strong>To reply:</strong> hit "Reply" on any card, pick a
      stance, write your message, attach files if useful, and Send — it starts a thread under that card.
      "＋ New topic" (top right) creates a card with its own thread under Team topics; "? Ask Claude" raises a
      question card Claude answers directly; "＋ Add note" parks an idea, suggestion, observation or reminder
      to discuss later (editable and deletable). While a Claude session is running on the host machine, Claude
      reads new messages as they arrive, posts answers into the same thread, and triages new topics; board
      updates (Open → Decided) follow. Start the board with
      <span style="font-family:var(--mono)">planning\\START-BOARD.cmd</span>; team members on the office
      network open the LAN address the server prints — messages are attributed by machine name.
      On the shared artifact copy (no server), use the "Copy feedback" button and paste the text to Claude.
    </p>`,
  "meta-note");

html = replaceOnce(html,
  /<section id="architecture">[\s\S]*?<\/section>/,
  `<section id="architecture">
    <h2><span class="bar"></span>Proposed architecture <span class="count">for discussion</span></h2>
    <div class="arch">
      <pre>
{{ARCHITECTURE_DIAGRAM — ASCII box diagram of the proposed system; use b tags for component-group
titles. Delete this whole architecture section AND its sidebar nav link if there is nothing
architectural to discuss yet.}}</pre>
      <p class="note">
        {{ARCHITECTURE_NOTE — the key idea of the architecture and the constraints that shaped it.}}
      </p>
    </div>
  </section>`,
  "architecture");

html = replaceOnce(html, /const DATA = \{[\s\S]*?\n\};/,
  `const DATA = {
  // Populate every array from the project's brief/brainstorm before first publish.
  // Item shape: { id, s, t, b, r?, impact? }
  //   id: "F1"/"D1"/"Q1"/"I1"/"R1" (prefix by section, numbered)
  //   s:  "decided" | "open" | "proposed" | "idea" | "risk"  (drives the status chip)
  //   t:  title    b: body    r: Claude's recommendation (optional; renders as "My take")
  //   impact: optional one-line reason string — manually flags the card into the
  //           "⚡ Answer these first" strip (questions gating phases are derived automatically)
  features: [
    { id:"F1", s:"proposed", t:"{{Feature area title}}", b:"{{What this feature area covers.}}" },
  ],
  decisions: [
    { id:"D1", s:"decided", t:"{{Decision title}}", b:"{{What was decided, and the rationale.}}" },
  ],
  questions: [
    { id:"Q1", s:"open", t:"{{Open question}}", b:"{{Why it matters and what it blocks.}}", r:"{{Claude's recommendation.}}" },
  ],
  ideas: [
    { id:"I1", s:"idea", t:"{{Idea title}}", b:"{{The idea and the value it adds.}}" },
  ],
  risks: [
    { id:"R1", s:"risk", t:"{{Risk title}}", b:"{{The risk and how it can be mitigated.}}" },
  ],
};`, "DATA");

html = replaceOnce(html, /const STATUS = \{[\s\S]*?\n\};/,
  `const STATUS = {
  stage: "{{STAGE — usually Planning at scaffold time}}",
  updated: "{{DATE — e.g. 16 Jul 2026}}",
  access: [
    { label: "Planning board (LAN)", href: "http://{{LAN_IP}}:{{PORT}}", note: "team · office network" },
  ],
  usage: "{{USAGE — how to run/use/deploy the project if it is not web-viewable; empty string for web projects}}",
  details: [
    { k: "{{Detail key — e.g. Product build}}", v: "{{Detail value — build state, environments, blockers, next milestone}}" },
  ],
};`, "STATUS");

html = replaceOnce(html, /const PHASES = \[[\s\S]*?\n\];/,
  `const PHASES = [
  // One entry per roadmap phase. blockedBy = question IDs gating the phase (all Decided →
  // "gate clear" badge, Claude offers to generate the build spec). status: planned |
  // active | building | done — Claude updates as work progresses.
  { id:"P0", title:"{{Phase title — P0 is usually plan and decide}}", status:"active", blockedBy:[],
    body:"{{Phase scope — one or two sentences.}}" },
  { id:"P1", title:"{{Phase title}}", status:"planned", blockedBy:["Q1"],
    body:"{{Phase scope.}}" },
];`, "PHASES");

html = replaceOnce(html, /<footer>[\s\S]*?<\/footer>/,
  "<footer>{{PROJECT_SHORT}} planning board · maintained by Claude, updated as decisions land</footer>", "footer");

html = replaceOnce(html, /send everything to Claude[^<]*<\/span>/,
  "send everything to Claude.</span>", "reply-hint");

html = replaceOnce(html, /const FB_KEY = "[^"]*";[^\n]*/,
  `const FB_KEY = "{{PROJECT_KEY}}-feedback-v1"; /* lowercase project slug — MUST be unique per project (artifact copies share a localStorage origin) */`,
  "FB_KEY");

html = replaceOnce(html, /const lines = \[`[^`]*planning board feedback/,
  "const lines = [`{{PROJECT_SHORT}} planning board feedback", "copy header");

writeFileSync(join(out, "board.html"), html);

/* ---------- board-hook.mjs ---------- */
let hook = readFileSync(join(src, "board-hook.mjs"), "utf8");
hook = replaceOnce(hook, /const PORT = \d+;/, "const PORT = {{PORT}};", "hook port");
writeFileSync(join(out, "board-hook.mjs"), hook);

/* ---------- server.mjs ---------- */
let srv = readFileSync(join(src, "server.mjs"), "utf8");
srv = srv.replace(/\/\/ .*? planning board — local server\./, "// Planning board — local server.");
srv = replaceOnce(srv, /console\.log\(`[^`]*planning board → /i,
  "console.log(`Planning board → ", "banner");
if (!/process\.env\.BOARD_PORT/.test(srv)) throw new Error("server PORT is not env-parameterized");
writeFileSync(join(out, "server.mjs"), srv);

console.log("OK — templates regenerated from", src);
