import { runJavaScript } from './jsRunner.js';
import { runPython } from './pythonRunner.js';

export const runCode = (language, code) => (language === 'python' ? runPython(code) : runJavaScript(code));
