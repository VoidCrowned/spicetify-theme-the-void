# The Void

A lightweight Spicetify theme: see-through panels over a blurred background, without the scroll lag of heavier themes.

![The Void on an album page](docs/preview.png)

## Install

**Marketplace:** open **Themes** in [Spicetify Marketplace](https://github.com/spicetify/marketplace), find **The Void**, click **Install**.

**By hand** (Windows, pwsh 7):
1. Clone this repo.
2. Link its `theme` folder into Spicetify:
   ```pwsh
   cmd /c mklink /D "$env:APPDATA\spicetify\Themes\the-void" "C:\path\to\spicetify-theme-the-void\theme"
   ```
3. Switch to it:
   ```pwsh
   spicetify config current_theme the-void color_scheme Base inject_css 1 replace_colors 1 inject_theme_js 1
   spicetify apply
   ```

## Features

Open the settings with **The Void settings** in the top bar. Changes preview straight away; **Apply** keeps them.

<img src="docs/settings.png" alt="The Void settings window" width="360">

- **Presets:** ten ready-made looks, each with its own accent and background colour.
- **Custom presets:** save your own look, share it with **Export** and **Import**.
- **Background image:** the album cover, your own image, or none.
- **Panel opacity:** see-through panels from clear to solid.
- **Background colour:** one colour for every dark surface.
- **Accent:** Spotify's green, from the cover or the image, or your own.

## Why it's light

The background is drawn once, never blurred live. No `backdrop-filter`, no masks, no scroll handlers (`scripts/lint.mjs` checks this on every push).

## Troubleshooting

Something looks wrong? Click **Self-test** in the settings. It checks the theme in your Spotify and copies a short report; paste it into an issue.

## Licence

[WTFPL](LICENSE)
