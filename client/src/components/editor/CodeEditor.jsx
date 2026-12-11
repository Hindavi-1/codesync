import { useEffect, useRef } from 'react';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { basicSetup } from 'codemirror';
import { javascript } from '@codemirror/lang-javascript';
import { python } from '@codemirror/lang-python';
import { oneDark } from '@codemirror/theme-one-dark';
import { yCollab } from 'y-codemirror.next';

const LANGS = { javascript: () => javascript(), python: () => python() };

/**
 * CodeMirror 6 bound to a shared Y.Text.
 *  - yCollab() syncs text, draws remote cursors/selections (from awareness) and wires Yjs undo/redo.
 *  - readOnly is a UX nicety ONLY. The server is what actually blocks viewers from writing.
 *  - onReady(view) hands the EditorView to the parent (used by Run / Explain to read code/selection).
 */
export default function CodeEditor({ ytext, awareness, language, readOnly, onReady }) {
  const hostRef = useRef(null);

  useEffect(() => {
    if (!ytext || !awareness) return undefined;
    const view = new EditorView({
      parent: hostRef.current,
      state: EditorState.create({
        doc: ytext.toString(),
        extensions: [
          basicSetup,
          (LANGS[language] || LANGS.javascript)(),
          oneDark,
          yCollab(ytext, awareness),
          EditorState.readOnly.of(Boolean(readOnly)),
          EditorView.editable.of(!readOnly),
          EditorView.theme({ '&': { height: '100%' }, '.cm-scroller': { fontFamily: 'var(--mono)' } }),
        ],
      }),
    });
    onReady?.(view);
    return () => {
      onReady?.(null);
      view.destroy();
    };
  }, [ytext, awareness, language, readOnly]); // eslint-disable-line react-hooks/exhaustive-deps

  return <div className="editor-host" ref={hostRef} />;
}
