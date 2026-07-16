---
name: planning-board
description: Use when the user asks to set up a planning board, product planning interface, brainstorm board, or team discussion board for a project — or asks to replicate an existing planning board in another project. Also use for the portfolio board (dashboard of all project boards).
---

# Planning Board

## Overview

Scaffolds a self-hosted, single-file planning board into a project: status-chipped cards
(Decided / Open / Proposed / Idea / Risk / In build / Shipped) for features, decisions,
questions, ideas, and risks — each card carrying a live discussion thread. The team replies
in the browser; Claude is woken by a file watcher, answers into the same thread, and keeps
the board's state current. Layout: top bar (search, filters, action buttons, presence dot,
"N updated since your last visit" badge) + left sidebar nav with scroll-spy (folds to
horizontal under 900px) — a BASELINE, adapted per project: sections and tabs are
added/removed/sub-tabbed to fit the project (see "Adapting the layout per project"). Board-side creation: "＋ New topic" (T#), "? Ask Claude" (A#),
"＋ Add note" (N# — parked thoughts with edit/delete/promote-to-topic). Files attach to
notes, topics, questions, and any reply; stored in `planning/attachments/` as project
record. Roadmap phases are gated by question IDs — when a phase's blockers are all Decided
the board shows "gate clear" and Claude offers to generate the build spec. A
"⚡ Answer these first" strip under the lede surfaces the most load-bearing open items —
derived from those phase gates (earlier phase + more phases gated = higher rank) plus
manual `impact:"one-line reason"` flags on any card — and badges the flagged cards, so
anyone opening a board sees immediately which questions unblock the most. Works on
localhost + LAN; a static artifact copy falls back to copy-paste feedback (CSP blocks fetch).

The first board you scaffold on a machine becomes the natural "reference deployment" —
the live board where template improvements are made before being synced back (see
"Maintaining the templates").

## Scaffold steps

1. **Copy templates** from this skill's `templates/` into `<project>/planning/`:
   `board.html` → `planning/index.html`, plus `server.mjs`, `board-hook.mjs`,
   `START-BOARD.cmd`.
2. **Pick a port.** Each project needs its own; convention 4321, 4322, 4323… Check it's
   free: `powershell -Command "Get-NetTCPConnection -LocalPort <p> -ErrorAction SilentlyContinue"`
   (empty output = free). Replace `{{PORT}}` in START-BOARD.cmd and board-hook.mjs
   (server.mjs takes the port as `argv[2]`/`BOARD_PORT`, default 4321).
3. **Fill every `{{PLACEHOLDER}}`** in index.html — grep for `{{` until zero remain:
   `PROJECT_SHORT` (wordmark/title/footer), `PROJECT_TAGLINE` (full name, or a descriptive
   phrase when the name IS the short name — never repeat PROJECT_SHORT), `PROJECT_NAME`
   (h1), `PROJECT_KEY` (lowercase slug for localStorage — MUST be unique per project;
   artifact copies share one origin), lede, architecture diagram + note, and three data
   objects: `DATA` (cards; IDs stable F/D/Q/I/R + number; questions get `r:`
   recommendations; items may carry `links:[{label,href}]` build-traceability chips and
   `impact:"one-line reason"` to manually flag them into the "Answer these first" strip),
   `PHASES` (roadmap; `blockedBy:` question IDs gating each phase; `status:` planned |
   active | building | done), `STATUS` (stage, access links or usage instructions, details).
   - **Sparse brief?** Populate anyway: derive feature areas and phases from what the
     project obviously needs, mark uncertain items `s:"proposed"` or `s:"open"`, put
     unknowable calls in `questions` with a recommendation. Ask the user in chat only for
     load-bearing unknowns.
   - **No architecture to discuss?** Delete the `<section id="architecture">` AND its
     sidebar nav link.
   - **Design the layout for THIS project** — the template's sections are a baseline, not
     a fixture. See "Adapting the layout per project" below; add, remove, and sub-divide
     sections at scaffold time based on what the project actually tracks.
4. **Session-start hook** — create `<project>/.claude/settings.json` (merge if it exists):
   ```json
   { "hooks": { "SessionStart": [ { "hooks": [ { "type": "command",
     "command": "node \"$CLAUDE_PROJECT_DIR/planning/board-hook.mjs\"" } ] } ] } }
   ```
   The hook auto-starts the board server and injects pending-work counts into context.
5. **Register the board** — append to `~/.claude/planning-boards.json`:
   `{ "short", "name", "dir": "<abs planning dir>", "port", "stage" }`. The portfolio
   dashboard (step 9) reads this.
6. **Firewall for LAN teammates** (once per port, elevated shell):
   `netsh advfirewall firewall add rule name="Planning board <project>" dir=in action=allow protocol=TCP localport=<port>`
7. **Start + watch** (every session): server via Bash `run_in_background` (absolute path —
   shell cwd resets), plus a persistent Monitor that each 2s iteration touches
   `planning/claude-online.beat` (drives the presence dot) and emits a line when
   `threads.json` mtime changes.
8. **Verify: smoke-check + server.** ALWAYS run
   `node <skill>/tools/check-board.mjs <project>/planning/index.html` after ANY edit to
   the page — it executes the top-level script against a DOM stub and catches
   initialization-order bugs (TDZ, null derefs) that a parse check misses; one such bug
   silently killed every board button once. Then verify via the server, not the file
   (index.html is headless; disk-open = quirks mode): curl the page, POST a test message,
   read it back, delete test data.
9. **Portfolio board + autostart** (once per machine, not per project): the portfolio
   serves http://localhost:4300 (+LAN; firewall rule "Planning portfolio board" exists) —
   every registered board with online/presence/pending/last-activity. Windows autostart
   already exists: Startup-folder `planning-boards.vbs` runs `tools/start-all-boards.mjs`
   hidden at logon, which starts every REGISTERED board + the portfolio (skips anything
   already listening). So registering a board (step 5) is what puts it on the portfolio
   AND in the boot sequence — no per-project startup work. start-all also UPGRADES every
   registered board to the current template version first (tools/upgrade-board.mjs:
   backup + smoke-check before the file is replaced; a failing board is left untouched
   and reported), health-checks each port (a non-200 answer = stale/broken server → kill
   + relaunch), and only prints "started" once the board answers 200 — so registration
   is also what keeps a board on the latest skill.
10. **Publish artifact copy** (optional, off-LAN sharing) and **write project memory**
    capturing the operating loop below (board port, watcher, POST-as-Claude rules),
    adapted to the project's paths/port, so every future session picks it up.

## Operating loop (Claude's side, every session in the project)

1. The SessionStart hook reports pending threads and parked notes. Answer every pending
   thread (a message not followed by a "Claude" message) by POST — never edit the JSON
   files (the server owns them):
   `curl -s -X POST http://localhost:<port>/api/message -H "content-type: application/json" -d '{"id":"Q4","who":"Claude","text":"..."}'`
   When a message carries attachments, READ the files (`planning/attachments/<path>`)
   and address their content in the reply — absorb, don't just store.
2. Notes are parked, NOT pending — never reply unprompted; consult when planning; suggest
   promoting (board has a → Topic button) when work touches a note's subject.
3. When a thread settles a decision: flip the card to Decided in `DATA` (keep rationale),
   write an ADR to `<project>/docs/decisions/NNN-<slug>.md` (context / decision / why /
   alternatives rejected), tell the thread, republish the artifact copy if one exists.
4. **Phase gates:** after any decision, check `PHASES.blockedBy`. If a phase's blockers
   just became all-Decided, announce it on the most relevant thread and offer to generate
   the build spec (brainstorming → design doc → writing-plans flow). Never start building
   unprompted — the gate clears, the user pulls the trigger.
5. **Traceability:** while building, move cards through `s:"inbuild"` → `s:"shipped"` and
   attach `links:[{label,href}]` (files, PRs, deploys). Update `STATUS` (stage, access
   links / usage instructions, details, updated date) whenever anything ships or changes
   state. Update phase `status` likewise. Keep the registry `stage` in sync.
6. T# topics: reply on the thread, then triage into a proper F/Q/I/R card, noting the new
   ID in the thread. A# asks: answer directly; no triage.
7. If a teammate posts while the user is away, consider a PushNotification to the user
   ("<who> posted on <id>") — the watcher event carries no author, so read threads.json
   first.
8. The watcher fires on Claude's own POSTs too — ignore self-triggered events.

## Adapting the layout per project

The default layout (Overview / Architecture / Features / Decisions / Questions / Ideas /
Roadmap / Risks + Status / Files) fits product-planning projects. Other project shapes
deserve other sections — a trading project might add "Signals" or "Experiments"; a research
project "Findings" and "Papers"; a content project "Drafts". Decide the layout from the
project's brief, keep what earns its place, cut what doesn't, and use these recipes. After
ANY layout change: run check-board.mjs and verify in the served page.

**Add a card section** (status chips, threads, search, clamp — all free):
1. Add a key to `DATA` with items `{id, s, t, b, r?, links?}`. Use a fresh ID prefix (e.g.
   "S1" for signals) — IDs must be unique board-wide (threads key on them). For custom
   statuses add entries to the `label` map + `.chip.<status>` CSS (+ a filter button if
   worth filtering).
2. Add `<section id="<key>"><h2>…<span class="count" data-count></span></h2>
   <div class="grid" data-list="<key>"></div></section>` — `data-list` must equal the DATA
   key; the render loop, reply threads, search, and clamping wire up automatically.
3. Add the sidebar nav link (and keep scroll-spy happy — it reads `main section` ids).

**Add a prose/custom section** (like Status or Architecture): plain `<section id="…">`
with your markup + a nav link. For data-driven content, follow the STATUS pattern: a
const object + a small renderer, so future updates edit data, not markup.

**Add a top-bar tab**: `<a class="toplink" href="#<section-id>">Label</a>` in the header.
Top bar = board-wide surfaces (Status, Files); sidebar = content sections. Keep that split.

**Sub-tabs inside a section** (built-in machinery, no new JS):
```html
<div class="subtabs">
  <button data-pane="sig-live">Live</button>
  <button data-pane="sig-archive">Archive</button>
</div>
<div class="subpane" id="sig-live">…grid or markup…</div>
<div class="subpane" id="sig-archive">…</div>
```
Panes toggle automatically (first tab is default; switching re-clamps cards). A subpane may
contain a `data-list` grid — give each pane's DATA key its own ID prefix.

**Remove a section**: delete the `<section>`, its nav link, and its DATA key together.
Never remove: Status, Files, Team topics, Notes (the board's operating surfaces).

## Contract reference

| Piece | Shape |
|---|---|
| `GET /api/threads` | `{ "<itemID>": [ {who, stance, text, files, ts} ] }` |
| `POST /api/message` | `{id, text, stance?, who?, files?}` — omit `who` for machine-name attribution; `who:"Claude"` for Claude |
| `GET /api/topics` / `POST /api/topic` | `[{id:"T#"\|"A#", kind, title, who, ts}]` / `{title, text?, kind?, files?}` — kind "ask" → A# |
| `GET /api/notes` + `POST /api/note` `/api/note-update` `/api/note-delete` | `[{id:"N#", who, title?, text, files, ts, edited?}]`; delete keeps attachments |
| `POST /api/upload` → `GET /files/<path>` | `{name, data:<base64>}` → `{name, path, size}` in `planning/attachments/`; URL-encode path; `?dl=1` forces download |
| `GET /api/files` / `POST /api/file-delete` | `[{path, display, size, mtime}]` / `{path}` — Files tab (top bar); deleting breaks card links to that file |
| `GET /api/presence` | `{live, ts}` — true while `claude-online.beat` is <30s old (watcher touches it) |
| Sender identity | localhost → hostname; LAN → NetBIOS → reverse DNS → IP; cached per IP |
| Page polling | threads/topics/notes 4s, presence 10s; artifact copy: no server, copy-paste flow |
| Portfolio | registry `~/.claude/planning-boards.json`; server `tools/portfolio-server.mjs` on :4300, `/api/portfolio` |

## Common mistakes

- **Forgetting the watcher** — the hook starts the server, but only the Monitor gives
  presence + instant replies; arm it every session.
- **Editing threads/topics/notes JSON directly** — races the server; always POST.
- **Reusing a port or PROJECT_KEY across projects** — ports collide on the machine,
  localStorage keys collide on the artifact origin.
- **Leaving `{{` placeholders** or **checking the page from disk** (quirks mode).
- **Renaming the "Claude" sender** — pending detection keys on `who === "Claude"`.
- **Building because a gate cleared** — gate clear is an offer, not a trigger.

## Maintaining the templates

Pick one live board as the reference deployment (usually the first one scaffolded on the
machine) and evolve template features there first. After evolving it, run
`node tools/sync-template.mjs [live-planning-dir]` — it regenerates `templates/`
(board.html, server.mjs, board-hook.mjs) and re-applies every `{{PLACEHOLDER}}`, throwing
if an anchor no longer matches. Then verify: `tools/check-board.mjs` on BOTH the live
page and the regenerated template (runtime smoke-check — parse checks miss
initialization-order bugs), placeholders present (`grep -c "{{"`), no project-specific
strings, `node --check` on server.mjs. The portfolio server lives in `tools/` and
is shared — it is not copied into projects.

**Template versioning + propagation.** The focus-strip block at the end of board.html
carries `board-tpl-version: N` (`window.BOARD_TPL_VERSION`); boards without a stamp are
v1. `tools/upgrade-board.mjs <planning-dir>|--all` replaces-or-inserts the canonical
block from the template and converges each board's server.mjs on the template's —
generic machinery only, project DATA/sections untouched; it smoke-checks the patched
page BEFORE replacing the file and backs up (`index.html.bak-v<from>-<ts>`), so a
diverged board fails loudly and stays untouched. start-all-boards.mjs runs the upgrade
for every registered board at each logon and restarts a running server whose server.mjs
changed (index.html is read per request — page upgrades need no restart). Rules when
evolving the template: if you change the focus block, bump its version number; ship new
generic features as self-contained blocks like it (one script, injects its own CSS,
guards optional globals) so upgrades stay anchor-safe; and keep the page a SINGLE
`<script>` tag — check-board.mjs evaluates from the first `<script>` to the LAST
`</script>`, so a second script block breaks it. Full flow after evolving the live
board: sync-template → check-board on live + template → upgrade-board --all.
