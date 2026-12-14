import { useState } from 'react';

/** Lists the active file's comment threads, with jump-to-line, resolve and delete. */
export default function CommentsPanel({ comments, onAdd, onJump, onResolve, onDelete, canWrite }) {
  const [text, setText] = useState('');
  const open = comments.filter((c) => !c.resolved);
  const done = comments.filter((c) => c.resolved);

  const submit = () => { const t = text.trim(); if (!t) return; onAdd(t); setText(''); };

  return (
    <aside className="comments">
      <h4>Comments <span className="count">{open.length}</span></h4>
      {canWrite && (
        <div className="comment-new">
          <textarea placeholder="Comment on the current line…" value={text} onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); submit(); } }} />
          <button onClick={submit} disabled={!text.trim()}>Add</button>
        </div>
      )}
      {!comments.length && <p className="muted">No comments on this file yet.</p>}
      <ul>
        {[...open, ...done].map((c) => (
          <li key={c.id} className={c.resolved ? 'resolved' : ''}>
            <div className="comment-head">
              <span className="comment-author"><i style={{ background: c.c }} />{c.n}</span>
              {c.line != null && <span className="comment-line">line {c.line}</span>}
            </div>
            <p className="comment-text">{c.text}</p>
            <div className="comment-actions">
              <button className="link" disabled={c.index == null} onClick={() => onJump(c.index)}>Jump</button>
              {canWrite && <button className="link" onClick={() => onResolve(c.id, !c.resolved)}>{c.resolved ? 'Reopen' : 'Resolve'}</button>}
              {canWrite && <button className="link danger-text" onClick={() => onDelete(c.id)}>Delete</button>}
            </div>
          </li>
        ))}
      </ul>
    </aside>
  );
}
