import { useEffect, useRef } from 'react';
import { EditorState, Compartment, StateEffect, StateField, Transaction } from '@codemirror/state';
import { EditorView, Decoration, WidgetType, keymap } from '@codemirror/view';
import { basicSetup } from 'codemirror';
import { javascript } from '@codemirror/lang-javascript';
import { python } from '@codemirror/lang-python';
import { indentUnit } from '@codemirror/language';
import { lintGutter, setDiagnostics } from '@codemirror/lint';
import { oneDark } from '@codemirror/theme-one-dark';
import { yCollab } from 'y-codemirror.next';
import { diffLines } from 'diff';
import * as Y from 'yjs';
import { AUTHORS_KEY, COMMENTS_KEY, anchorAt, resolveAnchor } from '../../lib/annotations.js';

// Editor chrome. All colours come from CSS variables (--editor-*) so the surface,
// gutters and cursor follow the active theme; syntax colours are added separately
// by the One Dark highlight style when the dark theme is active.
const baseTheme = EditorView.theme({
  '&': { height: '100%', backgroundColor: 'var(--editor-bg)', color: 'var(--editor-fg)' },
  '.cm-scroller': {
    fontFamily: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
    lineHeight: '1.7',
  },
  '.cm-content': { padding: '16px 0', caretColor: 'var(--accent)' },
  '.cm-line': { padding: '0 18px' },
  '.cm-gutters': {
    backgroundColor: 'var(--editor-gutter-bg)',
    color: 'var(--editor-gutter-fg)',
    border: 'none',
    borderRight: '1px solid var(--line-soft)',
  },
  '.cm-lineNumbers .cm-gutterElement': { padding: '0 12px 0 18px', minWidth: '42px' },
  '.cm-activeLineGutter': { backgroundColor: 'transparent', color: 'var(--accent)', fontWeight: '600' },
  '.cm-activeLine': { backgroundColor: 'var(--editor-active-line)' },
  '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--accent)', borderLeftWidth: '2px' },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': {
    backgroundColor: 'var(--editor-selection)',
  },
  '.cm-selectionMatch': { backgroundColor: 'var(--editor-selection-match)' },
  '.cm-matchingBracket, &.cm-focused .cm-matchingBracket': {
    backgroundColor: 'var(--editor-selection-match)',
    outline: '1px solid var(--accent-line)',
    borderRadius: '3px',
  },
  '.cm-foldPlaceholder': { backgroundColor: 'var(--surface-2)', border: 'none', color: 'var(--muted)', padding: '0 6px', borderRadius: '4px' },
  '.cm-tooltip': {
    border: '1px solid var(--editor-tooltip-border)',
    backgroundColor: 'var(--editor-tooltip-bg)',
    color: 'var(--editor-fg)',
    borderRadius: '9px',
    boxShadow: '0 12px 30px -14px rgba(15, 23, 42, 0.28)',
    overflow: 'hidden',
  },
  '.cm-tooltip-autocomplete ul li[aria-selected]': { backgroundColor: 'var(--accent-soft)', color: 'var(--editor-fg)' },
  '.cm-panels': { backgroundColor: 'var(--surface-2)', color: 'var(--editor-fg)' },
});

const fontTheme = (px) => EditorView.theme({
  '.cm-scroller': { fontSize: `${px}px` },
  '.cm-gutters': { fontSize: `${px - 1}px` },
});

// ---------------------------------------------------------------------------
// Inline run output (a block widget pinned under the end of the code)
// ---------------------------------------------------------------------------
class InlineOutputWidget extends WidgetType {
  constructor(output) { super(); this.output = output; }
  eq(other) { return other.output === this.output; }
  toDOM() {
    const box = document.createElement('div');
    box.className = 'cm-inline-output';
    const head = document.createElement('div');
    head.className = 'cm-inline-output-head';
    head.textContent = this.output.error ? '⚠ Run output · error' : '▸ Run output';
    box.appendChild(head);
    const body = document.createElement('pre');
    body.className = 'cm-inline-output-body';
    const logs = (this.output.logs || []).join('\n');
    if (this.output.error) body.textContent = logs ? `${logs}\n${this.output.error}` : this.output.error;
    else body.textContent = logs || '(no output)';
    box.appendChild(body);
    return box;
  }
  ignoreEvent() { return false; }
}

// Block decorations may only be provided from a StateField, never a view plugin,
// so the output widget lives in a field exposed through EditorView.decorations.from().
const inlineOutputSet = (output, docLength) =>
  (!output || (!output.logs?.length && !output.error))
    ? Decoration.none
    : Decoration.set([
        Decoration.widget({ widget: new InlineOutputWidget(output), block: true, side: 1 }).range(docLength),
      ], true);

const inlineOutputExtension = (output) => StateField.define({
  create: (state) => inlineOutputSet(output, state.doc.length),
  update: (deco, tr) => (tr.docChanged ? inlineOutputSet(output, tr.state.doc.length) : deco),
  provide: (f) => EditorView.decorations.from(f),
});

// ---------------------------------------------------------------------------
// Ghost text (inline AI completion) — grey text after the cursor, Tab accepts
// ---------------------------------------------------------------------------
class GhostWidget extends WidgetType {
  constructor(text) { super(); this.text = text; }
  eq(other) { return other.text === this.text; }
  toDOM() {
    const span = document.createElement('span');
    span.className = 'cm-ghost';
    span.textContent = this.text;
    return span;
  }
}

const setGhost = StateEffect.define();
const ghostField = StateField.define({
  create: () => Decoration.none,
  update(deco, tr) {
    deco = deco.map(tr.changes);
    for (const e of tr.effects) {
      if (e.is(setGhost)) {
        const { pos, text } = e.value;
        deco = text
          ? Decoration.set([Decoration.widget({ widget: new GhostWidget(text), side: 1 }).range(Math.min(pos, tr.state.doc.length))])
          : Decoration.none;
      }
    }
    return deco;
  },
  provide: (f) => EditorView.decorations.from(f),
});

// ---------------------------------------------------------------------------
// AI refactor review: inline diff (red = removed, green = added) until Accept/Reject
// ---------------------------------------------------------------------------
class SuggestionAddWidget extends WidgetType {
  constructor(lines) { super(); this.lines = lines; }
  eq(other) { return other.lines.length === this.lines.length && other.lines.every((l, i) => l === this.lines[i]); }
  toDOM() {
    const box = document.createElement('div');
    box.className = 'cm-ai-add';
    for (const line of this.lines) {
      const row = document.createElement('div');
      row.className = 'cm-ai-add-line';
      row.textContent = `+ ${line}`;
      box.appendChild(row);
    }
    return box;
  }
}

const removedMark = Decoration.mark({ class: 'cm-ai-del' });

// Diff the suggestion against the *current* doc, so the review stays accurate even if a peer edits meanwhile.
const suggestionSet = (sugg, doc) => {
  if (!sugg || !sugg.newText) return Decoration.none;
  const from = Math.max(0, Math.min(sugg.from || 0, doc.length));
  const to = sugg.scope === 'file' ? doc.length : Math.max(from, Math.min(sugg.to ?? from, doc.length));
  const ranges = [];
  let pos = from;
  let adds = [];
  const flushAdds = () => {
    if (!adds.length) return;
    ranges.push(Decoration.widget({ widget: new SuggestionAddWidget(adds), block: true, side: 1 }).range(pos));
    adds = [];
  };
  for (const p of diffLines(doc.sliceString(from, to), sugg.newText)) {
    if (p.added) { adds.push(...p.value.replace(/\n$/, '').split('\n')); continue; }
    flushAdds();
    if (p.removed && p.value.length) ranges.push(removedMark.range(pos, pos + p.value.length));
    pos += p.value.length;
  }
  flushAdds();
  return Decoration.set(ranges, true);
};

const suggestionExtension = (sugg) => StateField.define({
  create: (state) => suggestionSet(sugg, state.doc),
  update: (deco, tr) => (tr.docChanged ? suggestionSet(sugg, tr.state.doc) : deco),
  provide: (f) => EditorView.decorations.from(f),
});

// ---------------------------------------------------------------------------
// Line marks: authorship tints + comment badges
// ---------------------------------------------------------------------------
class CommentBadge extends WidgetType {
  constructor(count) { super(); this.count = count; }
  eq(other) { return other.count === this.count; }
  toDOM() {
    const span = document.createElement('span');
    span.className = 'cm-comment-badge';
    span.textContent = `💬 ${this.count}`;
    span.title = `${this.count} comment${this.count > 1 ? 's' : ''} on this line`;
    return span;
  }
}

const setMarks = StateEffect.define();
const markField = StateField.define({
  create: () => Decoration.none,
  update(deco, tr) {
    deco = deco.map(tr.changes);
    for (const e of tr.effects) if (e.is(setMarks)) deco = e.value;
    return deco;
  },
  provide: (f) => EditorView.decorations.from(f),
});

export default function CollabEditor({
  session, fileId = 'main', me, language, readOnly, viewRef, jumpRef,
  fontSize = 14, wrap = true, tabSize = 2, theme = 'light', diagnostics = [], inlineOutput = null,
  onSelectionChange = null, onCursorChange = null, followClientId = null, ghostEnabled = false, requestCompletion = null,
  suggestion = null, refactorPending = false, onAcceptSuggestion = null, onRejectSuggestion = null,
}) {
  const host = useRef(null);
  const view = useRef(null);
  const fontComp = useRef(new Compartment()).current;
  const wrapComp = useRef(new Compartment()).current;
  const tabComp = useRef(new Compartment()).current;
  const themeComp = useRef(new Compartment()).current;
  const outputComp = useRef(new Compartment()).current;
  const suggComp = useRef(new Compartment()).current;
  const selCb = useRef(onSelectionChange); selCb.current = onSelectionChange;
  const curCb = useRef(onCursorChange); curCb.current = onCursorChange;
  const followRef = useRef(followClientId); followRef.current = followClientId;
  const scrollToRef = useRef(null);
  // Live refs so the (long-lived) editor effect always sees current props.
  const ghostOnRef = useRef(ghostEnabled); ghostOnRef.current = ghostEnabled;
  const reqRef = useRef(requestCompletion); reqRef.current = requestCompletion;
  const meRef = useRef(me); meRef.current = me;
  const { ytext, awareness, undoManager, ydoc } = session;

  useEffect(() => {
    if (!ydoc || !ytext) return;
    const authorsMap = ydoc.getMap(AUTHORS_KEY);
    const commentsMap = ydoc.getMap(COMMENTS_KEY);

    // ---- selection reporting (drives the floating AI toolbar + status bar) ----
    const reportSelection = (v) => {
      const { main } = v.state.selection;
      const line = v.state.doc.lineAt(main.head);
      curCb.current?.({ line: line.number, col: main.head - line.from + 1, sel: main.to - main.from });
      if (!selCb.current) return;
      if (main.empty) return selCb.current(null);
      const c = v.coordsAtPos(main.from);
      selCb.current({ from: main.from, to: main.to, text: v.state.sliceDoc(main.from, main.to), top: c ? c.top : 0, left: c ? c.left : 0 });
    };

    // ---- ghost text ----
    const ghostText = { text: '', pos: -1 };
    let ghostTimer = null;
    let ghostFetch = null;
    let ghostLastAt = 0;
    // Server caps AI calls at 10/min per user (explain + ghost text share it). 8s => ~7.5/min,
    // so a fast typist's ghost text can't exhaust the budget and starve the Explain button.
    const GHOST_COOLDOWN_MS = 8000;
    const clearGhost = (v) => {
      ghostText.text = ''; ghostText.pos = -1;
      if (v) v.dispatch({ effects: setGhost.of({ pos: 0, text: '' }) });
    };
    const scheduleGhost = (v) => {
      clearTimeout(ghostTimer);
      if (!ghostOnRef.current || readOnly || !reqRef.current) return clearGhost(v);
      ghostTimer = setTimeout(async () => {
        const sel = v.state.selection.main;
        if (!sel.empty) return clearGhost(v);
        const pos = sel.head;
        const prefix = v.state.sliceDoc(Math.max(0, pos - 2000), pos);
        if (!prefix.trim()) return;
        const now = Date.now();
        if (now - ghostLastAt < GHOST_COOLDOWN_MS) return clearGhost(v);
        ghostLastAt = now;
        ghostFetch?.abort();
        const ac = new AbortController(); ghostFetch = ac;
        try {
          const raw = await reqRef.current(prefix, ac.signal);
          if (ac.signal.aborted) return;
          const text = String(raw || '').replace(/^```[a-z]*\n?/i, '').replace(/```\s*$/, '');
          if (!text.trim() || v.state.selection.main.head !== pos) return;
          ghostText.text = text; ghostText.pos = pos;
          v.dispatch({ effects: setGhost.of({ pos, text }) });
        } catch { /* cancelled or failed: leave no ghost */ }
      }, 700);
    };
    const acceptGhost = (v) => {
      if (!ghostText.text) return false;
      const { pos, text } = ghostText;
      clearGhost(null);
      v.dispatch({ changes: { from: pos, insert: text }, selection: { anchor: pos + text.length } });
      return true;
    };

    // ---- line marks (authorship + comments) ----
    let marksTimer = null;
    const computeMarks = (v) => {
      const doc = v.state.doc;
      const list = [];
      const lineOf = (idx) => doc.lineAt(Math.max(0, Math.min(idx, doc.length)));
      // newest author per line
      const authorsByLine = new Map();
      authorsMap.forEach((a) => {
        if ((a.f || 'main') !== fileId) return;
        const idx = resolveAnchor(ydoc, a.p);
        if (idx == null) return;
        const from = lineOf(idx).from;
        const prev = authorsByLine.get(from);
        if (!prev || a.t > prev.t) authorsByLine.set(from, a);
      });
      for (const [from, a] of authorsByLine) {
        list.push({ from, deco: Decoration.line({ attributes: { class: 'cm-author-line', style: `box-shadow: inset 3px 0 0 ${a.c}`, title: `Last edited by ${a.n}` } }) });
      }
      // comment badges per line
      const commentsByLine = new Map();
      commentsMap.forEach((c) => {
        if ((c.f || 'main') !== fileId || c.resolved) return;
        const idx = resolveAnchor(ydoc, c.p);
        if (idx == null) return;
        const line = lineOf(idx);
        commentsByLine.set(line.from, (commentsByLine.get(line.from) || 0) + 1);
      });
      for (const [from, count] of commentsByLine) {
        const line = doc.lineAt(from);
        list.push({ from, deco: Decoration.line({ attributes: { class: 'cm-comment-line' } }) });
        list.push({ from: line.to, deco: Decoration.widget({ widget: new CommentBadge(count), side: 1 }) });
      }
      list.sort((a, b) => a.from - b.from);
      return Decoration.set(list.map((d) => d.deco.range(d.from)), true);
    };
    const rebuildMarks = (v) => v && v.dispatch({ effects: setMarks.of(computeMarks(v)) });
    const scheduleMarks = (v) => { clearTimeout(marksTimer); marksTimer = setTimeout(() => rebuildMarks(v), 120); };

    // ---- authorship: attribute lines the local user edits ----
    let authorTimer = null;
    const touched = new Set();
    const flushAuthors = (v) => {
      const author = meRef.current;
      if (!author || !touched.size) { touched.clear(); return; }
      const doc = v.state.doc;
      const lines = [...touched]; touched.clear();
      ydoc.transact(() => {
        for (const n of lines) {
          const line = doc.line(Math.max(1, Math.min(n, doc.lines)));
          // drop older entries that now sit on this line
          authorsMap.forEach((a, id) => {
            if ((a.f || 'main') !== fileId) return;
            const idx = resolveAnchor(ydoc, a.p);
            if (idx == null || doc.lineAt(Math.max(0, Math.min(idx, doc.length))).from === line.from) authorsMap.delete(id);
          });
          const uid = (crypto.randomUUID?.() || `${Date.now()}${Math.random()}`).replace(/-/g, '').slice(0, 10);
          authorsMap.set(uid, { p: anchorAt(ytext, line.from), f: fileId, u: author.id, n: author.name, c: author.color, t: Date.now() });
        }
      });
      rebuildMarks(v);
    };
    const scheduleAuthors = (v) => { clearTimeout(authorTimer); authorTimer = setTimeout(() => flushAuthors(v), 600); };

    // ---- the editor ----
    const state = EditorState.create({
      doc: ytext.toString(),
      extensions: [
        // Placed before basicSetup so Tab/Esc reach us first (only consumed when a ghost exists).
        keymap.of([
          { key: 'Tab', run: acceptGhost },
          { key: 'Escape', run: (v) => (ghostText.text ? (clearGhost(v), true) : false) },
        ]),
        basicSetup,
        language === 'python' ? python() : javascript(),
        baseTheme,
        themeComp.of(theme === 'dark' ? oneDark : []),
        fontComp.of(fontTheme(fontSize)),
        wrapComp.of(wrap ? EditorView.lineWrapping : []),
        tabComp.of([EditorState.tabSize.of(tabSize), indentUnit.of(' '.repeat(tabSize))]),
        lintGutter(),
        ghostField,
        markField,
        outputComp.of(inlineOutputExtension(inlineOutput)),
        suggComp.of(suggestionExtension(suggestion)),
        EditorView.updateListener.of((u) => {
          if (u.selectionSet || u.docChanged || u.focusChanged) reportSelection(u.view);
          if (u.docChanged) {
            scheduleMarks(u.view);
            const isUser = u.transactions.some((tr) => tr.annotation(Transaction.userEvent));
            if (isUser) {
              u.changes.iterChanges((_fa, _ta, fromB, toB) => {
                const doc = u.state.doc;
                touched.add(doc.lineAt(Math.min(fromB, doc.length)).number);
                touched.add(doc.lineAt(Math.min(toB, doc.length)).number);
              });
              scheduleAuthors(u.view);
              scheduleGhost(u.view);
            } else {
              clearGhost(u.view); // remote edits invalidate a pending suggestion
            }
          }
        }),
        yCollab(ytext, awareness, { undoManager }),
        EditorState.readOnly.of(readOnly),
        EditorView.editable.of(!readOnly),
      ],
    });
    view.current = new EditorView({ state, parent: host.current });
    if (viewRef) viewRef.current = view.current;
    rebuildMarks(view.current);

    if (jumpRef) jumpRef.current = (index) => {
      const v = view.current;
      if (v) v.dispatch({ effects: EditorView.scrollIntoView(Math.max(0, Math.min(index, v.state.doc.length)), { y: 'center' }) });
    };

    const onScroll = () => { selCb.current?.(null); clearGhost(view.current); };
    view.current.scrollDOM.addEventListener('scroll', onScroll);

    // Click-to-follow: keep the view pinned to a peer's cursor as they move.
    const scrollToClient = (clientId) => {
      const st = awareness.getStates().get(clientId);
      const rel = st?.cursor?.head || st?.cursor?.anchor;
      if (!rel) return;
      const abs = Y.createAbsolutePositionFromRelativePosition(Y.createRelativePositionFromJSON(rel), ytext.doc);
      const v = view.current;
      if (!abs || !v) return;
      v.dispatch({ effects: EditorView.scrollIntoView(Math.min(abs.index, v.state.doc.length), { y: 'center' }) });
    };
    scrollToRef.current = scrollToClient;
    const onPeerMove = () => { if (followRef.current != null) scrollToClient(followRef.current); };
    awareness.on('change', onPeerMove);

    // Recompute marks when anyone's annotations change.
    authorsMap.observe(rebuildMarksBound);
    commentsMap.observe(rebuildMarksBound);
    function rebuildMarksBound() { rebuildMarks(view.current); }

    return () => {
      clearTimeout(ghostTimer); clearTimeout(marksTimer); clearTimeout(authorTimer);
      ghostFetch?.abort();
      awareness.off('change', onPeerMove);
      authorsMap.unobserve(rebuildMarksBound);
      commentsMap.unobserve(rebuildMarksBound);
      scrollToRef.current = null;
      view.current?.scrollDOM.removeEventListener('scroll', onScroll);
      view.current?.destroy();
      view.current = null;
      if (viewRef) viewRef.current = null;
      if (jumpRef) jumpRef.current = null;
    };
  }, [ytext, awareness, undoManager, ydoc, language, readOnly, viewRef, jumpRef, fontComp, wrapComp, tabComp, themeComp, outputComp, suggComp, fileId]);

  // Jump to the followed peer as soon as following starts.
  useEffect(() => {
    if (followClientId != null) scrollToRef.current?.(followClientId);
  }, [followClientId]);

  useEffect(() => { view.current?.dispatch({ effects: fontComp.reconfigure(fontTheme(fontSize)) }); }, [fontSize, fontComp]);
  useEffect(() => { view.current?.dispatch({ effects: wrapComp.reconfigure(wrap ? EditorView.lineWrapping : []) }); }, [wrap, wrapComp]);
  useEffect(() => {
    view.current?.dispatch({ effects: themeComp.reconfigure(theme === 'dark' ? oneDark : []) });
  }, [theme, themeComp]);
  useEffect(() => {
    view.current?.dispatch({ effects: tabComp.reconfigure([EditorState.tabSize.of(tabSize), indentUnit.of(' '.repeat(tabSize))]) });
  }, [tabSize, tabComp]);
  useEffect(() => {
    view.current?.dispatch({ effects: outputComp.reconfigure(inlineOutputExtension(inlineOutput)) });
  }, [inlineOutput, outputComp]);

  // Show/refresh the inline AI refactor review as the suggestion changes.
  useEffect(() => {
    view.current?.dispatch({ effects: suggComp.reconfigure(suggestionExtension(suggestion)) });
  }, [suggestion, suggComp]);

  // Turning ghost text off should drop any pending/visible suggestion.
  useEffect(() => {
    if (!ghostEnabled) view.current?.dispatch({ effects: setGhost.of({ pos: 0, text: '' }) });
  }, [ghostEnabled]);

  // Turn run-time errors into red squiggles / gutter marks at the offending line.
  useEffect(() => {
    const v = view.current;
    if (!v) return;
    const marks = (diagnostics || []).map((d) => {
      const line = v.state.doc.line(Math.min(Math.max(1, d.line), v.state.doc.lines));
      const to = Math.min(Math.max(line.to, line.from + 1), v.state.doc.length);
      return { from: line.from, to, severity: 'error', message: d.message, source: 'run' };
    });
    v.dispatch(setDiagnostics(v.state, marks));
  }, [diagnostics]);

  return (
    <div className="editor-wrap">
      <div className="editor" ref={host} />
      {(suggestion || refactorPending) && (
        <div className="ai-review-bar">
          {suggestion ? (
            <>
              <button className="tool-btn ai-review-reject" onClick={onRejectSuggestion}>Reject</button>
              <button className="tool-btn ai-review-accept" onClick={onAcceptSuggestion}>Accept</button>
            </>
          ) : (
            <span className="ai-review-empty">Refactoring…</span>
          )}
        </div>
      )}
    </div>
  );
}
