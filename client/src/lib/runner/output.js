// Shared by every runner: collects console/stdout lines and enforces output limits so a runaway
// `while(true) console.log(...)` cannot flood the page. Return shape: { logs: string[], error: string | null }
export const MAX_LOG_LINES = 500;
export const MAX_LINE_CHARS = 2000;
export const MAX_TOTAL_CHARS = 50000;

export function createOutput() {
  const result = { logs: [], error: null };
  let chars = 0;
  let full = false;
  return {
    result,
    get full() { return full; },
    /** Add one line. Returns false once a limit is hit (caller should stop the worker). */
    push(text) {
      if (full) return false;
      let line = String(text);
      if (line.length > MAX_LINE_CHARS) line = `${line.slice(0, MAX_LINE_CHARS)}… (line truncated)`;
      if (result.logs.length >= MAX_LOG_LINES || chars + line.length > MAX_TOTAL_CHARS) {
        full = true;
        result.logs.push(`… output limit reached (${MAX_LOG_LINES} lines / ${MAX_TOTAL_CHARS} chars), execution stopped`);
        return false;
      }
      chars += line.length;
      result.logs.push(line);
      return true;
    },
  };
}
