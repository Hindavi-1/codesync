// A virtual, cross-platform shell for a room. It accepts Linux/macOS and PowerShell/CMD spellings
// (ls|dir, cat|type, rm|del, mkdir|md, mv|ren|move, cp|copy, clear|cls, ...) and operates on the
// same shared files as the editor. Nothing here runs on the server — it is a safe in-app simulation,
// so "commands" only ever read or edit the room's own files.

/** Commands shown by `help`. Kept in one place so help text can never drift from the dispatcher. */
export const COMMANDS = [
  ['ls, dir [path]', 'list directory contents'],
  ['cd [path]', 'change directory (.. = up, / = root)'],
  ['pwd', 'print working directory'],
  ['cat, type <file...>', 'print file contents'],
  ['echo <text> [> file | >> file]', 'print text, or write / append it to a file'],
  ['mkdir, md <dir...>', 'create directories'],
  ['touch <file...>', 'create empty files'],
  ['rm, del [-r] <path...>', 'remove files (a folder needs -r)'],
  ['cp, copy <src> <dest>', 'copy a file'],
  ['mv, ren, move <src> <dest>', 'move or rename a file'],
  ['tree [path]', 'print the folder tree'],
  ['open, code <file>', 'open a file in the editor'],
  ['run, py, python, node, js', 'run the active file'],
  ['clear, cls', 'clear the terminal'],
  ['whoami', 'the signed-in user'],
  ['date', 'current date and time'],
  ['help', 'show this list'],
];

const nat = (a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });

// ---- path helpers (POSIX-style; `\` is accepted as a separator for Windows muscle memory) --------
const segs = (p) => String(p).replace(/\\/g, '/').split('/').filter((s) => s && s !== '.');
const join = (...parts) => {
  const out = [];
  for (const part of parts) {
    for (const s of segs(part)) {
      if (s === '..') out.pop();
      else out.push(s);
    }
  }
  return out.join('/');
};
const parent = (p) => { const s = segs(p); s.pop(); return s.join('/'); };
const base = (p) => segs(p).pop() || '';
const asText = (p) => (p ? `/${p}` : '/'); // root renders as "/"

/** Resolve `p` against `cwd`. An empty path or `~` means the room root. */
function resolve(cwd, p) {
  if (p == null || p === '' || p === '~' || p === '~/' || p === '/') return '';
  const path = String(p).replace(/^~\/?/, '');
  return path.startsWith('/') ? join(path) : join(cwd, path);
}

/** Tokenise a command line, honouring "double" and 'single' quotes. */
function tokenize(line) {
  const out = [];
  const re = /"([^"]*)"|'([^']*)'|(\S+)/g;
  let m;
  while ((m = re.exec(line))) out.push(m[1] ?? m[2] ?? m[3]);
  return out;
}

const langFor = (name) =>
  (/\.py$/i.test(name) ? 'python'
    : /\.(js|mjs|cjs|jsx|ts|tsx|json)$/i.test(name) ? 'javascript'
      : 'text');

/** A read-only snapshot of the room's files plus its (implicit) directories. */
function snapshot(files, extraDirs) {
  const dirs = new Set(['']);
  const addDir = (p) => {
    const parts = segs(p);
    for (let i = 1; i <= parts.length; i++) dirs.add(parts.slice(0, i).join('/'));
  };
  const fileMap = new Map();
  for (const f of files) {
    const path = join(f.name);
    if (!path) continue;
    fileMap.set(path, f);
    addDir(parent(path));
  }
  for (const d of extraDirs) addDir(d);
  return { dirs, files: fileMap };
}

const childrenOf = (fs, dir) => ({
  dirs: [...fs.dirs].filter((d) => d && parent(d) === dir).sort(nat),
  files: [...fs.files.keys()].filter((p) => parent(p) === dir).sort(nat),
});

const fail = (msg) => ({ out: [msg], err: true });

/**
 * Run one command line.
 * @param {string} line  raw input
 * @param {{cwd: string, dirs: Set<string>}} state  mutable shell state (cwd + session-only folders)
 * @param {object} api  { files, canWrite, language, userName, readText, addFile, writeText, renameFile, deleteFile }
 * @returns {{ out?: string[], err?: boolean, clear?: boolean, open?: string, run?: string | null }}
 */
export function execute(line, state, api) {
  const trimmed = String(line || '').trim();
  if (!trimmed) return { out: [] };
  const [rawCmd, ...rest] = tokenize(trimmed);
  const cmd = rawCmd.toLowerCase();
  const fs = snapshot(api.files, state.dirs);

  // ---- navigation ----
  if (cmd === 'ls' || cmd === 'dir') {
    const target = resolve(state.cwd, rest[0]);
    if (!fs.dirs.has(target)) return fail(`ls: ${rest[0] || '.'}: no such directory`);
    const { dirs, files } = childrenOf(fs, target);
    return { out: [...dirs.map((d) => `${base(d)}/`), ...files.map((p) => base(p))] };
  }
  if (cmd === 'cd') {
    if (!rest.length) { state.cwd = ''; return { out: [] }; }
    const target = resolve(state.cwd, rest[0]);
    if (fs.files.has(target)) return fail(`cd: ${rest[0]}: not a directory`);
    if (!fs.dirs.has(target)) return fail(`cd: ${rest[0]}: no such directory`);
    state.cwd = target;
    return { out: [] };
  }
  if (cmd === 'pwd') return { out: [asText(state.cwd)] };

  // ---- reading ----
  if (cmd === 'cat' || cmd === 'type') {
    if (!rest.length) return fail('cat: missing file operand');
    const out = [];
    for (const arg of rest) {
      const f = fs.files.get(resolve(state.cwd, arg));
      out.push(...(f ? String(api.readText(f.id)).split('\n') : [`cat: ${arg}: no such file`]));
    }
    return { out };
  }
  if (cmd === 'tree') {
    const root = rest.length ? resolve(state.cwd, rest[0]) : state.cwd;
    if (!fs.dirs.has(root)) return fail(`tree: ${rest[0]}: no such directory`);
    const out = [asText(root)];
    const walk = (dir, indent) => {
      const { dirs, files } = childrenOf(fs, dir);
      const entries = [...dirs.map((d) => ({ p: d, isDir: true })), ...files.map((p) => ({ p, isDir: false }))];
      entries.forEach((e, i) => {
        const last = i === entries.length - 1;
        out.push(`${indent}${last ? '└── ' : '├── '}${base(e.p)}${e.isDir ? '/' : ''}`);
        if (e.isDir) walk(e.p, indent + (last ? '    ' : '│   '));
      });
    };
    walk(root, '');
    return { out };
  }

  // ---- writing (all need write access) ----
  const write = () => {
    if (api.canWrite) return null;
    return fail(`${cmd}: permission denied (this room is read-only for you)`);
  };
  if (cmd === 'echo') {
    const gt = rest.findIndex((a) => a === '>' || a === '>>');
    if (gt === -1) return { out: [rest.join(' ')] };
    const deny = write(); if (deny) return deny;
    const append = rest[gt] === '>>';
    const target = rest[gt + 1];
    if (!target) return fail('echo: missing output file (echo hello > note.txt)');
    const text = rest.slice(0, gt).join(' ');
    const path = resolve(state.cwd, target);
    const existing = fs.files.get(path);
    if (existing) api.writeText(existing.id, (append ? api.readText(existing.id) : '') + text + '\n');
    else api.writeText(api.addFile(path, langFor(path), Date.now()), text + '\n');
    return { out: [] };
  }
  if (cmd === 'mkdir' || cmd === 'md') {
    if (!rest.length) return fail('mkdir: missing operand');
    const deny = write(); if (deny) return deny;
    const out = [];
    for (const arg of rest) {
      const target = resolve(state.cwd, arg);
      if (fs.files.has(target)) { out.push(`mkdir: ${arg}: a file with that name exists`); continue; }
      // Folders are implied by file paths, so an empty one lives in this session only until a file lands in it.
      state.dirs.add(target);
    }
    return { out };
  }
  if (cmd === 'touch') {
    if (!rest.length) return fail('touch: missing file operand');
    const deny = write(); if (deny) return deny;
    for (const arg of rest) {
      const target = resolve(state.cwd, arg);
      if (!target || fs.files.has(target) || fs.dirs.has(target)) continue;
      api.addFile(target, langFor(target), Date.now());
    }
    return { out: [] };
  }
  if (cmd === 'rm' || cmd === 'del' || cmd === 'erase') {
    const recursive = rest.some((a) => /^(-r|--recursive|-rf|\/s)$/i.test(a));
    const args = rest.filter((a) => !a.startsWith('-') && !/^\/s$/i.test(a));
    if (!args.length) return fail('rm: missing operand');
    const deny = write(); if (deny) return deny;
    const out = [];
    for (const arg of args) {
      const target = resolve(state.cwd, arg);
      const f = fs.files.get(target);
      if (f) {
        if (f.id === 'main') { out.push(`rm: ${arg}: cannot remove the default file`); continue; }
        api.deleteFile(f.id);
        continue;
      }
      if (target && fs.dirs.has(target)) {
        if (!recursive) { out.push(`rm: ${arg}: is a directory (use -r)`); continue; }
        for (const [p, file] of fs.files) {
          if ((p === target || p.startsWith(`${target}/`)) && file.id !== 'main') api.deleteFile(file.id);
        }
        for (const d of [...state.dirs]) if (d === target || d.startsWith(`${target}/`)) state.dirs.delete(d);
        continue;
      }
      out.push(`rm: ${arg}: no such file or directory`);
    }
    return { out };
  }
  if (cmd === 'cp' || cmd === 'copy') {
    if (rest.length < 2) return fail('cp: missing destination');
    const src = fs.files.get(resolve(state.cwd, rest[0]));
    if (!src) return fail(`cp: ${rest[0]}: no such file`);
    const deny = write(); if (deny) return deny;
    let dest = resolve(state.cwd, rest[1]);
    if (fs.dirs.has(dest)) dest = join(dest, base(resolve(state.cwd, rest[0])));
    if (fs.files.has(dest)) return fail(`cp: ${rest[1]}: already exists`);
    api.writeText(api.addFile(dest, langFor(dest), Date.now()), api.readText(src.id));
    return { out: [] };
  }
  if (cmd === 'mv' || cmd === 'ren' || cmd === 'rename' || cmd === 'move') {
    if (rest.length < 2) return fail('mv: missing destination');
    const deny = write(); if (deny) return deny;
    const srcPath = resolve(state.cwd, rest[0]);
    const moveInto = (from) => {
      let dest = resolve(state.cwd, rest[1]);
      if (fs.dirs.has(dest)) dest = join(dest, base(from));
      return dest;
    };
    const f = fs.files.get(srcPath);
    if (f) {
      if (f.id === 'main') return fail('mv: cannot move the default file');
      const dest = moveInto(srcPath);
      if (fs.files.has(dest)) return fail(`mv: ${rest[1]}: already exists`);
      api.renameFile(f.id, dest);
      return { out: [] };
    }
    if (srcPath && fs.dirs.has(srcPath)) {
      const destRoot = resolve(state.cwd, rest[1]);
      for (const [p, file] of fs.files) {
        if ((p === srcPath || p.startsWith(`${srcPath}/`)) && file.id !== 'main') {
          api.renameFile(file.id, destRoot + p.slice(srcPath.length));
        }
      }
      for (const d of [...state.dirs]) {
        if (d === srcPath || d.startsWith(`${srcPath}/`)) { state.dirs.delete(d); state.dirs.add(destRoot + d.slice(srcPath.length)); }
      }
      if (state.cwd === srcPath || state.cwd.startsWith(`${srcPath}/`)) state.cwd = destRoot + state.cwd.slice(srcPath.length);
      return { out: [] };
    }
    return fail(`mv: ${rest[0]}: no such file or directory`);
  }

  // ---- actions that reach back into the app ----
  if (cmd === 'open' || cmd === 'code' || cmd === 'edit') {
    if (!rest.length) return fail('open: missing file');
    const f = fs.files.get(resolve(state.cwd, rest[0]));
    return f ? { open: f.id } : fail(`open: ${rest[0]}: no such file`);
  }
  if (cmd === 'run' || cmd === 'py' || cmd === 'python' || cmd === 'node' || cmd === 'nodejs' || cmd === 'js') {
    if (rest.length) {
      const f = fs.files.get(resolve(state.cwd, rest[0]));
      if (!f) return fail(`${rawCmd}: ${rest[0]}: no such file`);
      return { open: f.id, run: f.id }; // open then run that exact file
    }
    return { run: null }; // run the active file
  }

  // ---- misc ----
  if (cmd === 'clear' || cmd === 'cls' || cmd === 'clc') return { clear: true };
  if (cmd === 'whoami') return { out: [api.userName || 'anonymous'] };
  if (cmd === 'date') return { out: [new Date().toString()] };
  if (cmd === 'uname') return { out: ['CodeSync', 'virtual-shell', `room-${api.language || 'text'}`] };
  if (cmd === 'help' || cmd === '?' || cmd === '--help') {
    return {
      out: [
        'CodeSync virtual terminal — works with Linux/macOS and PowerShell/CMD spellings.',
        ...COMMANDS.map(([usage, desc]) => `  ${usage.padEnd(34)}${desc}`),
      ],
    };
  }

  return fail(`${rawCmd}: command not found (type "help")`);
}
