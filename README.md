# Planning Board — a Claude Code plugin

A self-hosted, single-file planning board for every project, maintained by Claude and
discussed by your whole team in the browser.

Ask Claude to *"set up a planning board for this project"* and you get a
`planning/index.html` with:

- **Status-chipped cards** — Decided / Open / Proposed / Idea / Risk / In build / Shipped —
  for features, decisions, questions, ideas, and risks, each carrying a **live discussion
  thread**. Teammates reply in the browser; a file watcher wakes Claude, which answers
  into the same thread and keeps the board current.
- **"⚡ Answer these first" strip** — the board derives its most load-bearing open items
  from the roadmap's phase gates (a question gating an earlier phase, or more phases,
  ranks higher; any card can also carry a manual `impact:"reason"` flag). Anyone opening
  the board sees immediately which questions unblock the most.
- **Question-gated roadmap phases** — when a phase's blocking questions are all Decided,
  the board shows "gate clear" and Claude offers to generate the build spec.
- **Board-side creation** — "＋ New topic", "? Ask Claude" (Claude answers the thread
  directly), "＋ Add note" (parked thoughts with edit/delete/promote). File attachments
  on cards, replies, and notes become part of the project record.
- **LAN team access** — teammates on your network open the board in their browser;
  messages are attributed by machine name. A static artifact copy supports off-network
  copy-paste feedback.
- **Portfolio dashboard** — one page (port 4300) showing every registered board with
  online/presence/pending/last-activity.
- **Versioned template upgrades** — boards carry a template version; the bundled tools
  upgrade every registered board in place (backup + smoke-check, diverged boards are left
  untouched and reported), so improvements propagate to all projects automatically.

## Install

In Claude Code:

```
/plugin marketplace add Devtest-Dan/claude-planning-board
/plugin install planning-board@dan-tools
```

Then, inside any project: ask Claude to **"set up a planning board for this project"**.
Claude follows the skill's scaffold steps: copies the templates, picks a port, fills the
project content, registers the board, and starts the server.

## Prerequisites

- [Claude Code](https://claude.com/claude-code)
- Node.js 18+ (the board server, hooks, and tools are plain Node — no dependencies)
- Any OS runs the boards. The optional *start-everything-at-logon* recipe in the skill is
  Windows-specific (Startup-folder script, `netsh` firewall rules); on macOS/Linux use
  your platform's equivalent (launchd / systemd user unit) to run
  `tools/start-all-boards.mjs` at login, and open the chosen ports in your firewall for
  LAN teammates.

## How it works

Each project gets a `planning/` directory: `index.html` (the whole board — content,
styling, and logic in one file), `server.mjs` (zero-dependency HTTP server owning
`threads.json` / `topics.json` / `notes.json` and file uploads), and `board-hook.mjs`
(a Claude Code SessionStart hook that auto-starts the server and reports pending
threads). Claude answers threads by POSTing to the server as `"Claude"` and edits the
board file as decisions land, keeping IDs stable so threads survive edits.

Boards register in `~/.claude/planning-boards.json`; `tools/start-all-boards.mjs` reads
it, upgrades each board to the current template version, health-checks each port (a
stale server answering non-200 is killed and relaunched), and starts anything not
running — plus the portfolio dashboard.

## Updating

Update the plugin (`/plugin` → update, or re-add the marketplace) and your next logon
run of `start-all-boards.mjs` — or a manual `node tools/upgrade-board.mjs --all` —
upgrades every registered board in place. Upgrades only touch the board's generic
machinery, never your project's cards, sections, or threads.

## License

MIT
