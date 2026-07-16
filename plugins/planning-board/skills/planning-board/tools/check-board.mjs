// Runtime smoke-check for a planning board page. Parsing alone misses
// initialization-order bugs (TDZ, null derefs) that silently kill everything
// below the throwing line — this executes the page's top-level script against
// a permissive DOM stub and fails loudly on any error.
// Usage: node check-board.mjs <path-to-index.html>
import { readFileSync } from "node:fs";

const path = process.argv[2];
if (!path) { console.error("usage: node check-board.mjs <index.html>"); process.exit(2); }
const html = readFileSync(path, "utf8");
const m = html.match(/<script>([\s\S]*)<\/script>/);
if (!m) { console.error("FAIL: no <script> block found"); process.exit(1); }
const src = m[1].replace(/\{\{[^}]*\}\}/g, "X"); // tolerate template placeholders

function el() {
  const stubs = {
    classList: { toggle() {}, add() {}, remove() {}, contains: () => false },
    dataset: {}, style: {}, files: [],
  };
  return new Proxy(function () {}, {
    get(_t, p) {
      if (p in stubs) return stubs[p];
      if (p === "querySelectorAll") return () => [];
      if (["querySelector", "closest", "appendChild", "replaceWith", "createElement"].includes(p)) return () => el();
      if (["textContent", "innerHTML", "value", "placeholder", "id", "className"].includes(p)) return "";
      if (p === "hidden") return false;
      if (p === "length") return 0;
      if (p === Symbol.toPrimitive || p === "toString") return () => "";
      if (p === "then") return undefined; // never look like a thenable
      return () => el(); // any method call succeeds
    },
    set() { return true; },
    apply() { return el(); },
  });
}

const document = {
  getElementById: () => el(),
  querySelector: () => el(),
  querySelectorAll: () => [],
  createElement: () => el(),
  body: el(),
  addEventListener() {},
};
const shims = {
  document,
  window: { addEventListener() {} },
  localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
  IntersectionObserver: class { observe() {} disconnect() {} },
  fetch: () => Promise.reject(new Error("offline (stub)")),
  setInterval: () => 0,
  setTimeout: () => 0,
  clearTimeout() {},
  FileReader: class { readAsDataURL() {} },
  navigator: { clipboard: {} },
  location: { hostname: "localhost" },
  alert() {}, confirm: () => false, prompt: () => null,
};

try {
  // new Function over our own page's script is the point of this tool (a test
  // runner for first-party code) — src is never remote/untrusted input.
  const fn = new Function(...Object.keys(shims), `"use strict";\n${src}`);
  fn(...Object.values(shims));
  // give rejected-fetch async paths a tick; unhandled rejections are caught below
  process.on("unhandledRejection", e => {
    console.error("FAIL: unhandled rejection in async init:", e && e.message);
    process.exit(1);
  });
  setTimeout(() => { console.log("OK — top-level script executed cleanly"); }, 50);
} catch (e) {
  console.error("FAIL:", e && e.stack ? e.stack.split("\n").slice(0, 3).join("\n") : e);
  process.exit(1);
}
