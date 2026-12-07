# Void

A lightweight Spicetify theme: a blurred background image (the album cover or your own), accent colours from the cover, the background or a picker, and see-through panels, without the scroll lag of heavier themes.

Why it's light:
- the background is drawn once into a canvas, never blurred live
- no `backdrop-filter`, no masks, no scroll handlers
- `scripts/lint.mjs` checks these rules on every push

## Install (Windows, pwsh 7)

1. Download or clone this repo.
2. Link (or copy) its `theme` folder to `%APPDATA%\spicetify\Themes\Void`:
   ```pwsh
   cmd /c mklink /D "$env:APPDATA\spicetify\Themes\Void" "C:\path\to\spicetify-theme-void\theme"
   ```
3. Switch to it:
   ```pwsh
   spicetify config current_theme Void color_scheme Base inject_css 1 replace_colors 1 inject_theme_js 1
   spicetify apply
   ```

## Settings

To open the settings, click the **Void settings** button in the top bar or the profile menu. Changes apply straight away. On first start, settings from Hazy are carried over.
- **Background:** album cover, your own image URL, or off. Adjust blur, brightness, contrast and saturation.
- **Panels:** see-through with adjustable opacity. Turn it off for solid panels and no background at all, which is the lightest setup.
- **Accent colour:** from the album cover, from the background image, or your own colour. It also colours the play button, skip buttons, progress bar, volume bar, the heart, and shuffle and repeat while switched on.
- **Layout:** hide the now-playing sidebar strip, transparent window controls (Windows).

**Copy self-test** checks the theme in your Spotify. It also measures scrolling in four setups, with and without Void (about 12 seconds; open a long playlist first), then copies a JSON report.

## Licence

[WTFPL](LICENSE)
