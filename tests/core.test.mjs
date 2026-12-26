// Unit tests for the pure helpers in theme/theme.js (run: node --test tests/).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync, existsSync } from "node:fs";

const require = createRequire(import.meta.url);
const core = require("../theme/theme.js");

test("validateSettings: null gives the defaults", () => {
  assert.deepEqual(core.validateSettings(null), { ...core.DEFAULTS });
  assert.deepEqual(core.validateSettings([]), { ...core.DEFAULTS });
});

test("validateSettings: clamps, rounds and rejects bad values", () => {
  const s = core.validateSettings({
    blur: 99, brightness: -5, contrast: "120.6", saturation: "x", panelOpacity: null,
    bgSource: "nope", panels: "solid", accentSource: "background",
    bgUrl: "javascript:alert(1)", accentColour: "ABC",
  });
  assert.equal(s.blur, 50);
  assert.equal(core.validateSettings({ brightness: 250 }).brightness, 200);
  assert.equal(core.validateSettings({ brightness: 180 }).brightness, 180);
  assert.equal(s.brightness, 0);
  assert.equal(s.contrast, 121);
  assert.equal(s.saturation, core.DEFAULTS.saturation);
  assert.equal(s.panelOpacity, core.DEFAULTS.panelOpacity);
  assert.equal(s.bgSource, core.DEFAULTS.bgSource);
  assert.equal(s.panels, "solid");
  assert.equal(s.accentSource, "background");
  assert.equal(s.bgUrl, core.DEFAULTS.bgUrl);
  assert.equal(core.validateSettings({ bgUrl: " " }).bgUrl, "");
  assert.equal(s.accentColour, "#aabbcc");
});

test("validateSettings: keeps a valid https URL", () => {
  assert.equal(core.validateSettings({ bgUrl: " https://i.imgur.com/x.png " }).bgUrl, "https://i.imgur.com/x.png");
});

test("normaliseHex / hexToRgb / rgbToHex", () => {
  assert.equal(core.normaliseHex("#FFF"), "#ffffff");
  assert.equal(core.normaliseHex("12abEF"), "#12abef");
  assert.equal(core.normaliseHex("#12345"), null);
  assert.equal(core.normaliseHex(42), null);
  assert.deepEqual(core.hexToRgb("#ff8000"), [255, 128, 0]);
  assert.equal(core.rgbToHex(255.4, -3, 300), "#ff00ff");
});

test("hexToHsv / hsvToHex (colour picker, #85)", () => {
  for (const hex of ["#7a6be8", "#000000", "#ffffff", "#ff0000", "#00ff80", "#123456", "#808080"])
    assert.equal(core.hsvToHex(core.hexToHsv(hex)), hex);
  assert.deepEqual(core.hexToHsv("#ff0000"), { h: 0, s: 1, v: 1 });
  assert.equal(core.hexToHsv("#808080", 200).h, 200); // greys keep the hue they had
  assert.equal(core.hsvToHex({ h: 360, s: 1, v: 1 }), "#ff0000");
  assert.equal(core.hsvToHex({ h: 240, s: 1, v: 1 }), "#0000ff");
});

test("contrast and onAccent", () => {
  assert.equal(Math.round(core.contrastRatio("#000000", "#ffffff")), 21);
  assert.equal(core.onAccent("#ffff00"), "#000000");
  assert.equal(core.onAccent("#1a237e"), "#ffffff");
});

test("ensureReadable lightens dark colours and keeps bright ones", () => {
  assert.equal(core.ensureReadable("#ff8000"), "#ff8000");
  const fixed = core.ensureReadable("#200040");
  assert.ok(core.contrastRatio(fixed, "#121212") >= 3, fixed);
  assert.equal(core.ensureReadable("nope"), null);
});

function pixels(list) {
  // list of [r, g, b, count]
  const out = [];
  for (const [r, g, b, n, a = 255] of list) for (let i = 0; i < n; i++) out.push(r, g, b, a);
  return Uint8ClampedArray.from(out);
}

test("pickAccent prefers the dominant colourful colour", () => {
  const hex = core.pickAccent(pixels([[0, 0, 0, 500], [250, 250, 250, 300], [128, 128, 128, 200], [220, 40, 60, 80], [40, 200, 60, 30]]));
  assert.equal(hex, "#dc283c");
});

test("pickAccent falls back to greys, then null", () => {
  assert.equal(core.pickAccent(pixels([[0, 0, 0, 50], [120, 120, 120, 10]])), "#787878");
  assert.equal(core.pickAccent(pixels([[0, 0, 0, 50], [255, 255, 255, 10]])), null);
  assert.equal(core.pickAccent(pixels([[220, 40, 60, 10, 0]])), null); // transparent
});

test("coverRect covers the canvas plus padding and stays centred", () => {
  const r = core.coverRect(100, 100, 200, 100, 10);
  assert.ok(r.w >= 220 && r.h >= 120);
  assert.equal(Math.round(r.x + r.w / 2), 100);
  assert.equal(Math.round(r.y + r.h / 2), 50);
});

test("showsWhole / containRect: a square cover on a wide window is shown whole and centred (#89)", () => {
  assert.equal(core.showsWhole(640, 640, 1922 / 1050), true);
  assert.equal(core.showsWhole(1920, 1080, 1922 / 1050), false);
  assert.equal(core.showsWhole(1600, 1000, 1922 / 1050), false);
  // A wide picture in a small, squarer window fills it: no bands above and below (#109)
  assert.equal(core.showsWhole(1920, 1080, 887 / 764), false);
  assert.equal(core.showsWhole(1920, 1080, 1107 / 900), false);
  assert.equal(core.showsWhole(1920, 1080, 600 / 900), false);
  const r = core.containRect(640, 640, 1922, 1050);
  assert.deepEqual([r.w, r.h, r.y], [1050, 1050, 0]);
  assert.equal(r.x + r.w / 2, 961);
});

test("filterString", () => {
  assert.equal(core.filterString(core.DEFAULTS), "blur(0px) brightness(100%) contrast(100%) saturate(100%)");
  assert.equal(core.filterString({ ...core.DEFAULTS, blur: 15, brightness: 60, saturation: 110 }, 7.5), "blur(7.5px) brightness(60%) contrast(100%) saturate(110%)");
});

test("imageUrlFromSpotify", () => {
  assert.equal(core.imageUrlFromSpotify("spotify:image:ab67"), "https://i.scdn.co/image/ab67");
  assert.equal(core.imageUrlFromSpotify("https://x.y/z.png"), "https://x.y/z.png");
  assert.equal(core.imageUrlFromSpotify("file:///c:/x.png"), null);
  assert.equal(core.imageUrlFromSpotify(undefined), null);
});

test("frameStats", () => {
  assert.deepEqual(core.frameStats([]), { frames: 0 });
  const s = core.frameStats([16, 16, 16, 40]);
  assert.equal(s.frames, 4);
  assert.equal(s.over17ms, 1);
  assert.equal(s.over33ms, 1);
  assert.equal(s.max, 40);
});

test("validateSettings: switches only accept booleans", () => {
  assert.equal(core.validateSettings({ hideNowPlaying: false }).hideNowPlaying, false);
  assert.equal(core.validateSettings({ hideNowPlaying: "no" }).hideNowPlaying, core.DEFAULTS.hideNowPlaying);
  assert.equal(core.validateSettings({ windowControls: 0 }).windowControls, core.DEFAULTS.windowControls);
  assert.equal(core.validateSettings({ windowControls: false }).windowControls, false);
});

function store(obj) {
  return { getItem: (k) => (k in obj ? String(obj[k]) : null) };
}

test("fromHazy carries over Hazy's settings", () => {
  const s = core.validateSettings(core.fromHazy(store({
    UseCustomBackground: "true", "hazy:startupBg": "https://i.imgur.com/6ZdOEwl.png",
    UseCustomColor: "true", CustomColor: "#8a6fff", HideNowPlayingSidebar: "true",
    blurAmount: "0", contAmount: "100", satuAmount: "100", brightAmount: "150",
  })));
  assert.equal(s.bgSource, "custom");
  assert.equal(s.bgUrl, "https://i.imgur.com/6ZdOEwl.png");
  assert.equal(s.accentSource, "custom");
  assert.equal(s.accentColour, "#8a6fff");
  assert.equal(s.hideNowPlaying, true);
  assert.equal(s.blur, 0);
  assert.equal(s.brightness, 83);
});

test("fromHazy without Hazy gives the defaults", () => {
  assert.deepEqual(core.validateSettings(core.fromHazy(store({}))), { ...core.DEFAULTS });
  // Hazy's data: URL backgrounds aren't carried over: Hazy users keep the album cover
  assert.equal(core.validateSettings(core.fromHazy(store({ UseCustomBackground: "true", "hazy:startupBg": "data:image/png;base64,x" }))).bgSource, "cover");
});

test("presets: The Void is the custom image and accent, panels at 35 %, sidebar strip hidden, window controls on", () => {
  const d = core.PRESETS["the-void"];
  assert.equal(d.preset, "the-void");
  assert.equal(d.bgSource, "custom");
  assert.equal(d.bgUrl, "https://i.imgur.com/6ZdOEwl.png");
  assert.deepEqual([d.blur, d.brightness, d.contrast, d.saturation, d.panelOpacity], [0, 100, 100, 100, 35]);
  assert.equal(d.panels, "see-through");
  assert.equal(d.accentSource, "custom");
  assert.equal(d.accentColour, "#7a6be8");
  assert.equal(d.baseColour, "#0a0514");
  assert.equal(d.hideNowPlaying, true);
  assert.equal(d.windowControls, true);
  assert.ok(core.CHOICES.accentSource.includes("off"));
});

test("presets: Base is the first-start default, no background, accent off, plain black base", () => {
  const b = core.PRESETS.base;
  assert.equal(core.DEFAULTS, b);
  assert.equal(b.preset, "base");
  assert.equal(b.bgSource, "off");
  assert.equal(b.accentSource, "off");
  assert.equal(b.baseColour, "#0a0a0a");
});

test("presets: every preset shares The Void's values except background, accent and base colour", () => {
  const own = new Set(["preset", "bgSource", "accentSource", "accentColour", "baseColour", "saturation"]);
  const ref = core.PRESETS["the-void"];
  for (const p of Object.values(core.PRESETS)) {
    assert.deepEqual(Object.keys(p).sort(), Object.keys(ref).sort());
    for (const k of Object.keys(ref)) if (!own.has(k)) assert.deepEqual(p[k], ref[k], `${p.preset}.${k}`);
    assert.deepEqual(core.validateSettings(p), { ...p }, `${p.preset} is valid as it is`);
  }
});

test("presets: Greyscale and the colours (#105): The Void's image without colour, their accent and base", () => {
  const want = {
    greyscale: ["Greyscale", "#b3b3b3", "#0a0a0a"],
    red: ["Red", "#a0053f", "#140508"],
    green: ["Green", "#057a6c", "#05120a"],
    yellow: ["Yellow", "#ea8e05", "#121005"],
    blue: ["Blue", "#058dea", "#050a14"],
    purple: ["Purple", "#5d34ea", "#100514"],
    cyan: ["Cyan", "#05bcb9", "#051214"],
    white: ["White", "#ada4e9", "#121212"],
  };
  assert.deepEqual(Object.keys(core.PRESETS), ["base", "the-void", ...Object.keys(want)]);
  assert.deepEqual(Object.keys(core.PRESET_NAMES), Object.keys(core.PRESETS));
  for (const [id, [name, accent, base]] of Object.entries(want)) {
    const p = core.PRESETS[id];
    assert.equal(core.PRESET_NAMES[id], name);
    assert.deepEqual([p.preset, p.bgSource, p.bgUrl, p.saturation], [id, "custom", core.PRESETS["the-void"].bgUrl, 0], id);
    assert.deepEqual([p.accentSource, p.accentColour, p.baseColour], ["custom", accent, base], id);
  }
  // Every base colour is dark enough for white text
  for (const p of Object.values(core.PRESETS)) assert.ok(core.contrastRatio(p.baseColour, "#ffffff") >= 7, `${p.preset} base ${p.baseColour}`);
});

test("presetDefaults: Reset goes back to the selected preset, an unknown one to Base", () => {
  assert.deepEqual(core.presetDefaults("the-void"), { ...core.PRESETS["the-void"] });
  assert.deepEqual(core.presetDefaults("base"), { ...core.PRESETS.base });
  for (const bad of [undefined, "nope", "constructor", "__proto__"]) assert.deepEqual(core.presetDefaults(bad), { ...core.DEFAULTS });
});

test("validateSettings: missing keys come from the selected preset; base colour is a hex", () => {
  const v = core.validateSettings({ preset: "the-void", blur: 5 });
  assert.equal(v.blur, 5);
  assert.equal(v.bgSource, "custom");
  assert.equal(v.baseColour, "#0a0514");
  assert.equal(core.validateSettings({ preset: "the-void", baseColour: "123" }).baseColour, "#112233");
  assert.equal(core.validateSettings({ preset: "the-void", baseColour: "red" }).baseColour, "#0a0514");
  assert.equal(core.validateSettings({ preset: "nope" }).preset, "base");
});

test("fromSaved: settings saved before presets keep The Void; new ones keep their preset", () => {
  const old = { version: 1, bgSource: "cover", accentSource: "cover", panelOpacity: 50 };
  const s = core.fromSaved(old);
  assert.equal(s.preset, core.LEGACY_PRESET);
  assert.equal(s.preset, "the-void");
  assert.equal(s.baseColour, "#0a0514");
  assert.equal(s.bgSource, "cover");
  assert.equal(s.panelOpacity, 50);
  assert.equal(core.fromSaved({ preset: "base" }).preset, "base");
  assert.deepEqual(core.fromSaved(null), { ...core.DEFAULTS });
});

test("baseVars: Base gives color.ini's greys; every value is made from the base colour", () => {
  const b = core.baseVars("#0a0a0a");
  assert.equal(b["--void-base-rgb"], "10, 10, 10");
  for (const [k, v] of Object.entries({ main: "#0a0a0a", sidebar: "#0a0a0a", player: "#0a0a0a", "main-elevated": "#1a1a1a", card: "#1f1f1f", highlight: "#2a2a2a", "highlight-elevated": "#333333" }))
    assert.equal(b[`--spice-${k}`], v, k);
  assert.equal(b["--spice-rgb-main-elevated"], "26,26,26");
  const v = core.baseVars("#0a0514");
  assert.equal(v["--spice-main"], "#0a0514");
  assert.equal(v["--void-base-rgb"], "10, 5, 20");
  assert.notEqual(v["--spice-card"], b["--spice-card"]);
  assert.equal(core.baseVars("junk")["--spice-main"], core.DEFAULTS.baseColour);
  assert.equal(core.mixHex("#000000", "#ffffff", 0.5), "#808080");
});

test("fromHazy: any Hazy setting keeps Hazy's look (album cover background and accent)", () => {
  const s = core.validateSettings(core.fromHazy(store({ blurAmount: "10" })));
  assert.equal(s.bgSource, "cover");
  assert.equal(s.accentSource, "cover");
});

test("formatReport: summary line, failed checks with element and detail, bench line", () => {
  const text = core.formatReport({
    summary: "29/31 passed",
    failed: [
      { id: "play button has the accent background", ok: false, element: "button.main-playButton", detail: "rgb(0, 0, 0)" },
      { id: "background drawn", ok: false, detail: { drawn: false } },
      { id: "no Hazy settings button", ok: false },
    ],
    bench: {
      void: { fps: 60, p95: 17.1 },
      gpuScroll: { fps: 59.8, p95: 17.4 },
      solid: { error: "x" },
      voidOff: { fps: 60, p95: 16.9 },
    },
    results: [],
  });
  assert.deepEqual(text.split("\n"), [
    `[void] ${core.VERSION} self-test: 29/31 passed`,
    "✗ play button has the accent background [button.main-playButton]: rgb(0, 0, 0)",
    '✗ background drawn: {"drawn":false}',
    "✗ no Hazy settings button",
    "bench (fps/p95 ms): void 60/17.1 · gpuScroll 59.8/17.4 · solid x · voidOff 60/16.9",
  ]);
});

test("formatReport: all passed, no bench gives one line; bench error is shown", () => {
  assert.equal(core.formatReport({ summary: "31/31 passed", failed: [] }), `[void] ${core.VERSION} self-test: 31/31 passed`);
  assert.equal(
    core.formatReport({ summary: "1/1 passed", failed: [], bench: { error: "main view scroll container not found" } }),
    `[void] ${core.VERSION} self-test: 1/1 passed\nbench: main view scroll container not found`,
  );
});

test("formatReport: audit lines show opacity and inline colours in the main view", () => {
  const text = core.formatReport({
    summary: "1/1 passed",
    failed: [],
    audit: {
      npvInsideRightSidebar: null,
      count: 1,
      other: [{ root: "mainView", el: "section.x", colour: "rgb(255, 255, 255)", opacity: 0.1, n: 1, hint: "" }],
      inline: [
        { root: "mainView", el: "div.top", colour: "rgb(40, 40, 40)", hint: "div[data-testid=\"top\"]" },
        { root: "navBar", el: "div.skip", colour: "rgb(1, 1, 1)", hint: "" },
      ],
    },
  });
  assert.equal(
    text.split("\n").slice(1).join("\n"),
    [
      "audit: 1 surfaces in other colours",
      "  mainView section.x rgb(255, 255, 255) at opacity 0.1",
      "inline colours (Spotify sets these; usually artwork colours): 1",
      '  mainView div.top rgb(40, 40, 40) ← div[data-testid="top"]',
    ].join("\n"),
  );
});

test("clampInt: number field text → whole number in range, or null", () => {
  assert.equal(core.clampInt("25", 0, 50), 25);
  assert.equal(core.clampInt("99", 0, 50), 50);
  assert.equal(core.clampInt("-3", 0, 50), 0);
  assert.equal(core.clampInt("12.6", 0, 50), 13);
  assert.equal(core.clampInt("", 0, 50), null);
  assert.equal(core.clampInt("  ", 0, 50), null);
  assert.equal(core.clampInt("-", 0, 50), null);
  assert.equal(core.clampInt("abc", 0, 50), null);
});

test("parseCssColour: rgb, rgba and color(srgb …) from color-mix", () => {
  assert.deepEqual(core.parseCssColour("rgb(1, 2, 3)"), [1, 2, 3, 1]);
  assert.deepEqual(core.parseCssColour("rgba(1, 2, 3, 0.1)"), [1, 2, 3, 0.1]);
  const c = core.parseCssColour("color(srgb 0.5 0 1 / 0.1)");
  assert.deepEqual(c.map((x) => Math.round(x * 10) / 10), [127.5, 0, 255, 0.1]);
  assert.equal(core.parseCssColour("transparent"), null);
  assert.equal(core.parseCssColour(null), null);
});

test("isSettingsRule: keeps the settings window's rules, not the theme's body classes", () => {
  assert.equal(core.isSettingsRule(".void-settings"), true);
  assert.equal(core.isSettingsRule(".void-seg button:hover:not([aria-checked=\"true\"])"), true);
  assert.equal(core.isSettingsRule(":root"), true);
  assert.equal(core.isSettingsRule(".void-bg"), false);
  assert.equal(core.isSettingsRule(".void-bg.void-bg-shown"), false);
  assert.equal(core.isSettingsRule("body.void-solid"), false);
  assert.equal(core.isSettingsRule("body.void-hide-npv .Root__right-sidebar"), false);
  assert.equal(core.isSettingsRule(".Root__main-view"), false);
  assert.equal(core.isSettingsRule(undefined), false);
});

test("parseCssColour: oklab and oklch from Chromium's color-mix (#110)", () => {
  const near = (c, want) => c.slice(0, 3).every((v, i) => Math.abs(v - want[i]) <= 2) && Math.abs(c[3] - want[3]) < 0.001;
  assert.ok(near(core.parseCssColour("oklab(0.604633 0.0472282 -0.175937 / 0.15)"), [122, 107, 232, 0.15]));
  assert.ok(near(core.parseCssColour("oklab(1 0 0)"), [255, 255, 255, 1]));
  assert.ok(near(core.parseCssColour("oklab(0 0 0 / 0.3)"), [0, 0, 0, 0.3]));
  assert.ok(near(core.parseCssColour("oklch(0.627955 0.257683 29.2339)"), [255, 0, 0, 1]));
  assert.ok(near(core.parseCssColour("oklab(60.4633% 11.8% -43.98% / 0.3)"), [122, 107, 232, 0.3]));
  assert.equal(core.isAccentAt("oklab(0.604633 0.0472282 -0.175937 / 0.15)", "#7a6be8", 0.15), true);
  assert.equal(core.isAccentAt("oklab(0.604633 0.0472281 -0.175937 / 0.3)", "#7a6be8", 0.3), true);
});

test("isAccentAt: colour and opacity match within tolerance", () => {
  assert.equal(core.isAccentAt("color(srgb 0.5137 0.4471 0.9922 / 0.1)", "#8372fd", 0.1), true);
  assert.equal(core.isAccentAt("rgba(131, 114, 253, 0.5)", "#8372fd", 0.5), true);
  assert.equal(core.isAccentAt("rgba(131, 114, 253, 0.5)", "#8372fd", 0.1), false);
  assert.equal(core.isAccentAt("rgba(0, 0, 0, 0)", "#8372fd", 0.1), false);
});

test("equaliserSvg: four animated bars in the given colour", () => {
  const svg = core.equaliserSvg("#8372FD");
  assert.match(svg, /^<svg xmlns="http:\/\/www.w3.org\/2000\/svg"/);
  assert.equal((svg.match(/<rect /g) || []).length, 4);
  assert.equal((svg.match(/fill="#8372fd"/g) || []).length, 4);
  assert.match(svg, /attributeName="y" values="12;4;10;2;12"/);
  assert.match(core.equaliserSvg("nope"), /fill="#ffffff"/);
});

test("textOnAccent: white-ish on mid and dark accents, black on light ones", () => {
  assert.equal(core.textOnAccent("#8c7cff"), "#f5f5f5"); // The Void's purple
  assert.equal(core.textOnAccent("#e91e63"), "#f5f5f5");
  assert.equal(core.textOnAccent("#1ed760"), "#000000"); // Spotify green
  assert.equal(core.textOnAccent("#ffd166"), "#000000");
  assert.equal(core.textOnAccent("#4ecdc4"), "#000000");
});

test("classifyPaint: clear, accent, The Void's own colours, other", () => {
  const own = { card: "rgba(0, 0, 0, 0.3)", elevated: "rgba(10, 10, 10, 0.95)" };
  assert.equal(core.classifyPaint("rgba(0, 0, 0, 0)", "#8c7cff", own), "clear");
  assert.equal(core.classifyPaint("color(srgb 0.549 0.486 1 / 0.1)", "#8c7cff", own), "accent");
  assert.equal(core.classifyPaint("rgb(140, 124, 255)", "#8c7cff", own), "accent");
  assert.equal(core.classifyPaint("rgba(0, 0, 0, 0.3)", "#8c7cff", own), "card");
  assert.equal(core.classifyPaint("rgba(10, 10, 10, 0.95)", "#8c7cff", own), "elevated");
  assert.equal(core.classifyPaint("rgb(18, 18, 18)", "#8c7cff", own), "other");
  assert.equal(core.classifyPaint("rgba(255, 255, 255, 0.1)", "#8c7cff", own), "other");
  assert.equal(core.classifyPaint("rgba(0, 0, 0, 0.6)", undefined, own), "other");
});

test("formatReport: audit lines with count, hint and the Now Playing placement", () => {
  const text = core.formatReport({
    summary: "1/1 passed",
    failed: [],
    audit: {
      count: 2,
      npvInsideRightSidebar: false,
      other: [
        { root: "rightSidebar", el: "div.abc::before", colour: "rgb(18, 18, 18)", n: 1, hint: ".main-x (2 up)" },
        { root: "nowPlaying", el: "div.def", colour: "rgba(255, 255, 255, 0.1)", n: 3, hint: "" },
      ],
    },
  });
  assert.deepEqual(text.split("\n").slice(1), [
    "audit: 2 surfaces in other colours · Now Playing inside right sidebar: no",
    "  rightSidebar div.abc::before rgb(18, 18, 18) ← .main-x (2 up)",
    "  nowPlaying div.def rgba(255, 255, 255, 0.1) ×3",
  ]);
});

test("closesOnEscape: Escape closes the settings window, other keys and handled presses don't (#82)", () => {
  assert.equal(core.closesOnEscape({ key: "Escape" }), true);
  assert.equal(core.closesOnEscape({ key: "Enter" }), false);
  assert.equal(core.closesOnEscape({ key: "Escape", repeat: true }), false);
  assert.equal(core.closesOnEscape({ key: "Escape", isComposing: true }), false);
  assert.equal(core.closesOnEscape({ key: "Escape", defaultPrevented: true }), false);
  assert.equal(core.closesOnEscape(null), false);
});

test("saved themes: stored list is cleaned; presetDefaults, names and Reset know them (#121)", () => {
  const list = core.setUserThemes([
    { id: "abc", name: "  My   look ", settings: { accentColour: "#FF0000", blur: 999, preset: "red" } },
    { id: "abc", name: "Duplicate id", settings: {} },
    { id: "Bad id!", name: "Bad", settings: {} },
    { id: "noname", name: "   ", settings: {} },
    null,
  ]);
  assert.deepEqual(list.map((t) => [t.id, t.name]), [["abc", "My look"]]);
  assert.equal(list[0].settings.preset, undefined);
  assert.equal(list[0].settings.blur, core.LIMITS.blur[1]);
  assert.equal(core.themeName("user:abc"), "My look");
  assert.equal(core.themeName("red"), "Red");
  assert.equal(core.themeName("user:gone"), null);
  const d = core.presetDefaults("user:abc");
  assert.equal(d.preset, "user:abc");
  assert.equal(d.accentColour, "#ff0000");
  assert.equal(core.validateSettings({ preset: "user:abc" }).accentColour, "#ff0000");
  // A deleted theme: the values stay, the preset becomes Base
  assert.equal(core.validateSettings({ ...d, preset: "user:gone" }).preset, "base");
  assert.equal(core.validateSettings({ ...d, preset: "user:gone" }).accentColour, "#ff0000");
  assert.equal(core.setUserThemes("nonsense").length, 0);
  const many = Array.from({ length: 30 }, (_, i) => ({ id: `t${i}`, name: `T${i}`, settings: {} }));
  assert.equal(core.setUserThemes(many).length, core.THEMES_MAX);
  core.setUserThemes([]);
});

test("uniqueName: free names stay, taken ones get (2), (3)…, always within the limit (#121)", () => {
  assert.equal(core.uniqueName("Night", ["Day"]), "Night");
  assert.equal(core.uniqueName("night", ["Night", "Night (2)"]), "night (3)");
  assert.equal(core.uniqueName("   ", []), "Theme");
  const long = "x".repeat(40);
  const u = core.uniqueName(long, ["x".repeat(30)]);
  assert.ok(u.length <= core.THEME_NAME_MAX && u.endsWith(" (2)"), u);
});

test("themeToText / themeFromText: round trip; anything else is not a theme (#121)", () => {
  const values = core.presetDefaults("purple");
  const back = core.themeFromText(core.themeToText("Purple night", values));
  assert.equal(back.name, "Purple night");
  assert.ok(core.sameValues(back.settings, values));
  assert.equal(JSON.parse(core.themeToText("x", values)).settings.preset, undefined);
  for (const bad of ["", "nope", "[]", "{}", '{"voidTheme":2,"settings":{}}', '{"voidTheme":1,"settings":[]}', null])
    assert.equal(core.themeFromText(bad), null, String(bad));
  const clamped = core.themeFromText('{"voidTheme":1,"settings":{"blur":-5,"accentColour":"red","bgUrl":"javascript:x"}}');
  assert.equal(clamped.name, "Imported theme");
  assert.equal(clamped.settings.blur, 0);
  assert.equal(clamped.settings.accentColour, core.PRESETS.base.accentColour);
  assert.equal(clamped.settings.bgUrl, core.PRESETS.base.bgUrl);
  assert.ok(!core.sameValues(values, core.presetDefaults("red")));
});

test("saved themes remember the preset they came from; Reset goes there; new names are Preset N (#121)", () => {
  core.setUserThemes([
    { id: "a", name: "A", from: "red", settings: {} },
    { id: "b", name: "B", from: "nonsense", settings: {} },
    { id: "c", name: "C", settings: {} },
  ]);
  assert.deepEqual(core.getUserThemes().map((t) => t.from), ["red", "base", "base"]);
  assert.equal(core.resetPreset("user:a"), "red");
  assert.equal(core.resetPreset("user:b"), "base");
  assert.equal(core.resetPreset("blue"), "blue");
  assert.equal(core.resetPreset("user:gone"), "base");
  assert.equal(core.nextThemeName([]), "Preset 1");
  assert.equal(core.nextThemeName(["Preset 1", "preset 2", "Preset 4"]), "Preset 3");
  core.setUserThemes([]);
});

test("installedBy: by hand (Themes folder) or from Marketplace (manifest name) (#124)", () => {
  assert.equal(core.installedBy("the-void"), "hand");
  assert.equal(core.installedBy("The Void"), "marketplace");
  assert.equal(core.installedBy("marketplace"), null);
  assert.equal(core.installedBy(undefined), null);
});

test("cssVersion: --void-version as computed → the version, or null (#124)", () => {
  assert.equal(core.cssVersion('"1.10.0"'), "1.10.0");
  assert.equal(core.cssVersion(' "1.10.0" '), "1.10.0");
  assert.equal(core.cssVersion("'2.0.1'"), "2.0.1");
  assert.equal(core.cssVersion(""), null);
  assert.equal(core.cssVersion("1.10"), null);
});

test("user.css and theme.js carry the same version (#124)", () => {
  const css = readFileSync(new URL("../theme/user.css", import.meta.url), "utf8");
  const m = /--void-version:\s*([^;]+);/.exec(css);
  assert.ok(m, "user.css has --void-version");
  assert.equal(core.cssVersion(m[1]), core.VERSION);
});

test("manifest.json: Marketplace's fields point at the theme's files (#124)", () => {
  const root = new URL("../", import.meta.url);
  const manifest = JSON.parse(readFileSync(new URL("manifest.json", root), "utf8"));
  assert.equal(manifest.name, core.MARKETPLACE_NAME);
  assert.ok(manifest.description.length > 20);
  for (const key of ["readme", "usercss", "schemes"]) assert.ok(existsSync(new URL(manifest[key], root)), `${key}: ${manifest[key]}`);
  assert.match(manifest.preview, /^docs\/[\w-]+\.png$/);
  assert.deepEqual(manifest.include, ["https://cdn.jsdelivr.net/gh/VoidCrowned/spicetify-theme-the-void@main/theme/theme.js"]);
});

test("manifest.json: the preview image exists (#124)", () => {
  const root = new URL("../", import.meta.url);
  const manifest = JSON.parse(readFileSync(new URL("manifest.json", root), "utf8"));
  assert.ok(existsSync(new URL(manifest.preview, root)), manifest.preview);
});

test("user.css styles every Gradient Bars theme class (#141)", () => {
  // The classes the Gradient Bars settings window offers themes (its README, "For theme authors")
  const classes = ["button", "chip", "segments", "segment", "field", "text-button", "icon-button", "popover", "menu-item"]
    .map((name) => `gradient-bars-${name}`);
  const css = readFileSync(new URL("../theme/user.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const missing = classes.filter((c) => !new RegExp(`\\.${c}(?![\\w-])[^{]*\\{`).test(css));
  assert.deepEqual(missing, []);
  assert.match(css, /\.gradient-bars-button\.gradient-bars-danger\s*\{/);
});

test("Connect bar text: no !important, so Gradient Connect Bar's text colour wins (#143)", () => {
  const css = readFileSync(new URL("../theme/user.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, sel, body]) => ({ sel: sel.trim(), body }));
  const forced = rules.filter((r) => /--(text|essential)-base:[^;]*!important/.test(r.body) && r.sel.includes("encore-bright-accent-set"));
  for (const r of forced) {
    for (const part of r.sel.split(/,\s*(?![^()]*\))/)) {
      assert.ok(/:not\(\[data-testid="now-playing-bar"\] > \*\)|Root__(nav-bar|right-sidebar|main-view)/.test(part), `reaches the Connect bar: ${part}`);
    }
  }
  const bar = rules.find((r) => r.sel === '[data-testid="now-playing-bar"] > .encore-bright-accent-set');
  assert.ok(bar, "no rule for the Connect bar");
  assert.match(bar.body, /--text-base:\s*var\(--void-on-accent\);/);
  assert.doesNotMatch(bar.body, /!important/);
});

test("Your Library: the opened row's colour sits on the indented box, pressed rows don't grow (#146)", () => {
  const css = readFileSync(new URL("../theme/user.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, sel, body]) => ({ sel: sel.trim(), body }));
  const item = rules.filter((r) => /^\.main-yourLibraryX-listItem\[aria-selected="true"\](:is\([^)]*\))?$/.test(r.sel) && /background-color/.test(r.body));
  assert.ok(item.length, "no rule for the opened item");
  for (const r of item) assert.match(r.body, /background-color:\s*transparent !important/);
  const box = rules.find((r) => r.sel.startsWith('.main-yourLibraryX-listItem[aria-selected="true"] :is([class*="legacy-box"]'));
  assert.match(box?.body ?? "", /background-color:\s*var\(--void-soft-active\) !important/);
  const press = rules.find((r) => r.sel === '.main-yourLibraryX-listItem [class*="legacy-box"]');
  assert.match(press?.body ?? "", /--bg-inset-change-press:\s*0px/);
});
