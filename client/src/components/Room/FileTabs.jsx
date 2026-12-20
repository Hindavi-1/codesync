import { useRef, useState } from 'react';
import { X, Plus, Upload, FolderUp } from 'lucide-react';

// Tabs show the file name only; its folder lives in the explorer tree and the tooltip.
const baseName = (n) => String(n || '').split('/').pop();

/** A tab bar over the room's shared file list. Rename = double-click, delete = the close button, add = +, upload = the upload buttons. */
export default function FileTabs({ files, activeId, onSelect, canWrite, onAdd, onRename, onDelete, onImport }) {
  const [editing, setEditing] = useState(null); // id currently being renamed
  const [draft, setDraft] = useState('');
  const filesInput = useRef(null);
  const folderInput = useRef(null);

  const startRename = (f) => { setEditing(f.id); setDraft(f.name); };
  const commit = () => { if (editing && draft.trim()) onRename(editing, draft.trim()); setEditing(null); };
  // Hand the picked FileList up; clear the input so re-picking the same file fires change again.
  const pick = (e) => { onImport?.(e.target.files); e.target.value = ''; };

  return (
    <div className="file-tabs">
      {files.map((f) => (
        <div
          key={f.id}
          className={`file-tab${f.id === activeId ? ' active' : ''}`}
          onClick={() => onSelect(f.id)}
          title={canWrite ? `${f.name} — double-click to rename` : f.name}
        >
          {editing === f.id ? (
            <input
              className="file-rename"
              value={draft}
              autoFocus
              onChange={(e) => setDraft(e.target.value)}
              onBlur={commit}
              onKeyDown={(e) => {
                if (e.key === 'Enter') { e.preventDefault(); commit(); }
                else if (e.key === 'Escape') setEditing(null);
              }}
              onClick={(e) => e.stopPropagation()}
            />
          ) : (
            <span className="file-name" onDoubleClick={(e) => { if (canWrite) { e.stopPropagation(); startRename(f); } }}>{baseName(f.name)}</span>
          )}
          {canWrite && f.id !== 'main' && (
            <button
              className="file-x"
              title="Delete file"
              onClick={(e) => { e.stopPropagation(); if (confirm(`Delete ${f.name}? This cannot be undone.`)) onDelete(f.id); }}
            >
              <X size={13} />
            </button>
          )}
        </div>
      ))}
      {canWrite && <button className="file-add" title="New file" onClick={onAdd}><Plus size={17} /></button>}
      {canWrite && (
        <>
          <button className="file-up" title="Upload files" onClick={() => filesInput.current?.click()}><Upload size={15} /></button>
          <button className="file-up" title="Upload a folder" onClick={() => folderInput.current?.click()}><FolderUp size={15} /></button>
          <input ref={filesInput} type="file" multiple hidden onChange={pick} />
          <input ref={folderInput} type="file" hidden {...{ webkitdirectory: '' }} onChange={pick} />
        </>
      )}
    </div>
  );
}
