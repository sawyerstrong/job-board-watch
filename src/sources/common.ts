/** Boards add and remove jobs while we page through them, so allow a small shortfall. */
const MIN_COMPLETE_RATIO = 0.95;

export function assertComplete(received: number, expected: number): void {
  if (!Number.isFinite(expected)) {
    throw new Error("the board did not report a total job count");
  }
  if (received < expected * MIN_COMPLETE_RATIO) {
    throw new Error(`received ${received} of ${expected} jobs; pagination probably broke`);
  }
}

/** Parses the JSON object passed to a call like `marker({...})` embedded in a page. */
export function extractJsonArgument<T>(source: string, marker: string): T {
  const markerIndex = source.indexOf(marker);
  if (markerIndex === -1) throw new Error(`"${marker}" not found in page`);

  const open = source.indexOf("{", markerIndex + marker.length);
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = open; i < source.length; i++) {
    const char = source[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') inString = false;
    } else if (char === '"') {
      inString = true;
    } else if (char === "{") {
      depth++;
    } else if (char === "}" && --depth === 0) {
      return JSON.parse(source.slice(open, i + 1)) as T;
    }
  }
  throw new Error(`unterminated JSON after "${marker}"`);
}
