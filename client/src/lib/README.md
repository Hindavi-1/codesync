# lib/
Pure helpers, no React.
- `constants.js`   – MUST match server `YTEXT_KEY` (DONE)
- `colors.js`      – deterministic cursor colour per user (DONE)
- `annotations.js` – shared-comment and line-author Y.Map keys + relative-position anchors (DONE)
- `settings.js`    – editor settings (theme, font size, tab size, wrap) + accent presets with light/dark variants (DONE)
- `shell.js`       – virtual in-app shell operating on the room's shared files (DONE)
- `runner/`        – in-browser code execution (see runner/README.md)
