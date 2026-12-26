// The Void: a lightweight Spicetify theme (theme.js: needs inject_theme_js = 1 when installed
// by hand; Spicetify Marketplace loads it through jsDelivr, see manifest.json).
// Nothing in here runs while you scroll: the background is drawn once into a canvas,
// and :root is written only when the song or a setting changes (setRootVars).
// The pure helpers at the top are exported for the unit tests (tests/*.test.mjs).
(function voidTheme() {
  "use strict";

  const VERSION = "1.11.1";

  // ---------- Settings ----------
  // Presets (#57, #87): every preset shares these values and sets its own background,
  // accent and base colour (the colour every black surface is made from).
  const SHARED = Object.freeze({
    version: 1,
    bgUrl: "https://i.imgur.com/6ZdOEwl.png", // The Void's own background
    blur: 0, // px
    brightness: 100, // %
    contrast: 100, // %
    saturation: 100, // %
    panels: "see-through", // see-through | solid
    panelOpacity: 35, // %
    accentColour: "#7a6be8",
    hideNowPlaying: true, // hide the collapsed now-playing sidebar
    windowControls: true, // brighten the strip behind Windows' window buttons
  });

  const PRESETS = Object.freeze({
    // What a new installation shows: no background image, Spotify's green, plain black.
    base: Object.freeze({ ...SHARED, preset: "base", bgSource: "off", accentSource: "off", baseColour: "#0a0a0a" }),
    // The Void's own look: its background image, a violet accent and a violet-black base.
    "the-void": Object.freeze({ ...SHARED, preset: "the-void", bgSource: "custom", accentSource: "custom", baseColour: "#0a0514" }),
    // Greyscale and the colours (#105): The Void's image without colour (the see-through panels
    // in the base colour tint it), an accent from the void palette, a near-black tint as base.
    ...Object.fromEntries(
      [
        ["greyscale", "#b3b3b3", "#0a0a0a"],
        ["red", "#a0053f", "#140508"],
        ["green", "#057a6c", "#05120a"],
        ["yellow", "#ea8e05", "#121005"],
        ["blue", "#058dea", "#050a14"],
        ["purple", "#5d34ea", "#100514"],
        ["cyan", "#05bcb9", "#051214"],
        ["white", "#ada4e9", "#121212"],
      ].map(([preset, accentColour, baseColour]) => [
        preset,
        Object.freeze({ ...SHARED, preset, bgSource: "custom", accentSource: "custom", accentColour, baseColour, saturation: 0 }),
      ]),
    ),
  });
  const PRESET_NAMES = Object.freeze({
    base: "Base",
    "the-void": "The Void",
    greyscale: "Greyscale",
    red: "Red",
    green: "Green",
    yellow: "Yellow",
    blue: "Blue",
    purple: "Purple",
    cyan: "Cyan",
    white: "White",
  });

  const DEFAULTS = PRESETS.base; // first start
  const LEGACY_PRESET = "the-void"; // saved settings from before presets (1.6 and earlier) keep their look

  const SPOTIFY_GREEN = "#1ed760"; // the accent while accent source is off

  const SWITCHES = Object.freeze(["hideNowPlaying", "windowControls"]);

  const LIMITS = Object.freeze({
    blur: [0, 50],
    brightness: [0, 200],
    contrast: [0, 200],
    saturation: [0, 200],
    panelOpacity: [0, 100],
  });

  const CHOICES = Object.freeze({
    bgSource: ["cover", "custom", "off"],
    panels: ["see-through", "solid"],
    accentSource: ["off", "cover", "background", "custom"],
  });

  // Any input → a complete, valid settings object. Invalid or missing keys fall back to the
  // preset's values (Base when the preset is missing or unknown).
  function validateSettings(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ...DEFAULTS };
    const out = presetDefaults(raw.preset);
    for (const [key, [min, max]] of Object.entries(LIMITS)) {
      const n = Number(raw[key]);
      if (raw[key] !== null && raw[key] !== "" && Number.isFinite(n)) out[key] = Math.min(max, Math.max(min, Math.round(n)));
    }
    for (const [key, allowed] of Object.entries(CHOICES)) {
      if (allowed.includes(raw[key])) out[key] = raw[key];
    }
    // A valid http(s) URL is kept, a cleared field stays empty, anything else gets the default.
    if (typeof raw.bgUrl === "string" && (isHttpUrl(raw.bgUrl.trim()) || raw.bgUrl.trim() === "")) out.bgUrl = raw.bgUrl.trim();
    const hex = normaliseHex(raw.accentColour);
    if (hex) out.accentColour = hex;
    const base = normaliseHex(raw.baseColour);
    if (base) out.baseColour = base;
    for (const key of SWITCHES) if (typeof raw[key] === "boolean") out[key] = raw[key];
    return out;
  }

  // Saved settings → settings. Saved before presets (1.6 and earlier, no `preset`): that was
  // The Void's look, so it stays The Void (#87).
  function fromSaved(raw) {
    const legacy = raw && typeof raw === "object" && !Array.isArray(raw) && !("preset" in raw);
    return validateSettings(legacy ? { ...raw, preset: LEGACY_PRESET } : raw);
  }

  // A preset's own values (Reset, #87): a built-in preset, a saved theme (#121), else Base.
  function presetDefaults(id) {
    if (Object.hasOwn(PRESETS, id)) return { ...PRESETS[id] };
    const theme = typeof id === "string" && id.startsWith(USER_PREFIX) && userThemes.find((t) => USER_PREFIX + t.id === id);
    return theme ? { ...theme.settings, preset: id } : { ...DEFAULTS };
  }

  // ---------- Saved themes (#121) ----------
  // Saved as a list of { id, name, from, settings }; a saved theme's preset id is "user:<id>",
  // `from` is the built-in preset it was saved from (Reset returns there).
  const USER_PREFIX = "user:";
  const THEME_NAME_MAX = 30;
  const THEMES_MAX = 20;
  let userThemes = [];

  // A theme's values without its preset id: checked like saved settings (on Base's values).
  const themeValues = (raw) => {
    const { preset: _preset, ...values } = validateSettings({ ...(raw && typeof raw === "object" ? raw : {}), preset: "base" });
    return values;
  };
  const cleanName = (name) => (typeof name === "string" ? name.replace(/\s+/g, " ").trim().slice(0, THEME_NAME_MAX).trim() : "");

  // Stored list → a clean list: valid ids and names, each id once, at most THEMES_MAX.
  function validateThemes(raw) {
    if (!Array.isArray(raw)) return [];
    const out = [];
    for (const t of raw) {
      if (out.length >= THEMES_MAX) break;
      const name = cleanName(t?.name);
      if (!t || typeof t.id !== "string" || !/^[a-z0-9]{1,16}$/.test(t.id) || !name || out.some((o) => o.id === t.id)) continue;
      out.push({ id: t.id, name, from: Object.hasOwn(PRESETS, t.from) ? t.from : "base", settings: themeValues(t.settings) });
    }
    return out;
  }

  // The saved themes presetDefaults and themeName know about; returns the clean list.
  function setUserThemes(raw) {
    userThemes = validateThemes(raw);
    return userThemes;
  }

  const getUserThemes = () => userThemes;

  // A preset's or saved theme's name; null for an unknown id.
  function themeName(id) {
    if (Object.hasOwn(PRESET_NAMES, id)) return PRESET_NAMES[id];
    return userThemes.find((t) => USER_PREFIX + t.id === id)?.name ?? null;
  }

  // Where Reset goes: a built-in preset itself, a saved theme the preset it was saved from.
  function resetPreset(id) {
    if (Object.hasOwn(PRESETS, id)) return id;
    return userThemes.find((t) => USER_PREFIX + t.id === id)?.from ?? "base";
  }

  // A new saved theme's name: "Preset N", the lowest N not taken (case ignored).
  function nextThemeName(taken) {
    const used = new Set(taken.map((n) => n.toLowerCase()));
    let n = 1;
    while (used.has(`preset ${n}`)) n++;
    return `Preset ${n}`;
  }

  // "Name", or "Name (2)", "Name (3)", … when taken (case ignored); always within THEME_NAME_MAX.
  function uniqueName(name, taken) {
    const base = cleanName(name) || "Theme";
    const used = new Set(taken.map((n) => n.toLowerCase()));
    if (!used.has(base.toLowerCase())) return base;
    for (let i = 2; ; i++) {
      const suffix = ` (${i})`;
      const candidate = base.slice(0, THEME_NAME_MAX - suffix.length).trim() + suffix;
      if (!used.has(candidate.toLowerCase())) return candidate;
    }
  }

  // A theme as text to share (export) and back (import). Text that isn't a theme gives null.
  function themeToText(name, values) {
    return JSON.stringify({ voidTheme: 1, name: cleanName(name) || "Theme", settings: themeValues(values) });
  }

  function themeFromText(text) {
    let raw;
    try {
      raw = JSON.parse(String(text ?? "").trim());
    } catch {
      return null;
    }
    if (!raw || raw.voidTheme !== 1 || !raw.settings || typeof raw.settings !== "object" || Array.isArray(raw.settings)) return null;
    return { name: cleanName(raw.name) || "Imported theme", settings: themeValues(raw.settings) };
  }

  // Same look: every value but the preset id is equal
  function sameValues(a, b) {
    return JSON.stringify(themeValues(a)) === JSON.stringify(themeValues(b));
  }

  // #124: how The Void is installed, from Spicetify.Config.current_theme: by hand (the Themes
  // folder "the-void") or by Spicetify Marketplace (the manifest's name); null otherwise.
  const THEME_FOLDER = "the-void";
  const MARKETPLACE_NAME = "The Void";
  function installedBy(currentTheme) {
    if (currentTheme === THEME_FOLDER) return "hand";
    if (currentTheme === MARKETPLACE_NAME) return "marketplace";
    return null;
  }

  // user.css's --void-version as written in CSS ('"1.10.0"', maybe with spaces) → "1.10.0", or null
  function cssVersion(value) {
    const m = /^\s*["']?([0-9]+\.[0-9]+\.[0-9]+)["']?\s*$/.exec(String(value ?? ""));
    return m ? m[1] : null;
  }

  // #82: a key press that closes the settings window: Escape, not held down, not ending an IME
  // composition, not already handled by something else (e.g. a menu inside the window).
  function closesOnEscape(e) {
    return !!e && e.key === "Escape" && !e.repeat && !e.isComposing && !e.defaultPrevented;
  }

  // Text typed into a number field → a whole number inside [min, max], or null if it isn't a number.
  function clampInt(text, min, max) {
    if (typeof text === "string" && text.trim() === "") return null;
    const n = Number(text);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : null;
  }

  function isHttpUrl(s) {
    try {
      const u = new URL(s);
      return u.protocol === "https:" || u.protocol === "http:";
    } catch {
      return false;
    }
  }

  // ---------- Colour maths ----------
  // "#abc", "abc", "#aabbcc", "aabbcc" → "#aabbcc" (lower case); anything else → null.
  function normaliseHex(s) {
    if (typeof s !== "string") return null;
    let h = s.trim().replace(/^#/, "").toLowerCase();
    if (/^[0-9a-f]{3}$/.test(h)) h = h.replace(/./g, "$&$&");
    return /^[0-9a-f]{6}$/.test(h) ? `#${h}` : null;
  }

  function hexToRgb(hex) {
    const h = normaliseHex(hex);
    if (!h) return null;
    const n = parseInt(h.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function rgbToHex(r, g, b) {
    return `#${[r, g, b].map((x) => Math.round(Math.min(255, Math.max(0, x))).toString(16).padStart(2, "0")).join("")}`;
  }

  // a → b by t (0–1), per channel.
  function mixHex(a, b, t) {
    const [x, y] = [hexToRgb(a), hexToRgb(b)];
    return rgbToHex(...x.map((c, i) => c + (y[i] - c) * t));
  }

  // The base colour (#87) → the :root variables made from it: the black surfaces, and the
  // lighter greys mixed towards white by the steps color.ini has from #0a0a0a (#1a1a1a for
  // elevated, #1f1f1f for cards, #2a2a2a for highlights, #333333 for elevated highlights).
  const BASE_STEPS = Object.freeze({ "main-elevated": 16, card: 21, highlight: 32, "highlight-elevated": 41, "tab-active": 41 });
  function baseVars(hex) {
    const base = normaliseHex(hex) || DEFAULTS.baseColour;
    const vars = { "--void-base": base, "--void-base-rgb": hexToRgb(base).join(", ") };
    const set = (name, value) => {
      vars[`--spice-${name}`] = value;
      vars[`--spice-rgb-${name}`] = hexToRgb(value).join(",");
    };
    for (const name of ["main", "sidebar", "player"]) set(name, base);
    for (const [name, step] of Object.entries(BASE_STEPS)) set(name, mixHex(base, "#ffffff", step / 245));
    return vars;
  }

  // For the colour picker (#85, from Gradient Bars): h 0–360, s and v 0–1. `hue` is kept
  // when the colour has none (greys), so dragging through grey doesn't lose it.
  function hexToHsv(hex, hue = 0) {
    const [r, g, b] = (hexToRgb(hex) || [0, 0, 0]).map((n) => n / 255);
    const max = Math.max(r, g, b);
    const d = max - Math.min(r, g, b);
    let h = hue;
    if (d) h = 60 * (max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4);
    return { h, s: max ? d / max : 0, v: max };
  }

  function hsvToHex({ h, s, v }) {
    const channel = (n) => {
      const k = (n + h / 60) % 6;
      return 255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1)));
    };
    return rgbToHex(channel(5), channel(3), channel(1));
  }

  // Rules the settings window needs (its .void-… classes), but not the theme's own body classes
  // or the background canvas: these stay in effect while the benchmark switches user.css off.
  function isSettingsRule(selectorText) {
    if (typeof selectorText !== "string") return false;
    if (selectorText.trim() === ":root") return true;
    return /\.void-/.test(selectorText) && !/\.void-(bg|solid|hide-npv|wc|bg-off)\b/.test(selectorText);
  }

  // A computed CSS colour ("rgb(…)", "rgba(…)", or "color(srgb r g b / a)" from color-mix)
  // → [r, g, b, a] with r, g, b 0–255 and a 0–1; anything else → null.
  function parseCssColour(text) {
    if (typeof text !== "string") return null;
    let m = text.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[,/]\s*([\d.]+))?\s*\)$/);
    if (m) return [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]];
    m = text.match(/^color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\s*\)$/);
    if (m) return [m[1] * 255, m[2] * 255, m[3] * 255, m[4] === undefined ? 1 : +m[4]];
    // Chromium gives some computed colours (a color-mix with a see-through colour) in oklab or
    // oklch (#110): converted to sRGB, so they compare like any other colour.
    const num = "(-?[\\d.]+(?:e-?\\d+)?%?)";
    m = text.match(new RegExp(`^(oklab|oklch)\\(\\s*${num}\\s+${num}\\s+${num}(?:\\s*\\/\\s*${num})?\\s*\\)$`));
    if (m) {
      const v = (x, pct = 1) => (x.endsWith("%") ? (parseFloat(x) / 100) * pct : +x);
      const L = v(m[2]);
      let A = v(m[3], 0.4);
      let B = v(m[4], m[1] === "oklch" ? 360 : 0.4);
      if (m[1] === "oklch") [A, B] = [A * Math.cos((B * Math.PI) / 180), A * Math.sin((B * Math.PI) / 180)];
      const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
      const mm = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
      const sh = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
      const lin = [4.0767416621 * l - 3.3077115913 * mm + 0.2309699292 * sh, -1.2684380046 * l + 2.6097574011 * mm - 0.3413193965 * sh, -0.0041960863 * l - 0.7034186147 * mm + 1.707614701 * sh];
      const srgb = lin.map((x) => Math.min(255, Math.max(0, 255 * (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055))));
      return [...srgb, m[5] === undefined ? 1 : v(m[5])];
    }
    return null;
  }

  // Paint audit (#46): what a computed background colour is, from The Void's point of view.
  // "clear" (alpha < 0.02), "accent" (the accent at any opacity), the name of one of The
  // Void's own colours from `own` ({ name: computed colour }), or "other": a colour The Void
  // didn't choose, usually Spotify's grey.
  function classifyPaint(text, accentHex, own = {}) {
    const c = parseCssColour(text);
    if (!c || c[3] < 0.02) return "clear";
    const near = (x, y) => x && y && x.slice(0, 3).every((v, i) => Math.abs(v - y[i]) <= 2) && Math.abs(x[3] - y[3]) <= 0.02;
    const rgb = hexToRgb(accentHex || "");
    if (rgb && rgb.every((v, i) => Math.abs(v - c[i]) <= 2)) return "accent";
    for (const [name, colour] of Object.entries(own)) if (near(c, parseCssColour(colour))) return name;
    return "other";
  }

  // Spotify's playing indicator is a green GIF, which CSS can't recolour (#24). This draws the
  // same four bouncing bars as an animated SVG in the accent; user.css swaps it in with content: url().
  function equaliserSvg(hex) {
    const fill = normaliseHex(hex) || "#ffffff";
    const bars = [
      [1, "0.9s", "4;12;6;14;4"],
      [5, "1.1s", "10;4;14;6;10"],
      [9, "0.8s", "6;14;4;10;6"],
      [13, "1s", "12;6;10;4;12"],
    ]
      .map(([x, dur, hs]) => {
        const ys = hs.split(";").map((h) => 16 - Number(h)).join(";");
        return `<rect x="${x}" width="2.5" rx="0.5" fill="${fill}"><animate attributeName="height" values="${hs}" dur="${dur}" repeatCount="indefinite"/><animate attributeName="y" values="${ys}" dur="${dur}" repeatCount="indefinite"/></rect>`;
      })
      .join("");
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="16" height="16">${bars}</svg>`;
  }

  // True if a computed colour is `hex` at opacity `alpha` (±2 per channel, ±0.01 alpha).
  function isAccentAt(text, hex, alpha) {
    const c = parseCssColour(text);
    const rgb = hexToRgb(hex);
    return Boolean(c && rgb && rgb.every((v, i) => Math.abs(v - c[i]) <= 2) && Math.abs(c[3] - alpha) < 0.01);
  }

  // WCAG relative luminance, 0–1.
  function luminance(hex) {
    const rgb = hexToRgb(hex);
    if (!rgb) return 0;
    const [r, g, b] = rgb.map((c) => {
      const s = c / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  function contrastRatio(a, b) {
    const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (l1 + 0.05) / (l2 + 0.05);
  }

  // Icon/text colour on an accent-coloured button: black or white, whichever contrasts more.
  function onAccent(hex) {
    return contrastRatio(hex, "#000000") >= contrastRatio(hex, "#ffffff") ? "#000000" : "#ffffff";
  }

  // Text on accent-filled chips and buttons: white-ish as long as it stays readable
  // (contrast ≥ 2.5), black on light accents such as Spotify's green or yellow.
  function textOnAccent(hex) {
    return contrastRatio(hex, "#f5f5f5") >= 2.5 ? "#f5f5f5" : "#000000";
  }

  // Lighten a colour towards white until it stands out against a dark panel (contrast ≥ 3).
  function ensureReadable(hex, against = "#121212") {
    const rgb = hexToRgb(hex);
    if (!rgb) return null;
    let out = normaliseHex(hex);
    for (let t = 0.1; contrastRatio(out, against) < 3 && t <= 1.0001; t += 0.1) {
      out = rgbToHex(...rgb.map((c) => c + (255 - c) * t));
    }
    return out;
  }

  function rgbToHsl(r, g, b) {
    r /= 255;
    g /= 255;
    b /= 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const l = (max + min) / 2;
    const d = max - min;
    const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
    return [s, l];
  }

  // The accent from raw RGBA pixels (e.g. a 64×64 downscale): colours are grouped into
  // 4-bit buckets, very dark, very light and grey pixels are skipped, and colourful
  // pixels weigh more. Returns the average colour of the heaviest bucket, or null.
  function pickAccent(data) {
    for (const strict of [true, false]) {
      const buckets = new Map();
      for (let i = 0; i + 3 < data.length; i += 4) {
        if (data[i + 3] < 128) continue;
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        const [s, l] = rgbToHsl(r, g, b);
        if (l < 0.15 || l > 0.92) continue;
        if (strict && s < 0.25) continue;
        const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
        const w = 1 + 2 * s;
        const e = buckets.get(key) || { w: 0, r: 0, g: 0, b: 0 };
        e.w += w;
        e.r += r * w;
        e.g += g * w;
        e.b += b * w;
        buckets.set(key, e);
      }
      let best = null;
      for (const e of buckets.values()) if (!best || e.w > best.w) best = e;
      if (best) return rgbToHex(best.r / best.w, best.g / best.w, best.b / best.w);
    }
    return null;
  }

  // The settings icon (#111): a black hole, an empty core with an accretion disc passing in
  // front. One filled path, so it can show in the top bar and the profile menu at once.
  const SETTINGS_ICON_PATH = "M3.75,8c0,-2.347 1.903,-4.25 4.25,-4.25c2.347,0 4.25,1.903 4.25,4.25c0,0.099 -0.003,0.197 -0.01,0.295c-0.41,0.053 -0.928,0.099 -1.523,0.133c0.022,-0.139 0.033,-0.282 0.033,-0.428c0,-1.519 -1.231,-2.75 -2.75,-2.75c-1.519,0 -2.75,1.231 -2.75,2.75c0,0.146 0.011,0.288 0.033,0.428c-0.595,-0.034 -1.113,-0.08 -1.523,-0.133c-0.007,-0.097 -0.01,-0.196 -0.01,-0.295zM8,12.25c-1.16,0 -2.212,-0.465 -2.978,-1.218c0.924,0.141 1.928,0.218 2.978,0.218c1.05,0 2.055,-0.077 2.978,-0.218c-0.767,0.753 -1.818,1.218 -2.978,1.218zM0.5,8c0,-0.804 1.138,-1.519 2.906,-1.976c-0.172,0.399 -0.293,0.825 -0.356,1.27c-0.662,0.201 -1.05,0.444 -1.05,0.706c0,0.69 2.686,1.25 6,1.25c3.314,0 6,-0.56 6,-1.25c0,-0.262 -0.387,-0.506 -1.05,-0.706c-0.063,-0.445 -0.184,-0.871 -0.356,-1.27c1.768,0.457 2.906,1.172 2.906,1.976c0,1.381 -3.358,2.5 -7.5,2.5c-4.142,0 -7.5,-1.119 -7.5,-2.5z";
  const SETTINGS_ICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="${SETTINGS_ICON_PATH}"/></svg>`;

  // ---------- Drawing helpers ----------
  // Where to draw an image so it covers a cw×ch canvas, with `pad` extra on every side
  // (a blurred edge would otherwise fade to transparent).
  // A picture much narrower than the window (a square cover on a wide window: more than 15 %
  // apart) is shown whole, centred at full height, over a blurred copy that fills the window
  // (#89). A wider picture always fills the window: shown whole, it left dark bands above and
  // below the picture that cut across the panels in a small window (#109).
  const WHOLE_PICTURE_RATIO = 1.15;
  function showsWhole(iw, ih, windowAspect) {
    return windowAspect / (iw / ih) > WHOLE_PICTURE_RATIO;
  }
  function containRect(iw, ih, cw, ch) {
    const scale = Math.min(cw / iw, ch / ih);
    const w = iw * scale;
    const h = ih * scale;
    return { x: (cw - w) / 2, y: (ch - h) / 2, w, h };
  }

  function coverRect(iw, ih, cw, ch, pad = 0) {
    const tw = cw + 2 * pad;
    const th = ch + 2 * pad;
    const scale = Math.max(tw / iw, th / ih);
    const w = iw * scale;
    const h = ih * scale;
    return { x: (cw - w) / 2, y: (ch - h) / 2, w, h };
  }

  function filterString(s, blurPx = s.blur) {
    return `blur(${blurPx}px) brightness(${s.brightness}%) contrast(${s.contrast}%) saturate(${s.saturation}%)`;
  }

  // "spotify:image:<id>" → https URL; https/http URLs pass through; anything else → null.
  function imageUrlFromSpotify(uri) {
    if (typeof uri !== "string") return null;
    if (uri.startsWith("spotify:image:")) return `https://i.scdn.co/image/${uri.slice("spotify:image:".length)}`;
    return isHttpUrl(uri) ? uri : null;
  }

  // Frame times (ms) → summary for the scroll benchmark.
  function frameStats(deltas) {
    if (!deltas.length) return { frames: 0 };
    const sorted = [...deltas].sort((a, b) => a - b);
    const pct = (p) => sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];
    const r = (x) => Math.round(x * 10) / 10;
    const total = deltas.reduce((a, b) => a + b, 0);
    return {
      frames: deltas.length,
      fps: r((1000 * deltas.length) / total),
      p50: r(pct(50)),
      p95: r(pct(95)),
      max: r(sorted[sorted.length - 1]),
      over17ms: deltas.filter((d) => d > 17).length,
      over33ms: deltas.filter((d) => d > 33).length,
    };
  }

  // First start only: carry over Hazy's settings (its localStorage keys) so the look stays.
  // Hazy drew its background at 55 % opacity, so its brightness is scaled down to match.
  function fromHazy(store) {
    const get = (k) => store.getItem(k);
    const bool = (k) => get(k) === "true";
    const out = {};
    // Hazy showed the album cover and took its accent from it: keep that look for Hazy users.
    const HAZY_KEYS = ["UseCustomBackground", "hazy:startupBg", "UseCustomColor", "CustomColor", "HideNowPlayingSidebar", "blurAmount", "contAmount", "satuAmount", "brightAmount"];
    if (HAZY_KEYS.some((k) => get(k) !== null)) {
      out.bgSource = "cover";
      out.accentSource = "cover";
    }
    if (bool("UseCustomBackground") && isHttpUrl(get("hazy:startupBg") || "")) {
      out.bgSource = "custom";
      out.bgUrl = get("hazy:startupBg");
    }
    if (get("CustomColor")) out.accentColour = get("CustomColor");
    if (bool("UseCustomColor")) out.accentSource = "custom";
    if (bool("HideNowPlayingSidebar")) out.hideNowPlaying = true;
    for (const [hazy, ours, factor] of [
      ["blurAmount", "blur", 1],
      ["contAmount", "contrast", 1],
      ["satuAmount", "saturation", 1],
      ["brightAmount", "brightness", 0.55],
    ]) {
      const n = parseFloat(get(hazy));
      if (Number.isFinite(n)) out[ours] = n * factor;
    }
    return out;
  }

  // Self-test report → the short text the button copies: one summary line, one line per
  // failed check (with the element and its value), one line of scroll numbers.
  function formatReport(report) {
    const text = (v) => (typeof v === "string" ? v : JSON.stringify(v));
    const lines = [`[void] ${VERSION} self-test: ${report.summary}`];
    for (const r of report.failed || []) {
      const where = r.element ? ` [${r.element}]` : "";
      const detail = r.detail === undefined ? "" : `: ${text(r.detail)}`;
      lines.push(`✗ ${r.id}${where}${detail}`);
    }
    const b = report.bench;
    if (b?.error) lines.push(`bench: ${b.error}`);
    else if (b) {
      const setups = ["void", "gpuScroll", "solid", "voidOff", "voidAgain"].filter((k) => b[k]);
      const one = (k) => (b[k].error ? `${k} ${b[k].error}` : `${k} ${b[k].fps}/${b[k].p95}`);
      lines.push(`bench (fps/p95 ms): ${setups.map(one).join(" · ")}`);
    }
    // Paint audit (#46): one line per surface in a colour The Void didn't choose
    const au = report.audit;
    if (au) {
      const npv = au.npvInsideRightSidebar === null ? "" : ` · Now Playing inside right sidebar: ${au.npvInsideRightSidebar ? "yes" : "no"}`;
      lines.push(`audit: ${au.count} surfaces in other colours${npv}`);
      for (const o of au.other.slice(0, 60)) lines.push(`  ${o.root} ${o.el} ${o.colour}${o.opacity ? ` at opacity ${o.opacity}` : ""}${o.cover ? ` under ${o.cover}` : ""}${o.size ? ` ${o.size}` : ""}${o.n > 1 ? ` ×${o.n}` : ""}${o.hint ? ` ← ${o.hint}` : ""}`);
      if (au.count > 60) lines.push(`  … ${au.count - 60} more: run __void.audit()`);
      const inl = (au.inline || []).filter((o) => o.root === "mainView" || o.root === "popups");
      if (inl.length) {
        lines.push(`inline colours (Spotify sets these; usually artwork colours): ${inl.length}`);
        for (const o of inl.slice(0, 5)) lines.push(`  ${o.root} ${o.el} ${o.colour}${o.hint ? ` ← ${o.hint}` : ""}`);
      }
    }
    return lines.join("\n");
  }

  const core = {
    formatReport,
    VERSION,
    fromHazy,
    DEFAULTS,
    PRESETS,
    PRESET_NAMES,
    LEGACY_PRESET,
    presetDefaults,
    USER_PREFIX,
    THEME_NAME_MAX,
    THEMES_MAX,
    validateThemes,
    setUserThemes,
    getUserThemes,
    themeName,
    resetPreset,
    nextThemeName,
    uniqueName,
    themeToText,
    themeFromText,
    sameValues,
    fromSaved,
    baseVars,
    mixHex,
    LIMITS,
    CHOICES,
    validateSettings,
    clampInt,
    closesOnEscape,
    installedBy,
    cssVersion,
    MARKETPLACE_NAME,
    isSettingsRule,
    parseCssColour,
    classifyPaint,
    isAccentAt,
    equaliserSvg,
    normaliseHex,
    hexToRgb,
    rgbToHex,
    hexToHsv,
    hsvToHex,
    luminance,
    contrastRatio,
    onAccent,
    textOnAccent,
    ensureReadable,
    pickAccent,
    coverRect,
    containRect,
    showsWhole,
    filterString,
    imageUrlFromSpotify,
    frameStats,
  };

  if (typeof window === "undefined") {
    module.exports = core;
    return;
  }

  // ======================= In Spotify from here on =======================

  if (window.__void) {
    console.warn("[void] theme.js loaded twice; keeping the first copy");
    return;
  }

  const KEY = "void:settings"; // internal names keep the short "void" prefix
  const PRESETS_OPEN_KEY = "void:presets-open"; // the settings window's preset grid open (#118)
  const THEMES_KEY = "void:themes"; // saved themes (#121)
  const MAIN_SCROLL = [
    ".Root__main-view [data-overlayscrollbars-viewport]",
    ".Root__main-view .main-view-container__scroll-node",
  ];
  const log = (...a) => console.log("[void]", ...a);
  const IS_WINDOWS = navigator.userAgent.includes("Windows");
  // Every label the self-test button shows, with zeros for the counts (#77)
  const testLabels = (digits) => {
    const n = "0".repeat(digits);
    return ["Self-test", `${n}/${n}`, `${n}/${n} passed`, "\u2713 Copied", "Copy failed", "Test failed"];
  };
  const RESET_LABELS = Object.freeze(["Reset", "Confirm reset"]);
  const DELETE_LABELS = Object.freeze(["Delete", "Confirm delete"]);
  // Width of a button with each label: a hidden copy beside it, so it gets the same styles
  function widestLabel(button, labels) {
    const probe = button.cloneNode(false);
    probe.removeAttribute("style");
    probe.style.cssText = "position:absolute;visibility:hidden;pointer-events:none";
    button.after(probe);
    const widths = labels.map((label) => {
      probe.textContent = label;
      return probe.getBoundingClientRect().width;
    });
    probe.remove();
    return Math.max(...widths);
  }
  // Spotify's developer mode (on after `spicetify enable-devtools`), as Spicetify passes it on (#77)
  const isDeveloperMode = () => !!(window.Spicetify?.Platform?.isDeveloperMode ?? window.Spicetify?._platform?.isDeveloperMode);

  // Saved themes first (#121): settings that use one need it to be known
  try {
    setUserThemes(JSON.parse(localStorage.getItem(THEMES_KEY) || "[]"));
  } catch {
    setUserThemes([]);
  }
  const saveUserThemes = (list) => localStorage.setItem(THEMES_KEY, JSON.stringify(setUserThemes(list)));
  let settings = loadSettings();
  const state = { background: { drawn: false }, accent: {}, errors: [] };

  function loadSettings() {
    try {
      const saved = localStorage.getItem(KEY);
      if (saved === null) {
        const migrated = validateSettings(fromHazy(localStorage));
        localStorage.setItem(KEY, JSON.stringify(migrated));
        return migrated;
      }
      return fromSaved(JSON.parse(saved));
    } catch {
      return validateSettings(null);
    }
  }

  function noteError(where, e) {
    const msg = `${where}: ${e && e.message ? e.message : e}`;
    state.errors.push(msg);
    if (state.errors.length > 20) state.errors.shift();
    console.warn("[void]", msg);
  }

  // The only place that writes to :root (checked by scripts/lint.mjs). Skips unchanged
  // values, so extensions that watch :root's style (e.g. Gradient Bars) aren't woken for nothing.
  const rootVars = {};
  function setRootVars(vars) {
    const style = document.documentElement.style;
    for (const [k, v] of Object.entries(vars)) {
      if (rootVars[k] === v) continue;
      rootVars[k] = v;
      style.setProperty(k, v);
    }
  }

  function applyClasses() {
    document.body.classList.toggle("void-solid", settings.panels === "solid");
    document.body.classList.toggle("void-bg-off", settings.bgSource === "off");
    document.body.classList.toggle("void-hide-npv", settings.hideNowPlaying);
    document.body.classList.toggle("void-wc", settings.windowControls && IS_WINDOWS);
    // The native window buttons ignore Spotify's zoom (Ctrl +/-): size their strip by it.
    const zoom = window.outerWidth > 160 && window.innerWidth ? window.outerWidth / window.innerWidth : 1;
    setRootVars({
      ...baseVars(settings.baseColour),
      "--void-panel-alpha": (settings.panelOpacity / 100).toFixed(2),
      "--void-zoom": zoom.toFixed(3),
    });
  }

  // ---------- Images ----------
  function loadImage(url, cors) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      if (cors) img.crossOrigin = "anonymous";
      img.decoding = "async";
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error(`could not load ${url}`));
      img.src = url;
    });
  }

  // Tries with CORS first (then the pixels are readable for the accent), then without.
  const imageCache = new Map();
  async function loadBgImage(url) {
    if (imageCache.has(url)) return imageCache.get(url);
    let result;
    try {
      result = { img: await loadImage(url, true), readable: true, url };
    } catch {
      result = { img: await loadImage(url, false), readable: false, url };
    }
    imageCache.clear(); // keep just the latest one
    imageCache.set(url, result);
    return result;
  }

  function currentCoverUrl() {
    const m = window.Spicetify?.Player?.data?.item?.metadata;
    return imageUrlFromSpotify(m?.image_xlarge_url || m?.image_large_url || m?.image_url);
  }

  function backgroundUrl() {
    if (settings.panels === "solid" || settings.bgSource === "off") return null;
    if (settings.bgSource === "custom") return settings.bgUrl || null;
    return currentCoverUrl();
  }

  // Draws img into canvas, covering it, with the settings' filters. `scale` < 1 renders at
  // lower resolution: the canvas is stretched back up by CSS, which a blurred image hides.
  function drawInto(canvas, img, s, cssWidth, cssHeight, scale) {
    const w = Math.max(1, Math.round(cssWidth * scale));
    const h = Math.max(1, Math.round(cssHeight * scale));
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    const blurPx = s.blur * scale;
    const [iw, ih] = [img.naturalWidth, img.naturalHeight];
    if (showsWhole(iw, ih, innerWidth / innerHeight)) {
      // Sides: the same picture, filling, blurred and dimmed (drawn once, not while scrolling)
      const sideBlur = blurPx + 40 * scale;
      const f = coverRect(iw, ih, w, h, sideBlur * 2);
      ctx.filter = `${filterString(s, sideBlur)} brightness(60%)`;
      ctx.drawImage(img, f.x, f.y, f.w, f.h);
      const r = containRect(iw, ih, w, h);
      ctx.filter = filterString(s, blurPx);
      ctx.drawImage(img, r.x, r.y, r.w, r.h);
      return [w, h];
    }
    const r = coverRect(iw, ih, w, h, blurPx * 2);
    ctx.filter = filterString(s, blurPx);
    ctx.drawImage(img, r.x, r.y, r.w, r.h);
    return [w, h];
  }

  // ---------- Background ----------
  const bg = { canvases: [], front: 0, token: 0, key: null, loaded: null };

  function ensureCanvases() {
    if (bg.canvases.length) return;
    for (let i = 0; i < 2; i++) {
      const c = document.createElement("canvas");
      c.className = "void-bg";
      c.setAttribute("aria-hidden", "true");
      document.body.prepend(c);
      bg.canvases.push(c);
    }
  }

  async function renderBackground() {
    const url = backgroundUrl();
    const source = settings.panels === "solid" ? "solid panels" : settings.bgSource;
    if (!url) {
      state.background = { source, url: null, drawn: false };
      bg.key = null;
      setBackdrop(null);
      return null;
    }
    // A blurred image hides a lower resolution; a sharp one (blur < 4 px) is drawn at full DPI.
    const scale = settings.blur < 4 ? devicePixelRatio || 1 : 0.5;
    const key = `${url}|${filterString(settings)}|${innerWidth}x${innerHeight}@${scale}`;
    if (key === bg.key) return bg.loaded;
    const token = ++bg.token;
    const t0 = performance.now();
    let loaded;
    try {
      loaded = await loadBgImage(url);
    } catch (e) {
      noteError("background", e);
      state.background = { source, url, drawn: false, error: String(e.message || e) };
      setBackdrop(null);
      return null;
    }
    if (token !== bg.token) return loaded; // a newer change is already drawing
    ensureCanvases();
    const old = bg.canvases[bg.front];
    const next = bg.canvases[1 - bg.front];
    const size = drawInto(next, loaded.img, settings, innerWidth, innerHeight, scale);
    old.after(next); // the new one fades in on top, then the old one is hidden
    next.classList.add("void-bg-shown");
    setTimeout(() => {
      if (token === bg.token) old.classList.remove("void-bg-shown");
    }, 700);
    bg.front = 1 - bg.front;
    bg.key = key;
    bg.loaded = loaded;
    state.background = {
      source,
      url,
      drawn: true,
      readable: loaded.readable,
      canvas: size,
      scale,
      ms: Math.round(performance.now() - t0),
    };
    setBackdrop(loaded.readable ? next : false);
    return loaded;
  }

  // Headers over scrolling content paint a copy of the background picture (#89): the canvas
  // as an image, made once per background change (never while scrolling). null: no
  // background (the base colour shows); false: a picture that can't be copied (sticky colour).
  let backdropUrl = null;
  let backdropToken = 0;
  function setBackdrop(canvas) {
    const token = ++backdropToken;
    const set = (url, under) => {
      if (backdropUrl) URL.revokeObjectURL(backdropUrl);
      backdropUrl = url;
      setRootVars({ "--void-backdrop": url ? `url("${url}")` : "none", "--void-backdrop-under": under });
      state.background.backdrop = url ? "copied" : under === "var(--void-base)" ? "no background" : "not copied";
    };
    if (!canvas) {
      set(null, canvas === null ? "var(--void-base)" : "var(--void-sticky)");
      return;
    }
    try {
      canvas.toBlob((blob) => {
        if (token !== backdropToken) return; // a newer background is on its way
        if (blob) set(URL.createObjectURL(blob), "var(--void-base)");
        else set(null, "var(--void-sticky)");
      });
    } catch (e) {
      noteError("backdrop", e);
      set(null, "var(--void-sticky)");
    }
  }

  // Each header's copy is shifted by its place on screen, so it lines up with the canvas (#89).
  // The headers don't move while scrolling (stuck or fixed); they are placed again when the
  // layout changes: refresh (window size, settings), page change, panel size.
  const BACKDROP_HEADERS = ".marketplace-header, .main-home-filterChipsSection, .Root__right-sidebar .main-nowPlayingView-headerContainer, .Root__right-sidebar .main-nowPlayingView-headerContainerV2, .WLAk85ZDVJOveF8S8x2S";
  // Search results' filter row (Spotify 1.3.x hashed name, #101) and Home's chip row (its
  // background layer, #103): the main view's scrollbar starts below them
  const SEARCH_HEAD = ".Root__main-view .WLAk85ZDVJOveF8S8x2S";
  const SCROLL_HEADS = `${SEARCH_HEAD}, .Root__main-view .main-home-filterChipsSection`;
  // Where a header sits on screen; a sticky one where it sticks (its scroll area's top plus its
  // `top`), even while the page is still at the top and it hasn't stuck yet.
  function backdropPlace(e) {
    const r = e.getBoundingClientRect();
    const st = getComputedStyle(e);
    let top = r.top;
    if (st.position === "sticky") {
      let box = e.parentElement;
      while (box && !/auto|scroll/.test(getComputedStyle(box).overflowY)) box = box.parentElement;
      if (box) top = box.getBoundingClientRect().top + (parseFloat(st.top) || 0);
    }
    return { left: Math.round(r.left), top: Math.round(top), width: r.width };
  }
  // Each header's place, kept on :root (Spotify rebuilds the headers, which would drop it):
  // measured when the layout changes, never on scroll. A header that isn't on the page keeps
  // its last place.
  function placeBackdrops() {
    const vars = {};
    const put = (key, x, y) => {
      vars[`--void-${key}-x`] = `${Math.round(x)}px`;
      vars[`--void-${key}-y`] = `${Math.round(y)}px`;
    };
    const right = document.querySelector(".Root__right-sidebar")?.getBoundingClientRect();
    if (right) put("right", right.left, right.top);
    for (const [key, sel] of [["mp", ".marketplace-header"], ["chips", ".main-home-filterChipsSection"], ["search", SEARCH_HEAD]]) {
      const e = document.querySelector(sel);
      const r = e && backdropPlace(e);
      if (r?.width) put(key, r.left, r.top);
    }
    // The playlist column header's row, where it sits once stuck
    const header = document.querySelector(".main-trackList-trackListHeader");
    const row = header?.querySelector(".main-trackList-trackListHeaderRow");
    if (row) {
      const h = backdropPlace(header);
      const rr = row.getBoundingClientRect();
      put("tl", rr.left, h.top + (rr.top - header.getBoundingClientRect().top));
    }
    const scrollHead = document.querySelector(SCROLL_HEADS);
    vars["--void-scroll-head-h"] = scrollHead ? `${Math.round(scrollHead.getBoundingClientRect().height)}px` : "0px";
    setRootVars(vars);
  }
  let placeTimer = 0;
  function schedulePlaceBackdrops(delay = 150) {
    clearTimeout(placeTimer);
    placeTimer = setTimeout(placeBackdrops, delay);
  }

  // ---------- Accent ----------
  let accentToken = 0;

  function pixelAccent(img) {
    try {
      const c = document.createElement("canvas");
      c.width = 64;
      c.height = 64;
      const ctx = c.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(img, 0, 0, 64, 64);
      return pickAccent(ctx.getImageData(0, 0, 64, 64).data);
    } catch {
      return null; // a cross-origin image without CORS can't be read
    }
  }

  async function coverAccent() {
    const item = window.Spicetify?.Player?.data?.item;
    if (!item) return null;
    try {
      const c = await Spicetify.colorExtractor(item.uri);
      const hex = normaliseHex(c?.VIBRANT) || normaliseHex(c?.PROMINENT) || normaliseHex(c?.LIGHT_VIBRANT);
      if (hex) return { hex, how: "colorExtractor" };
    } catch {
      // local files and some podcasts have no extracted colours: read the cover instead
    }
    const url = currentCoverUrl();
    if (!url) return null;
    try {
      const hex = pixelAccent((await loadBgImage(url)).img);
      return hex ? { hex, how: "cover pixels" } : null;
    } catch {
      return null;
    }
  }

  async function updateAccent(loadedBg) {
    const token = ++accentToken;
    const found = await findAccent(settings, loadedBg);
    if (token !== accentToken) return;
    state.accent = { source: settings.accentSource, ...found };
    // An open settings window keeps previewing its draft accent (a new song refreshes too)
    setRootVars(accentVars((modal.open && modal.previewAccent()) || found.hex));
  }

  // Settings (saved or a draft) and their loaded background → the accent: { hex (made readable
  // on the base colour when found), raw, how }
  async function findAccent(s, loadedBg) {
    const want = s.accentSource;
    let found = null;
    if (want === "off") {
      found = { hex: SPOTIFY_GREEN, how: "off (Spotify green)" };
    } else if (want === "custom") {
      found = { hex: s.accentColour, how: "custom" };
    } else if (want === "background" && loadedBg) {
      const hex = loadedBg.readable ? pixelAccent(loadedBg.img) : null;
      if (hex) found = { hex, how: "background pixels" };
    }
    if (!found && want !== "custom" && want !== "off") {
      found = await coverAccent();
      if (found && want === "background") found.how += " (background image not readable or off)";
    }
    if (!found) found = { hex: s.accentColour, how: "custom (fallback)" };
    const hex = want === "custom" || want === "off" ? found.hex : ensureReadable(found.hex, s.baseColour);
    return { how: found.how, raw: found.hex, hex };
  }

  // Everything on :root that follows the accent
  function accentVars(hex) {
    const rgb = hexToRgb(hex).join(",");
    return {
      "--spice-button": hex,
      "--spice-button-active": hex,
      "--spice-accent": hex,
      "--spice-rgb-button": rgb,
      "--spice-rgb-button-active": rgb,
      "--spice-rgb-accent": rgb,
      "--void-on-accent": onAccent(hex),
      "--void-on-accent-text": textOnAccent(hex),
      "--void-equaliser": `url("data:image/svg+xml,${encodeURIComponent(equaliserSvg(hex))}")`,
    };
  }

  // ---------- Refresh ----------
  let refreshTimer = 0;
  let coverRetries = 0;
  function scheduleRefresh(delay = 120) {
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(refresh, delay);
  }

  async function refresh() {
    try {
      applyClasses();
      // songchange can fire before the metadata is complete: retry a few times.
      const needsCover = settings.bgSource === "cover" || ["cover", "background"].includes(settings.accentSource);
      if (needsCover && window.Spicetify?.Player?.data?.item && !currentCoverUrl() && coverRetries < 3) {
        coverRetries++;
        scheduleRefresh(400);
        return;
      }
      coverRetries = 0;
      const loaded = await renderBackground();
      await updateAccent(loaded);
      placeBackdrops();
      if (modal.open) modal.onRefresh();
    } catch (e) {
      noteError("refresh", e);
    }
  }

  // ---------- Settings modal ----------
  // Controls edit a draft; the preview shows the draft. Apply saves it, closing discards it.
  const modal = { open: false, closesOnEscape: false, onRefresh() {}, previewAccent: () => null };

  function el(tag, props = {}, ...children) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === "class") e.className = v;
      else if (k === "html") e.innerHTML = v;
      else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
      else if (k in e && k !== "list") e[k] = v;
      else e.setAttribute(k, v);
    }
    for (const c of children) if (c != null) e.append(c);
    return e;
  }

  // Icons from Gradient Bars' hex field (two overlapping squares; a check after copying).
  const COPY_ICON =
    '<svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden="true"><path d="M5 1.75A1.75 1.75 0 0 1 6.75 0h6.5A1.75 1.75 0 0 1 15 1.75v6.5A1.75 1.75 0 0 1 13.25 10H11V8.5h2.25a.25.25 0 0 0 .25-.25v-6.5a.25.25 0 0 0-.25-.25h-6.5a.25.25 0 0 0-.25.25V4H5z"/><path d="M1 6.75C1 5.784 1.784 5 2.75 5h6.5c.966 0 1.75.784 1.75 1.75v6.5A1.75 1.75 0 0 1 9.25 15h-6.5A1.75 1.75 0 0 1 1 13.25zm1.75-.25a.25.25 0 0 0-.25.25v6.5c0 .138.112.25.25.25h6.5a.25.25 0 0 0 .25-.25v-6.5a.25.25 0 0 0-.25-.25z"/></svg>';
  // Export and Import (#121): an arrow out of and into a tray
  const EXPORT_ICON =
    '<svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden="true"><path d="M8 1.5 4.5 5h2.75v5.5h1.5V5h2.75z"/><path d="M2 10v3.5h12V10h-1.5v2h-9v-2z"/></svg>';
  const IMPORT_ICON =
    '<svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden="true"><path d="M8 10.5 4.5 7h2.75V1.5h1.5V7h2.75z"/><path d="M2 10v3.5h12V10h-1.5v2h-9v-2z"/></svg>';
  const CHECK_ICON =
    '<svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden="true"><path d="M13.53 3.47a.75.75 0 0 1 0 1.06l-7 7a.75.75 0 0 1-1.06 0l-3-3a.75.75 0 1 1 1.06-1.06L6 9.94l6.47-6.47a.75.75 0 0 1 1.06 0z"/></svg>';
  const EYEDROPPER_ICON =
    '<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M13.35 2.65a2 2 0 0 0-2.83 0L8.9 4.27l-.7-.71-1.06 1.06.7.71-5.3 5.3a1.5 1.5 0 0 0-.44 1.07L2 14l2.3-.1a1.5 1.5 0 0 0 1.07-.44l5.3-5.3.71.7 1.06-1.06-.7-.71 1.61-1.61a2 2 0 0 0 0-2.83zM4.3 12.4l-.8.04.04-.8 5.37-5.37.76.76z"/></svg>';
  const COPIED_MS = 1500;

  function openSettings() {
    let draft = { ...settings };
    const controls = []; // each has sync(), reading `draft`

    function setDraft(patch) {
      draft = validateSettings({ ...draft, ...patch });
      syncAll();
      // Accent and base colour don't change the background preview: dragging in the picker stays light
      if (Object.keys(patch).some((k) => !k.startsWith("accent") && k !== "baseColour")) drawPreview();
    }

    function segmented(label, key, options) {
      const group = el("div", { class: "void-seg", role: "radiogroup", "aria-label": label });
      const buttons = options.map(([value, text]) =>
        el("button", { type: "button", role: "radio", textContent: text, onclick: () => setDraft({ [key]: value }) }),
      );
      group.append(...buttons);
      controls.push({
        sync: () => options.forEach(([value], i) => buttons[i].setAttribute("aria-checked", String(draft[key] === value))),
      });
      return el("div", { class: "void-row void-seg-row" }, el("span", { class: "void-label", textContent: label }), group);
    }

    // Slider plus a number field (clamped to the slider's range), kept in step.
    function slider(label, key, unit) {
      const [min, max] = LIMITS[key];
      const input = el("input", { class: "void-range void-grow", type: "range", min, max, step: 1, "aria-label": label });
      const number = el("input", { class: "void-input void-number", type: "number", min, max, step: 1, "aria-label": `${label} (${unit.trim()})` });
      input.addEventListener("input", () => setDraft({ [key]: Number(input.value) }));
      number.addEventListener("input", () => {
        const n = clampInt(number.value, min, max);
        if (n === null) return; // empty or "-" while typing: wait for more
        if (String(n) !== number.value) number.value = n; // above the max → the max
        setDraft({ [key]: n });
      });
      number.addEventListener("blur", () => (number.value = draft[key]));
      controls.push({
        input,
        number,
        sync: () => {
          input.value = draft[key];
          input.style.setProperty("--void-fill", `${((draft[key] - min) / (max - min)) * 100}%`); // the filled part (#58)
          if (document.activeElement !== number) number.value = draft[key];
        },
      });
      return el(
        "div",
        { class: "void-row" },
        el("label", { textContent: label }),
        input,
        el("span", { class: "void-value" }, number, el("span", { class: "void-unit", textContent: unit.trim() })),
      );
    }

    function switchRow(label, key, hint, on = (v) => v, from = (v) => v) {
      const box = el("input", {
        class: "void-switch",
        type: "checkbox",
        "aria-label": label,
        onchange: () => setDraft({ [key]: on(box.checked) }),
      });
      controls.push({ sync: () => (box.checked = from(draft[key])) });
      return [
        el("div", { class: "void-row" }, el("span", { class: "void-label void-grow", textContent: label }), box),
        hint ? el("div", { class: "void-hint", textContent: hint }) : null,
      ];
    }

    // Preview
    const previewCanvas = el("canvas", { class: "void-preview-canvas" });
    const previewNote = el("span", { class: "void-preview-note" });
    const preview = el("div", { class: "void-preview" }, previewCanvas, previewNote);

    let previewToken = 0;
    async function drawPreview() {
      const s = draft;
      const token = ++previewToken;
      const url = s.bgSource === "custom" ? s.bgUrl || null : s.bgSource === "cover" ? currentCoverUrl() : null;
      const ctx = previewCanvas.getContext("2d");
      if (!url) {
        ctx.clearRect(0, 0, previewCanvas.width, previewCanvas.height);
        previewNote.textContent = s.bgSource === "off" ? "Background off" : "No image";
        return;
      }
      try {
        const loaded = await loadBgImage(url);
        if (token !== previewToken) return;
        const rect = preview.getBoundingClientRect();
        // Same blur as the window, scaled down to the preview's size.
        const scaleToWindow = rect.width / innerWidth;
        drawInto(previewCanvas, loaded.img, { ...s, blur: s.blur * scaleToWindow }, rect.width, rect.height, 1);
        previewNote.textContent = s.bgSource === "cover" ? "Album cover" : "Custom image";
      } catch {
        if (token === previewToken) previewNote.textContent = "Couldn't load the image";
      }
    }

    // Background URL
    const urlInput = el("input", {
      class: "void-input",
      type: "url",
      placeholder: "Background image URL (https://…)",
      spellcheck: false,
      "aria-label": "Background image URL",
    });
    const urlHint = el("div", { class: "void-hint" });
    const urlError = (text) => {
      urlInput.setAttribute("aria-invalid", String(Boolean(text)));
      urlHint.textContent = text;
    };
    urlInput.addEventListener("change", async () => {
      const v = urlInput.value.trim();
      if (!v) return setDraft({ bgUrl: "" });
      if (!isHttpUrl(v)) return urlError("That isn't an http(s) URL.");
      try {
        await loadBgImage(v);
        urlError("");
        setDraft({ bgUrl: v, bgSource: "custom" });
      } catch {
        urlError("Couldn't load that image. Check the URL.");
      }
    });
    controls.push({ sync: () => document.activeElement !== urlInput && (urlInput.value = draft.bgUrl) });

    // Colour picker (#85): an inline picker like Gradient Bars' (saturation/brightness square,
    // eyedropper, hue bar, R/G/B, hex with a copy button). It edits the accent or the
    // base colour, whichever of the two boxes above it is selected (#105); an accent edit makes
    // the accent Custom. `pickerHsv` is kept apart so the hue survives greys.
    let pickerTarget = "accent";
    // The accent in use: Spotify's green when Off, the one found for the draft's cover or
    // background (#107; the applied one until it is found)
    const accentInUse = () => modal.previewAccent() || state.accent?.hex || draft.accentColour;
    const targetColour = () => (pickerTarget === "base" ? draft.baseColour : accentInUse());
    let pickerHsv = hexToHsv(draft.accentColour);
    const field = (attrs) => el("input", { class: "void-input void-pick-field", type: "text", spellcheck: false, autocomplete: "off", ...attrs });
    const hex = field({ class: "void-input void-pick-field void-hex", id: "void-hex-input", maxLength: 7, "aria-label": "Hex code" });
    const rgbFields = ["Red", "Green", "Blue"].map((name) => field({ inputMode: "numeric", maxLength: 3, "aria-label": name }));
    const copyIcon = el("span", { html: COPY_ICON });
    const copyCheck = el("span", { html: CHECK_ICON, hidden: true });
    const hexCopy = el("button", {
      class: "void-hex-copy",
      type: "button",
      title: "Copy hex code",
      "aria-label": "Copy hex code",
    }, copyIcon, copyCheck);
    const svHandle = el("div", { class: "void-sv-handle" });
    const sv = el("div", { class: "void-sv", role: "slider", tabIndex: 0, "aria-label": "Saturation and brightness" }, svHandle);
    const hueHandle = el("div", { class: "void-hue-handle" });
    const hue = el("div", { class: "void-hue", role: "slider", tabIndex: 0, "aria-label": "Hue", "aria-valuemin": 0, "aria-valuemax": 360 }, hueHandle);
    const eyedropper = window.EyeDropper
      ? el("button", { class: "void-eyedropper", type: "button", title: "Pick a colour from the screen", "aria-label": "Pick a colour from the screen", html: EYEDROPPER_ICON })
      : null;
    const picker = el(
      "div",
      { class: "void-picker", role: "group", "aria-label": "Accent colour" },
      sv,
      el(
        "div",
        { class: "void-pick-controls" },
        el("div", { class: "void-pick-tools" }, eyedropper, hue),
        el("div", { class: "void-pick-rgb" }, ...rgbFields.map((f) => el("label", { class: "void-pick-channel" }, f, el("span", { textContent: f.getAttribute("aria-label")[0] })))),
        el(
          "div",
          { class: "void-pick-hex" },
          el("label", { htmlFor: "void-hex-input", textContent: "HEX:" }),
          el("span", { class: "void-hex-wrap" }, hex, hexCopy),
        ),
      ),
    );

    // `from` is the control being typed in: it keeps its own text.
    let pickerFrom = null;
    const setColour = (h, from = null) => {
      if (from !== "hsv") pickerHsv = hexToHsv(h, pickerHsv.h);
      pickerFrom = from;
      try {
        setDraft(pickerTarget === "base" ? { baseColour: h } : { accentColour: h, accentSource: "custom" });
      } finally {
        pickerFrom = null;
      }
    };
    const setHsv = (change) => {
      pickerHsv = { ...pickerHsv, ...change };
      setColour(hsvToHex(pickerHsv), "hsv");
    };

    // Pointer drag: pointer capture keeps the drag on the area even outside the window.
    // Chromium already sends at most one pointermove per frame.
    function dragArea(area, apply) {
      let active = false;
      const at = (e) => {
        const r = area.getBoundingClientRect();
        const f = (n) => Math.min(1, Math.max(0, n));
        return { x: f((e.clientX - r.left) / (r.width || 1)), y: f((e.clientY - r.top) / (r.height || 1)) };
      };
      area.addEventListener("pointerdown", (e) => {
        if (e.button !== 0) return;
        e.preventDefault(); // no text selection
        area.focus({ preventScroll: true });
        try {
          area.setPointerCapture(e.pointerId);
        } catch {} // synthetic events (self-test) have no active pointer
        active = true;
        apply(at(e));
      });
      area.addEventListener("pointermove", (e) => active && apply(at(e)));
      area.addEventListener("pointerup", () => (active = false));
      area.addEventListener("pointercancel", () => (active = false));
    }
    dragArea(sv, ({ x, y }) => setHsv({ s: x, v: 1 - y }));
    dragArea(hue, ({ x }) => setHsv({ h: x * 360 }));
    // Arrow keys: 1 % (hue: 1°), with Shift 10 % (10°)
    const clamp01 = (n) => Math.min(1, Math.max(0, n));
    sv.addEventListener("keydown", (e) => {
      const step = e.shiftKey ? 0.1 : 0.01;
      const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowDown: [0, -step], ArrowUp: [0, step] }[e.key];
      if (!d) return;
      e.preventDefault();
      setHsv({ s: clamp01(pickerHsv.s + d[0]), v: clamp01(pickerHsv.v + d[1]) });
    });
    hue.addEventListener("keydown", (e) => {
      const step = e.shiftKey ? 10 : 1;
      const d = { ArrowLeft: -step, ArrowDown: -step, ArrowRight: step, ArrowUp: step }[e.key];
      if (!d) return;
      e.preventDefault();
      setHsv({ h: Math.min(360, Math.max(0, pickerHsv.h + d)) });
    });
    for (const f of rgbFields)
      f.addEventListener("input", () => {
        const texts = rgbFields.map((x) => x.value.trim());
        const values = texts.map((t) => (/^\d{1,3}$/.test(t) && +t <= 255 ? +t : null));
        rgbFields.forEach((x, i) => x.setAttribute("aria-invalid", String(values[i] === null && texts[i] !== "")));
        if (values.every((n) => n !== null)) setColour(rgbToHex(...values), "rgb");
      });
    hex.addEventListener("input", () => {
      const h = normaliseHex(hex.value);
      hex.setAttribute("aria-invalid", String(!h && hex.value.trim() !== ""));
      if (h) setColour(h, "hex");
    });
    // Leaving a field (or Enter) shows the normalised value
    for (const f of [...rgbFields, hex]) {
      f.addEventListener("blur", () => syncAll());
      f.addEventListener("keydown", (e) => e.key === "Enter" && f.blur());
    }
    eyedropper?.addEventListener("click", async () => {
      try {
        const h = normaliseHex((await new window.EyeDropper().open()).sRGBHex);
        if (h && content.isConnected) setColour(h);
      } catch {} // cancelled with Escape
    });
    let copiedTimer = 0;
    hexCopy.addEventListener("mousedown", (e) => e.preventDefault()); // keep focus where it is
    hexCopy.addEventListener("click", async () => {
      if (!(await copyText(targetColour()))) {
        hex.focus();
        hex.select(); // every way failed: Ctrl+C on the selected field still works
        return;
      }
      clearTimeout(copiedTimer);
      copyIcon.hidden = true;
      copyCheck.hidden = false;
      copiedTimer = setTimeout(() => {
        copyIcon.hidden = false;
        copyCheck.hidden = true;
      }, COPIED_MS);
    });
    controls.push({
      sync: () => {
        const c = targetColour();
        // #107: an accent that is Off or found (cover, background) has nothing to pick: Custom
        // shows the picker. The base colour always has it.
        picker.hidden = pickerTarget === "accent" && draft.accentSource !== "custom";
        picker.setAttribute("aria-label", pickerTarget === "base" ? "Base colour" : "Accent colour");
        if (pickerFrom === null && hsvToHex(pickerHsv) !== c) pickerHsv = hexToHsv(c, pickerHsv.h); // Reset, or a new window
        const { h, s, v } = pickerHsv;
        sv.style.backgroundColor = `hsl(${h}, 100%, 50%)`;
        svHandle.style.left = `${s * 100}%`;
        svHandle.style.top = `${(1 - v) * 100}%`;
        sv.setAttribute("aria-valuetext", `Saturation ${Math.round(s * 100)}%, brightness ${Math.round(v * 100)}%`);
        hueHandle.style.left = `${(h / 360) * 100}%`;
        hue.setAttribute("aria-valuenow", String(Math.round(h)));
        if (pickerFrom !== "rgb" && !rgbFields.includes(document.activeElement))
          hexToRgb(c).forEach((n, i) => {
            rgbFields[i].value = String(n);
            rgbFields[i].setAttribute("aria-invalid", "false");
          });
        if (pickerFrom !== "hex" && document.activeElement !== hex) {
          hex.value = c;
          hex.setAttribute("aria-invalid", "false");
        }
      },
    });

    // Arrow keys move between a radiogroup's buttons and choose (#105)
    function arrowKeys(group, buttons) {
      group.addEventListener("keydown", (e) => {
        const d = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
        const i = buttons.indexOf(document.activeElement);
        if (!d || i < 0) return;
        e.preventDefault();
        const next = buttons[(i + d + buttons.length) % buttons.length];
        next.focus();
        next.click();
      });
    }

    // Preset (#87): fills in all of a preset's values; like Reset, it still needs Apply. A grid
    // of swatches (#105): each shows its base colour with an accent stripe, its name below.
    // Saved themes (#121) follow the built-in presets and work the same way.
    const swatchColours = (sw, values) => {
      sw.style.setProperty("--void-preset-base", values.baseColour);
      sw.style.setProperty("--void-preset-accent", values.accentSource === "off" ? SPOTIFY_GREEN : values.accentColour);
    };
    const presetIds = () => [...Object.keys(PRESETS), ...getUserThemes().map((t) => USER_PREFIX + t.id)];
    const presetButtons = []; // kept as one array: arrowKeys reads it when a key is pressed
    const presetGrid = el("div", { class: "void-presets", id: "void-presets", role: "radiogroup", "aria-label": "Preset" });
    function renderPresets() {
      presetButtons.length = 0;
      for (const id of presetIds()) {
        const sw = el("span", { class: "void-preset-swatch" });
        swatchColours(sw, presetDefaults(id));
        presetButtons.push(
          el(
            "button",
            { type: "button", role: "radio", class: "void-preset", "data-preset": id, title: themeName(id), onclick: () => setDraft(presetDefaults(id)) },
            sw,
            el("span", { class: "void-preset-name", textContent: themeName(id) }),
          ),
        );
      }
      presetGrid.replaceChildren(...presetButtons, addTile);
    }
    // "+ Save" (#121): the last tile, the window's look as a new saved theme
    const addTile = el(
      "button",
      { type: "button", class: "void-preset void-preset-add", title: "Save the window's look as a new theme", onclick: () => saveTheme() },
      el("span", { class: "void-preset-swatch void-preset-plus", "aria-hidden": "true", textContent: "+" }),
      el("span", { class: "void-preset-name", textContent: "Save" }),
    );
    renderPresets();
    arrowKeys(presetGrid, presetButtons);

    // Saved themes (#121): "+ Save" after the themes saves the window's look as "Preset N".
    // A saved theme's own right-click menu updates, renames or deletes it; a double click
    // renames it in place. Export copies the window's look as text, Import fills the window
    // from such text (like a slider: Apply makes it stick).
    const themeHint = el("div", { class: "void-hint void-theme-hint", role: "status" });
    let hintTimer = 0;
    const say = (msg) => {
      clearTimeout(hintTimer);
      themeHint.textContent = msg;
      hintTimer = setTimeout(() => (themeHint.textContent = ""), 4000);
    };
    const themeById = (id) => getUserThemes().find((t) => USER_PREFIX + t.id === id);
    const newThemeId = () => {
      let id;
      do id = Math.random().toString(36).slice(2, 10);
      while (getUserThemes().some((t) => t.id === id));
      return id;
    };
    // Saves the list and redraws the grid; `patch` then goes to the window's values
    function themesChanged(list, patch = {}) {
      saveUserThemes(list);
      renderPresets();
      setDraft(patch);
    }
    function saveTheme() {
      const list = getUserThemes();
      if (list.length >= THEMES_MAX) return say(`${THEMES_MAX} themes saved: delete one first.`);
      const id = newThemeId();
      const name = nextThemeName(list.map((t) => t.name));
      themesChanged([...list, { id, name, from: resetPreset(draft.preset), settings: draft }], { preset: USER_PREFIX + id });
    }
    function updateTheme(id) {
      themesChanged(
        getUserThemes().map((t) => (USER_PREFIX + t.id === id ? { ...t, settings: draft } : t)),
        { preset: id },
      );
      say("Theme updated. Apply uses it.");
    }
    function deleteTheme(id) {
      const gone = themeById(id);
      if (!gone) return;
      saveUserThemes(getUserThemes().filter((t) => t !== gone));
      // The applied look used it: its values stay, under the preset it was saved from
      if (settings.preset === id) {
        settings = validateSettings({ ...settings, preset: gone.from });
        localStorage.setItem(KEY, JSON.stringify(settings));
      }
      renderPresets();
      // The window showed it: back to the applied look
      setDraft(draft.preset === id ? { ...settings } : {});
    }
    // Rename in place: the tile becomes a copy with a text field; Enter or leaving it keeps the
    // name, Escape (not closing the window, #82) keeps the old one.
    function renameTheme(id) {
      const button = presetButtons.find((b) => b.dataset.preset === id);
      const theme = themeById(id);
      if (!button || !theme) return;
      const input = el("input", {
        class: "void-input void-preset-rename",
        type: "text",
        value: theme.name,
        maxLength: THEME_NAME_MAX,
        spellcheck: false,
        "aria-label": "Theme name",
      });
      const tile = el("div", { class: "void-preset void-preset-editing" }, button.querySelector(".void-preset-swatch").cloneNode(true), input);
      button.replaceWith(tile);
      let done = false;
      const finish = (keep) => {
        if (done) return;
        done = true;
        const others = getUserThemes()
          .filter((t) => t !== theme)
          .map((t) => t.name);
        const name = input.value.replace(/\s+/g, " ").trim();
        if (keep && name && name !== theme.name) {
          themesChanged(getUserThemes().map((t) => (t === theme ? { ...t, name: uniqueName(name, [...others, ...Object.values(PRESET_NAMES)]) } : t)));
        } else {
          renderPresets();
          syncAll();
        }
      };
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === "Escape") {
          e.preventDefault();
          finish(e.key === "Enter");
        }
      });
      input.addEventListener("blur", () => finish(true));
      input.focus();
      input.select();
    }

    // The Void's own menu for a saved theme (in place of Spicetify's), at the pointer
    let menu = null;
    const onMenuOutside = (e) => menu && !menu.contains(e.target) && closeMenu();
    const onMenuKey = (e) => {
      if (e.key !== "Escape") return;
      e.preventDefault(); // closes the menu, not the window (#82)
      closeMenu();
    };
    function closeMenu() {
      if (!menu) return;
      clearTimeout(menu.deleteArmed);
      menu.remove();
      menu = null;
      document.removeEventListener("pointerdown", onMenuOutside, true);
      document.removeEventListener("keydown", onMenuKey, true);
    }
    function openMenu(id, x, y) {
      closeMenu();
      const item = (label, onclick) => el("button", { type: "button", role: "menuitem", class: "void-menu-item", textContent: label, onclick });
      const del = item(DELETE_LABELS[0], () => {
        if (!menu.deleteArmed) {
          del.textContent = DELETE_LABELS[1];
          del.classList.add("void-menu-item--danger");
          menu.deleteArmed = setTimeout(() => {
            if (!menu) return;
            menu.deleteArmed = 0;
            del.textContent = DELETE_LABELS[0];
            del.classList.remove("void-menu-item--danger");
          }, 3000);
          return;
        }
        closeMenu();
        deleteTheme(id);
      });
      menu = el(
        "div",
        { class: "void-menu", role: "menu", "aria-label": themeName(id) },
        item("Update with current look", () => {
          closeMenu();
          updateTheme(id);
        }),
        item("Rename", () => {
          closeMenu();
          renameTheme(id);
        }),
        del,
      );
      menu.deleteArmed = 0;
      document.body.append(menu);
      const r = menu.getBoundingClientRect();
      menu.style.left = `${Math.max(4, Math.min(x, innerWidth - r.width - 4))}px`;
      menu.style.top = `${Math.max(4, Math.min(y, innerHeight - r.height - 4))}px`;
      document.addEventListener("pointerdown", onMenuOutside, true);
      document.addEventListener("keydown", onMenuKey, true);
      menu.querySelector("button").focus();
    }
    // On the window, before anything else sees it, so Spotify's own menu doesn't open as well;
    // removed when the settings window closes
    const onContextMenu = (e) => {
      const button = presetGrid.contains(e.target) && e.target.closest(".void-preset[data-preset]");
      if (!button?.dataset.preset.startsWith(USER_PREFIX)) return; // built-in presets: Spotify's menu
      e.preventDefault();
      e.stopImmediatePropagation();
      openMenu(button.dataset.preset, e.clientX, e.clientY);
    };
    window.addEventListener("contextmenu", onContextMenu, true);
    presetGrid.addEventListener("dblclick", (e) => {
      const button = e.target.closest?.(".void-preset[data-preset]");
      if (button?.dataset.preset.startsWith(USER_PREFIX)) renameTheme(button.dataset.preset);
    });

    // Export and Import beside the Preset heading; a label with an icon in front
    const iconLabel = (button, icon, text) => button.replaceChildren(el("span", { class: "void-icon", html: icon }), el("span", { textContent: text }));
    const exportButton = el("button", { type: "button", class: "void-button void-button-icon" });
    iconLabel(exportButton, EXPORT_ICON, "Export");
    let exportTimer = 0;
    exportButton.addEventListener("click", async () => {
      const ok = await copyText(themeToText(themeName(draft.preset) || "Theme", draft));
      iconLabel(exportButton, ok ? CHECK_ICON : EXPORT_ICON, ok ? "Copied" : "Copy failed");
      clearTimeout(exportTimer);
      exportTimer = setTimeout(() => iconLabel(exportButton, EXPORT_ICON, "Export"), 2000);
    });
    const importInput = el("input", {
      class: "void-input",
      type: "text",
      placeholder: "Paste a theme's text from Export",
      spellcheck: false,
      "aria-label": "Theme text to import",
    });
    const importField = el("div", { class: "void-import", hidden: true }, importInput);
    const importButton = el("button", { type: "button", class: "void-button void-button-icon", "aria-expanded": "false" });
    iconLabel(importButton, IMPORT_ICON, "Import");
    const setImportOpen = (open) => {
      importField.hidden = !open;
      importButton.setAttribute("aria-expanded", String(open));
      importInput.value = "";
      importInput.setAttribute("aria-invalid", "false");
      themeHint.textContent = "";
      if (open) importInput.focus();
    };
    importButton.addEventListener("click", () => setImportOpen(importField.hidden));
    importInput.addEventListener("input", () => {
      const text = importInput.value.trim();
      const theme = text && themeFromText(text);
      if (theme) {
        setImportOpen(false);
        setDraft(theme.settings); // like a slider: Apply makes it stick
        say(`"${theme.name}" imported. Apply keeps it, + Save saves it.`);
        return;
      }
      importInput.setAttribute("aria-invalid", String(!!text));
      themeHint.textContent = text ? "Not a theme: paste the text that Export copies." : "";
    });
    importInput.addEventListener("keydown", (e) => {
      if (e.key !== "Escape") return;
      e.preventDefault(); // closes the field, not the window (#82)
      setImportOpen(false);
    });

    // #118: the grid collapses behind a header that shows the selected preset; collapsed by
    // default, it stays open or closed the way it was left (only the window's own state).
    const presetSwatch = el("span", { class: "void-preset-swatch" });
    const presetName = el("span", { class: "void-preset-current" });
    const presetToggle = el(
      "button",
      { type: "button", class: "void-preset-toggle", "aria-controls": "void-presets" },
      el("span", { class: "void-section", textContent: "Preset" }), // a heading like "Layout"
      presetSwatch,
      presetName,
      el("span", { class: "void-chevron", "aria-hidden": "true" }),
    );
    const setPresetsOpen = (open) => {
      presetGrid.hidden = !open;
      presetToggle.setAttribute("aria-expanded", String(open));
      localStorage.setItem(PRESETS_OPEN_KEY, open ? "1" : "0");
    };
    presetToggle.addEventListener("click", () => setPresetsOpen(presetGrid.hidden));
    setPresetsOpen(localStorage.getItem(PRESETS_OPEN_KEY) === "1");
    const presetHead = el("div", { class: "void-preset-head" }, presetToggle, el("div", { class: "void-preset-tools" }, exportButton, importButton));
    const presetRow = el("div", { class: "void-preset-row" }, presetHead, importField, themeHint, presetGrid);
    controls.push({
      sync: () => {
        presetButtons.forEach((b) => b.setAttribute("aria-checked", String(draft.preset === b.dataset.preset)));
        swatchColours(presetSwatch, presetDefaults(draft.preset));
        presetName.textContent = themeName(draft.preset) || "Base";
      },
    });

    // Which colour the picker edits (#105): two boxes in the colours they stand for. The accent
    // box shows the accent in use (Spotify's green when Off, the found one for cover/background).
    const targetSwatches = { accent: el("span", { class: "void-target-swatch" }), base: el("span", { class: "void-target-swatch" }) };
    const targetButtons = ["accent", "base"].map((t) =>
      el(
        "button",
        {
          type: "button",
          role: "radio",
          class: "void-target",
          "data-target": t,
          onclick: () => {
            pickerTarget = t;
            syncAll();
          },
        },
        targetSwatches[t],
        el("span", { textContent: t === "base" ? "Base" : "Accent" }),
      ),
    );
    const targetRow = el("div", { class: "void-targets", role: "radiogroup", "aria-label": "Colour to edit" }, ...targetButtons);
    arrowKeys(targetRow, targetButtons);
    controls.push({
      sync: () => {
        targetButtons.forEach((b) => b.setAttribute("aria-checked", String(b.dataset.target === pickerTarget)));
        targetSwatches.accent.style.backgroundColor = accentInUse();
        targetSwatches.base.style.backgroundColor = draft.baseColour;
      },
    });

    // Buttons: Self-test, Audit in 5 s (left, developer mode only, #77), Reset (middle), Apply (right)
    const testButton = el("button", { class: "void-button void-button-test", type: "button", textContent: "Self-test" });
    testButton.addEventListener("click", async () => {
      testButton.disabled = true;
      try {
        const report = await runSelfTest({
          onProgress: (done, total) => {
            // Three-digit counts need a wider button
            if (String(total).length > testDigits) fitTestButton(String(total).length);
            testButton.textContent = `${done}/${total}`;
          },
        });
        const copied = await copyText(formatReport(report));
        // Short labels one after the other, so the button stays narrow (#77)
        testButton.textContent = report.summary;
        await wait(1500);
        testButton.textContent = copied ? "\u2713 Copied" : "Copy failed";
        await wait(1000);
      } catch (e) {
        noteError("self-test", e);
        testButton.textContent = "Test failed";
        await wait(2500);
      }
      if (content.isConnected) syncAll(); // the test refreshes from the saved settings: show the draft's base colour again
      testButton.disabled = false;
      testButton.textContent = "Self-test";
    });

    // The self-test button keeps the width of its widest label, so the other buttons don't move
    // while it counts (#77). Digits are tabular (user.css), so zeros stand for every count.
    let testDigits = 2;
    function fitTestButton(digits) {
      testDigits = digits;
      testButton.style.minWidth = `${Math.ceil(widestLabel(testButton, testLabels(digits)))}px`;
    }

    // Outlines, shadows and ::after borders: where a ring around an element comes from
    const ringOf = (h) => {
      const out = [];
      for (const [part, st] of [["", getComputedStyle(h)], ["::after", getComputedStyle(h, "::after")], ["::before", getComputedStyle(h, "::before")]]) {
        if (part && st.content === "none") continue;
        if (st.outlineStyle !== "none" && parseFloat(st.outlineWidth)) out.push(`${part}outline ${st.outlineWidth} ${st.outlineColor}`);
        if (st.boxShadow !== "none") out.push(`${part}shadow ${st.boxShadow}`);
        if (st.borderStyle !== "none" && parseFloat(st.borderWidth)) out.push(`${part}border ${st.borderWidth} ${st.borderColor}`);
      }
      return out.length ? ` [${out.join("; ")}]` : "";
    };
    // Audit in 5 s: for menus and other popups that close when the settings window opens.
    // Closes the settings window, waits, copies the audit and says so in a toast.
    const auditButton = el("button", { class: "void-button", type: "button", textContent: "Audit in 5 s" });
    auditButton.addEventListener("click", async () => {
      Spicetify.PopupModal.hide();
      Spicetify.showNotification?.("The Void: open a menu or point at something now, audit in 5 s");
      await wait(5000);
      try {
        const result = paintAudit();
        // What the pointer is over: for hover colours the audit can't see otherwise
        const hovered = [...document.querySelectorAll(":hover")].slice(-8).reverse();
        const hoverLines = hovered.length
          ? ["hovered (innermost first):", ...hovered.map((h) => `  ${describe(h)} ${getComputedStyle(h).backgroundColor}${ringOf(h)}${auditHint(h) ? ` ← ${auditHint(h)}` : ""}`)]
          : [];
        const text = [formatReport({ summary: "", failed: [], audit: result }).replace(/self-test: (?=\n|$)/, "audit after 5 s"), ...hoverLines].join("\n");
        const copied = await copyText(text);
        Spicetify.showNotification?.(copied ? `The Void: audit copied (${result.count} in other colours)` : "The Void: audit copy failed, see console");
        log("audit after 5 s", result);
      } catch (e) {
        noteError("audit", e);
        Spicetify.showNotification?.("The Void: audit failed, see console");
      }
    });

    let resetArmed = 0;
    const resetButton = el("button", { class: "void-button", type: "button", textContent: "Reset" });
    resetButton.addEventListener("click", () => {
      const disarm = () => {
        resetArmed = 0;
        resetButton.textContent = "Reset";
        resetButton.classList.remove("void-button--danger");
      };
      if (!resetArmed) {
        resetButton.textContent = RESET_LABELS[1];
        resetButton.classList.add("void-button--danger"); // red like Delete (#66)
        resetArmed = setTimeout(disarm, 3000);
        return;
      }
      clearTimeout(resetArmed);
      disarm();
      urlError("");
      // the selected preset's values, not Base (#87); a saved theme's: the preset it was saved
      // from (#121); still needs Apply
      setDraft(presetDefaults(resetPreset(draft.preset)));
    });

    const applyButton = el("button", { class: "void-button", type: "button", textContent: "Apply" });
    applyButton.addEventListener("click", () => {
      settings = validateSettings(draft);
      localStorage.setItem(KEY, JSON.stringify(settings));
      scheduleRefresh(0);
      syncAll();
    });

    const buttonRow = el("div", { class: "void-buttons" }, testButton, ...(isDeveloperMode() ? [auditButton] : []), resetButton, applyButton);

    const panelOpacityRow = slider("Panel opacity", "panelOpacity", " %");
    const panelOpacityControl = controls[controls.length - 1];

    const content = el(
      "div",
      { class: "void-settings" },
      presetRow,
      // #118: Layout between the presets and the background settings
      el("div", { class: "void-section", textContent: "Layout" }),
      // Two short switches side by side
      el(
        "div",
        { class: "void-pair" },
        el("div", {}, ...switchRow("Hide now-playing sidebar", "hideNowPlaying", "Hides the sidebar strip Spotify leaves when it's closed.")),
        el(
          "div",
          {},
          ...switchRow(
            "Transparent window controls",
            "windowControls",
            IS_WINDOWS ? "Brightens the strip behind the minimise, maximise and close buttons." : "Windows only.",
          ),
        ),
      ),
      el("div", { class: "void-section", textContent: "Background" }),
      preview,
      segmented("Background", "bgSource", [
        ["cover", "Album cover"],
        ["custom", "Custom image"],
        ["off", "Off"],
      ]),
      urlInput,
      urlHint,
      slider("Blur", "blur", " px"),
      slider("Brightness", "brightness", " %"),
      slider("Contrast", "contrast", " %"),
      slider("Saturation", "saturation", " %"),
      el("div", { class: "void-section", textContent: "Panels" }),
      ...switchRow(
        "See-through panels",
        "panels",
        "Turn see-through off for the lightest setup: solid panels, no background.",
        (on) => (on ? "see-through" : "solid"),
        (v) => v === "see-through",
      ),
      panelOpacityRow,
      el("div", { class: "void-section", textContent: "Colours" }),
      segmented("Accent", "accentSource", [
        ["off", "Off"],
        ["cover", "Album cover"],
        ["background", "Background"],
        ["custom", "Custom"],
      ]),
      targetRow,
      picker,
      buttonRow,
    );

    function syncAll() {
      controls.forEach((c) => c.sync());
      // #60, #105, #107: the draft's accent and base colour preview in the whole app behind the
      // window straight away (a cover or background accent once it is found); Apply keeps them,
      // closing without Apply puts the saved ones back.
      findDraftAccent();
      setRootVars(accentVars(modal.previewAccent() || state.accent?.hex || SPOTIFY_GREEN));
      setRootVars(baseVars(draft.baseColour));
      panelOpacityControl.input.disabled = panelOpacityControl.number.disabled = draft.panels === "solid";
      applyButton.disabled = JSON.stringify(validateSettings(draft)) === JSON.stringify(settings);
    }

    // The accent found for the draft's cover or background source (#107), keyed by what it
    // depends on, so it is looked for again only when one of those changes or the song does
    let draftFound = { key: null, hex: null };
    const draftFoundKey = () => (["cover", "background"].includes(draft.accentSource) ? [draft.accentSource, draft.bgSource, draft.bgUrl, draft.baseColour, Spicetify.Player?.data?.item?.uri].join("|") : null);
    async function findDraftAccent() {
      const key = draftFoundKey();
      if (!key || key === draftFound.key) return;
      draftFound = { key, hex: null };
      const url = draft.accentSource !== "background" ? null : draft.bgSource === "custom" ? draft.bgUrl || null : draft.bgSource === "cover" ? currentCoverUrl() : null;
      let loaded = null;
      try {
        if (url) loaded = await loadBgImage(url);
      } catch {
        // unreadable: findAccent falls back to the cover, as when applied
      }
      const found = await findAccent(draft, loaded);
      if (draftFound.key !== key || !modal.open) return; // the draft changed meanwhile, or the window closed
      draftFound.hex = found.hex;
      syncAll();
    }

    // The button bar sits below the scrolling part, like the header above it (#107)
    function pinButtons() {
      let scroller = content.parentElement;
      while (scroller && !scroller.matches(".GenericModal") && !/auto|scroll/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement;
      if (!scroller || scroller.matches(".GenericModal")) return; // nothing scrolls: the bar stays where it is
      scroller.classList.add("void-settings-scroll"); // reserves the scrollbar's room (user.css)
      scroller.parentElement.classList.add("void-settings-frame");
      scroller.after(buttonRow);
      const st = getComputedStyle(scroller);
      // The bar lines up with the content: the same side padding, plus the scrollbar's room
      const gutter = scroller.offsetWidth - scroller.clientWidth - (parseFloat(st.borderLeftWidth) || 0) - (parseFloat(st.borderRightWidth) || 0);
      buttonRow.style.paddingLeft = st.paddingLeft;
      buttonRow.style.paddingRight = `${(parseFloat(st.paddingRight) || 0) + gutter}px`;
      buttonRow.classList.add("void-buttons-footer");
      // The scrolling part keeps the height it has with the picker hidden, so showing the picker
      // adds a scrollbar instead of growing the window (a small screen still shrinks it)
      const wasHidden = picker.hidden;
      picker.hidden = true;
      const padY = st.boxSizing === "border-box" ? 0 : (parseFloat(st.paddingTop) || 0) + (parseFloat(st.paddingBottom) || 0);
      scroller.style.height = `${scroller.scrollHeight - padY}px`;
      picker.hidden = wasHidden;
      pinned.scroller = scroller;
    }
    const pinned = { scroller: null };

    Spicetify.PopupModal.display({ title: "The Void settings", content, isLarge: false });
    pinButtons();
    fitTestButton(2); // in the page now, so the labels can be measured
    // #89: Reset as wide as "Confirm reset", so arming it doesn't move the other buttons
    resetButton.style.minWidth = `${Math.ceil(widestLabel(resetButton, RESET_LABELS))}px`;
    modal.open = true;
    modal.previewAccent = () =>
      draft.accentSource === "custom"
        ? normaliseHex(draft.accentColour)
        : draft.accentSource === "off"
          ? SPOTIFY_GREEN
          : (draftFound.key === draftFoundKey() && draftFound.hex) || null;
    // A new song changes the album-cover preview and a cover accent
    modal.onRefresh = () => {
      drawPreview();
      syncAll();
    };
    syncAll();
    drawPreview();
    // #82: Escape closes the window like × (unapplied changes are dropped)
    const onEscape = (e) => {
      if (!content.isConnected || !closesOnEscape(e)) return;
      e.preventDefault();
      Spicetify.PopupModal.hide();
    };
    document.addEventListener("keydown", onEscape);
    modal.closesOnEscape = true;
    // PopupModal has no close callback: notice when our content leaves the page (the draft is dropped).
    const watcher = setInterval(() => {
      if (!content.isConnected) {
        document.removeEventListener("keydown", onEscape);
        modal.closesOnEscape = false;
        modal.open = false;
        // drop an unapplied accent and base colour preview
        setRootVars(baseVars(settings.baseColour));
        if (state.accent?.hex) setRootVars(accentVars(state.accent.hex));
        modal.onRefresh = () => {};
        modal.previewAccent = () => null;
        // Spicetify may reuse the window for another popup: take the bar and its classes away
        buttonRow.remove();
        pinned.scroller?.style.removeProperty("height");
        document.querySelectorAll(".void-settings-frame, .void-settings-scroll").forEach((e) => e.classList.remove("void-settings-frame", "void-settings-scroll"));
        clearTimeout(exportTimer);
        clearTimeout(hintTimer);
        closeMenu();
        window.removeEventListener("contextmenu", onContextMenu, true);
        clearTimeout(copiedTimer);
        clearInterval(watcher);
      }
    }, 1000);
  }

  // Clipboard: Spotify's ClipboardAPI, then the web API, then execCommand. True when one worked.
  async function copyText(text) {
    const tries = [
      () => Spicetify.Platform.ClipboardAPI.copy(text),
      () => navigator.clipboard.writeText(text),
    ];
    for (const t of tries) {
      try {
        await Promise.race([Promise.resolve().then(t), new Promise((_, no) => setTimeout(() => no(new Error("timeout")), 1500))]);
        return true;
      } catch {
        // next way
      }
    }
    const area = el("textarea", { value: text });
    area.style.cssText = "position:fixed;opacity:0";
    document.body.append(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    return ok;
  }

  // ---------- Self-test ----------
  function mainScrollNode() {
    for (const s of MAIN_SCROLL) {
      const n = document.querySelector(s);
      if (n) return n;
    }
    return null;
  }

  // Scrolls the main view for `ms` and records frame times (programmatic, 150 px per frame).
  async function scrollBench(ms = 3000) {
    const node = mainScrollNode();
    if (!node) return { error: "main view scroll container not found" };
    const start = node.scrollTop;
    const max = node.scrollHeight - node.clientHeight;
    if (max < 1) return { error: "the current page doesn't scroll: open a long playlist" };
    const deltas = [];
    let dir = 1;
    await new Promise((resolve) => {
      let last = performance.now();
      const t0 = last;
      const step = (now) => {
        deltas.push(now - last);
        last = now;
        let next = node.scrollTop + dir * 150;
        if (next >= max) dir = -1;
        if (next <= 0) dir = 1;
        next = Math.min(max, Math.max(0, next));
        node.scrollTop = next;
        if (now - t0 < ms) requestAnimationFrame(step); // lint-allow: selftest
        else resolve();
      };
      requestAnimationFrame(step); // lint-allow: selftest
    });
    node.scrollTop = start;
    return { ...frameStats(deltas.slice(1)), scrollRange: max };
  }

  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  // #23: simulates the pointer over a bar (80 % along) and records which parts appear or
  // change, to find the element that draws the hover segment. Moves the pointer away afterwards.
  async function probeBarHover(bar) {
    const parts = () =>
      [...bar.querySelectorAll("*")].map((e) => {
        const s = getComputedStyle(e);
        return {
          el: describe(e),
          bg: s.backgroundColor,
          ...(s.backgroundImage !== "none" ? { bgImage: s.backgroundImage.slice(0, 100) } : {}),
          w: Math.round(e.getBoundingClientRect().width),
        };
      });
    const r = bar.getBoundingClientRect();
    const x = r.left + r.width * 0.8;
    const y = r.top + r.height / 2;
    // The topmost element of the bar itself: the settings window's overlay lies on top of it.
    const target = document.elementsFromPoint(x, y).find((e) => bar.contains(e)) || bar;
    // React derives enter/leave from over/out events and their relatedTarget.
    const fire = (types) =>
      types.forEach((t) => {
        const Ev = t.startsWith("pointer") ? PointerEvent : MouseEvent;
        const opts = { bubbles: !/enter|leave/.test(t), cancelable: true, clientX: x, clientY: y, pointerType: "mouse", isPrimary: true, relatedTarget: document.body };
        target.dispatchEvent(new Ev(t, opts));
      });
    const before = parts();
    fire(["pointerover", "pointerenter", "mouseover", "mouseenter", "pointermove", "mousemove"]);
    await wait(200);
    const during = parts();
    fire(["pointerout", "pointerleave", "mouseout", "mouseleave"]);
    const key = (p) => JSON.stringify(p);
    const seen = new Set(before.map(key));
    // Every painted part, pseudo-elements included: a segment drawn on :hover still has its colour rule.
    const painted = [];
    for (const e of [bar, ...bar.querySelectorAll("*")]) {
      for (const pseudo of [null, "::before", "::after"]) {
        const s = getComputedStyle(e, pseudo);
        if (pseudo && s.content === "none") continue;
        const bgImage = s.backgroundImage !== "none" ? ` ${s.backgroundImage.slice(0, 60)}` : "";
        if (s.backgroundColor !== "rgba(0, 0, 0, 0)" || bgImage) painted.push(`${describe(e)}${pseudo || ""} ${s.backgroundColor}${bgImage}`);
      }
    }
    return { target: describe(target), changed: during.filter((p) => !seen.has(key(p))), during, painted };
  }

  // #9: scrolls the main view until the track-list header sticks, and compares it with the
  // header at the top of the page (classes, attributes, colours), then scrolls back.
  // Chromium updates the stuck state a frame after scrolling, hence the waits.
  async function probeStickyHeader() {
    const node = mainScrollNode();
    const header = document.querySelector(SELECTORS.trackListHeader);
    if (!node || !header) return null;
    const row = header.querySelector(".main-trackList-trackListHeaderRow");
    const topBar = document.querySelector(SELECTORS.topBarBackground);
    const rect = (e) => {
      const r = e.getBoundingClientRect();
      return [r.left, r.top, r.width, r.height].map(Math.round);
    };
    const snap = () => {
      const s = getComputedStyle(header);
      return {
        classes: [...header.classList],
        attrs: Object.fromEntries([...header.attributes].filter((a) => a.name !== "class").map((a) => [a.name, a.value])),
        position: s.position,
        top: s.top,
        containerType: s.containerType,
        headerBg: s.backgroundColor,
        rowBg: row ? getComputedStyle(row).backgroundColor : null,
        // #89: with see-through panels the stuck row paints the panel picture on ::before
        rowBefore: row ? (({ backgroundImage, backgroundPosition, left }) => ({ img: backgroundImage.replace(/url\("blob:[^"]+"\)/, "url(blob)").slice(0, 60), pos: backgroundPosition.split(", ")[1], left }))(getComputedStyle(row, "::before")) : null,
        // Anything painting in the gap left of the row (#89: a dark piece was reported there)
        leftGap: row
          ? document
              .elementsFromPoint((header.getBoundingClientRect().left + row.getBoundingClientRect().left) / 2, row.getBoundingClientRect().top + row.getBoundingClientRect().height / 2)
              .filter((e) => header.contains(e) && e !== header && (getComputedStyle(e).backgroundColor !== "rgba(0, 0, 0, 0)" || getComputedStyle(e).backgroundImage !== "none"))
              .map((e) => `${describe(e)} ${getComputedStyle(e).backgroundColor}`)
          : [],
        topBar: topBar ? { bg: getComputedStyle(topBar).backgroundColor, opacity: getComputedStyle(topBar).opacity, rect: rect(topBar) } : null,
        header: rect(header),
        row: row ? rect(row) : null,
      };
    };
    const start = node.scrollTop;
    try {
      node.scrollTop = 0;
      await wait(150);
      const top = snap();
      const viewTop = node.getBoundingClientRect().top;
      const target = header.getBoundingClientRect().top - viewTop + 400;
      const scrolled = node.scrollHeight - node.clientHeight >= target;
      node.scrollTop = target;
      await wait(150);
      const below = snap();
      const stuck = scrolled && Math.abs(below.header[1] - viewTop - (parseFloat(below.top) || 0)) <= 2;
      const clear = "rgba(0, 0, 0, 0)";
      const changes = {
        classesAdded: below.classes.filter((c) => !top.classes.includes(c)),
        classesRemoved: top.classes.filter((c) => !below.classes.includes(c)),
        attrs: Object.keys({ ...top.attrs, ...below.attrs }).filter((k) => top.attrs[k] !== below.attrs[k]),
      };
      return {
        stuck,
        scrolled,
        dark: below.headerBg !== clear || (below.rowBg !== null && below.rowBg !== clear),
        picture: !!below.rowBefore && below.rowBefore.img.startsWith("linear-gradient") && parseFloat(below.rowBefore.left) < -(below.row?.[0] || 0),
        // The picture lines up: shifted by the row's place on screen (its ::before starts 100vw to the left)
        pictureAt: below.row ? `${innerWidth - below.row[0]}px ${-below.row[1]}px` : null,
        scrollStateQueries: CSS.supports("container-type", "scroll-state"),
        changes,
        top,
        below,
      };
    } finally {
      node.scrollTop = start;
    }
  }

  // The same scroll run in five setups, so the numbers say what The Void costs:
  //   void        as configured
  //   gpuScroll   plus will-change: transform on the scroll container (forces GPU scrolling,
  //               which Chromium may skip for a see-through scroller at 1× scale)
  //   solid       solid panels, no background canvas
  //   voidOff     The Void's user.css switched off and the canvas hidden (close to plain Spotify)
  //   voidAgain   as configured, once more (the first run may be slowed by rows still loading)
  // Everything is restored afterwards.
  async function benchVariants(ms = 2000, onStep = () => {}) {
    const node = mainScrollNode();
    const out = {
      pxPerFrame: 150,
      msPerSetup: ms,
      page: window.Spicetify?.Platform?.History?.location?.pathname || location.pathname,
    };
    if (!node) return { ...out, error: "main view scroll container not found" };
    // user.css: Spicetify's link, or Marketplace's <style> (#124); both can be switched off
    const css = [...document.querySelectorAll('link[rel="stylesheet"], style.marketplaceUserCSS')].filter((l) => l.matches("style") || /user\.css/.test(l.href));
    const gpu = el("style", { textContent: `${MAIN_SCROLL.join(", ")} { will-change: transform; }` });
    const solidBefore = document.body.classList.contains("void-solid");
    // The settings window keeps its look while user.css is off (#25)
    const settingsCss = el("style", {
      textContent: css
        .flatMap((l) => {
          try {
            return [...l.sheet.cssRules].filter((r) => isSettingsRule(r.selectorText)).map((r) => r.cssText);
          } catch {
            return [];
          }
        })
        .join("\n"),
    });
    const setups = {
      void: () => {},
      gpuScroll: () => document.head.append(gpu),
      solid: () => document.body.classList.add("void-solid"),
      voidOff: () => {
        document.head.append(settingsCss);
        css.forEach((l) => (l.disabled = true));
        bg.canvases.forEach((c) => (c.style.display = "none"));
      },
      // The first setup again: shows whether the order (rows still loading) skews the numbers
      voidAgain: () => {},
    };
    const restore = () => {
      gpu.remove();
      document.body.classList.toggle("void-solid", solidBefore);
      css.forEach((l) => (l.disabled = false));
      bg.canvases.forEach((c) => (c.style.display = ""));
    };
    try {
      await scrollBench(ms); // warm-up as long as a run: a shorter one left the first setup at half speed
      onStep();
      for (const [name, apply] of Object.entries(setups)) {
        apply();
        await wait(400);
        out[name] = await scrollBench(ms);
        restore();
        onStep();
        await wait(200);
      }
    } finally {
      restore();
      // A stylesheet switched back on takes a moment to apply: the copy stays until then (#25)
      await wait(1000);
      settingsCss.remove();
    }
    out.userCssFound = css.length;
    return out;
  }

  const SELECTORS = {
    navBar: ".Root__nav-bar",
    mainView: ".Root__main-view",
    rightSidebar: ".Root__right-sidebar",
    nowPlayingView: "aside.NowPlayingView",
    playerBar: ".Root__now-playing-bar",
    playerBarInner: ".main-nowPlayingBar-nowPlayingBar",
    playButton: '[data-testid="control-button-playpause"]',
    skipBack: '[data-testid="control-button-skip-back"]',
    skipForward: '[data-testid="control-button-skip-forward"]',
    progressBar: ".progress-bar",
    volumeBar: '[data-testid="volume-bar"] .progress-bar, .volume-bar .progress-bar',
    trackListHeader: ".main-trackList-trackListHeader",
    topBarBackground: ".main-topBar-background",
    entityHeaderColour: ".main-entityHeader-backgroundColor",
    homeHeader: ".main-home-homeHeader",
    shortcuts: ".view-homeShortcutsGrid-shortcut",
    cards: ".main-card-card",
    chips: '[data-encore-id="chip"]',
    outlinedButtons: '[data-encore-id="buttonSecondary"], [class*="-legacy-button-secondary"]',
    bannerImage: '.main-view-container [data-testid="background-image"]',
    overscrollBackground: '.main-view-container [data-testid="overscroll-background"]',
    searchBar: ".main-globalNav-searchInputContainer .main-topBar-searchBar",
    topBarButtons: ".main-globalNav-historyButtonsContainer button, .custom-navlink",
  };
  const HASHED = [
    "WLAk85ZDVJOveF8S8x2S",
    "hbNOZbHD3bPL3OcHQWNn",
    "uP1rcUSIWCFaOZaoH0ZG",
    "r8bczAWCEgb9_L0iyIcc",
    "IfBZ5VdI_2nwDMl4H6Yh",
    "bXvkHCNOXigrpicAqmgd",
    "kMaYBahSBLOnErF7DLR2",
    "xCEkyVpabf3oVGmFQVej",
    "venMPE3QitySGonlITLf",
    "ZNdHcrLKbf8H6SBKh71v", // context menu (only while one is open)
    "Kxn4m_BkzsLT3UCqj50Y", // context menu surface (only while one is open)
    "ATzSlFakPhgCcp6m2wgQ", // search dropdown (only while open)
    "aYrGezWPyZz_XsNgtAtu", // search popup header (Ctrl+K, only while open)
    "LoCG83D_ga0ep6hpAjKw", // search popup field (Ctrl+K, only while open)
    "w3ZKsZqmWIEYbad3RN9N", // context menu container (only while one is open)
    "yp9K_GG6MgsoxKPtPMPE", // right-click menu list, painted in the card grey (only while open)
    "Ngh5g8b9Vc8LR1Ev25gN", // search dropdown row (only while open)
    "cBaCr8a86htxgcL815Aw", // selected track row (only while a row is selected)
  ];

  // Spotify's greens as getComputedStyle writes them (#1ed760, #1db954, #3be477, #1fdf64, #1abc54)
  const SPOTIFY_GREENS = new Set(["rgb(30, 215, 96)", "rgb(29, 185, 84)", "rgb(59, 228, 119)", "rgb(31, 223, 100)", "rgb(26, 188, 84)"]);

  function describe(e) {
    return `${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ""}${[...e.classList].slice(0, 3).map((c) => `.${c}`).join("")}`;
  }

  // Short text report by default; the whole report object with { full: true }.
  // What paints the pixel under the mouse pointer, for hovers and menus the self-test can't
  // open: run __void.paintAt() in DevTools, then within the delay hover the spot (or open the
  // menu and point at its background). Lists every element there, top first, with its
  // background and that of its ::before/::after, and copies the list.
  let pointer = null;
  document.addEventListener("pointermove", (e) => (pointer = [e.clientX, e.clientY]), { passive: true });
  async function paintAt(delay = 4000) {
    log(`paintAt: point at the spot within ${delay / 1000} s`);
    await wait(delay);
    if (!pointer) return "paintAt: no pointer position yet (move the mouse over Spotify)";
    const clear = (bg) => !bg || bg === "rgba(0, 0, 0, 0)" || bg === "none";
    const lines = [`[void] paintAt ${pointer.join(",")}`];
    for (const e of document.elementsFromPoint(...pointer)) {
      const parts = [];
      const own = getComputedStyle(e);
      if (!clear(own.backgroundColor)) parts.push(`bg ${own.backgroundColor}`);
      if (!clear(own.backgroundImage)) parts.push(`img ${own.backgroundImage.slice(0, 60)}`);
      for (const pseudo of ["::before", "::after"]) {
        const p = getComputedStyle(e, pseudo);
        if (p.content !== "none" && !clear(p.backgroundColor)) parts.push(`${pseudo} ${p.backgroundColor}`);
      }
      const cls = [...e.classList].join(".");
      if (parts.length) lines.push(`${e.tagName.toLowerCase()}${cls ? `.${cls}` : ""}: ${parts.join(" · ")}`);
    }
    const text = lines.join("\n");
    await copyText(text);
    log(text);
    return text;
  }

  // Paint audit (#46): every element (and ::before/::after) in the panels and open popups that
  // paints a background The Void didn't choose. Run __void.audit() in DevTools: it copies the
  // JSON. Entries are grouped by element, part and colour; `hint` is the nearest ancestor with
  // a stable name (data-testid, data-encore-id or a readable class), to write a selector from.
  // Most specific first: an element counts for the first root that contains it.
  const AUDIT_ROOTS = {
    popups: '[role="dialog"], [role="menu"], .main-popper-container, [data-tippy-root], .encore-announcement-set, .notistack-SnackbarContainer, #context-menu',
    nowPlaying: "[data-npv-root], aside.NowPlayingView",
    rightSidebar: ".Root__right-sidebar",
    navBar: ".Root__nav-bar",
    mainView: ".Root__main-view",
    playerBar: ".Root__now-playing-bar",
  };
  const AUDIT_VARS = [
    "--background-base",
    "--background-highlight",
    "--background-press",
    "--background-elevated-base",
    "--background-elevated-highlight",
    "--background-tinted-base",
    "--background-tinted-highlight",
    "--list-row-hover-bg",
  ];
  const readable = (c) => /^(main|view|x|artist|search|playlist|queue|encore|e-\d+|Root)[-_]/.test(c);
  function auditHint(e) {
    for (let n = e, i = 0; n && i < 8; n = n.parentElement, i++) {
      const id = n.getAttribute("data-testid") || n.getAttribute("data-encore-id");
      if (id) return `${n.tagName.toLowerCase()}[${n.hasAttribute("data-testid") ? "data-testid" : "data-encore-id"}="${id}"]${n === e ? "" : ` (${i} up)`}`;
      const c = [...n.classList].find(readable);
      if (c) return `.${c}${n === e ? "" : ` (${i} up)`}`;
    }
    return "";
  }
  // Not The Void's to colour: content colours Spotify sets inline (category tiles, colour
  // placeholders), the grey behind artwork until it loads, range inputs, resize handles.
  const ARTWORK = '.x-entityImage-imageContainer, [data-testid="cover-art-button"]';
  function auditSkip(e) {
    // Hidden by an ancestor (e.g. a card's play button until hover)
    if (e.checkVisibility && !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return true;
    if (e.closest(ARTWORK)) return true;
    // Inline content colours, on the element or the box it fills (category tiles)
    if (/background|--/.test((e.getAttribute("style") || "") + (e.parentElement?.getAttribute("style") || ""))) return true;
    // Range inputs, resize handles, toggle knobs, and red buttons for destructive actions (Delete)
    if (e.matches('input[type="range"], [class*="LayoutResizer"], .x-toggle-indicator, .encore-negative-set')) return true;
    return Boolean(e.querySelector(`:scope > img, :scope > div > img, :scope > picture, :scope > :is(${ARTWORK})`)) || coveredByArt(e);
  }
  // Artwork placeholders: an image inside (or artwork) covers at least 90 % of the element
  function coveredByArt(e) {
    if (e.closest(ARTWORK)) return true;
    if (getComputedStyle(e).backgroundImage.includes("url(")) return true; // colour only shows until the picture loads
    const r = e.getBoundingClientRect();
    const area = r.width * r.height;
    if (!area) return false;
    const imgs = e.querySelectorAll("img, picture, video");
    if (imgs.length > 3) return false; // a placeholder wraps one picture, not a whole shelf
    for (const img of imgs) {
      const i = img.getBoundingClientRect();
      if (i.width * i.height >= area * 0.9) return true;
    }
    // A layer just inside with a background picture (the artist pick)
    for (const c of [...e.querySelectorAll(":scope > *, :scope > * > *")].slice(0, 20)) {
      if (!getComputedStyle(c).backgroundImage.includes("url(")) continue;
      const i = c.getBoundingClientRect();
      if (i.width * i.height >= area * 0.9) return true;
    }
    return false;
  }
  // A black surface at `alpha` as getComputedStyle writes it: the base colour (#87).
  function baseAt(alpha) {
    return `rgba(${hexToRgb(settings.baseColour).join(", ")}, ${alpha})`;
  }
  function resolveColour(value) {
    const probe = document.createElement("div");
    probe.style.backgroundColor = value;
    document.body.append(probe);
    const out = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return out;
  }
  function paintAudit(limit = 120) {
    const own = {};
    for (const name of ["panel", "sticky", "elevated", "card", "card-hover"]) own[name] = resolveColour(`var(--void-${name})`);
    own.base = resolveColour("var(--void-base)"); // under the header backdrops (#89)
    own["dark-35"] = baseAt(0.35);
    own["dark-50"] = baseAt(0.5);
    own["danger-rest"] = resolveColour("var(--void-danger-rest)"); // soft red (Delete, Marketplace's "external JS")
    own.text = resolveColour("var(--spice-text)"); // Marketplace's "light" tag (#131)
    const accent = state.accent.hex;
    const groups = new Map();
    const inline = new Map();
    // Effective opacity (own times every ancestor's), cached per element
    const fades = new Map();
    const fadeOf = (n) => {
      if (!n || n === document.documentElement) return 1;
      if (!fades.has(n)) fades.set(n, Number(getComputedStyle(n).opacity) * fadeOf(n.parentElement));
      return fades.get(n);
    };
    const ours = {};
    const vars = {};
    const seen = new Set();
    for (const [root, sel] of Object.entries(AUDIT_ROOTS)) {
      for (const top of document.querySelectorAll(sel)) {
        const rs = getComputedStyle(top);
        vars[root] ||= Object.fromEntries(AUDIT_VARS.map((v) => [v, rs.getPropertyValue(v).trim()]));
        for (const e of [top, ...top.querySelectorAll("*")]) {
          if (seen.has(e) || e.closest("svg, .void-settings") || /^(IMG|VIDEO|CANVAS|svg)$/.test(e.tagName)) continue;
          seen.add(e);
          const r = e.getBoundingClientRect();
          if (r.width < 2 || r.height < 2) continue;
          if (auditSkip(e)) {
            // Colours set inline are listed apart: usually content colours, sometimes a highlight
            if (/background|--/.test(e.getAttribute("style") || "") && !coveredByArt(e) && e.checkVisibility?.({ opacityProperty: true })) {
              const bg = getComputedStyle(e).backgroundColor;
              if (classifyPaint(bg, accent, own) === "other") {
                const k = `${root}|${describe(e)}|${bg}`;
                if (!inline.has(k)) inline.set(k, { root, el: describe(e), hint: auditHint(e), colour: bg });
              }
            }
            continue;
          }
          const fade = fadeOf(e);
          if (fade < 0.05) continue;
          const parts = [["", getComputedStyle(e)]];
          for (const p of ["::before", "::after"]) {
            const ps = getComputedStyle(e, p);
            if (ps.content !== "none" && ps.display !== "none") parts.push([p, ps]); // hidden layers paint nothing
          }
          for (const [part, st] of parts) {
            if (st.visibility === "hidden" || st.opacity === "0") continue;
            const kind = classifyPaint(st.backgroundColor, accent, own);
            if (kind === "clear" || kind === "accent") continue;
            if (kind !== "other") {
              ours[root] ||= {};
              ours[root][kind] = (ours[root][kind] || 0) + 1;
              continue;
            }
            const key = `${root}|${describe(e)}|${part}|${st.backgroundColor}`;
            const g = groups.get(key);
            if (g) g.n++;
            else {
              // What is on top at the surface's centre, if it isn't the surface or its content
              const onTop = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
              const cover = onTop && onTop !== e && !e.contains(onTop) ? describe(onTop) : undefined;
              groups.set(key, { root, el: describe(e) + part, hint: auditHint(e), colour: st.backgroundColor, ...(fade < 1 ? { opacity: Math.round(fade * 100) / 100 } : {}), ...(cover ? { cover } : {}), size: `${Math.round(r.width)}×${Math.round(r.height)}`, n: 1 });
            }
          }
        }
      }
    }
    const other = [...groups.values()];
    const npv = document.querySelector(AUDIT_ROOTS.nowPlaying);
    return {
      void: VERSION,
      accent,
      npvInsideRightSidebar: npv ? Boolean(npv.closest(AUDIT_ROOTS.rightSidebar)) : null,
      count: other.length,
      other: other.slice(0, limit),
      inline: [...inline.values()].slice(0, 20),
      ours,
      vars,
    };
  }
  async function audit() {
    const result = paintAudit();
    const text = JSON.stringify(result, null, 1);
    await copyText(text);
    log(`audit: ${result.count} surfaces in other colours (copied)`, result);
    return result;
  }

  async function selfTest({ bench = true, full = false } = {}) {
    const report = await runSelfTest({ bench });
    const result = full ? report : formatReport(report);
    // Copied like the Self-test button's report (#79); the full report as JSON
    const copied = await copyText(full ? JSON.stringify(report, null, 2) : result);
    log(copied ? `self-test: ${full ? "full report" : "report"} copied` : "self-test: copying failed, the report is returned instead");
    return result;
  }

  // onProgress(done, total): checks are one step, the benchmark's warm-up and five setups six more.
  async function runSelfTest({ bench = true, onProgress = () => {} } = {}) {
    const total = bench ? 7 : 1;
    let done = 0;
    const step = () => onProgress(++done, total);
    onProgress(0, total);
    await refresh();
    const results = [];
    const check = (id, ok, detail, element) =>
      results.push({
        id,
        ok: Boolean(ok),
        ...(element ? { element: describe(element) } : {}),
        ...(detail === undefined ? {} : { detail }),
      });
    const cs = (e) => getComputedStyle(e);

    const counts = Object.fromEntries(Object.entries(SELECTORS).map(([k, s]) => [k, document.querySelectorAll(s).length]));
    for (const k of ["navBar", "mainView", "playerBar", "playButton", "progressBar"])
      check(`selector: ${k}`, counts[k] > 0, `${SELECTORS[k]} × ${counts[k]}`);
    check("selector: right sidebar or now-playing view", counts.rightSidebar + counts.nowPlayingView > 0);
    check("main view scroll container found", mainScrollNode());

    // Base colour (#87): Spicetify's main colours and The Void's surfaces are made from it
    const rootStyle = cs(document.documentElement);
    {
      const [r, g, b] = hexToRgb(settings.baseColour);
      const want = baseVars(settings.baseColour);
      const wrong = Object.entries(want).filter(([k, v]) => rootStyle.getPropertyValue(k).trim().toLowerCase() !== v);
      check("base colour sets Spotify's main colours", wrong.length === 0, wrong.length ? wrong.map(([k, v]) => `${k} ${rootStyle.getPropertyValue(k).trim()} ≠ ${v}`) : settings.baseColour);
      const surfaces = {
        page: [resolveColour("var(--spice-main)"), `rgb(${r}, ${g}, ${b})`],
        sticky: [resolveColour("var(--void-sticky)"), settings.panels === "solid" ? `rgb(${r}, ${g}, ${b})` : baseAt(0.9)],
        elevated: [resolveColour("var(--void-elevated)"), baseAt(0.95)],
        card: [resolveColour("var(--void-card)"), settings.panels === "solid" ? null : baseAt(0.3)],
      };
      const off = Object.entries(surfaces).filter(([, [got, exp]]) => exp && got !== exp);
      check("base colour reaches the surfaces", off.length === 0, off.length ? off.map(([k, [got, exp]]) => `${k} ${got} ≠ ${exp}`) : settings.baseColour);
    }

    // Accent
    const a = state.accent;
    check("accent computed", a.hex, a);
    if (a.hex) {
      check("--spice-button is the accent", rootStyle.getPropertyValue("--spice-button").trim().toLowerCase() === a.hex);
      check("--spice-rgb-button matches", rootStyle.getPropertyValue("--spice-rgb-button").trim() === hexToRgb(a.hex).join(","));
      const play = document.querySelector(SELECTORS.playButton);
      if (play) {
        const [r, g, b] = hexToRgb(a.hex);
        check("play button has the accent background", cs(play).backgroundColor === `rgb(${r}, ${g}, ${b})`, cs(play).backgroundColor, play);
      }
      for (const k of ["skipBack", "skipForward"]) {
        const btn = document.querySelector(SELECTORS[k]);
        const [r, g, b] = hexToRgb(a.hex);
        check(`${k} has the accent colour`, btn && cs(btn).color === `rgb(${r}, ${g}, ${b})`, btn ? cs(btn).color : "not found", btn);
      }
    }

    // Background
    const bgExpected = Boolean(backgroundUrl());
    if (bgExpected) {
      const shown = document.querySelectorAll("canvas.void-bg.void-bg-shown");
      check("background drawn", state.background.drawn, state.background);
      check("one background canvas shown", shown.length >= 1, shown.length);
      const img = bg.loaded?.img;
      if (img) {
        const whole = showsWhole(img.naturalWidth, img.naturalHeight, innerWidth / innerHeight);
        const bands = whole && img.naturalWidth / img.naturalHeight > innerWidth / innerHeight;
        check("background has no bands above or below the picture", !bands, `${img.naturalWidth}x${img.naturalHeight} in ${innerWidth}x${innerHeight}`);
      }
      for (const s of ["body", "#main", ".Root", ".Root__top-container"]) {
        const e = document.querySelector(s);
        if (e) check(`${s} is transparent`, cs(e).backgroundColor === "rgba(0, 0, 0, 0)", cs(e).backgroundColor, e);
      }
    }
    for (const k of ["navBar", "mainView", "playerBarInner"]) {
      const e = document.querySelector(SELECTORS[k]);
      if (e) check(`${k} has the panel colour`, cs(e).backgroundColor !== "rgba(0, 0, 0, 0)", cs(e).backgroundColor, e);
    }

    // Expensive effects anywhere on the page (Spotify's own may show up here too)
    const heavy = { backdropFilter: [], mask: [], blurFilter: [] };
    const green = [];
    for (const e of document.querySelectorAll("*")) {
      const s = cs(e);
      for (const prop of ["color", "backgroundColor", "fill"]) {
        if (SPOTIFY_GREENS.has(s[prop]) && green.length < 8) green.push(`${describe(e)} ${prop}`);
      }
      if (s.backdropFilter && s.backdropFilter !== "none") heavy.backdropFilter.push(describe(e));
      if ((s.maskImage && s.maskImage !== "none") || (s.webkitMaskImage && s.webkitMaskImage !== "none"))
        heavy.mask.push(describe(e));
      if (s.filter && s.filter.includes("blur")) heavy.blurFilter.push(describe(e));
    }
    // With the accent off, Spotify's green is the accent on purpose.
    if (settings.accentSource !== "off") check("no Spotify green left", green.length === 0, green.length ? green : undefined);
    const equaliser = document.querySelector('img[src*="equaliser" i], img[src*="equalizer" i]');
    // Spicetify.Player throws when Spicetify started without Spotify's player (#74)
    let playing = false;
    try {
      playing = !!window.Spicetify?.Player?.isPlaying?.();
    } catch {}
    if (!equaliser && state.accent.hex && playing) {
      // Only Spotify's own GIFs count: Marketplace cards show snippet previews as GIFs (#66)
      const gifs = [...document.querySelectorAll('img[src*=".gif" i]')].filter((i) => !i.closest('[class*="marketplace"], #marketplace-readme')).map((i) => i.src);
      if (gifs.length) check("playing indicator found", false, gifs.slice(0, 3));
    }
    if (equaliser) check("playing indicator is drawn in the accent", cs(equaliser).content.includes("data:image/svg+xml"), cs(equaliser).content.slice(0, 60), equaliser);
    const equaliserImages = document.querySelectorAll('img[src*="equaliser" i], img[src*="equalizer" i]').length;
    // Information only: Spotify and Spicetify use some of these themselves. The Void's own CSS is
    // kept free of them by scripts/lint.mjs.
    const heavyInfo = Object.fromEntries(Object.entries(heavy).map(([k, list]) => [k, { count: list.length, first: list.slice(0, 8) }]));

    // Polish (#9): only where the elements are on screen (Home for the first two)
    const homeHeader = document.querySelector(SELECTORS.homeHeader);
    if (homeHeader) check("home header has no colour block", cs(homeHeader).backgroundColor === "rgba(0, 0, 0, 0)", cs(homeHeader).backgroundColor, homeHeader);
    const shortcut = document.querySelector(SELECTORS.shortcuts);
    if (shortcut) {
      const want = settings.panels === "solid" ? "rgba(255, 255, 255, 0.05)" : baseAt(0.3);
      check("shortcut cards are dark see-through", cs(shortcut).backgroundColor === want, cs(shortcut).backgroundColor, shortcut);
    }
    const sticky = await probeStickyHeader();
    if (sticky) {
      const header = document.querySelector(SELECTORS.trackListHeader);
      check("track-list header is see-through", sticky.top.headerBg === "rgba(0, 0, 0, 0)", sticky.top.headerBg, header);
      if (sticky.stuck) {
        // #89: see-through panels: once stuck, the row shows the panel picture out to both panel
        // edges, like the other headers over scrolling content; solid panels: the sticky colour
        if (settings.panels === "solid") check("track-list header is dark once stuck", sticky.dark, sticky, header);
        else {
          check("stuck track-list header shows the panel picture to the panel edges", sticky.picture, { row: sticky.below.row, before: sticky.below.rowBefore }, header);
          check("stuck track-list header picture lines up with the background", sticky.below.rowBefore?.pos === sticky.pictureAt, `at ${sticky.below.rowBefore?.pos}, should be ${sticky.pictureAt}`, header);
        }
      }
      else if (sticky.scrolled) check("track-list header sticks while scrolling", false, sticky, header);
      if (sticky.top.leftGap) check("nothing dark left of the track-list header", sticky.top.leftGap.length === 0, sticky.top.leftGap, header);
    }
    // #21: player bar like Hazy (a gap above it, 90 px tall, dark purple bar backgrounds)
    const main = document.querySelector(SELECTORS.mainView);
    const bar = document.querySelector(SELECTORS.playerBarInner);
    if (main && bar) {
      const gap = Math.round(bar.getBoundingClientRect().top - main.getBoundingClientRect().bottom);
      check("gap above the player bar", gap >= 6, `${gap} px`, bar);
      check("player bar is 90 px tall", Math.round(bar.getBoundingClientRect().height) === 90, `${Math.round(bar.getBoundingClientRect().height)} px`, bar);
    }
    // #23: the empty part of the bars is the accent at 10 %, the hover segment at 50 %
    const progress = document.querySelector(SELECTORS.progressBar);
    if (progress && a.hex) {
      const parts = [progress, ...progress.querySelectorAll("*")].map((e) => [e, cs(e).backgroundColor]);
      const tinted = parts.find(([, bgc]) => isAccentAt(bgc, a.hex, 0.1));
      check(
        "progress bar background is the accent at 10 %",
        tinted,
        tinted ? tinted[1] : parts.filter(([, bgc]) => bgc !== "rgba(0, 0, 0, 0)").map(([e, bgc]) => `${describe(e)} ${bgc}`),
        tinted?.[0],
      );
    }
    const volume = document.querySelector(SELECTORS.volumeBar) || [...document.querySelectorAll(SELECTORS.progressBar)].pop();
    if (volume && a.hex) {
      const hover = await probeBarHover(volume);
      check(
        "hover segment is the accent at 50 %",
        hover.during.some((p) => isAccentAt(p.bg, a.hex, 0.5)),
        // A segment drawn by CSS :hover can't be triggered by events: the painted parts show its rule.
        { changed: hover.changed.map((p) => p.el), painted: hover.painted },
        volume,
      );
    }
    // #33: generated-playlist banners scroll with the page and leave no colour block
    const banner = document.querySelector(SELECTORS.bannerImage);
    if (banner) {
      const anim = cs(banner).animationName;
      check("playlist banner scrolls with the page", anim === "void-banner-scroll", anim, banner);
      // The animation only runs if Spotify's named scroll timeline reaches the banner.
      const run = banner.getAnimations().find((x) => x.animationName === "void-banner-scroll");
      const timeline = run?.timeline;
      check(
        "playlist banner follows the scroll timeline",
        timeline && timeline.constructor.name === "ScrollTimeline" && timeline.currentTime !== null,
        timeline ? `${timeline.constructor.name} ${String(timeline.currentTime)}` : "no animation",
        banner,
      );
    }
    const overscroll = document.querySelector(SELECTORS.overscrollBackground);
    if (overscroll) check("no colour block under the banner", cs(overscroll).display === "none", cs(overscroll).display, overscroll);
    const topBg = document.querySelector(SELECTORS.topBarBackground);
    // #89: the top bar is the see-through panel; the main scroll area paints nothing under it
    if (topBg && settings.panels !== "solid") {
      const node = document.querySelector(".main-view-container__scroll-node > [data-overlayscrollbars-viewport]");
      const clip = node ? cs(node).clipPath : "no scroll area";
      const bar = document.querySelector(".main-view-container__scroll-node > .os-scrollbar-vertical");
      check(
        "top bar is see-through, nothing scrolls under it",
        cs(topBg).backgroundColor === "rgba(0, 0, 0, 0)" && cs(topBg).backgroundImage === "none" && /^inset\(64px/.test(clip) && !!bar && cs(bar).top === "64px",
        `${cs(topBg).backgroundColor} ${cs(topBg).backgroundImage.slice(0, 40)}, scroll area clip ${clip}, scrollbar top ${bar ? cs(bar).top : "none"}`,
        topBg,
      );
    }
    // #89: scroll areas inside the page (the playlist's action bar) keep their top: only the
    // main scroll area is cut off under the top bar
    const inner = [...document.querySelectorAll(".Root__main-view [data-overlayscrollbars-viewport]")].filter((v) => !v.parentElement?.matches(".main-view-container__scroll-node") && cs(v).clipPath !== "none");
    check("scroll areas inside a page are not cut off", inner.length === 0, inner.slice(0, 3).map((v) => `${describe(v.parentElement)} ${cs(v).clipPath}`));
    // #32: search bar is dark see-through (not while hovered or focused)
    const search = document.querySelector(SELECTORS.searchBar);
    if (search && !search.matches(":hover, :focus"))
      check("search bar is dark see-through", cs(search).backgroundColor === baseAt(0.35), cs(search).backgroundColor, search);
    // #31: the home chip row's background layer takes the sticky colour (Spotify fades it in)
    const chipRow = document.querySelector(".main-home-filterChipsSection");
    // (#89: it is a header backdrop now, checked with the others below)
    // #32: Your Library rows hover in the accent at 10 % (read from the row's hover variable)
    const libRow = [...document.querySelectorAll('.Root__nav-bar [class*="list-row"]')].find((e) => !e.closest('[aria-selected="true"]'));
    if (libRow && a.hex) {
      const hoverVar = cs(libRow).getPropertyValue("--list-row-hover-bg").trim();
      const probe = document.createElement("div");
      probe.style.backgroundColor = hoverVar;
      document.body.append(probe);
      const resolved = cs(probe).backgroundColor;
      probe.remove();
      check("library rows hover in the accent at 10 %", isAccentAt(resolved, a.hex, 0.1), `${describe(libRow)} ${resolved}`, libRow);
    } else if (!libRow) check("library rows found", false, '.Root__nav-bar [class*="list-row"]');
    // #44: right-sidebar rows (Queue, Connect) hover like Your Library rows (only while it shows rows)
    const sideRow = document.querySelector('.Root__right-sidebar [class*="list-row"]');
    const sidePanel = document.querySelector(".Root__right-sidebar");
    if (sidePanel && a.hex) {
      const probe = document.createElement("div");
      probe.style.backgroundColor = cs(sideRow || sidePanel).getPropertyValue(sideRow ? "--list-row-hover-bg" : "--background-highlight").trim();
      document.body.append(probe);
      const resolved = cs(probe).backgroundColor;
      probe.remove();
      check("right-sidebar rows hover in the accent at 10 %", isAccentAt(resolved, a.hex, 0.1), `${describe(sideRow || sidePanel)} ${resolved}`, sideRow || sidePanel);
    }
    // #42: track rows hover like Your Library rows (only on a page with a track list)
    const trackRow = document.querySelector(".main-trackList-trackListRow");
    if (trackRow && a.hex) {
      const probe = document.createElement("div");
      probe.style.backgroundColor = cs(trackRow).getPropertyValue("--void-row-hover").trim();
      document.body.append(probe);
      const resolved = cs(probe).backgroundColor;
      probe.remove();
      check("track rows hover in the accent at 10 %", isAccentAt(resolved, a.hex, 0.1), `${describe(trackRow)} ${resolved}`, trackRow);
    }
    // #42: a selected track row is the accent at 30 % (only while one is selected)
    const selectedRow = document.querySelector(".main-trackList-trackListRow.cBaCr8a86htxgcL815Aw");
    if (selectedRow && a.hex)
      check("selected track rows are the accent at 30 %", isAccentAt(cs(selectedRow).backgroundColor, a.hex, 0.3), `${describe(selectedRow)} ${cs(selectedRow).backgroundColor}`, selectedRow);
    // #32: the search dropdown is near-black: focus the search bar, then read the first painted
    // box (at least 150 × 80 px) in #search-dropdown or inside it. Spotify mounts the dropdown
    // inside the main view, so its ancestors are page elements and don't count.
    // Skipped while a small window shrinks the search bar to an icon (48 px): only a real click
    // widens it, so focus alone opened a dropdown as narrow as the icon, which squeezed its
    // "Clear recent searches" button to 466 px tall (#110).
    if (search && search.getBoundingClientRect().width >= 150) {
      const before = document.activeElement;
      try {
        search.focus();
        await wait(400);
        const dd = document.getElementById("search-dropdown");
        if (dd) {
          const layers = [dd, ...[...dd.querySelectorAll("*")].slice(0, 200)];
          const big = (e) => {
            const r = e.getBoundingClientRect();
            return r.width >= 150 && r.height >= 80;
          };
          const painted = layers.map((e) => [e, cs(e).backgroundColor]).filter(([, bg]) => bg !== "rgba(0, 0, 0, 0)");
          const want = baseAt(0.95);
          const box = painted.find(([e]) => big(e));
          check(
            "search dropdown is near-black",
            box && box[1] === want,
            painted.slice(0, 6).map(([e, bg]) => `${describe(e)} ${bg}`),
            box?.[0],
          );
        }
      } finally {
        search.blur();
        if (before instanceof HTMLElement) before.focus();
      }
    }
    // #40: settings segments stay on one line (only while the settings window is open)
    // #77: the self-test button is as wide as its widest label, whatever it shows right now
    const testBtn = document.querySelector(".void-button-test");
    if (testBtn) {
      const labels = testLabels(Math.max(2, (testBtn.textContent.match(/\d+/g) || []).reduce((m, d) => Math.max(m, d.length), 0)));
      const widest = Math.round(widestLabel(testBtn, labels));
      const now = Math.round(testBtn.getBoundingClientRect().width);
      check("self-test button keeps one width", Math.abs(now - widest) <= 1, `${now} px now, widest label ${widest} px`);
    }
    // #89: Reset keeps one width when armed ("Confirm reset")
    const resetBtn = [...document.querySelectorAll(".void-buttons .void-button")].find((b) => RESET_LABELS.includes(b.textContent));
    if (resetBtn) {
      const widest = Math.round(widestLabel(resetBtn, RESET_LABELS));
      const now = Math.round(resetBtn.getBoundingClientRect().width);
      check("Reset keeps one width", Math.abs(now - widest) <= 1, `${now} px now, widest label ${widest} px`);
    }
    // #77: Audit in 5 s only in Spotify's developer mode
    const buttonRow = document.querySelector(".void-buttons");
    const dialogOf = (e) => e.closest(".GenericModal");
    if (buttonRow) {
      const hasAudit = [...buttonRow.children].some((b) => b.textContent === "Audit in 5 s");
      check("Audit in 5 s only in developer mode", hasAudit === isDeveloperMode(), `developer mode ${isDeveloperMode() ? "on" : "off"}, button ${hasAudit ? "shown" : "hidden"}`);
      // #107: moved out of the settings content, the bar keeps its text size, one line
      const settingsBox = document.querySelector(".void-settings");
      const oneLine = [...buttonRow.children].every((b) => Math.round(b.getBoundingClientRect().height) <= 36);
      if (settingsBox)
        check(
          "settings buttons in the settings text size, one line",
          cs(buttonRow).fontSize === cs(settingsBox).fontSize && oneLine,
          `${cs(buttonRow).fontSize} (settings ${cs(settingsBox).fontSize}), ${[...buttonRow.children].map((b) => Math.round(b.getBoundingClientRect().height)).join("/")} px tall`,
          buttonRow,
        );
      // #107: showing or hiding the picker doesn't move or resize the window
      const baseBox = document.querySelector('.void-settings .void-target[data-target="base"]');
      const accentBox = document.querySelector('.void-settings .void-target[data-target="accent"]');
      const pick = document.querySelector(".void-settings .void-picker");
      if (dialogOf(buttonRow) && baseBox && accentBox && pick) {
        const before = document.querySelector('.void-settings .void-target[aria-checked="true"]');
        const focused = document.activeElement;
        const rectOf = () => {
          const r = dialogOf(buttonRow).getBoundingClientRect();
          return [r.left, r.top, r.width, r.height].map(Math.round).join(",");
        };
        const sizes = {};
        try {
          for (const [name, box] of [["base", baseBox], ["accent", accentBox]]) {
            box.click();
            sizes[`${name} (picker ${pick.hidden ? "hidden" : "shown"})`] = rectOf();
          }
        } finally {
          before?.click();
          focused?.focus?.({ preventScroll: true });
        }
        check("window keeps its size when the picker shows or hides", new Set(Object.values(sizes)).size === 1, sizes, buttonRow);
      }
      // #107: the button bar sits below the scrolling part, like the header: nothing scrolls
      // behind it, and it is inside the window and on screen
      const dialog = dialogOf(buttonRow);
      let inScroller = null;
      for (let e = buttonRow.parentElement; e && e !== dialog; e = e.parentElement) if (/auto|scroll/.test(cs(e).overflowY)) inScroller = e;
      const bar = buttonRow.getBoundingClientRect();
      const box = dialog?.getBoundingClientRect();
      check(
        "settings buttons below the scrolling part, in view",
        // the whole window on screen too, also in a small Spotify window (#109, #110)
        !inScroller && !!box && bar.bottom <= Math.min(box.bottom, innerHeight) + 1 && bar.top >= box.top && box.top >= -1 && box.bottom <= innerHeight + 1,
        `${inScroller ? `inside ${describe(inScroller)}` : "outside the scroll area"}, bar ${Math.round(bar.top)}–${Math.round(bar.bottom)} px, window ${box ? `${Math.round(box.top)}–${Math.round(box.bottom)}` : "?"} px, screen ${innerHeight} px`,
        buttonRow,
      );
    }
    const segButtons = [...document.querySelectorAll(".void-seg button")];
    if (segButtons.length) {
      const heights = [...new Set(segButtons.map((b) => Math.round(b.getBoundingClientRect().height)))];
      check("settings options fit on one line", heights.length === 1 && heights[0] <= 34, heights.map((h) => `${h} px`));
    }
    // #31, #68: filter chips in the soft style: clear (not selected), the accent at 30 % (selected)
    if (a.hex) {
      const chips = [...document.querySelectorAll(SELECTORS.chips)];
      const off = chips.find((c) => c.getAttribute("aria-checked") !== "true" && !c.matches(":hover"));
      const on = chips.find((c) => c.getAttribute("aria-checked") === "true");
      if (off) check("unselected chip is clear", (parseCssColour(cs(off).backgroundColor)?.[3] ?? 1) < 0.02, cs(off).backgroundColor, off);
      if (on) {
        check("selected chip is the accent at 30 %", isAccentAt(cs(on).backgroundColor, a.hex, 0.3), cs(on).backgroundColor, on);
        check("selected chip text is white", cs(on).color === "rgb(255, 255, 255)", cs(on).color, on);
      }
      const inner = [...document.querySelectorAll(`${SELECTORS.chips} [class*="chip__inner"]`)].find((e) => cs(e).backgroundColor !== "rgba(0, 0, 0, 0)");
      check("no chip inner layer paints over the chip", !inner, inner ? cs(inner).backgroundColor : undefined, inner);
    }
    // #44, #81: every Now Playing card takes The Void's card colour, not the near-black
    // elevated colour or one taken from the artwork. A shown panel without cards fails, so a
    // renamed class is noticed instead of skipping the check.
    const npvPanel = document.querySelector(".Root__right-sidebar .main-nowPlayingView-panel");
    const npvCards = [...document.querySelectorAll(".Root__right-sidebar :is(.main-nowPlayingView-section, .main-nowPlayingView-panel section)")];
    if (npvPanel && npvPanel.getBoundingClientRect().width > 0 && !npvCards.length)
      check("Now Playing cards in the card colour", false, "no Now Playing cards found", npvPanel);
    else if (npvCards.length) {
      const card = resolveColour("var(--void-card)");
      const wrong = npvCards.find((c) => cs(c).backgroundColor !== card);
      check("Now Playing cards in the card colour", !wrong, wrong ? cs(wrong).backgroundColor : `${npvCards.length} cards`, wrong);
    }
    // #44: the panel container behind the Queue and Connect paints no second layer
    const panelBox = document.getElementById("Desktop_PanelContainer_Id");
    if (panelBox) {
      const before = getComputedStyle(panelBox, "::before").backgroundColor;
      check("Queue panel container paints no ::before layer", classifyPaint(before, a.hex) === "clear", before, panelBox);
    }
    // #44: rows in the sidebar and Now Playing that hover with the tinted highlight take the accent
    const sideSet = document.querySelector('.Root__right-sidebar [class*="encore-"][class*="-set"]') || document.querySelector(".Root__right-sidebar");
    if (sideSet && a.hex) {
      const tinted = resolveColour(cs(sideSet).getPropertyValue("--background-tinted-highlight").trim());
      check("sidebar tinted highlight is the accent at 10 %", isAccentAt(tinted, a.hex, 0.1), `${describe(sideSet)} ${tinted}`, sideSet);
    }
    // #48: toasts in the elevated colour: the self-test shows one and measures its surface
    if (Spicetify.showNotification) {
      Spicetify.showNotification("The Void self-test");
      await wait(500);
      const surfaces = [...document.querySelectorAll(".notistack-SnackbarContainer *")].filter(
        (e) => e.getClientRects().length && classifyPaint(cs(e).backgroundColor, a.hex, {}) !== "clear",
      );
      const toast = surfaces[0];
      if (toast) {
        const elevated = resolveColour("var(--void-elevated)");
        const wrong = surfaces.filter((e) => cs(e).backgroundColor !== elevated && classifyPaint(cs(e).backgroundColor, a.hex, {}) !== "accent");
        check("toasts in the elevated colour", wrong.length === 0, (wrong.length ? wrong : surfaces).slice(0, 3).map((e) => `${describe(e)} ${cs(e).backgroundColor}`), toast);
      } else check("toasts in the elevated colour", false, "no toast surface found", null);
    }
    // #48: announcement popovers (only while one shows) use the elevated colour, not Spotify blue
    const announce = document.querySelector(".encore-announcement-set");
    if (announce) {
      const base = resolveColour(cs(announce).getPropertyValue("--background-base").trim());
      check("announcement popovers in the elevated colour", base === resolveColour("var(--void-elevated)"), base, announce);
    }
    // #44: cards in the right sidebar (Connect's "This computer") take the card colour too
    if (sideSet) {
      const elevated = resolveColour(cs(sideSet).getPropertyValue("--background-elevated-base").trim());
      check("sidebar cards in the card colour", elevated === resolveColour("var(--void-card)"), `${describe(sideSet)} ${elevated}`, sideSet);
    }
    // #49: scrollbars are thin and in the accent at 30 % (not while hovered or dragged)
    const handle = [...document.querySelectorAll(".os-theme-spotify .os-scrollbar-handle")].find((h) => !h.matches(":hover, :active") && h.getClientRects().length);
    if (handle && a.hex) {
      // Thickness is the short side: a horizontal handle's width is its length.
      const hr = handle.getBoundingClientRect();
      const thick = Math.round(Math.min(hr.width, hr.height));
      check(
        "scrollbars 4 px and in the accent at 30 %",
        isAccentAt(cs(handle).backgroundColor, a.hex, 0.3) && thick <= 4,
        `${cs(handle).backgroundColor} · ${thick} px thick`,
        handle,
      );
    }
    // #44: carousel arrows (round < > buttons at the ends of a row that scrolls sideways) in the elevated colour
    const arrow = [...document.querySelectorAll('button[data-testid^="overflow-button-"]')].find((b) => !b.matches(":hover") && b.getClientRects().length);
    if (arrow) check("carousel arrows in the elevated colour", cs(arrow).backgroundColor === resolveColour("var(--void-elevated)"), `${describe(arrow)} ${cs(arrow).backgroundColor}`, arrow);
    // #50: icon tags (data-encore-id="tagIcon") in the accent at 10 %
    const tag = [...document.querySelectorAll('[data-encore-id="tagIcon"]')].find((t) => t.getClientRects().length);
    if (tag && a.hex) check("icon tags in the accent at 10 %", isAccentAt(cs(tag).backgroundColor, a.hex, 0.1), `${describe(tag)} ${cs(tag).backgroundColor}`, tag);
    // #60, #105: the settings window previews its draft accent (custom or Off) in the whole app,
    // or the app keeps the live one
    const win = document.querySelector(".void-settings");
    if (win) {
      // #82: Escape closes the window (pressing it here would close the self-test's own window)
      check("Escape closes the settings window", modal.closesOnEscape === true, `listener ${modal.closesOnEscape ? "registered" : "missing"}`, win);
      const want = modal.previewAccent() || state.accent?.hex;
      const shown = normaliseHex(rootStyle.getPropertyValue("--spice-button"));
      check("draft accent previews in the whole app", !!shown && shown === want, `${shown} (draft ${modal.previewAccent() || "cover/background: live " + want})`, win);
      // #85: text fields like the search bar (at rest: black at 35 %, a rounded box)
      const fields = [...win.querySelectorAll(".void-input")].filter((f) => !f.matches(":hover, :focus"));
      const odd = fields.filter((f) => cs(f).backgroundColor !== baseAt(0.35) || cs(f).borderTopLeftRadius !== "6px");
      check("settings text fields like the search bar", fields.length > 0 && odd.length === 0, odd.slice(0, 3).map((f) => `${describe(f)} ${cs(f).backgroundColor} ${cs(f).borderTopLeftRadius}`));
      // #85: the window's own scrollbar is the thin theme one (8 px, browser default ~15 px)
      const scroller = [...(win.closest(".GenericModal")?.querySelectorAll("*") || [])].find((e) => e.scrollHeight > e.clientHeight + 1 && /auto|scroll/.test(cs(e).overflowY));
      if (scroller) {
        const bar = scroller.offsetWidth - scroller.clientWidth - (parseFloat(cs(scroller).borderLeftWidth) || 0) - (parseFloat(cs(scroller).borderRightWidth) || 0);
        check("settings window scrollbar is the thin theme one", bar <= 8, `${describe(scroller)} ${bar} px, scrollbar-color ${cs(scroller).scrollbarColor}`, scroller);
      }
      // #85, #105: the colour picker, always shown; it edits the accent or the base colour
      const picker = win.querySelector(".void-picker");
      const custom = [...win.querySelectorAll('.void-seg button[aria-checked="true"]')].some((b) => b.textContent === "Custom");
      const targets = [...win.querySelectorAll(".void-target")];
      const target = targets.find((b) => b.getAttribute("aria-checked") === "true")?.dataset.target;
      // #107: hidden while it would edit an accent that isn't Custom
      const pickerWanted = target === "base" || custom;
      check(
        "colour picker shown for the base or a Custom accent only",
        !!picker && picker.hidden === !pickerWanted && (picker.hidden || picker.getClientRects().length > 0) && targets.length === 2 && !!target,
        picker ? `hidden ${picker.hidden}, editing ${target}, accent ${custom ? "Custom" : "not Custom"}` : "missing",
      );
      // #105: the preset grid: every preset once, the selected one is the draft's
      const presets = [...win.querySelectorAll(".void-presets .void-preset[data-preset]")];
      const chosen = presets.filter((b) => b.getAttribute("aria-checked") === "true");
      const wanted = Object.keys(PRESETS).length + getUserThemes().length;
      check("preset grid shows every preset and saved theme, one selected", presets.length === wanted && chosen.length === 1, `${presets.length}/${wanted} shown, ${chosen.length} selected: ${chosen.map((b) => b.textContent).join(", ")}`);
      // #121: saved themes are shown after the presets, by name; export → import keeps the values
      const shownThemes = presets.slice(Object.keys(PRESETS).length).map((b) => b.textContent);
      const savedNames = getUserThemes().map((t) => t.name);
      check("saved themes in the grid by name", JSON.stringify(shownThemes) === JSON.stringify(savedNames), `${savedNames.length} saved: ${savedNames.join(", ") || "none"}`);
      // #121: "+ Save" is the grid's last tile; Export and Import sit beside the Preset heading
      const lastTile = win.querySelector(".void-presets")?.lastElementChild;
      check("+ Save tile after the saved themes", !!lastTile?.matches(".void-preset-add"), lastTile ? lastTile.className : "missing", lastTile);
      const tools = [...win.querySelectorAll(".void-preset-head > .void-preset-tools > .void-button")].map((b) => b.textContent);
      check("Export and Import beside the Preset heading", tools.length === 2 && ["Export", "Copied", "Copy failed"].includes(tools[0]) && tools[1] === "Import", tools.join(", ") || "missing");
      const live = settings;
      const back = themeFromText(themeToText("Self-test", live));
      check("theme export → import keeps every value", !!back && back.name === "Self-test" && sameValues(back.settings, live), back ? "same values" : "not read back");
      // #118: the header shows the selected preset; the grid is hidden exactly while collapsed
      const presetToggle = win.querySelector(".void-preset-toggle");
      const presetGrid = win.querySelector(".void-presets");
      const current = presetToggle?.querySelector(".void-preset-current")?.textContent;
      check("preset header shows the selected preset", !!current && current === chosen[0]?.textContent, `${current} · ${chosen[0]?.textContent}`, presetToggle);
      const presetTitle = presetToggle?.querySelector(".void-section");
      const layoutTitle = [...win.querySelectorAll(".void-settings > .void-section")].find((s) => s.textContent === "Layout");
      const font = (e) => e && `${cs(e).fontSize} ${cs(e).fontWeight}`;
      check("Preset heading in the section heading font", !!presetTitle && !!layoutTitle && font(presetTitle) === font(layoutTitle), `${font(presetTitle)} · Layout ${font(layoutTitle)}`, presetTitle);
      const expanded = presetToggle?.getAttribute("aria-expanded");
      check(
        "preset grid hidden exactly while collapsed",
        !!presetGrid && (expanded === "true") === !presetGrid.hidden && (presetGrid.hidden || presetGrid.getClientRects().length > 0),
        `aria-expanded ${expanded}, grid ${presetGrid?.hidden ? "hidden" : "shown"}`,
        presetToggle,
      );
      if (picker) {
        // The selected box's swatch shows what the picker edits (#105: the picker has no swatch of its own)
        const swatch = win.querySelector('.void-target[aria-checked="true"] .void-target-swatch');
        const hexField = picker.querySelector(".void-hex");
        const label = picker.querySelector('label[for="void-hex-input"]');
        check("colour swatch is a rounded box", !!swatch && cs(swatch).borderTopLeftRadius === "6px", swatch ? cs(swatch).borderTopLeftRadius : "missing", swatch);
        check("hex field has a HEX: label", label?.textContent === "HEX:" && label.control === hexField, label?.textContent);
        const h = normaliseHex(hexField.value);
        const rgb = [...picker.querySelectorAll(".void-pick-rgb input")].map((f) => Number(f.value));
        const swatchHex = (() => {
          const c = swatch && parseCssColour(swatch.style.backgroundColor);
          return c && rgbToHex(c[0], c[1], c[2]);
        })();
        check(
          "picker fields agree (hex, R/G/B, swatch)",
          !!h && JSON.stringify(hexToRgb(h)) === JSON.stringify(rgb) && swatchHex === h,
          `${hexField.value} · ${rgb.join("/")} · ${swatchHex}`,
          picker,
        );
        // The picker's controls work: typed hex → R/G/B, typed R/G/B → hex, a click on the square
        // and the hue bar → a new colour. Not while it edits a non-Custom accent (an edit would
        // make it Custom); the colour is put back afterwards, so the draft ends as it was.
        if (target === "base" || custom) {
          const was = hexField.value;
          const focused = document.activeElement;
          const rgbFields = [...picker.querySelectorAll(".void-pick-rgb input")];
          const type = (f, v) => {
            f.value = v;
            f.dispatchEvent(new Event("input", { bubbles: true }));
          };
          const click = (area, fx, fy) => {
            const r = area.getBoundingClientRect();
            const at = { clientX: r.left + r.width * fx, clientY: r.top + r.height * fy, button: 0, bubbles: true, pointerId: 1 };
            area.dispatchEvent(new PointerEvent("pointerdown", at));
            area.dispatchEvent(new PointerEvent("pointerup", at));
          };
          const works = {};
          try {
            type(hexField, "#7a6be8");
            works["hex → R/G/B"] = rgbFields.map((f) => f.value).join("/") === "122/107/232";
            rgbFields.forEach((f, i) => (f.value = ["255", "0", "0"][i]));
            rgbFields[2].dispatchEvent(new Event("input", { bubbles: true }));
            works["R/G/B → hex"] = hexField.value === "#ff0000";
            click(picker.querySelector(".void-hue"), 2 / 3, 0.5); // 240°: blue
            works["hue bar"] = hexField.value === "#0000ff";
            click(picker.querySelector(".void-sv"), 0, 0); // top left: white
            works["square"] = hexField.value === "#ffffff";
          } finally {
            type(hexField, was);
            focused?.focus?.({ preventScroll: true });
          }
          const broken = Object.keys(works).filter((k) => !works[k]);
          check("colour picker controls work", broken.length === 0, broken.length ? broken : Object.keys(works).join(", "), picker);
        }
      }
    }
    // #87, #105: a base colour typed into the picker (Base selected) previews in the whole app;
    // typing the old one back restores it, and the picker goes back to what it edited
    const baseTarget = document.querySelector('.void-settings .void-target[data-target="base"]');
    const pickHex = document.querySelector(".void-settings .void-picker .void-hex");
    if (baseTarget && pickHex) {
      const before = document.querySelector('.void-settings .void-target[aria-checked="true"]');
      const focused = document.activeElement;
      const main = () => rootStyle.getPropertyValue("--spice-main").trim().toLowerCase();
      const type = (v) => {
        pickHex.value = v;
        pickHex.dispatchEvent(new Event("input", { bubbles: true }));
      };
      let previewed = "";
      let was = "";
      try {
        baseTarget.click();
        was = pickHex.value;
        type("#140a05");
        previewed = main();
      } finally {
        if (normaliseHex(was)) type(was);
        before?.click();
        focused?.focus?.({ preventScroll: true });
      }
      check("base colour previews before Apply", previewed === "#140a05" && main() === normaliseHex(was), `typed #140a05 → ${previewed}, back to ${was} → ${main()}`, baseTarget);
    }
    // #58: settings sliders drawn by the theme (no browser track), their fill matching the value
    const range = document.querySelector(".void-settings .void-range");
    if (range) {
      const want = ((range.value - range.min) / (range.max - range.min)) * 100;
      const fill = parseFloat(range.style.getPropertyValue("--void-fill"));
      check("settings sliders like the volume bar", cs(range).appearance === "none" && Math.abs(fill - want) < 0.5, `${cs(range).appearance} · fill ${fill}% for ${want}%`, range);
    }
    // #66: Spicetify Marketplace and the armed Reset in the theme style, checked on a hidden
    // copy of their markup (Marketplace's page and settings window are rarely open during a test)
    if (a.hex) {
      const fx = document.createElement("div");
      fx.style.cssText = "position:fixed;left:-9999px;top:0;visibility:hidden;pointer-events:none";
      fx.innerHTML =
        '<div class="marketplace-header"><a class="marketplace-tabBar-headerItemLink marketplace-tabBar-active">t</a>' +
        '<div class="searchbar--bar__wrapper"><input class="searchbar-bar"></div>' +
        '<div class="Dropdown-root is-open"><div class="Dropdown-control">b</div><div class="Dropdown-menu"><div class="Dropdown-option is-selected">b</div></div></div></div>' +
        '<div id="marketplace-config-container"><div class="settings-block-top"><label><input type="checkbox" checked class="toggle-module__toggle-input___t_marketplace">' +
        '<span class="toggle-module__toggle-indicator-wrapper___t_marketplace"><span class="toggle-module__toggle-indicator___t_marketplace"></span></span></label></div>' +
        '<div class="settings-block"><div data-rfd-draggable-id="on">on</div><div data-rfd-draggable-id="off" style="text-decoration: line-through">off</div></div>' +
        '<div class="settings-block"><button class="button-module__button___t_marketplace">reset</button></div>' +
        '<div class="settings-block"><button class="button-module__button___t_marketplace">open</button></div></div>' +
        '<button class="void-button void-button--danger">armed</button>' +
        '<div class="GenericModal spicetify-popup"></div>';
      document.body.append(fx);
      try {
        const q = (sel) => fx.querySelector(sel);
        const bg = (sel) => cs(q(sel)).backgroundColor;
        const danger = "#ad0041";
        const mp = {
          "active tab": isAccentAt(bg(".marketplace-tabBar-active"), a.hex, 0.3),
          "search field": bg(".searchbar-bar") === baseAt(0.35),
          "sort box open": isAccentAt(bg(".Dropdown-control"), a.hex, 0.3),
          "sort menu": bg(".Dropdown-menu") === resolveColour("var(--void-elevated)"),
          "popup window": bg(".GenericModal") === resolveColour("var(--void-elevated)"),
          "chosen sort option": isAccentAt(bg(".Dropdown-option"), a.hex, 0.3),
          "switch on": isAccentAt(bg('[class*="toggle-indicator-wrapper"]'), a.hex, 1),
          "tab box shown": isAccentAt(bg('[data-rfd-draggable-id="on"]'), a.hex, 0.15),
          "tab box hidden": isAccentAt(bg('[data-rfd-draggable-id="off"]'), danger, 0.15),
          "button": isAccentAt(bg(".settings-block:last-child button"), a.hex, 0.15),
          "Reset button": isAccentAt(bg(".settings-block-top + .settings-block + .settings-block button"), danger, 0.15),
          "button is a rounded box": parseFloat(cs(q(".settings-block:last-child button")).borderTopLeftRadius) <= 8,
          "tab box is a rounded box": parseFloat(cs(q('[data-rfd-draggable-id="on"]')).borderTopLeftRadius) <= 8,
        };
        const wrong = Object.keys(mp).filter((k) => !mp[k]);
        check("Marketplace in the theme style", wrong.length === 0, wrong.length ? wrong : undefined);
        check("armed Reset is red like Delete", isAccentAt(bg(".void-button--danger"), danger, 0.15), bg(".void-button--danger"));
      } finally {
        fx.remove();
      }
    }
    // #68: the Delete dialog, Mix (mixing on) and the opened Your Library item, checked on a
    // hidden copy of Spotify's markup with its own class names (rarely all on screen at once)
    if (a.hex) {
      const pre = (document.querySelector('[class*="-legacy-button"]')?.className.match(/\b(e-\d+)-legacy-button/) || [, "e-101111"])[1];
      const fx = document.createElement("div");
      fx.className = "encore-dark-theme";
      fx.style.cssText = "position:fixed;left:-9999px;top:0;width:420px;visibility:hidden;pointer-events:none";
      fx.innerHTML = (
        '<div class="ReactModalPortal"><div class="ws75WpCu1I3VNljz9q92">' +
        '<button data-encore-id="buttonTertiary" class="P-legacy-button P-legacy-button-tertiary P-overflow-wrap-anywhere P-button-tertiary--condensed-all gPxyKHmjWXsxHY8LmKYb">Cancel</button>' +
        '<button data-encore-id="buttonPrimary" aria-label="Delete" class="P-legacy-button-primary P-legacy-button gPxyKHmjWXsxHY8LmKYb"><span class="P-overflow-wrap-anywhere P-button-primary__inner encore-negative-set P-legacy-button--medium">Delete</span></button>' +
        '</div></div>' +
        '<div class="mcHtqVaH2QNUgU8BnAaK"><div class="Jr8xZPU01ZCoIXHMcyBu Q1xHvTwFIO049L6xwUrF"><div class="JIqCOijixAeXgc0t6i4D"></div><div class="GJ0slYMHZTSDEsW1VHE1"></div></div>' +
        '<button data-encore-id="buttonSecondary" class="P-legacy-button P-legacy-button-secondary JLOqv2dPTfya55YRGzCu">Mix</button></div>' +
        '<div class="JLdZjdFwZcZ8FUp0TVBj"><div><button data-encore-id="buttonPrimary" aria-label="Mix" class="P-legacy-button-primary P-legacy-button"><span class="P-overflow-wrap-anywhere P-button-primary__inner encore-over-media-set P-legacy-button--small P-button--leading" id="void-fx-mix">Mix</span></button></div></div>' +
        '<div class="main-yourLibraryX-listItem" aria-selected="true"><div class="P-legacy-box P-legacy-list-row P-legacy-box--tinted P-legacy-box--interactive">2L2</div></div>'
      ).replaceAll("P-", `${pre}-`);
      document.body.append(fx);
      try {
        const q = (sel) => fx.querySelector(sel);
        const h = (sel) => Math.round(q(sel).getBoundingClientRect().height);
        const radius = (sel) => parseFloat(cs(q(sel)).borderTopLeftRadius) || 0;
        const del = '[class*="-button-primary__inner"]';
        const row = '[class*="-legacy-box--tinted"]';
        const flat = ["--encore-container-hover-bg", "--encore-container-active-bg", "--list-row-hover-bg", "--list-row-active-bg", "--background-tinted-highlight"].filter((v) => cs(q(row)).getPropertyValue(v).trim() !== "transparent");
        const sp = {
          "Delete is a rounded box": radius(del) <= 8,
          "Delete at most 36 px tall": h(del) <= 36,
          "Delete is red at 15 %": isAccentAt(cs(q(del)).backgroundColor, "#ad0041", 0.15),
          "Cancel at most 36 px tall": h('[data-encore-id="buttonTertiary"]') <= 36,
          "Mix is a rounded box": radius("#void-fx-mix") <= 8,
          "Mix at most 36 px tall": h("#void-fx-mix") <= 36,
          "Mix is the accent at 15 %": isAccentAt(cs(q("#void-fx-mix")).backgroundColor, a.hex, 0.15),
          "older Mix: no round glow behind it": cs(q(".Jr8xZPU01ZCoIXHMcyBu")).display === "none",
          "older Mix on is the accent at 30 %": isAccentAt(cs(q(".JLOqv2dPTfya55YRGzCu")).backgroundColor, a.hex, 0.3),
          "opened library item is the accent at 30 %": isAccentAt(cs(q(row)).backgroundColor, a.hex, 0.3),
          "opened library item keeps to its folder indent": cs(q(".main-yourLibraryX-listItem")).backgroundColor === "rgba(0, 0, 0, 0)",
          "pressed library rows don't grow": parseFloat(cs(q(row)).getPropertyValue("--bg-inset-change-press")) === 0,
          [`opened library item has no hover colour (${flat.join(", ")})`]: flat.length === 0,
        };
        const wrong = Object.keys(sp).filter((k) => !sp[k]);
        check("Delete dialog, Mix and opened library item in the theme style", wrong.length === 0, wrong.length ? wrong : undefined);
      } finally {
        fx.remove();
      }
    }
    // #70: Invite collaborators in a playlist header in the soft style (a hidden copy when none is on screen)
    if (a.hex) {
      let invite = document.querySelector(".YB45tI2t66dk7MSw49K0");
      const copy = !invite && document.createElement("button");
      if (copy) {
        copy.className = "YB45tI2t66dk7MSw49K0 encore-base-set";
        copy.style.cssText = "position:fixed;left:-9999px;top:0;width:24px;height:24px;visibility:hidden;pointer-events:none";
        document.body.append(copy);
        invite = copy;
      }
      try {
        const st = cs(invite);
        check("Invite collaborators button in the accent at 15 %, round", isAccentAt(st.backgroundColor, a.hex, 0.15) && parseFloat(st.borderTopLeftRadius) >= 12, `${st.backgroundColor} ${st.borderTopLeftRadius}`);
      } finally {
        if (copy) copy.remove();
      }
    }
    // #72, #75: a sub-filter chip sits next to the selected chip instead of under it. Hidden
    // copies of Spotify's three kinds of rows (Encore's pair, Your Library's wrappers, the home
    // row; Spotify's class names so its overlap rules apply), plus every chip row on screen.
    {
      const pre = (document.querySelector('[class*="-legacy-chip"], [class*="-legacy-button"]')?.className.match(/\b(e-\d+)-legacy-(?:chip|button)/) || [, "e-101111"])[1];
      const chip = (cls, inner, text, on = true) => `<div data-encore-id="chip" role="checkbox" aria-checked="${on}" class="P-legacy-chip ${on ? "P-legacy-chip--selected " : ""}${cls}"><span class="P-legacy-chip__inner ${inner}">${text}</span></div>`;
      const main = chip("", "P-legacy-chip__inner--selected", "Playlists");
      const fx = document.createElement("div");
      fx.style.cssText = "position:fixed;left:-9999px;top:0;width:420px;visibility:hidden;pointer-events:none";
      fx.innerHTML = (
        '<div style="display:flex">' + main + chip("P-legacy-chip--secondary", "P-legacy-chip__inner--secondary", "By you") + "</div>" +
        '<div style="display:flex"><div style="--chip-index:0">' + main + "</div>" +
        '<div class="nKvFuHBVkyIyiH5WGlhE" style="--chip-index:1">' + chip("P-legacy-chip--secondary", "P-legacy-chip__inner--secondary", "By you") + "</div></div>" +
        '<div style="display:flex"><div>' + main + "</div>" +
        '<div class="kKTArCCAPNmsiSUf2pRY">' + chip("", "kTthuH4E5FtgVDlKHQx6 ib8fnf28PETy7sPRGCYD", "Following", false) + "</div></div>"
      ).replaceAll("P-", `${pre}-`);
      document.body.append(fx);
      try {
        const chips = [...fx.querySelectorAll(SELECTORS.chips), ...document.querySelectorAll(SELECTORS.chips)].filter((c) => c.getClientRects().length);
        const wrong = [];
        let pairs = 0;
        chips.forEach((c, k) => {
          const prev = chips[k - 1];
          if (!prev) return;
          const r = c.getBoundingClientRect();
          const p = prev.getBoundingClientRect();
          // Same row only: the next row, or a chip scrolled back to the start, isn't a neighbour
          if (Math.abs(r.top - p.top) > 4 || r.left <= p.left) return;
          pairs++;
          const gap = Math.round(r.left - p.right);
          // Text padding: the chip's plus its inner layer's, the same on both sides
          const inner = c.querySelector('[class*="chip__inner"]');
          const side = (prop) => [c, inner].filter(Boolean).reduce((n, e) => n + (parseFloat(cs(e)[prop]) || 0), 0);
          const pad = side("paddingInlineStart");
          const end = side("paddingInlineEnd");
          if (gap < 0 || pad > 16 || Math.abs(pad - end) > 1) wrong.push(`${fx.contains(c) ? "copy" : "on screen"} "${c.textContent}": gap ${gap} px, padding ${pad}/${end} px`);
        });
        check("sub-filter chips don't overlap", pairs >= 3 && wrong.length === 0, wrong.length ? wrong : `${pairs} chip pairs checked`);
      } finally {
        fx.remove();
      }
    }
    // #68: no pills and no oversized text buttons (icon buttons, with an aria-label, stay round)
    {
      const textButtons = [
        ...document.querySelectorAll(
          '[data-encore-id="chip"], :not([aria-label]) > [class*="-button-primary__inner"], .ReactModalPortal [data-encore-id="buttonPrimary"]:not([data-is-icon-only]) > [class*="-button-primary__inner"], [class*="-button-primary__inner"].encore-negative-set, [class*="-button-primary__inner"][class*="-button--"], [data-encore-id="buttonSecondary"]:not([aria-label]), .ReactModalPortal [data-encore-id="buttonTertiary"]:not([aria-label]), .void-button, .void-seg button, .marketplace-tabBar-headerItemLink, [class*="button-module__button___"][class*="_marketplace"]:not([class*="circle"]), .hoL3XVhjiRp6WjlHfhO4'
        ),
      ].filter((b) => b.getClientRects().length && b.textContent.trim());
      const shape = (b) => {
        const r = b.getBoundingClientRect();
        return { b, h: Math.round(r.height), w: Math.round(r.width), radius: parseFloat(cs(b).borderTopLeftRadius) || 0 };
      };
      const shapes = textButtons.map(shape);
      const pills = shapes.filter((x) => x.radius >= x.h / 2 - 1 && x.w > x.h * 1.2);
      const big = shapes.filter((x) => x.h > 36);
      if (shapes.length) {
        check("buttons are rounded boxes, not pills", pills.length === 0, pills.slice(0, 3).map((x) => `${describe(x.b)} ${x.radius}px on ${x.h}px`));
        check("text buttons at most 36 px tall", big.length === 0, big.slice(0, 3).map((x) => `${describe(x.b)} ${x.h}px`));
      }
    }
    // #91, on Spotify's settings page when it is open: zoom radios clear, the line only
    // between the circles; dropdowns with a styleable list, clear at rest, rounded boxes
    const zoomGroup = document.querySelector(".x-settings-zoomRadioGroup");
    if (zoomGroup) {
      const radios = [...zoomGroup.children].filter((e) => e.matches(".x-settings-zoomRadioWrapper"));
      const filled = [...zoomGroup.querySelectorAll(".x-settings-zoomRadioWrapper, .x-settings-zoomRadioCircle")].filter((e) => cs(e).backgroundColor !== "rgba(0, 0, 0, 0)");
      check("zoom radios have no box behind them", filled.length === 0, filled.slice(0, 3).map((e) => `${describe(e)} ${cs(e).backgroundColor}`));
      const segments = radios.filter((r) => getComputedStyle(r, "::after").content !== "none");
      const lineGone = getComputedStyle(zoomGroup, "::before").display === "none";
      check("zoom line only between the circles", lineGone && radios.length === 7 && segments.length === 6, `${radios.length} radios, ${segments.length} segments, full line ${lineGone ? "gone" : "shown"}`, zoomGroup);
    }
    const selects = [...document.querySelectorAll("select.main-dropDown-dropDown")].filter((s) => s.getClientRects().length);
    if (selects.length) {
      const native = CSS.supports("appearance", "base-select") ? selects.filter((s) => cs(s).appearance !== "base-select") : selects;
      check("Spotify's dropdowns open a themed list (base-select)", native.length === 0, native.length ? `${native.length} of ${selects.length} native${CSS.supports("appearance", "base-select") ? "" : ": base-select not supported"}` : `${selects.length} dropdowns`);
      const odd = selects
        .filter((s) => !s.matches(":hover, :disabled") && !(CSS.supports("selector(:open)") && s.matches(":open")))
        .filter((s) => cs(s).backgroundColor !== "rgba(0, 0, 0, 0)" || cs(s).borderTopLeftRadius !== "6px");
      check("Spotify's dropdowns are clear rounded boxes at rest", odd.length === 0, odd.slice(0, 3).map((s) => `${describe(s)} ${cs(s).backgroundColor}, ${cs(s).borderTopLeftRadius}`));
    }
    // #68, #93: the Queue / Recently played header in the sticky colour, scrolled or not (with
    // see-through panels its picture copy is checked with the other headers below)
    const panelHead = document.querySelector(".Root__right-sidebar .main-nowPlayingView-headerContainer");
    if (panelHead && settings.panels === "solid") check("sidebar header in the sticky colour", cs(panelHead).backgroundColor === resolveColour("var(--void-sticky)"), cs(panelHead).backgroundColor, panelHead);
    // #99: play buttons (the bright-accent colour set) keep their lighter hover colour inside
    // the panels, whose own hover colour is set on every colour set
    {
      const want = resolveColour("color-mix(in srgb, var(--spice-button) 85%, #ffffff)");
      const off = [".Root__main-view", ".Root__nav-bar", ".Root__right-sidebar"].flatMap((sel) => {
        const host = document.querySelector(sel);
        if (!host) return [];
        const set = document.createElement("div");
        set.className = "encore-bright-accent-set";
        set.hidden = true;
        const probe = document.createElement("div");
        probe.style.backgroundColor = "var(--background-highlight)";
        set.append(probe);
        host.append(set);
        const got = cs(probe).backgroundColor;
        set.remove();
        return got === want ? [] : [`${sel} ${got}`];
      });
      check("play buttons hover lighter in every panel", off.length === 0, off.length ? off : want);
    }
    // #101: the search results' filter row hides what scrolls under it, the scrollbar starts
    // below it; Home's shortcuts don't zoom on hover
    const searchHead = document.querySelector(SEARCH_HEAD);
    if (searchHead) {
      const sticky = resolveColour("var(--void-sticky)");
      const covered = settings.panels === "solid" ? cs(searchHead).backgroundColor === sticky : cs(searchHead).backgroundImage.startsWith("linear-gradient");
      check("search filter row hides what scrolls under it", covered, `${cs(searchHead).backgroundColor} ${cs(searchHead).backgroundImage.slice(0, 60)}`, searchHead);
      const mainBar = document.querySelector(".main-view-container__scroll-node > .os-scrollbar-vertical");
      if (mainBar) {
        const barTop = Math.round(mainBar.getBoundingClientRect().top);
        const headBottom = Math.round(document.querySelector(".Root__main-view").getBoundingClientRect().top + searchHead.getBoundingClientRect().height);
        check("search page scrollbar starts below the filter row", barTop >= headBottom - 1, `bar at ${barTop}, row ends at ${headBottom}`, mainBar);
      }
    }
    // #103: Home's chip row is opaque from the start, sits at the top of the main view (where
    // its picture copy is placed), and the scrollbar starts below it
    const homeChips = document.querySelector(".Root__main-view .main-home-filterChipsSection");
    if (homeChips && homeChips.getClientRects().length) {
      const mainTop = Math.round(document.querySelector(".Root__main-view").getBoundingClientRect().top);
      const chipsRect = homeChips.getBoundingClientRect();
      check("Home chip row is opaque", cs(homeChips).opacity === "1", cs(homeChips).opacity, homeChips);
      check("Home chip row sits at the top of the main view", Math.abs(Math.round(chipsRect.top) - mainTop) <= 1, `row at ${Math.round(chipsRect.top)}, main view at ${mainTop}, scrolled ${document.querySelector(".main-view-container__scroll-node [data-overlayscrollbars-viewport]")?.scrollTop}`, homeChips);
      const mainBar = document.querySelector(".main-view-container__scroll-node > .os-scrollbar-vertical");
      if (mainBar) {
        const barTop = Math.round(mainBar.getBoundingClientRect().top);
        check("Home scrollbar starts below the chip row", barTop >= Math.round(chipsRect.bottom) - 1, `bar at ${barTop}, row ends at ${Math.round(chipsRect.bottom)}`, mainBar);
      }
    }
    const homeShortcut = document.querySelector(".view-homeShortcutsGrid-shortcut");
    if (homeShortcut) check("Home shortcuts don't zoom on hover", !/transform|all/.test(cs(homeShortcut).transitionProperty), cs(homeShortcut).transitionProperty, homeShortcut);
    // #97: Switch to video in the soft style: the accent at 15 % at rest
    const videoSwitch = document.querySelector(".hoL3XVhjiRp6WjlHfhO4");
    if (videoSwitch && a.hex && !videoSwitch.matches(":hover, :active"))
      check("Switch to video is the accent at 15 % at rest", isAccentAt(cs(videoSwitch).backgroundColor, a.hex, 0.15), cs(videoSwitch).backgroundColor, videoSwitch);
    if (videoSwitch) check("Switch to video fades its colour like the other buttons", /background-color/.test(cs(videoSwitch).transitionProperty), cs(videoSwitch).transitionProperty, videoSwitch);
    // #95: the Queue's scrollbar starts below its header, not behind it
    const sideBar = panelHead?.parentElement?.querySelector(":scope > .main-nowPlayingView-mainContainer > .os-scrollbar-vertical");
    if (sideBar) {
      const barTop = Math.round(sideBar.getBoundingClientRect().top);
      const headBottom = Math.round(panelHead.getBoundingClientRect().bottom);
      check("sidebar scrollbar starts below its header", barTop >= headBottom - 1, `bar at ${barTop}, header ends at ${headBottom}`, sideBar);
    }
    // #68: home button, profile picture and search bar 32 px tall like the other top-bar buttons
    const tall = [".Root__globalNav .main-globalNav-navLink", ".main-userWidget-box", ".main-globalNav-searchInputContainer .main-topBar-searchBar"]
      .map((sel) => document.querySelector(sel))
      .filter((e) => e && e.getClientRects().length)
      .map((e) => [describe(e), Math.round(e.getBoundingClientRect().height)]);
    if (tall.length) check("home, profile and search bar 32 px tall", tall.every(([, h]) => h === 32), tall.map(([d, h]) => `${d} ${h}px`));
    // #68: the opened item in Your Library is the accent at 30 %
    const libOpen = document.querySelector('.main-yourLibraryX-listItem[aria-selected="true"]');
    // (on the box inside it, which follows the folder indent; the item itself stays clear)
    const libOpenBox = libOpen?.querySelector(':is([class*="legacy-box"], [class*="list-row--interactive"])');
    if (libOpen && a.hex) {
      const box = libOpenBox ? cs(libOpenBox).backgroundColor : "no box found";
      check("opened Your Library item is the accent at 30 %", !!libOpenBox && isAccentAt(box, a.hex, 0.3), box, libOpenBox || libOpen);
      check("opened Your Library item keeps to its folder indent", cs(libOpen).backgroundColor === "rgba(0, 0, 0, 0)", cs(libOpen).backgroundColor, libOpen);
    }
    // ... and its row has no hover or press colour of its own (Spotify: white at 10 %)
    const libOpenRow = libOpen?.querySelector('[class*="list-row"]');
    if (libOpenRow) {
      const hoverVars = ["--encore-container-hover-bg", "--encore-container-active-bg", "--list-row-hover-bg", "--list-row-active-bg", "--background-tinted-highlight"];
      const lit = hoverVars.filter((v) => cs(libOpenRow).getPropertyValue(v).trim() !== "transparent");
      check("opened Your Library item doesn't change on hover", lit.length === 0, lit.map((v) => `${v}: ${cs(libOpenRow).getPropertyValue(v).trim()}`), libOpenRow);
    }
    // #68: Spotify's newer buttons (Add, Mix, Name and details) are rounded boxes
    const newButtons = [...document.querySelectorAll(':is([class*="-button--primary"], [class*="-button--secondary"]):not([class*="-button-icon"])')].filter((b) => b.getClientRects().length);
    if (newButtons.length) {
      const round = newButtons.filter((b) => parseFloat(cs(b).borderTopLeftRadius) > 8);
      check("newer buttons are rounded boxes", round.length === 0, round.slice(0, 3).map((b) => `${describe(b)} ${cs(b).borderTopLeftRadius}`));
    }
    // #66, on the real Marketplace page when it is open
    const mpTab = document.querySelector(".marketplace-tabBar-active");
    if (mpTab && a.hex) check("Marketplace: active tab in the accent at 30 %", isAccentAt(cs(mpTab).backgroundColor, a.hex, 0.3), cs(mpTab).backgroundColor, mpTab);
    const mpSearch = [...document.querySelectorAll(".searchbar-bar")].find((e) => !e.matches(":hover, :focus"));
    if (mpSearch) check("Marketplace: search field is dark see-through", cs(mpSearch).backgroundColor === baseAt(0.35), cs(mpSearch).backgroundColor, mpSearch);
    const mpHeader = document.querySelector(".marketplace-header");
    // #89: headers over scrolling content look like the panel (a copy of the background picture
    // under the panel colour), Your Library's header and these cast no black shadow
    const backdropHeaders = [...document.querySelectorAll(BACKDROP_HEADERS)].filter((h) => h.getClientRects().length);
    if (backdropHeaders.length && settings.panels !== "solid") {
      const panel = resolveColour("var(--void-panel)");
      const wantImage = backdropUrl ? `url("${backdropUrl}")` : "none";
      const wrong = backdropHeaders
        .map((h) => [h, cs(h)])
        .filter(([, st]) => !st.backgroundImage.includes(wantImage) || !st.backgroundImage.startsWith("linear-gradient") || !st.backgroundImage.includes(panel.replace(/\)$/, "")))
        .map(([h, st]) => `${describe(h)} ${st.backgroundImage.slice(0, 120)}`);
      check("headers over scrolling content look like the panel", wrong.length === 0, wrong.length ? wrong : `${backdropHeaders.length} headers, backdrop ${state.background.backdrop || "none"}`);
    }
    // #89: each header's copy of the picture is shifted by its place on screen (lines up with the canvas)
    const misplaced = backdropHeaders
      .map((h) => [h, backdropPlace(h), cs(h).backgroundPosition.split(", ")[1]])
      .filter(([, r, at]) => at !== `${-r.left}px ${-r.top}px`)
      .map(([h, r, at]) => `${describe(h)} at "${at}", sits at ${r.left},${r.top}`);
    if (backdropHeaders.length) check("header pictures line up with the background", misplaced.length === 0, misplaced.length ? misplaced : `${backdropHeaders.length} headers`);
    const bleed = [...document.querySelectorAll(".main-nowPlayingView-coverArtContainer")].flatMap((e) => ["::before", "::after"].filter((p) => getComputedStyle(e, p).display !== "none" && getComputedStyle(e, p).filter.includes("blur")));
    check("Now Playing cover has no blurred bleed", bleed.length === 0, bleed);
    const npvHead = document.querySelector(".Root__right-sidebar .main-nowPlayingView-headerContainerV2");
    // #136: the cover and cards scroll under it, so it hides them like the other headers
    if (npvHead)
      check("Now Playing header hides what scrolls under it", settings.panels === "solid" ? cs(npvHead).backgroundColor === resolveColour("var(--void-sticky)") : cs(npvHead).backgroundImage.startsWith("linear-gradient"), `${cs(npvHead).backgroundColor} ${cs(npvHead).backgroundImage.slice(0, 60)}`, npvHead);
    // Any outer shadow in Your Library and the right sidebar, except The Void's own soft card shadow
    const probe = document.createElement("div");
    probe.style.boxShadow = "var(--void-shadow)";
    document.body.append(probe);
    const ownShadow = cs(probe).boxShadow;
    probe.remove();
    const shadowed = [...document.querySelectorAll(".Root__nav-bar *, .Root__right-sidebar *")].filter((e) => {
      const sh = cs(e).boxShadow;
      // Cover thumbnails keep Spotify's soft drop shadow: only surfaces count
      return sh !== "none" && sh !== ownShadow && !sh.includes("inset") && !e.matches('[class*="entityImage"]') && e.getClientRects().length;
    });
    // …and no ring in the base colour on a ::before/::after layer (#89: Now Playing's square corners)
    for (const e of document.querySelectorAll(".Root__nav-bar *, .Root__right-sidebar *"))
      for (const p of ["::before", "::after"]) {
        const sh = getComputedStyle(e, p).boxShadow;
        if (sh !== "none" && !sh.includes("inset") && getComputedStyle(e, p).content !== "none") shadowed.push({ p, e, sh });
      }
    const shadowText = (x) => (x.e ? `${describe(x.e)}${x.p} ${x.sh}` : `${describe(x)} ${cs(x).boxShadow}`);
    check("headers cast no black shadow", shadowed.length === 0, shadowed.slice(0, 3).map(shadowText));
    // #89: nothing in the right sidebar paints a solid square in the base colour (collapsed Now
    // Playing's faux main-view end showed as a dark strip on hover)
    const base = resolveColour("var(--void-base)");
    // Headers with a copy of the picture (#93) have the base colour as their bottom layer, under
    // the picture and the panel colour: not a solid piece
    const solid = [...document.querySelectorAll(".Root__right-sidebar *")].filter((e) => cs(e).backgroundColor === base && e.getClientRects().length && !e.matches(BACKDROP_HEADERS));
    check("right sidebar paints no solid base-colour pieces", solid.length === 0, solid.slice(0, 3).map((e) => `${describe(e)} ${Math.round(e.getBoundingClientRect().width)}×${Math.round(e.getBoundingClientRect().height)}`));
    // #89: the right sidebar's colour on its inner box: the sidebar's size when open, out to the
    // window's edge when collapsed (where the strip's content ends)
    // Skipped while the sidebar isn't drawn at all (hidden Now Playing: no box to measure, #110)
    const peek = document.querySelector(".Root__right-sidebar > .Root__right-sidebar-peek");
    if (peek && peek.getBoundingClientRect().width > 0) {
      const collapsed = peek.matches(".Root__right-sidebar-collapsed");
      const box = peek.getBoundingClientRect();
      const side = peek.parentElement.getBoundingClientRect();
      const right = Math.round(collapsed ? innerWidth - box.right : side.right - box.right);
      check(
        `right sidebar colour on its inner box (${collapsed ? "collapsed: to the window's edge" : "open"})`,
        cs(peek.parentElement).backgroundColor === "rgba(0, 0, 0, 0)" && cs(peek).backgroundColor === resolveColour("var(--void-panel)") && Math.abs(right) <= 1,
        `sidebar ${cs(peek.parentElement).backgroundColor}, inner box ${cs(peek).backgroundColor}, ${right} px short of the ${collapsed ? "window" : "sidebar"} edge`,
        peek,
      );
    }
    // #89: header padded on every side; its controls 32 px tall with their content centred
    if (mpHeader) {
      const pad = ["Top", "Right", "Bottom", "Left"].map((side) => cs(mpHeader)[`padding${side}`]).join(" ");
      check("Marketplace: header padded on every side", pad === "8px 16px 8px 16px", pad, mpHeader);
      const centre = (e) => {
        const b = e.getBoundingClientRect();
        return [b.left + b.width / 2, b.top + b.height / 2];
      };
      const off = [];
      for (const c of mpHeader.querySelectorAll(".Dropdown-control, .marketplace-header-icon-button, .searchbar-bar")) {
        const h = Math.round(c.getBoundingClientRect().height);
        if (h !== 32) off.push(`${describe(c)} ${h} px tall`);
        const icon = c.querySelector(":scope > svg");
        if (icon) {
          const [bx, by] = centre(c);
          const [ix, iy] = centre(icon);
          if (Math.abs(bx - ix) > 1 || Math.abs(by - iy) > 1) off.push(`${describe(c)} icon off by ${(ix - bx).toFixed(1)}, ${(iy - by).toFixed(1)}`);
        }
        const text = c.querySelector(".Dropdown-placeholder");
        if (text) {
          const [, by] = centre(c);
          const [, ty] = centre(text);
          if (Math.abs(by - ty) > 1) off.push(`${describe(c)} text off by ${(ty - by).toFixed(1)}`);
        }
      }
      check("Marketplace: header controls 32 px tall, content centred", off.length === 0, off.slice(0, 4));
    }
    // #89: "Open queue" with inner padding; Your Library's "+ Create" a compact soft button
    const openQueue = document.querySelector(".main-nowPlayingView-openQueue");
    if (openQueue) check("Open queue has inner padding", cs(openQueue).paddingLeft === "16px" && cs(openQueue).paddingRight === "16px", cs(openQueue).padding, openQueue);
    const create = [...document.querySelectorAll(".Root__nav-bar button")].find((b) => b.textContent.trim() === "Create" && b.querySelector("svg"));
    if (create && a.hex) {
      const st = cs(create);
      check(
        "Your Library's Create is a soft rounded box",
        st.borderTopLeftRadius === "6px" && Math.round(create.getBoundingClientRect().height) === 32 && isAccentAt(st.backgroundColor, a.hex, create.matches(":hover") ? 0.3 : 0.15),
        `${describe(create)} ${st.backgroundColor} ${st.borderTopLeftRadius} ${Math.round(create.getBoundingClientRect().height)} px`,
        create,
      );
    }
    // #50: the discography title row, once stuck, in the sticky colour
    const disco = document.querySelector(".artist-artistDiscography-topBarScrolled");
    if (disco) check("discography header in the sticky colour", cs(disco).backgroundColor === resolveColour("var(--void-sticky)"), `${describe(disco)} ${cs(disco).backgroundColor}`, disco);
    // #50: tinted boxes in the main view (the top search result) in the card colour, not Spotify grey
    const tinted = [...document.querySelectorAll('.Root__main-view [class*="legacy-box--tinted"]')].find((b) => !b.matches(":hover") && b.getClientRects().length);
    if (tinted) check("tinted boxes in the card colour", cs(tinted).backgroundColor === resolveColour("var(--void-card)"), `${describe(tinted)} ${cs(tinted).backgroundColor}`, tinted);
    // #50: the main view hovers in the accent at 10 % (home cards: "New release from", Recents)
    const mv = document.querySelector(".Root__main-view");
    if (mv && a.hex) {
      const hv = ["--background-highlight", "--background-tinted-highlight", "--background-elevated-highlight"].map((v) => resolveColour(cs(mv).getPropertyValue(v).trim()));
      hv.push(resolveColour("var(--void-card-hover)"));
      check("main view and cards hover in the accent at 10 %", hv.every((c) => isAccentAt(c, a.hex, 0.1)), hv, mv);
    }
    // #47: outlined buttons (Follow, Start a Jam) in the chip style: accent at 10 %, accent text, no white border
    const outlined = [...document.querySelectorAll(SELECTORS.outlinedButtons)].find((b) => !b.matches(":hover, :disabled") && b.getClientRects().length);
    if (outlined && a.hex) {
      const st = cs(outlined);
      check(
        "outlined buttons in the soft style",
        isAccentAt(st.backgroundColor, a.hex, 0.15) && st.color === "rgb(255, 255, 255)" && st.borderTopColor === "rgba(0, 0, 0, 0)",
        `${st.backgroundColor} · text ${st.color} · border ${st.borderTopColor}`,
        outlined,
      );
    }
    const sizes = [...document.querySelectorAll(SELECTORS.topBarButtons)].map((b) => {
      const r = b.getBoundingClientRect();
      const svg = b.querySelector("svg")?.getBoundingClientRect();
      return `${Math.round(r.width)}x${Math.round(r.height)}/${svg ? Math.round(svg.width) : "-"}`;
    });
    if (sizes.length) check("top-bar buttons 32 px with 18 px icons", sizes.every((x) => x === "32x32/18"), sizes);
    // #111: the settings button shows The Void's black hole icon, not Spotify's sun
    const topIcons = [...document.querySelectorAll(SELECTORS.topBarButtons)].map((b) => b.querySelector("svg path")?.getAttribute("d") || "");
    if (topIcons.length) check("settings button shows the black hole icon", topIcons.includes(SETTINGS_ICON_PATH), `${topIcons.length} top-bar icons`);
    // #114: the search bar's magnifier and Browse icons 18 px too (the clear × only while shown)
    const searchIcons = [...document.querySelectorAll(".main-globalNav-searchInputContainer button svg")].filter((s) => s.getClientRects().length);
    if (searchIcons.length)
      check(
        "search bar icons 18 px",
        searchIcons.every((s) => Math.round(s.getBoundingClientRect().width) === 18),
        searchIcons.map((s) => `${s.closest("button")?.getAttribute("aria-label") || "?"} ${Math.round(s.getBoundingClientRect().width)} px`),
      );
    // #38: top-bar buttons are dark see-through like the search bar (not while hovered)
    const topButtons = [...document.querySelectorAll(`${SELECTORS.topBarButtons}, .Root__globalNav .main-globalNav-navLink, .main-userWidget-box`)].filter((b) => !b.matches(":hover"));
    const offColour = topButtons.filter((b) => cs(b).backgroundColor !== baseAt(0.35));
    if (topButtons.length)
      check("top-bar buttons are dark see-through", offColour.length === 0, offColour.slice(0, 5).map((b) => `${describe(b)} ${cs(b).backgroundColor}`));

    // Leftovers from Hazy (or another theme) would skew everything, the benchmark included
    // #124: installed by hand (Themes folder "the-void") or by Spicetify Marketplace ("The Void")
    const by = installedBy(Spicetify.Config?.current_theme);
    check("current theme is The Void", !!by, `${Spicetify.Config?.current_theme}${by ? ` (installed ${by === "hand" ? "by hand" : "from Marketplace"})` : ""}`);
    // A user.css from another version (a stale jsDelivr copy under Marketplace) shows here
    const cssV = cssVersion(getComputedStyle(document.documentElement).getPropertyValue("--void-version"));
    check("user.css and theme.js are the same version", cssV === VERSION, `user.css ${cssV ?? "without a version"} · theme.js ${VERSION}`);
    const hazyFiles = [...document.querySelectorAll('script[src*="hazy" i], link[href*="hazy" i]')].map((e) => e.src || e.href);
    check("no Hazy scripts or styles loaded", hazyFiles.length === 0, hazyFiles.length ? hazyFiles : undefined);
    const hazyButton = [...document.querySelectorAll("button[aria-label]")].some((b) => /hazy/i.test(b.getAttribute("aria-label")));
    check("no Hazy settings button", !hazyButton);
    check("no Hazy background variable", !rootStyle.getPropertyValue("--image_url").trim());

    // Extras
    const sidebar = document.querySelector(SELECTORS.rightSidebar);
    // #127: a playlist/album header's cover starts below the clipped top bar (page at the top)
    const headerCover = document.querySelector(".Root__main-view .main-entityHeader-withoutBackgroundImage .main-entityHeader-imageContainer");
    const mainViewport = document.querySelector(".main-view-container__scroll-node > [data-overlayscrollbars-viewport]");
    if (headerCover && mainViewport && mainViewport.scrollTop === 0) {
      const topbar = parseFloat(cs(mainViewport).getPropertyValue("--void-topbar-h")) || 0;
      const gap = Math.round(headerCover.getBoundingClientRect().top - (mainViewport.getBoundingClientRect().top + topbar));
      check("header cover starts below the top bar", gap >= 0, `${gap} px below the ${topbar} px top bar`, headerCover);
    }
    const extras = {
      hideNowPlaying: settings.hideNowPlaying,
      sidebarCollapsed: Boolean(sidebar?.querySelector('div[aria-hidden="true"]')),
      sidebarDisplay: sidebar ? cs(sidebar).display : null,
      windowControls: settings.windowControls,
      windows: IS_WINDOWS,
      zoom: rootStyle.getPropertyValue("--void-zoom").trim(),
      lyricsBackgrounds: document.querySelectorAll(".lyrics-lyrics-background, .lyrics-lyricsContainer-LyricsBackground").length,
    };
    if (settings.hideNowPlaying && extras.sidebarCollapsed)
      check("collapsed sidebar is hidden", extras.sidebarDisplay === "none", extras.sidebarDisplay, sidebar);
    if (settings.windowControls && IS_WINDOWS) {
      const after = getComputedStyle(document.body, "::after");
      check("window-controls strip is drawn", after.content !== "none" && after.backdropFilter !== "none", after.width);
    }

    const environment = {
      extras,
      heavy: heavyInfo,
      equaliserImages,
      gifs: [...document.querySelectorAll('img[src*=".gif" i]')].slice(0, 5).map((i) => `${describe(i)} ${i.src}`),
      void: VERSION,
      spotify: Spicetify.Platform?.version,
      spicetify: Spicetify.Config?.version,
      theme: Spicetify.Config?.current_theme,
      scheme: Spicetify.Config?.color_scheme,
      window: [innerWidth, innerHeight, devicePixelRatio],
      chromium: navigator.userAgent.match(/Chrome\/([\d.]+)/)?.[1] || null,
      scrollStateQueries: CSS.supports("container-type", "scroll-state"),
      settings,
      counts,
      hashed: Object.fromEntries(HASHED.map((c) => [c, document.getElementsByClassName(c).length])),
      errors: state.errors,
    };
    // #44/#46: the right sidebar (Queue, Connect, Now Playing) shows nothing in other colours
    const audit = paintAudit();
    const sideOther = audit.other.filter((o) => o.root === "rightSidebar" || o.root === "nowPlaying");
    if (document.querySelector(".Root__right-sidebar"))
      check("right sidebar: no surfaces in other colours", sideOther.length === 0, sideOther.map((o) => `${o.el} ${o.colour}`));
    const passed = results.filter((r) => r.ok).length;
    step();
    const report = {
      summary: `${passed}/${results.length} passed`,
      failed: results.filter((r) => !r.ok),
      bench: bench ? await benchVariants(2000, step) : undefined,
      audit,
      environment,
      results,
    };
    log(`self-test: ${report.summary}`, report);
    return report;
  }

  // ---------- Start ----------
  function start() {
    const S = window.Spicetify;
    if (!S?.Player?.addEventListener || !S.Platform || !S.Topbar?.Button || !S.PopupModal || !document.body) {
      setTimeout(start, 100);
      return;
    }
    S.Player.addEventListener("songchange", () => scheduleRefresh());
    // When Spicetify starts without Spotify's ReactDOM, PopupModal.hide() throws and the settings
    // window can't be closed (#74). Its content is plain DOM, so removing the window is enough.
    const hide = S.PopupModal.hide;
    S.PopupModal.hide = function voidSafeHide(...args) {
      try {
        return hide.apply(this, args);
      } catch (err) {
        this.remove();
        log(`settings window closed without Spicetify.ReactDOM (${err.message})`);
      }
    };
    let resizeTimer = 0;
    window.addEventListener("resize", () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => scheduleRefresh(0), 250);
    });
    // Header backdrops (#89): placed again when a page opens or a panel changes size (never on
    // scroll). Spotify swaps pages and panels for new elements without a page change the theme
    // hears of, and a long playlist draws its header seconds late: a check every second catches
    // those (a few measurements; :root only changes when a place does).
    S.Platform.History?.listen?.((loc) => {
      // Leaving the search results or Home: the scrollbar's offset goes at once, not after the measurement
      if (!/^\/(search\/.|$)/.test(loc?.pathname ?? loc?.location?.pathname ?? "")) setRootVars({ "--void-scroll-head-h": "0px" });
      schedulePlaceBackdrops(300);
    });
    const panelsResized = new ResizeObserver(() => schedulePlaceBackdrops());
    for (const sel of [".Root__main-view", ".Root__right-sidebar", ".Root__nav-bar"]) {
      const e = document.querySelector(sel);
      if (e) panelsResized.observe(e);
    }
    setInterval(() => document.hidden || placeBackdrops(), 1000);
    new S.Topbar.Button("The Void settings", SETTINGS_ICON, openSettings);
    if (S.Menu?.Item) new S.Menu.Item("The Void settings", false, openSettings, SETTINGS_ICON).register();
    window.__void = {
      version: VERSION,
      settings: () => ({ ...settings }),
      status: () => JSON.parse(JSON.stringify(state)),
      selfTest,
      paintAt,
      audit,
      refresh,
    };
    refresh();
    log(`${VERSION} loaded`);
  }

  start();
})();
