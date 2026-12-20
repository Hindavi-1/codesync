import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { ACCENTS, THEMES } from '../../lib/settings.js';

const KEY_ACTIONS = [
  { id: 'run', label: 'Run code' },
  { id: 'explain', label: 'Explain selection' },
  { id: 'palette', label: 'Command palette' },
  { id: 'snapshot', label: 'Save snapshot' },
];

// Turn a keyboard event into a combo string like "Ctrl+Shift+E" (modifier-only presses return null).
function comboFromEvent(e) {
  const parts = [];
  if (e.ctrlKey || e.metaKey) parts.push('Ctrl');
  if (e.shiftKey) parts.push('Shift');
  if (e.altKey) parts.push('Alt');
  if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return null;
  const key = e.key === ' ' ? 'Space' : e.key.length === 1 ? e.key.toUpperCase() : e.key;
  parts.push(key);
  return parts.join('+');
}

/** Sliding settings popover: editor prefs, accent, AI, and editable keybindings. */
export default function SettingsPanel({ settings, update, onClose }) {
  const [capturing, setCapturing] = useState(null); // action id whose shortcut is being recorded

  useEffect(() => {
    if (!capturing) return;
    const onKey = (e) => {
      e.preventDefault();
      e.stopPropagation();
      const combo = comboFromEvent(e);
      if (combo) { update({ keys: { [capturing]: combo } }); setCapturing(null); }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [capturing, update]);

  return (
    <div className="settings-backdrop" onClick={onClose}>
      <div className="settings" onClick={(e) => e.stopPropagation()}>
        <div className="settings-head"><b>Settings</b><button className="ghost" onClick={onClose}><X size={16} /></button></div>

        <section>
          <h5>Editor</h5>
          <label className="settings-row">
            <span>Font size</span>
            <input type="number" min="11" max="22" value={settings.fontSize}
              onChange={(e) => update({ fontSize: Math.max(11, Math.min(22, Number(e.target.value) || 14)) })} />
          </label>
          <label className="settings-row">
            <span>Tab size</span>
            <select value={settings.tabSize} onChange={(e) => update({ tabSize: Number(e.target.value) })}>
              <option value={2}>2 spaces</option>
              <option value={4}>4 spaces</option>
              <option value={8}>8 spaces</option>
            </select>
          </label>
          <label className="settings-row">
            <span>Word wrap</span>
            <input type="checkbox" checked={settings.wrap} onChange={(e) => update({ wrap: e.target.checked })} />
          </label>
        </section>

        <section>
          <h5>Appearance</h5>
          <div className="segmented segmented-3">
            {THEMES.map((t) => (
              <button key={t.id} className={settings.theme === t.id ? 'active' : ''} onClick={() => update({ theme: t.id })}>
                {t.label}
              </button>
            ))}
          </div>
          <p className="hint">“System” follows your OS light/dark setting.</p>
        </section>

        <section>
          <h5>Accent</h5>
          <div className="swatches">
            {Object.entries(ACCENTS).map(([id, a]) => (
              <button key={id} className={`swatch${settings.accent === id ? ' active' : ''}`} style={{ background: a.light.accent }}
                title={a.label} aria-label={a.label} onClick={() => update({ accent: id })} />
            ))}
          </div>
        </section>

        <section>
          <h5>AI</h5>
          <label className="settings-row">
            <span>Ghost-text autocomplete</span>
            <input type="checkbox" checked={settings.aiGhost} onChange={(e) => update({ aiGhost: e.target.checked })} />
          </label>
          <p className="hint">Grey suggestion appears as you pause — Tab accepts, Esc dismisses.</p>
        </section>

        <section>
          <h5>Keybindings</h5>
          {KEY_ACTIONS.map((a) => (
            <div className="settings-row" key={a.id}>
              <span>{a.label}</span>
              <button className={`keycap${capturing === a.id ? ' capturing' : ''}`} onClick={() => setCapturing(a.id)}>
                {capturing === a.id ? 'Press keys…' : settings.keys[a.id]}
              </button>
            </div>
          ))}
        </section>
      </div>
    </div>
  );
}
