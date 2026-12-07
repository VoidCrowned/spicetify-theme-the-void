// Unit tests for the pure helpers in theme/theme.js (run: node --test tests/).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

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
  assert.equal(s.bgUrl, "");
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

test("filterString", () => {
  assert.equal(core.filterString(core.DEFAULTS), "blur(15px) brightness(60%) contrast(100%) saturate(110%)");
  assert.equal(core.filterString(core.DEFAULTS, 7.5), "blur(7.5px) brightness(60%) contrast(100%) saturate(110%)");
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
  assert.equal(core.validateSettings({ hideNowPlaying: true }).hideNowPlaying, true);
  assert.equal(core.validateSettings({ hideNowPlaying: "yes" }).hideNowPlaying, false);
  assert.equal(core.validateSettings({ windowControls: 1 }).windowControls, false);
  assert.equal(core.validateSettings({ windowControls: true }).windowControls, true);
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
  // Hazy's data: URL backgrounds aren't carried over
  assert.equal(core.validateSettings(core.fromHazy(store({ UseCustomBackground: "true", "hazy:startupBg": "data:image/png;base64,x" }))).bgSource, "cover");
});
