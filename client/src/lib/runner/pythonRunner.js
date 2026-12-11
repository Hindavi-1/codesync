// TODO(TRAE): implement with Pyodide (https://pyodide.org). Load it inside a Web Worker so
// infinite loops can be terminated, redirect stdout/stderr, and return { logs, error }.
export async function runPython(/* code */) {
  return { logs: [], error: 'Python runner not implemented yet (see lib/runner/README.md)' };
}
