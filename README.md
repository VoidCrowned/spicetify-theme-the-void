# The Void

A lightweight Spicetify theme: a blurred background image (the album cover or your own), accent colours from the cover, the background or a picker, and see-through panels, without the scroll lag of heavier themes.

![The Void on an album page](docs/preview.png)

Why it's light:
- the background is drawn once into a canvas, never blurred live
- no `backdrop-filter`, no masks, no scroll handlers
- `scripts/lint.mjs` checks these rules on every push

## Install from Marketplace

In [Spicetify Marketplace](https://github.com/spicetify/marketplace), open **Themes**, find **The Void** and click **Install**.

## Install by hand (Windows, pwsh 7)

1. Download or clone this repo.
2. Link (or copy) its `theme` folder to `%APPDATA%\spicetify\Themes\the-void`:
   ```pwsh
   cmd /c mklink /D "$env:APPDATA\spicetify\Themes\the-void" "C:\path\to\spicetify-theme-the-void\theme"
   ```
3. Switch to it:
   ```pwsh
   spicetify config current_theme the-void color_scheme Base inject_css 1 replace_colors 1 inject_theme_js 1
   spicetify apply
   ```

## Settings

To open the settings, click **The Void settings** in the top bar or the profile menu. The preview shows your changes, and **Apply** saves them. On first start, settings from Hazy are carried over.

<img src="docs/settings.png" alt="The Void settings window" width="360">

- **Preset:** fills in every setting at once. **Base** (the first-start look: no background image, Spotify's green, black #0a0a0a), **The Void** (The Void's own background image, accent #7a6be8, violet-black #0a0514), or **Greyscale**, **Red**, **Green**, **Yellow**, **Blue**, **Purple**, **Cyan** and **White** (The Void's image without colour, tinted by a near-black base colour, each with its own accent). **Reset** returns to the selected preset.
- **Saved themes:** **+ Save** after the presets keeps what the window shows as "Preset N". Right-click a saved theme to update, rename or delete it (or double-click to rename). **Reset** returns to the preset it was saved from. **Export** copies the window's look as text; pasting such text into **Import** fills the window.
- **Background:** off, album cover, or your own image URL. A picture much narrower than the window (such as a square album cover) is shown whole, with a blurred copy at the sides; a wider one fills the window. Adjust blur, brightness, contrast and saturation.
- **Panels:** see-through with adjustable opacity (35 % by default). Turn it off for solid panels and no background at all, which is the lightest setup.
- **Colours:** the accent is off (Spotify's green), from the album cover, from the background image, or your own colour. It colours the play button, skip buttons, progress bar, volume bar, the heart, filter chips, and shuffle and repeat while switched on. The **base colour** is the colour every dark surface is made from: panels, menus, cards, the top bar. Click **Accent** or **Base** to choose which one the built-in picker (R/G/B, hex code, eyedropper) edits. Both preview as you change them; closing without **Apply** restores them.
- **Layout:** hide the now-playing sidebar strip, transparent window controls (Windows); both on by default.

**Self-test** checks the theme in your Spotify. It also measures scrolling in five setups, with and without The Void (about 17 seconds; open a long playlist first), then copies a short report: one summary line, plus a line for each failed check. In the DevTools console, `__void.selfTest()` does the same, and `__void.selfTest({ full: true })` copies the full JSON. **Audit in 5 s** (only in Spotify's developer mode, `spicetify enable-devtools`) closes the window, waits 5 seconds (time to open a menu or point at something) and copies the list of surfaces in colours The Void didn't choose, plus what the pointer is over.

## Licence

[WTFPL](LICENSE)
