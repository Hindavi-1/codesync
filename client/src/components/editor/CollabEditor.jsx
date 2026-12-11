import { useEffect, useRef } from 'react';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { basicSetup } from 'codemirror';
import { javascript } from '@codemirror/lang-javascript';
import { python } from '@codemirror/lang-python';
import { oneDark } from '@codemirror/theme-one-dark';
import { yCollab } from 'y-codemirror.next';

export default function CollabEditor({ session, language, readOnly, viewRef }) {
  const host = useRef(null);
  const { ytext, awareness, undoManager } = session;

  useEffect(() => {
    const state = EditorState.create({
      doc: ytext.toString(),
      extensions: [
        basicSetup,
        language === 'python' ? python() : javascript(),
        oneDark,
        yCollab(ytext, awareness, { undoManager }), // sync + remote cursors + collaborative undo
        // Client-side read-only is UX only; the SERVER enforces permissions.
        EditorState.readOnly.of(readOnly),
        EditorView.editable.of(!readOnly),
      ],
    });
    const view = new EditorView({ state, parent: host.current });
    if (viewRef) viewRef.current = view;
    return () => { view.destroy(); if (viewRef) viewRef.current = null; };
  }, [ytext, awareness, undoManager, language, readOnly, viewRef]);

  return <div className="editor" ref={host} />;
}
