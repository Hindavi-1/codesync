import { useEffect, useState } from 'react';

// Accent presets. Each carries a light and a dark variant so the accent keeps enough
// contrast whichever theme is active.
export const ACCENTS = {
  indigo: {
    label: 'Indigo',
    light: { accent: '#4f46e5', ink: '#4338ca', soft: 'rgba(79, 70, 229, .1)', line: '#c7d2fe' },
    dark: { accent: '#818cf8', ink: '#a5b4fc', soft: 'rgba(129, 140, 248, .18)', line: 'rgba(129, 140, 248, .36)' },
  },
  violet: {
    label: 'Violet',
    light: { accent: '#7c3aed', ink: '#6d28d9', soft: 'rgba(124, 58, 237, .1)', line: '#ddd6fe' },
    dark: { accent: '#a78bfa', ink: '#c4b5fd', soft: 'rgba(167, 139, 250, .18)', line: 'rgba(167, 139, 250, .36)' },
  },
  blue: {
    label: 'Blue',
    light: { accent: '#2563eb', ink: '#1d4ed8', soft: 'rgba(37, 99, 235, .1)', line: '#bfdbfe' },
    dark: { accent: '#60a5fa', ink: '#93c5fd', soft: 'rgba(96, 165, 250, .18)', line: 'rgba(96, 165, 250, .36)' },
  },
  emerald: {
    label: 'Emerald',
    light: { accent: '#059669', ink: '#047857', soft: 'rgba(5, 150, 105, .1)', line: '#a7f3d0' },
    dark: { accent: '#34d399', ink: '#6ee7b7', soft: 'rgba(52, 211, 153, .18)', line: 'rgba(52, 211, 153, .36)' },
  },
  rose: {
    label: 'Rose',
    light: { accent: '#e11d48', ink: '#be123c', soft: 'rgba(225, 29, 72, .1)', line: '#fecdd3' },
    dark: { accent: '#fb7185', ink: '#fda4af', soft: 'rgba(251, 113, 133, .18)', line: 'rgba(251, 113, 133, .36)' },
  },
};

export const THEMES = [
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
  { id: 'system', label: 'System' },
];

export const DEFAULT_SETTINGS = {
  theme: 'system',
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

/** Resolve 'system' against the OS preference; anything else is used as-is. */
export function resolveTheme(name) {
  if (name === 'system') {
    const dark = typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches;
    return dark ? 'dark' : 'light';
  }
  return name === 'dark' ? 'dark' : 'light';
}

/** Apply the theme to <html> so the CSS token block switches. Returns the resolved theme. */
export function applyTheme(name) {
  const resolved = resolveTheme(name);
  const root = document.documentElement;
  root.dataset.theme = resolved;
  root.style.colorScheme = resolved;
  return resolved;
}

/** Push the chosen accent into the active theme's CSS variables. */
export function applyAccent(name) {
  const a = ACCENTS[name] || ACCENTS.indigo;
  const set = document.documentElement.dataset.theme === 'dark' ? a.dark : a.light;
  const root = document.documentElement.style;
  root.setProperty('--accent', set.accent);
  root.setProperty('--accent-ink', set.ink);
  root.setProperty('--accent-soft', set.soft);
  root.setProperty('--accent-line', set.line);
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
  useEffect(() => { saveSettings(settings); applyTheme(settings.theme); applyAccent(settings.accent); }, [settings]);
  // While set to "system", follow the OS preference as it changes.
  useEffect(() => {
    if (settings.theme !== 'system' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => { applyTheme('system'); applyAccent(settings.accent); };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [settings.theme, settings.accent]);
  const update = (patch) => setSettings((s) => ({
    ...s,
    ...patch,
    keys: patch.keys ? { ...s.keys, ...patch.keys } : s.keys,
  }));
  return [settings, update];
}
