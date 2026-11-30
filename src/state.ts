import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import type { Match } from "./types.js";

export interface JobRecord {
  firstSeen: string;
  /** Description rules have run on this job, or its title ruled it out. */
  checked?: boolean;
  match?: Match;
  notified?: boolean;
  title?: string;
  url?: string;
  /** Set on notified jobs that dropped off their board. */
  missingSince?: string;
}

export interface State {
  version: 1;
  jobs: Record<string, JobRecord>;
}

export async function loadState(path: string): Promise<State> {
  let raw: string;
  try {
    raw = await readFile(path, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return { version: 1, jobs: {} };
    throw error;
  }
  const state = JSON.parse(raw) as State;
  if (state.version !== 1) throw new Error(`Unsupported state version in ${path}`);
  return state;
}

/** Writes one job per line so the daily commit diffs stay readable. */
export async function saveState(path: string, state: State): Promise<void> {
  const lines = Object.keys(state.jobs)
    .sort()
    .map((key) => `    ${JSON.stringify(key)}: ${JSON.stringify(state.jobs[key])}`);
  const body = `{\n  "version": 1,\n  "jobs": {\n${lines.join(",\n")}\n  }\n}\n`;
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, body);
}
