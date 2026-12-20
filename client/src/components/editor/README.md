# `client/src/components/editor/` - folder guide

**Purpose:** CodeMirror editor + presence.

## Already here (done)
- `CollabEditor.jsx` (CodeMirror 6 + yCollab, multi-file, read-only for viewers)
- Light / dark theme support: layout theme is always applied via `baseTheme`; One Dark is overlaid through a `themeComp` compartment when `theme === 'dark'`
- Reports caret position (`onCursorChange`) and selection (`onSelectionChange`) for the status bar and floating AI toolbar

## Expected / TODO for TRAE
- Language switcher (owner) that updates room language
- Show remote user name labels on cursors (already provided by y-codemirror.next; style them in `styles/index.css` if needed)

> Keep this file updated when you add or finish things in this folder.
