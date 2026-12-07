#!/usr/bin/env node
// The Void's performance rules, checked on theme/user.css and theme/theme.js.
// These rules are what keep scrolling as smooth as plain Spotify:
//   CSS: no backdrop-filter, no mask-image (incl. -webkit-mask), no filter: blur(),
//        unless a "/* lint-allow: <reason> */" comment sits in the 3 lines above;
//        no *:has(), at most MAX_HAS :has() and each one explained by a
//        "/* has: <reason> */" comment in the 3 lines above it.
//   JS:  no scroll or wheel listeners, no onscroll; requestAnimationFrame only on a
//        line marked "// lint-allow: selftest"; :root (document.documentElement.style)
//        is written in exactly one place (setRootVars).
// Usage: node scripts/lint.mjs [--self-test]   prints JSON, exits 1 on a problem.
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

export const MAX_HAS = 5;

// Blank out /* … */ comments but keep line breaks, so line numbers stay right.
function stripCssComments(text) {
  return text.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "));
}

export function lintCss(text) {
  const problems = [];
  const raw = text.split("\n");
  const code = stripCssComments(text).split("\n");
  let hasCount = 0;
  code.forEach((line, i) => {
    const at = `user.css:${i + 1}`;
    const allowed = /\/\*\s*lint-allow:/.test(raw.slice(Math.max(0, i - 3), i + 1).join("\n"));
    if (!allowed && /backdrop-filter\s*:/.test(line)) problems.push(`${at}: backdrop-filter`);
    if (!allowed && /(^|[^-\w])(-webkit-)?mask(-image)?\s*:/.test(line)) problems.push(`${at}: mask`);
    if (!allowed && /(^|[^-\w])filter\s*:[^;]*blur\(/.test(line)) problems.push(`${at}: filter: blur()`);
    if (/\*\s*:has\(/.test(line)) problems.push(`${at}: *:has()`);
    const n = (line.match(/:has\(/g) || []).length;
    if (n) {
      hasCount += n;
      const before = raw.slice(Math.max(0, i - 3), i + 1).join("\n");
      if (!/\/\*\s*has:/.test(before)) problems.push(`${at}: :has() without a "/* has: … */" comment`);
    }
  });
  if (hasCount > MAX_HAS) problems.push(`user.css: ${hasCount} :has() (max ${MAX_HAS})`);
  return { problems, hasCount };
}

export function lintJs(text) {
  const problems = [];
  let rootWrites = 0;
  text.split("\n").forEach((line, i) => {
    const at = `theme.js:${i + 1}`;
    const code = line.replace(/\/\/.*$/, "");
    if (/addEventListener\(\s*["'`](scroll|wheel|mousewheel)["'`]/.test(code)) problems.push(`${at}: scroll/wheel listener`);
    if (/\.onscroll\s*=/.test(code)) problems.push(`${at}: onscroll`);
    if (/requestAnimationFrame\s*\(/.test(code) && !/\/\/\s*lint-allow:\s*selftest/.test(line))
      problems.push(`${at}: requestAnimationFrame outside the self-test`);
    if (/documentElement\.style\b/.test(code)) rootWrites++;
  });
  if (rootWrites !== 1) problems.push(`theme.js: document.documentElement.style used ${rootWrites} times (must be exactly once, in setRootVars)`);
  return { problems, rootWrites };
}

function selfTest() {
  const cases = [
    ["backdrop-filter is caught", lintCss(".a { backdrop-filter: blur(2px); }").problems.length === 1],
    ["lint-allow comment permits it", lintCss("/* lint-allow: tiny strip */\n.a { backdrop-filter: blur(2px); }").problems.length === 0],
    ["lint-allow only reaches 3 lines", lintCss("/* lint-allow: x */\n\n\n\n.a { backdrop-filter: blur(2px); }").problems.length === 1],
    ["mask-image is caught", lintCss(".a { mask-image: none; }").problems.length === 1],
    ["-webkit-mask is caught", lintCss(".a { -webkit-mask: none; }").problems.length === 1],
    ["filter: blur() is caught", lintCss(".a { filter: blur(3px); }").problems.length === 1],
    ["filter: brightness() is fine", lintCss(".a { filter: brightness(1.2); }").problems.length === 0],
    ["commented-out rules are ignored", lintCss("/* .a { backdrop-filter: blur(2px); } */").problems.length === 0],
    ["*:has() is caught", lintCss("/* has: x */\n*:has(> .a) {}").problems.some((p) => p.includes("*:has()"))],
    [":has() without reason is caught", lintCss(".a:has(.b) {}").problems.length === 1],
    [":has() with reason passes", lintCss("/* has: needed */\n.a:has(.b) {}").problems.length === 0],
    ["too many :has() is caught", lintCss(Array(6).fill("/* has: x */\n.a:has(.b) {}").join("\n")).problems.length === 1],
    ["scroll listener is caught", lintJs('x.addEventListener("scroll", f);\ndocument.documentElement.style').problems.length === 1],
    ["wheel listener is caught", lintJs("x.addEventListener('wheel', f);\ndocument.documentElement.style").problems.length === 1],
    ["rAF is caught", lintJs("requestAnimationFrame(f);\ndocument.documentElement.style").problems.length === 1],
    ["marked rAF passes", lintJs("requestAnimationFrame(f); // lint-allow: selftest\ndocument.documentElement.style").problems.length === 0],
    ["second :root write is caught", lintJs("document.documentElement.style;\ndocument.documentElement.style").problems.length === 1],
  ];
  const failed = cases.filter(([, ok]) => !ok).map(([name]) => name);
  console.log(JSON.stringify({ lint: "self-test", ok: !failed.length, passed: cases.length - failed.length, total: cases.length, failed }));
  return !failed.length;
}

function main() {
  const root = join(dirname(fileURLToPath(import.meta.url)), "..");
  const css = join(root, "theme/user.css");
  const js = join(root, "theme/theme.js");
  const result = { lint: "void", files: [], problems: [] };
  if (existsSync(css)) {
    const r = lintCss(readFileSync(css, "utf8"));
    result.files.push("theme/user.css");
    result.hasCount = r.hasCount;
    result.problems.push(...r.problems);
  }
  if (existsSync(js)) {
    result.files.push("theme/theme.js");
    result.problems.push(...lintJs(readFileSync(js, "utf8")).problems);
  }
  result.ok = !result.problems.length;
  console.log(JSON.stringify(result));
  return result.ok;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exit((process.argv.includes("--self-test") ? selfTest() : main()) ? 0 : 1);
}
