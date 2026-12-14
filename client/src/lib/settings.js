import { useEffect, useState } from 'react';

// Accent presets → the four CSS variables the light theme uses.
export const ACCENTS = {
  indigo: { label: 'Indigo', accent: '#4f46e5', ink: '#4338ca', soft: 'rgba(79, 70, 229, .1)', line: '#c7d2fe' },
  violet: { label: 'Violet', accent: '#7c3aed', ink: '#6d28d9', soft: 'rgba(124, 58, 237, .1)', line: '#ddd6fe' },
  blue: { label: 'Blue', accent: '#2563eb', ink: '#1d4ed8', soft: 'rgba(37, 99, 235, .1)', line: '#bfdbfe' },
  emerald: { label: 'Emerald', accent: '#059669', ink: '#047857', soft: 'rgba(5, 150, 105, .1)', line: '#a7f3d0' },
  rose: { label: 'Rose', accent: '#e11d48', ink: '#be123c', soft: 'rgba(225, 29, 72, .1)', line: '#fecdd3' },
};

export const DEFAULT_SETTINGS = {
  fontSize: 14,
  tabSize: 2,
  wrap: true,
  accent: 'indigo',
  aiGhost: true,
  keys: { run: 'Ctrl+Enter', explain: 'Ctrl+Shift+E', palette: 'Ctrl+K', snapshot: 'Ctrl+S' },
};

const KEY = 'codesync:settings';

export function loadSettings() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '{}');
    return { ...DEFAULT_SETTINGS, ...raw, keys: { ...DEFAULT_SETTINGS.keys, ...(raw.keys || {}) } };
  } catch { return DEFAULT_SETTINGS; }
}

export function saveSettings(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* ignore quota/private-mode errors */ }
}

/** Push the chosen accent into the light theme's CSS variables. */
export function applyAccent(name) {
  const a = ACCENTS[name] || ACCENTS.indigo;
  const root = document.documentElement.style;
  root.setProperty('--accent', a.accent);
  root.setProperty('--accent-ink', a.ink);
  root.setProperty('--accent-soft', a.soft);
  root.setProperty('--accent-line', a.line);
}

/** Does a keyboard event match a combo like "Ctrl+Shift+E"? (Ctrl and Cmd are treated alike.) */
export function matchesCombo(e, combo) {
  if (!combo) return false;
  const parts = combo.toLowerCase().split('+').map((p) => p.trim());
  const key = parts[parts.length - 1];
  const wantCtrl = parts.includes('ctrl') || parts.includes('mod');
  const wantShift = parts.includes('shift');
  const wantAlt = parts.includes('alt');
  if ((e.ctrlKey || e.metaKey) !== wantCtrl) return false;
  if (e.shiftKey !== wantShift) return false;
  if (e.altKey !== wantAlt) return false;
  return e.key.toLowerCase() === key;
}

/** Persisted editor/app settings. `update` shallow-merges (and deep-merges `keys`). */
export function useSettings() {
  const [settings, setSettings] = useState(loadSettings);
  useEffect(() => { saveSettings(settings); applyAccent(settings.accent); }, [settings]);
  const update = (patch) => setSettings((s) => ({
    ...s,
    ...patch,
    keys: patch.keys ? { ...s.keys, ...patch.keys } : s.keys,
  }));
  return [settings, update];
}
