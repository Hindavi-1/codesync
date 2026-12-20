import { runJavaScript } from './jsRunner.js';
import { runPython } from './pythonRunner.js';

// `input` is fed to the program's stdin: Python `input()` and JavaScript `prompt()` both read it.
// `context` (optional) carries a multi-file project for Python: { entry, files: [{ name, content }] }.
// It is ignored for JavaScript, which runs a single file.
export const runCode = (language, code, input = '', context = null) =>
  language === 'python' ? runPython(code, input, context) : runJavaScript(code, input);
