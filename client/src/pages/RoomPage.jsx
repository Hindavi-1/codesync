import { useEffect, useMemo, useRef, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import JSZip from 'jszip';
import {
  ArrowLeft, Eye, Play, Sparkles, Wand2, MessageSquare, MapPin, Save, WrapText, SunMoon,
  FilePlus, FolderTree, PanelBottom, SquareTerminal, History, Settings, Eraser, Headset, Users, X,
  Command, Sun, Moon,
} from 'lucide-react';
import { roomsApi, aiApi } from '../api/endpoints.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useCollabDoc } from '../hooks/useCollabDoc.js';
import { runCode } from '../lib/runner/index.js';
import { colorFor } from '../lib/colors.js';
import { useSettings, matchesCombo, resolveTheme } from '../lib/settings.js';
import { COMMENTS_KEY, addComment, setCommentResolved, deleteComment, resolveAnchor, anchorAt } from '../lib/annotations.js';
import CollabEditor from '../components/editor/CollabEditor.jsx';
import PresenceBar from '../components/Room/PresenceBar.jsx';
import VersionPanel from '../components/Room/VersionPanel.jsx';
import OutputPanel from '../components/Room/OutputPanel.jsx';
import ShareModal from '../components/Room/ShareModal.jsx';
import FileTabs from '../components/Room/FileTabs.jsx';
import FileTree from '../components/Room/FileTree.jsx';
import Terminal from '../components/Room/Terminal.jsx';
import SettingsPanel from '../components/Room/SettingsPanel.jsx';
import CommentsPanel from '../components/Room/CommentsPanel.jsx';
import Splitter from '../components/Room/Splitter.jsx';
import CallPanel, { CallControls } from '../components/Room/CallPanel.jsx';
import { useCall } from '../hooks/useCall.js';

const ROLE_CLASS = { owner: 'chip-role-owner', editor: 'chip-role-editor', viewer: 'chip-role-viewer' };

// Pane sizes the user can drag. Persisted so a room reopens the way it was left.
function useStoredSize(key, fallback) {
  const [value, setValue] = useState(() => {
    const n = Number(localStorage.getItem(key));
    return Number.isFinite(n) && n > 0 ? n : fallback;
  });
  useEffect(() => {
    try { localStorage.setItem(key, String(value)); } catch { /* private mode / quota */ }
  }, [key, value]);
  return [value, setValue];
}

// Find every stdin read and pick up its prompt text, so the UI can render one box per value.
// Python reads via input(...), JavaScript via prompt(...); other languages have no stdin.
const INPUT_CALL = {
  python: /(?<![\w.$])input\s*\(\s*(?:(["'`])([\s\S]*?)\1)?/g,
  javascript: /(?<![\w.$])prompt\s*\(\s*(?:(["'`])([\s\S]*?)\1)?/g,
};
function parseInputCalls(code, language) {
  const re = INPUT_CALL[language];
  if (!re) return [];
  re.lastIndex = 0; // the regex is pooled, so reset state before each scan
  const out = [];
  let m;
  while ((m = re.exec(code))) out.push((m[2] || '').trim());
  return out;
}
// Languages whose programs can read stdin (Python input(), JavaScript prompt()).
const hasStdin = (language) => language === 'python' || language === 'javascript';

// ---- uploads -----------------------------------------------------------------
const UPLOAD_SKIP = /(^|\/)(node_modules|\.git|__pycache__|\.venv|venv|\.next|dist|build)(\/|$)/;
const BINARY_EXT = /\.(png|jpe?g|gif|webp|ico|bmp|tiff?|pdf|zip|gz|tgz|tar|whl|rar|7z|xz|so|dylib|dll|exe|bin|pyc|pyo|class|jar|o|a|lib|woff2?|ttf|otf|eot|mp3|mp4|mov|avi|mkv|wav|ogg|db|sqlite|lock)$/i;
const MAX_FILE_BYTES = 200 * 1024;
const MAX_TOTAL_BYTES = 2 * 1024 * 1024;
const MAX_UPLOAD_FILES = 200;

// Folder uploads keep their relative path (webkitRelativePath); plain picks use the file name.
const relPath = (f) => (f.webkitRelativePath || f.name || '').replace(/^\/+/, '');
const langFromName = (name) =>
  /\.py$/i.test(name) ? 'python'
    : /\.(js|mjs|cjs|jsx|ts|tsx|json)$/i.test(name) ? 'javascript'
      : 'text';

export default function RoomPage() {
  const { roomId } = useParams();
  const { user } = useAuth();
  const [room, setRoom] = useState(null);
  const [error, setError] = useState('');
  const [output, setOutput] = useState({ logs: [], error: null, ai: '' });
  const [inputSlots, setInputSlots] = useState([]); // one entry per input() call in the code
  const [runInputs, setRunInputs] = useState([]);   // the values typed for those calls, in order
  const [showShare, setShowShare] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showComments, setShowComments] = useState(false);
  const [showExplorer, setShowExplorer] = useState(true);
  const [showVersions, setShowVersions] = useState(true);
  const [showBottom, setShowBottom] = useState(true); // the bottom panel (Output / Terminal)
  const [bottomTab, setBottomTab] = useState('output');
  // Draggable pane sizes (persisted across sessions).
  const [explorerW, setExplorerW] = useStoredSize('room.layout.explorerW', 240);
  const [sideW, setSideW] = useStoredSize('room.layout.sideW', 320);
  const [bottomH, setBottomH] = useStoredSize('room.layout.bottomH', 280);
  const [settings, updateSettings] = useSettings();
  const [activeFileId, setActiveFileId] = useState('main');
  const [comments, setComments] = useState([]);
  const [sel, setSel] = useState(null); // current editor selection -> drives the floating AI toolbar
  const [palette, setPalette] = useState(false);
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const [snapSignal, setSnapSignal] = useState(0); // bump to ask VersionPanel for a snapshot
  const [suggestion, setSuggestion] = useState(null); // pending AI refactor: { fileId, scope, from, to, newText }
  const [refactorPending, setRefactorPending] = useState(false); // a refactor request is in flight
  const [followId, setFollowId] = useState(null); // awareness clientId we're following
  const viewRef = useRef(null); // CodeMirror EditorView, set by CollabEditor
  const jumpRef = useRef(null); // CollabEditor's scrollToPosition(index)
  const abortRef = useRef(null); // AbortController of the running AI stream
  const handlers = useRef({}); // latest action handlers, for the global shortcut listener
  const [theme, setTheme] = useState(() => resolveTheme(settings.theme)); // resolved light/dark, shared with the editor
  const [cursor, setCursor] = useState({ line: 1, col: 1, sel: 0 }); // caret position, shown in the status bar
  const [callToasts, setCallToasts] = useState([]); // "X joined the call" notices for other users
  const knownCallersRef = useRef(null); // awareness clientIds that were already in the call (avoids re-notifying)

  useEffect(() => { roomsApi.get(roomId).then((d) => setRoom(d.room)).catch((e) => setError(e.message)); }, [roomId]);

  // useSettings already applies the theme to <html>; mirror the resolved value so the editor follows,
  // and keep reacting to the OS preference while the setting is "system".
  useEffect(() => {
    const sync = () => setTheme(resolveTheme(settings.theme));
    sync();
    if (settings.theme !== 'system' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, [settings.theme]);

  // Only connect once we know the user has access (REST check) – the WS also enforces it.
  const collab = useCollabDoc(room ? roomId : null, user, {
    defaultLanguage: room?.language,
    // Owner changed our role: re-read it so the editor flips between read-only and editable.
    onRoleChanged: () => roomsApi.get(roomId).then((d) => setRoom(d.room)).catch((e) => setError(e.message)),
    onRemoved: () => setError('You were removed from this room.'),
    onDeleted: () => setError('This room was deleted.'),
  });

  const canWrite = room?.role === 'owner' || room?.role === 'editor';
  // Voice / video call for this room. The room is already collaborative, so there is no "join" step:
  // the first device button press starts the call. Peer ids come from the room's awareness.
  const call = useCall(room ? roomId : null, collab.awareness);
  const activeText = collab.getText?.(activeFileId); // Y.Text for the active file
  const activeUndo = collab.getUndo?.(activeFileId);
  const me = useMemo(() => (user ? { id: user.id, name: user.name, color: colorFor(user.id).color } : null), [user]);
  const commentsMap = collab.ydoc?.getMap(COMMENTS_KEY);

  // A run-time error at a known line becomes a squiggle in the editor.
  const diagnostics = useMemo(
    () => (output.error && output.errorLine ? [{ line: output.errorLine, message: output.error }] : []),
    [output],
  );

  // Keep the active file valid and broadcast it so peers can follow across files.
  useEffect(() => {
    if (collab.ready && collab.files.length && !collab.files.some((f) => f.id === activeFileId)) setActiveFileId('main');
  }, [collab.files, collab.ready, activeFileId]);
  useEffect(() => { collab.awareness?.setLocalStateField('file', activeFileId); }, [collab.awareness, activeFileId]);
  // A pending refactor review belongs to one file; drop it when the user switches away.
  useEffect(() => { setSuggestion(null); setRefactorPending(false); }, [activeFileId]);

  // Following a peer also switches to the file they are in.
  useEffect(() => {
    if (followId == null) return;
    const peer = collab.peers.find((p) => p.clientId === followId);
    if (peer?.file && peer.file !== activeFileId && collab.files.some((f) => f.id === peer.file)) setActiveFileId(peer.file);
  }, [followId, collab.peers, collab.files, activeFileId]);

  // Notify us when someone else starts a call. We compare the set of awareness clients carrying a
  // `call` field, so mic/camera toggles on an existing caller do not re-notify.
  useEffect(() => {
    const prev = knownCallersRef.current;
    const seen = new Set();
    for (const p of collab.peers) {
      if (!p.call) continue;
      seen.add(p.clientId);
      if (prev && p.clientId !== collab.awareness?.clientID && !prev.has(p.clientId)) {
        const id = `${p.clientId}-${Date.now()}`;
        setCallToasts((list) => [...list, { id, name: p.name || 'Someone' }]);
        setTimeout(() => setCallToasts((list) => list.filter((t) => t.id !== id)), 6000);
      }
    }
    knownCallersRef.current = seen;
  }, [collab.peers, collab.awareness]);

  // Mirror the active file's comments into React state (resolved against the live Y.Doc).
  useEffect(() => {
    if (!commentsMap) return;
    const rebuild = () => {
      const v = viewRef.current;
      const list = [];
      commentsMap.forEach((c, id) => {
        if ((c.f || 'main') !== activeFileId) return;
        const index = resolveAnchor(collab.ydoc, c.p);
        let line = null;
        if (index != null && v) { const doc = v.state.doc; line = doc.lineAt(Math.max(0, Math.min(index, doc.length))).number; }
        list.push({ id, ...c, index, line });
      });
      list.sort((a, b) => (a.line || 1e9) - (b.line || 1e9) || a.t - b.t);
      setComments(list);
    };
    rebuild();
    commentsMap.observe(rebuild);
    return () => commentsMap.unobserve(rebuild);
  }, [commentsMap, collab.ydoc, activeFileId, collab.ready]);

  // One input box per stdin read, kept in sync with the code as it is edited.
  useEffect(() => {
    if (!activeText || !hasStdin(room?.language)) { setInputSlots((p) => (p.length ? [] : p)); return; }
    const sync = () => {
      const next = parseInputCalls(activeText.toString(), room?.language);
      setInputSlots((prev) => (prev.length === next.length && prev.every((s, i) => s === next[i]) ? prev : next));
    };
    sync();
    activeText.observe(sync);
    return () => activeText.unobserve(sync);
  }, [activeText, room?.language]);

  // Global editor shortcuts (work whether or not the editor has focus).
  useEffect(() => {
    const onKey = (e) => {
      const k = settings.keys;
      if (matchesCombo(e, k.run)) { e.preventDefault(); handlers.current.run?.(); }
      else if (matchesCombo(e, k.snapshot)) { e.preventDefault(); setSnapSignal((n) => n + 1); }
      else if (matchesCombo(e, k.palette)) { e.preventDefault(); setQ(''); setActive(0); setPalette((p) => !p); }
      else if (matchesCombo(e, k.explain)) { e.preventDefault(); handlers.current.explain?.(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [settings.keys]);

  if (error) return <div className="center"><p className="error">{error}</p><Link to="/">Back</Link></div>;
  if (!room) return <p className="center">Loading…</p>;

  const getCode = () => activeText?.toString() || '';
  const getSelText = () => { const v = viewRef.current; return v ? v.state.sliceDoc(v.state.selection.main.from, v.state.selection.main.to) : ''; };

  const setInputAt = (i, v) => setRunInputs((arr) => { const next = arr.slice(); next[i] = v; return next; });

  // Run a file (defaults to the active tab). The terminal asks for a specific file by id.
  const run = async (fileId = activeFileId) => {
    const code = collab.getText(fileId)?.toString() || '';
    // Feed the per-stdin values to the program, one per line (same order as in the code).
    const labels = parseInputCalls(code, room.language);
    const stdin = labels.length ? labels.map((_, i) => runInputs[i] ?? '').join('\n') : '';
    // Python room with more than one file: hand the whole room to the runner so imports and
    // open() work (the file we run is the entry point). Single-file runs behave as before.
    const context = room.language === 'python' && collab.files.length > 1
      ? { entry: collab.files.find((f) => f.id === fileId)?.name, files: collab.files.map((f) => ({ name: f.name, content: collab.getText(f.id).toString() })) }
      : null;
    setOutput({ logs: [room.language === 'python' ? 'Running… (the first Python run downloads the interpreter)' : 'Running…'], error: null, ai: '' });
    setOutput({ ...(await runCode(room.language, code, stdin, context)), ai: '' });
  };
  const askAI = async (task, code) => {
    setSel(null);
    setOutput({ logs: [], error: null, ai: 'Thinking…' });
    abortRef.current?.abort(); // a newer request replaces a still-streaming one
    abortRef.current = new AbortController();
    try {
      let acc = ''; // the answer streams in token by token
      await aiApi.explainStream(roomId, code, room.language, (t) => { acc += t; setOutput({ logs: [], error: null, ai: acc }); }, abortRef.current.signal, task);
      if (!acc) setOutput({ logs: [], error: null, ai: '(empty response)' });
    } catch (e) { if (e.name !== 'AbortError') setOutput({ logs: [], error: e.message, ai: '' }); }
  };
  // Ghost-text completion: hand the code up to the cursor to the model, get code back.
  const requestCompletion = async (prefix, signal) => {
    const { explanation } = await aiApi.explain(roomId, prefix, room.language, 'complete');
    return explanation && !/^AI disabled/.test(explanation) ? explanation : '';
  };
  const clearOutput = () => { abortRef.current?.abort(); setOutput({ logs: [], error: null, ai: '' }); };

  // Refactor goes through a review step: the returned code is diffed against the current file and shown
  // inline in the editor, where the user accepts (applies to the shared doc) or rejects it.
  const requestRefactor = async () => {
    const selected = sel && sel.text.trim() ? sel : null;
    const code = getCode(); // the whole file, so the model has full context (imports, helpers, …)
    if (!code.trim()) return;
    const from = selected ? selected.from : 0;
    const to = selected ? selected.to : (activeText?.length ?? 0);
    setSel(null);
    setPalette(false);
    setSuggestion(null);
    setRefactorPending(true);
    setOutput({ logs: [], error: null, ai: 'Refactoring…' });
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    try {
      const { explanation } = await aiApi.explain(roomId, code, room.language, 'refactor', selected ? selected.text : null);
      if (ac.signal.aborted) return;
      const text = String(explanation || '').replace(/^```[a-z]*\n?/i, '').replace(/```\s*$/, '');
      if (!text.trim()) { setOutput({ logs: [], error: null, ai: '(empty response)' }); return; }
      setSuggestion({ fileId: activeFileId, scope: selected ? 'selection' : 'file', from, to, newText: text });
      setOutput({ logs: [], error: null, ai: '' });
    } catch (e) {
      if (e.name !== 'AbortError') setOutput({ logs: [], error: e.message, ai: '' });
    } finally {
      if (!ac.signal.aborted) setRefactorPending(false);
    }
  };
  // Apply the pending refactor to the shared file as one undoable change (peers see it too).
  const acceptSuggestion = () => {
    const s = suggestion;
    if (!s) return;
    const t = collab.getText(s.fileId);
    const undo = collab.getUndo(s.fileId);
    const from = s.scope === 'file' ? 0 : Math.max(0, Math.min(s.from, t.length));
    const to = s.scope === 'file' ? t.length : Math.max(from, Math.min(s.to, t.length));
    undo?.stopCapturing();
    collab.ydoc.transact(() => {
      if (to > from) t.delete(from, to - from);
      t.insert(from, s.newText);
    });
    undo?.stopCapturing();
    setSuggestion(null);
  };

  handlers.current = { run, explain: () => askAI('explain', getSelText() || getCode()) };

  // ---- files ----
  const selectFile = (id) => { setActiveFileId(id); setSel(null); };
  const addFile = () => {
    const name = window.prompt('New file name (use / to place it in a folder, e.g. src/util)', 'untitled.' + (room.language === 'python' ? 'py' : 'js'));
    if (name && name.trim()) setActiveFileId(collab.addFile(name.trim(), room.language));
  };
  const removeFile = (id) => { collab.deleteFile(id); if (id === activeFileId) setActiveFileId('main'); };
  // Add picked files/folders to the shared room. Text files only; binary and oversized ones are skipped.
  const importFiles = async (fileList) => {
    const picked = Array.from(fileList || []);
    if (!picked.length) return;
    const kept = [];
    const skipped = [];
    let total = 0;
    for (const f of picked) {
      const path = relPath(f);
      if (!path || UPLOAD_SKIP.test(path) || BINARY_EXT.test(path)) continue;
      if (f.size > MAX_FILE_BYTES) { skipped.push(`${path} (too large)`); continue; }
      if (kept.length >= MAX_UPLOAD_FILES || total + f.size > MAX_TOTAL_BYTES) { skipped.push('…more (limit reached)'); break; }
      total += f.size;
      kept.push({ path, content: await f.text() });
    }
    if (!kept.length) {
      setOutput({ logs: [`No importable text files found (${picked.length} skipped).`], error: null, ai: '' });
      return;
    }
    // Folder picks arrive as "<root>/…/file"; drop the shared top folder so paths stay project-relative.
    const segs = kept.map((k) => k.path.split('/'));
    if (segs.length && segs.every((s) => s.length > 1 && s[0] === segs[0][0])) {
      kept.forEach((k) => { k.path = k.path.split('/').slice(1).join('/'); });
    }
    // A file with the same name as one already here is replaced, not duplicated (e.g. the default main.py).
    const byName = new Map(collab.files.map((f) => [f.name, f.id]));
    const base = Date.now();
    let firstId = null;
    kept.forEach(({ path, content }, i) => {
      const existing = byName.get(path);
      let id = existing;
      if (existing) {
        const t = collab.getText(existing);
        t.delete(0, t.length);
        if (content) t.insert(0, content);
      } else {
        id = collab.addFile(path, langFromName(path), base + i);
        if (content) collab.getText(id).insert(0, content);
      }
      if (!firstId && room.language === langFromName(path)) firstId = id;
    });
    setActiveFileId(firstId || collab.files[0]?.id || 'main');
    setOutput({
      logs: [`Imported ${kept.length} file${kept.length > 1 ? 's' : ''} into this room${skipped.length ? ` · skipped ${skipped.length}` : ''}.`],
      error: null,
      ai: '',
    });
  };

  // Bundle every room file into a ZIP and save it — the reverse of the explorer's folder upload.
  const downloadZip = async () => {
    if (!collab.files.length) return;
    try {
      const zip = new JSZip();
      for (const f of collab.files) zip.file(f.name || `${f.id}.txt`, collab.getText(f.id)?.toString() || '');
      const blob = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${(room.title || 'room').replace(/[^\w.-]+/g, '_').replace(/^_+|_+$/g, '') || 'room'}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setOutput({ logs: [`Downloaded ${collab.files.length} file${collab.files.length > 1 ? 's' : ''} as a ZIP.`], error: null, ai: '' });
    } catch (e) {
      setOutput({ logs: [], error: `Could not build the ZIP: ${e.message}`, ai: '' });
    }
  };

  // ---- comments ----
  const addCommentHere = (text) => {
    const v = viewRef.current;
    if (!v || !activeText) return;
    const anchor = anchorAt(activeText, v.state.selection.main.head);
    addComment(commentsMap, { anchor, text, author: me, file: activeFileId });
    setShowComments(true);
  };

  const toggleFollow = (id) => setFollowId((f) => (f === id ? null : id));
  // Activity-bar buttons: focus a panel tab, or hide the panel if it is already showing that tab.
  const openPanel = (tab) => {
    if (showBottom && bottomTab === tab) setShowBottom(false);
    else { setBottomTab(tab); setShowBottom(true); }
  };
  const toggleTheme = () => updateSettings({ theme: theme === 'dark' ? 'light' : 'dark' });
  const unresolved = comments.filter((c) => !c.resolved).length;
  const commands = [
    { id: 'run', label: 'Run code', icon: <Play size={15} />, hint: settings.keys.run, run },
    { id: 'explain', label: 'Explain selection / file', icon: <Sparkles size={15} />, hint: settings.keys.explain, run: () => askAI('explain', getSelText() || getCode()) },
    { id: 'refactor', label: 'Refactor selection', icon: <Wand2 size={15} />, run: requestRefactor },
    { id: 'comment-ai', label: 'Add comments (AI)', icon: <MessageSquare size={15} />, run: () => askAI('comment', getSelText() || getCode()) },
    { id: 'comment-new', label: 'Comment on line', icon: <MapPin size={15} />, run: () => setShowComments(true) },
    { id: 'snapshot', label: 'Save snapshot', icon: <Save size={15} />, hint: settings.keys.snapshot, run: () => setSnapSignal((n) => n + 1) },
    { id: 'wrap', label: 'Toggle word wrap', icon: <WrapText size={15} />, run: () => updateSettings({ wrap: !settings.wrap }) },
    { id: 'theme', label: 'Toggle light / dark theme', icon: <SunMoon size={15} />, run: toggleTheme },
    { id: 'files', label: 'New file', icon: <FilePlus size={15} />, run: addFile },
    { id: 'explorer', label: 'Toggle explorer', icon: <FolderTree size={15} />, run: () => setShowExplorer((s) => !s) },
    { id: 'output', label: 'Toggle output panel', icon: <PanelBottom size={15} />, run: () => openPanel('output') },
    { id: 'terminal', label: 'Toggle terminal', icon: <SquareTerminal size={15} />, run: () => openPanel('terminal') },
    { id: 'versions', label: 'Toggle version history', icon: <History size={15} />, run: () => setShowVersions((s) => !s) },
    { id: 'settings', label: 'Settings', icon: <Settings size={15} />, run: () => setShowSettings(true) },
    { id: 'clear', label: 'Clear output', icon: <Eraser size={15} />, run: clearOutput },
  ];
  const filtered = commands.filter((c) => c.label.toLowerCase().includes(q.trim().toLowerCase()));
  const onPaletteKey = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, filtered.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
    else if (e.key === 'Enter') { e.preventDefault(); const c = filtered[active]; if (c) { c.run(); setPalette(false); } }
    else if (e.key === 'Escape') setPalette(false);
  };
  // Never let the bottom panel grow past most of the viewport.
  const maxBottom = Math.max(200, Math.round((typeof window !== 'undefined' ? window.innerHeight : 900) * 0.62));

  return (
    <div className="room">
      <header className="bar">
        <div className="bar-title">
          <Link to="/" className="back-link" title="Back to dashboard" aria-label="Back"><ArrowLeft size={18} /></Link>
          <b>{room.title}</b>
          <span className="chip chip-lang">{room.language}</span>
          <span className={`chip ${ROLE_CLASS[room.role] || ''}`}>you are {room.role}</span>
          {followId != null && (
            <span className="chip follow-chip" title="Click the avatar again to stop following" onClick={() => setFollowId(null)} style={{ cursor: 'pointer' }}>
              <Eye size={14} /> following {collab.peers.find((p) => p.clientId === followId)?.name || 'peer'}
            </span>
          )}
        </div>
        <div className="actions">
          <PresenceBar peers={collab.peers} status={collab.status} onFollow={toggleFollow} activeId={followId} />
          <CallControls call={call} />
          <button className="primary" onClick={() => run()}><Play size={15} /> Run</button>
          <button onClick={() => askAI('explain', getSelText() || getCode())} title="Explain the selected code (or the whole file) with AI"><Sparkles size={15} /> Explain</button>
          {room.shareToken && <button title="Invite link, roles and members" onClick={() => setShowShare(true)}>Share</button>}
        </div>
      </header>

      {showShare && <ShareModal room={room} onClose={() => setShowShare(false)} onRoomChange={(r) => setRoom(r)} />}
      {showSettings && <SettingsPanel settings={settings} update={updateSettings} onClose={() => setShowSettings(false)} />}

      {sel && (
        <div className="ai-float" style={{ top: Math.max(58, sel.top - 46), left: sel.left }}>
          <button className="tool-btn" onMouseDown={(e) => e.preventDefault()} onClick={() => askAI('explain', sel.text)}><Sparkles size={14} /> Explain</button>
          <button className="tool-btn" onMouseDown={(e) => e.preventDefault()} onClick={requestRefactor}><Wand2 size={14} /> Refactor</button>
          <button className="tool-btn" onMouseDown={(e) => e.preventDefault()} onClick={() => askAI('comment', sel.text)}><MessageSquare size={14} /> Comment</button>
        </div>
      )}

      {palette && (
        <div className="palette-backdrop" onClick={() => setPalette(false)}>
          <div className="palette" onClick={(e) => e.stopPropagation()}>
            <input
              autoFocus
              className="palette-input"
              placeholder="Type a command…"
              value={q}
              onChange={(e) => { setQ(e.target.value); setActive(0); }}
              onKeyDown={onPaletteKey}
            />
            <ul className="palette-list">
              {filtered.map((c, i) => (
                <li key={c.id} className={i === active ? 'active' : ''} onMouseEnter={() => setActive(i)} onClick={() => { c.run(); setPalette(false); }}>
                  <span className="palette-label">{c.icon}{c.label}</span>{c.hint && <kbd>{c.hint}</kbd>}
                </li>
              ))}
              {!filtered.length && <li className="muted">No matching commands</li>}
            </ul>
          </div>
        </div>
      )}

      {callToasts.length > 0 && (
        <div className="call-toasts">
          {callToasts.map((t) => (
            <div key={t.id} className="call-toast"><Headset size={14} /> {t.name} joined the call</div>
          ))}
        </div>
      )}

      <div className="main">
        <nav className="activity" aria-label="Activity bar">
          <button className={`activity-btn${showExplorer ? ' active' : ''}`} onClick={() => setShowExplorer((s) => !s)} title="Explorer"><FolderTree size={22} /></button>
          <button className={`activity-btn${showVersions ? ' active' : ''}`} onClick={() => setShowVersions((s) => !s)} title="Version history"><History size={22} /></button>
          <button className={`activity-btn${showComments ? ' active' : ''}`} onClick={() => setShowComments((s) => !s)} title="Comments">
            <MessageSquare size={22} />{unresolved > 0 && <span className="activity-badge">{unresolved}</span>}
          </button>
          <button className={`activity-btn${showBottom && bottomTab === 'output' ? ' active' : ''}`} onClick={() => openPanel('output')} title="Output panel"><PanelBottom size={22} /></button>
          <button className={`activity-btn${showBottom && bottomTab === 'terminal' ? ' active' : ''}`} onClick={() => openPanel('terminal')} title="Terminal"><SquareTerminal size={22} /></button>
          <div className="activity-spacer" />
          <button className="activity-btn" onClick={() => { setQ(''); setActive(0); setPalette(true); }} title="Command palette (Ctrl+K)"><Command size={22} /></button>
          <button className="activity-btn" onClick={toggleTheme} title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}>
            {theme === 'dark' ? <Sun size={22} /> : <Moon size={22} />}
          </button>
          <button className="activity-btn" onClick={() => setShowSettings(true)} title="Settings"><Settings size={22} /></button>
        </nav>
        {showExplorer && (
          <>
            <div className="explorer-pane" style={{ width: explorerW }}>
              <FileTree
                files={collab.files}
                activeId={activeFileId}
                onSelect={selectFile}
                canWrite={canWrite}
                onAdd={addFile}
                onDelete={removeFile}
                onImport={importFiles}
                onDownload={downloadZip}
              />
            </div>
            <Splitter orientation="vertical" value={explorerW} min={180} max={520} onChange={setExplorerW} />
          </>
        )}
        <div className="editor-col">
          <FileTabs
            files={collab.files}
            activeId={activeFileId}
            onSelect={selectFile}
            canWrite={canWrite}
            onAdd={addFile}
            onRename={(id, name) => collab.renameFile(id, name)}
            onDelete={removeFile}
            onImport={importFiles}
          />

          <div className="editor-body">
            <div className="editor-stack">
          {collab.ready && activeText
            ? (
              <CollabEditor
                key={activeFileId}
                session={{ ydoc: collab.ydoc, ytext: activeText, awareness: collab.awareness, undoManager: activeUndo }}
                fileId={activeFileId}
                me={me}
                canWrite={canWrite}
                language={room.language}
                readOnly={!canWrite}
                viewRef={viewRef}
                jumpRef={jumpRef}
                fontSize={settings.fontSize}
                wrap={settings.wrap}
                tabSize={settings.tabSize}
                theme={theme}
                diagnostics={diagnostics}
                inlineOutput={output}
                onSelectionChange={setSel}
                onCursorChange={setCursor}
                followClientId={followId}
                ghostEnabled={settings.aiGhost && canWrite}
                requestCompletion={requestCompletion}
                suggestion={suggestion && suggestion.fileId === activeFileId ? suggestion : null}
                refactorPending={refactorPending}
                onAcceptSuggestion={acceptSuggestion}
                onRejectSuggestion={() => setSuggestion(null)}
              />
            )
            : <p className="center">Connecting…</p>}
          {showBottom && (
            <>
              <Splitter orientation="horizontal" invert value={bottomH} min={120} max={maxBottom} onChange={setBottomH} />
              <div className="bottom-panel" style={{ height: bottomH }}>
                <div className="panel-tabs">
                  <button className={`panel-tab${bottomTab === 'output' ? ' active' : ''}`} onClick={() => setBottomTab('output')}>Output</button>
                  <button className={`panel-tab${bottomTab === 'terminal' ? ' active' : ''}`} onClick={() => setBottomTab('terminal')}>Terminal</button>
                  <span className="panel-spacer" />
                  <button className="panel-x" onClick={() => setShowBottom(false)} title="Hide panel"><X size={15} /></button>
                </div>
                <div className="panel-body">
                  {bottomTab === 'output' ? (
                    <>
                      {hasStdin(room.language) && inputSlots.length > 0 && (
                        <div className="run-input">
                          <div className="run-input-head">
                            Program input
                            <span className="muted"> — {inputSlots.length} value{inputSlots.length > 1 ? 's' : ''} read by {room.language === 'python' ? 'input()' : 'prompt()'}</span>
                          </div>
                          <div className="run-input-grid">
                            {inputSlots.map((label, i) => (
                              <label className="run-field" key={i}>
                                <span className="run-field-label" title={label || `Input ${i + 1}`}>{label || `Input ${i + 1}`}</span>
                                <input
                                  type="text"
                                  spellCheck={false}
                                  placeholder="value"
                                  value={runInputs[i] ?? ''}
                                  onChange={(e) => setInputAt(i, e.target.value)}
                                />
                              </label>
                            ))}
                          </div>
                        </div>
                      )}
                      <OutputPanel output={output} onClear={clearOutput} />
                    </>
                  ) : (
                    <Terminal
                      files={collab.files}
                      canWrite={canWrite}
                      language={room.language}
                      userName={user?.name}
                      readText={(id) => collab.getText(id).toString()}
                      addFile={(name, language, order) => collab.addFile(name, language, order)}
                      writeText={(id, content) => { const t = collab.getText(id); t.delete(0, t.length); if (content) t.insert(0, content); }}
                      renameFile={(id, name) => collab.renameFile(id, name)}
                      deleteFile={(id) => collab.deleteFile(id)}
                      onOpen={(id) => setActiveFileId(id)}
                      onRun={(id) => run(id || activeFileId)}
                      onClose={() => setShowBottom(false)}
                    />
                  )}
                </div>
              </div>
            </>
          )}
            </div>

            {showVersions && (
              <aside className="version-drawer" style={{ width: sideW }}>
                <div className="version-drawer-head">
                  <span>Version history</span>
                  <button className="panel-x" onClick={() => setShowVersions(false)} title="Hide version history"><X size={15} /></button>
                </div>
                <VersionPanel roomId={roomId} canWrite={canWrite} fileId={activeFileId} getCurrentText={getCode} saveSignal={snapSignal} />
              </aside>
            )}
          </div>
        </div>
        {(call.inCall || showComments) && (
          <>
            <Splitter orientation="vertical" invert value={sideW} min={240} max={560} onChange={setSideW} />
            <aside className="side" style={{ width: sideW }}>
              {call.inCall && <CallPanel call={call} peers={collab.peers} me={me} myId={collab.awareness?.clientID} />}
              {showComments && (
                <CommentsPanel
                  comments={comments}
                  canWrite={canWrite}
                  onAdd={addCommentHere}
                  onJump={(index) => index != null && jumpRef.current?.(index)}
                  onResolve={(id, v) => setCommentResolved(commentsMap, id, v)}
                  onDelete={(id) => deleteComment(commentsMap, id)}
                />
              )}
            </aside>
          </>
        )}
      </div>

      <footer className="statusbar">
        <div className="sb-left">
          <span className="sb-item">{room.language}</span>
          <span className="sb-item">you are {room.role}</span>
          <span className={`sb-item ${collab.status === 'connected' ? 'sb-ok' : collab.status === 'disconnected' ? 'sb-err' : 'sb-warn'}`}>
            ● {collab.status}
          </span>
        </div>
        <div className="sb-right">
          <span className="sb-item">Ln {cursor.line}, Col {cursor.col}</span>
          {cursor.sel > 0 && <span className="sb-item">Sel {cursor.sel}</span>}
          <span className="sb-item">Spaces: {settings.tabSize}</span>
          <span className="sb-item">UTF-8</span>
          <span className="sb-item clickable" onClick={() => updateSettings({ wrap: !settings.wrap })} title="Toggle word wrap">Wrap: {settings.wrap ? 'on' : 'off'}</span>
          <span className="sb-item" title="People in this room"><Users size={12} /> {collab.peers.length}</span>
        </div>
      </footer>
    </div>
  );
}
