import { useRef, useState } from 'react';
import { ChevronRight, ChevronDown, Folder, FolderOpen, Plus, Upload, FolderUp, Download, ChevronsUpDown, ChevronsDownUp, X } from 'lucide-react';

// Monogram per extension so a row still reads as a file at a glance (VS Code shows type icons).
const ICON = {
  py: ['py', '#2563eb'],
  js: ['js', '#ca8a04'],
  mjs: ['js', '#ca8a04'],
  cjs: ['js', '#ca8a04'],
  jsx: ['js', '#ca8a04'],
  ts: ['ts', '#2563eb'],
  tsx: ['ts', '#2563eb'],
  json: ['{}', '#d97706'],
  md: ['md', '#64748b'],
  css: ['#', '#0891b2'],
  html: ['<>', '#dc2626'],
  txt: ['txt', '#94a3b8'],
  csv: ['csv', '#16a34a'],
  yml: ['yml', '#7c3aed'],
  yaml: ['yml', '#7c3aed'],
  sh: ['sh', '#475569'],
};

function FileIcon({ name }) {
  const ext = String(name).split('.').pop().toLowerCase();
  const [label, color] = ICON[ext] || ['•', '#94a3b8'];
  return <i className="ex-badge" style={{ color }}>{label}</i>;
}

// Folders first, then files on the caller side; natural order so file2 sorts before file10.
const byName = (a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });

// A file's `name` may be a path ("src/app.py"), so split on "/" and nest folders.
function buildTree(files) {
  const root = { folders: new Map(), files: [] };
  for (const f of files) {
    const segs = String(f.name || '').split('/').filter(Boolean);
    const base = segs.pop();
    if (!base) continue;
    let node = root;
    for (const seg of segs) {
      let child = node.folders.get(seg);
      if (!child) { child = { folders: new Map(), files: [] }; node.folders.set(seg, child); }
      node = child;
    }
    node.files.push({ id: f.id, label: base, path: f.name });
  }
  return root;
}

function allFolderPaths(node, prefix = '', out = []) {
  for (const [name, child] of node.folders) {
    const path = prefix ? `${prefix}/${name}` : name;
    out.push(path);
    allFolderPaths(child, path, out);
  }
  return out;
}

function Branch({ node, prefix, depth, collapsed, onToggle, activeId, onSelect, canWrite, onDelete }) {
  const folders = [...node.folders.entries()].sort((a, b) => byName(a[0], b[0]));
  const files = node.files.slice().sort((a, b) => byName(a.label, b.label));
  return (
    <>
      {folders.map(([name, child]) => {
        const path = prefix ? `${prefix}/${name}` : name;
        const closed = collapsed.has(path);
        return (
          <div key={`d:${path}`}>
            <div className="ex-row ex-folder" style={{ paddingLeft: 10 + depth * 13 }} onClick={() => onToggle(path)} title={path}>
              <span className="ex-chevron">{closed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}</span>
              <span className="ex-folder-icon">{closed ? <Folder size={14} /> : <FolderOpen size={14} />}</span>
              <span className="ex-label">{name}</span>
            </div>
            {!closed && (
              <Branch
                node={child}
                prefix={path}
                depth={depth + 1}
                collapsed={collapsed}
                onToggle={onToggle}
                activeId={activeId}
                onSelect={onSelect}
                canWrite={canWrite}
                onDelete={onDelete}
              />
            )}
          </div>
        );
      })}
      {files.map((f) => (
        <div
          key={`f:${f.id}`}
          className={`ex-row ex-file${f.id === activeId ? ' active' : ''}`}
          style={{ paddingLeft: 10 + depth * 13 }}
          onClick={() => onSelect(f.id)}
          title={f.path}
        >
          <FileIcon name={f.label} />
          <span className="ex-label">{f.label}</span>
          {canWrite && f.id !== 'main' && (
            <button
              className="ex-x"
              title="Delete file"
              onClick={(e) => { e.stopPropagation(); if (confirm(`Delete ${f.path}? This cannot be undone.`)) onDelete(f.id); }}
            >
              <X size={13} />
            </button>
          )}
        </div>
      ))}
    </>
  );
}

/** VS Code-style explorer: the room's files as a collapsible folder tree. */
export default function FileTree({ files, activeId, onSelect, canWrite, onAdd, onDelete, onImport, onDownload }) {
  const [collapsed, setCollapsed] = useState(() => new Set());
  const filesInput = useRef(null);
  const folderInput = useRef(null);
  const tree = buildTree(files);
  const paths = allFolderPaths(tree);
  const allClosed = paths.length > 0 && paths.every((p) => collapsed.has(p));

  const toggle = (path) => setCollapsed((prev) => {
    const next = new Set(prev);
    if (next.has(path)) next.delete(path); else next.add(path);
    return next;
  });
  const toggleAll = () => setCollapsed(allClosed ? new Set() : new Set(paths));
  // Hand the picked FileList up; clear the input so re-picking the same file fires change again.
  const pick = (e) => { onImport?.(e.target.files); e.target.value = ''; };

  return (
    <aside className="explorer">
      <div className="ex-head">
        <span className="ex-title">Explorer</span>
        <div className="ex-actions">
          {canWrite && (
            <>
              <button className="ex-act" title="New file" onClick={onAdd}><Plus size={15} /></button>
              <button className="ex-act" title="Upload files" onClick={() => filesInput.current?.click()}><Upload size={15} /></button>
              <button className="ex-act" title="Upload a folder" onClick={() => folderInput.current?.click()}><FolderUp size={15} /></button>
            </>
          )}
          <button className="ex-act" title="Download room as ZIP" onClick={onDownload} disabled={!files.length}><Download size={15} /></button>
          {canWrite && <button className="ex-act" title={allClosed ? 'Expand all' : 'Collapse all'} onClick={toggleAll}>{allClosed ? <ChevronsUpDown size={15} /> : <ChevronsDownUp size={15} />}</button>}
        </div>
      </div>
      <div className="ex-tree">
        {files.length
          ? (
            <Branch
              node={tree}
              prefix=""
              depth={0}
              collapsed={collapsed}
              onToggle={toggle}
              activeId={activeId}
              onSelect={onSelect}
              canWrite={canWrite}
              onDelete={onDelete}
            />
          )
          : <p className="ex-empty">No files yet.</p>}
      </div>
      {canWrite && (
        <>
          <input ref={filesInput} type="file" multiple hidden onChange={pick} />
          <input ref={folderInput} type="file" hidden {...{ webkitdirectory: '' }} onChange={pick} />
        </>
      )}
    </aside>
  );
}
