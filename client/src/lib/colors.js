const PALETTE = ['#ef4444', '#f59e0b', '#10b981', '#06b6d4', '#6366f1', '#d946ef', '#f43f5e', '#84cc16'];

// Same user id -> same colour on every client.
export function colorFor(id = '') {
  let h = 0;
  for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const color = PALETTE[h % PALETTE.length];
  return { color, colorLight: color + '33' }; // y-codemirror.next uses colorLight for selections
}
