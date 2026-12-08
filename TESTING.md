# Manual checks

Everything else is covered by `./verify.sh` and the in-app **Run self-test**. These need eyes:

1. Background: album cover blurred behind see-through panels. It changes with the song and fades smoothly.
2. Settings: changes show in the preview first and only take effect with Apply. Reset needs Apply too. A broken URL shows an error.
3. Fast scrolling through a long playlist feels like plain Spotify. On Release Radar or Discover Weekly the banner scrolls away with the page, with no colour block.
4. Accent: play and skip buttons, progress and volume bars, the heart, filter chips, and shuffle and repeat while switched on take the accent. The play icon stays readable.
5. Accent sources: Off (Spotify's green), Album cover, Background and Custom each change the colour as expected.
6. See-through off: solid panels, no background. Menus, dialogs, tooltips and the search dropdown are readable in both modes.
7. Lyrics page: no coloured background, The Void background shows, and the active line glows.
8. Hide now-playing sidebar and transparent window controls do what their switches say.
