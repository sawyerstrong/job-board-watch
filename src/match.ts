import { DESCRIPTION_PATTERNS, TITLE_PATTERNS } from "./config.js";
import type { Match } from "./types.js";

const EXCERPT_CONTEXT_CHARS = 30;

export function matchTitle(title: string): Match | null {
  for (const pattern of TITLE_PATTERNS) {
    const found = pattern.exec(title);
    if (found) return { kind: "title", evidence: found[0] };
  }
  return null;
}

export function matchDescription(text: string): Match | null {
  for (const pattern of DESCRIPTION_PATTERNS) {
    const found = pattern.exec(text);
    if (found) return { kind: "description", evidence: excerpt(text, found.index, found[0].length) };
  }
  return null;
}

function excerpt(text: string, index: number, length: number): string {
  const start = Math.max(0, index - EXCERPT_CONTEXT_CHARS);
  const end = Math.min(text.length, index + length + EXCERPT_CONTEXT_CHARS);
  return `${start > 0 ? "…" : ""}${text.slice(start, end)}${end < text.length ? "…" : ""}`;
}
