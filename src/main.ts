import { writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { EXCLUDED_TITLES, SKIP_DESCRIPTION_TITLES, SOURCES } from "./config.js";
import { mapWithConcurrency } from "./concurrency.js";
import { buildDailyMessage, formatForConsole, postDailyMessage } from "./discord.js";
import { matchDescription, matchTitle } from "./match.js";
import { loadState, saveState, type JobRecord, type State } from "./state.js";
import type { JobListing, JobSource, Notification } from "./types.js";

const DESCRIPTION_CONCURRENCY = 4;
/** How long a notified job is remembered after leaving its board, so a brief disappearance doesn't re-alert. */
const NOTIFIED_RETENTION_DAYS = 30;
/** A source is reported as broken when more than this share of its description fetches fail. */
const MAX_DESCRIPTION_FAILURE_RATIO = 0.1;

const { values: args } = parseArgs({
  options: {
    "dry-run": { type: "boolean", default: false },
    state: { type: "string", default: "data/state.json" },
    only: { type: "string" },
    dump: { type: "string" },
  },
});

interface SourceRun {
  source: JobSource;
  jobs: JobListing[] | null;
}

interface RunContext {
  state: State;
  today: string;
  problems: string[];
  dumpedDescriptions: { company: string; title: string; url: string; description: string }[];
}

async function main(): Promise<void> {
  const dryRun = args["dry-run"];
  const webhookUrl = dryRun ? undefined : requireEnv("DISCORD_WEBHOOK_URL");
  const started = Date.now();

  const context: RunContext = {
    state: await loadState(args.state),
    today: new Date().toISOString().slice(0, 10),
    problems: [],
    dumpedDescriptions: [],
  };

  const sources = selectSources(args.only);
  console.log(`Checking ${sources.length} job boards${dryRun ? " (dry run)" : ""}`);
  const runs = await listAll(sources, context.problems);
  removeCrossSourceDuplicates(runs);

  const perSource = await Promise.all(
    runs.map((run) => (run.jobs ? evaluateSource(run.source, run.jobs, context) : [])),
  );
  const notifications = perSource
    .flat()
    .sort((a, b) => a.company.localeCompare(b.company) || a.job.title.localeCompare(b.job.title));

  const message = buildDailyMessage(
    {
      notifications,
      boardsChecked: runs.filter((run) => run.jobs).length,
      boardsFailed: runs.filter((run) => !run.jobs).map((run) => run.source.company),
      jobsChecked: runs.reduce((sum, run) => sum + (run.jobs?.length ?? 0), 0),
    },
    process.env.DISCORD_MENTION_USER_ID || undefined,
  );
  console.log(`\nDiscord message${dryRun ? " (dry run, not sent)" : ""}:\n${formatForConsole(message)}`);

  try {
    if (webhookUrl) {
      await postDailyMessage(webhookUrl, message);
      for (const { key, job } of message.included) {
        Object.assign(context.state.jobs[key], { notified: true, title: job.title, url: job.url });
      }
    }
  } finally {
    if (!dryRun) await saveState(args.state, context.state);
    if (args.dump) {
      await writeFile(args.dump, context.dumpedDescriptions.map((entry) => JSON.stringify(entry)).join("\n"));
    }
  }

  console.log(`\nFinished in ${secondsSince(started)}s`);
  if (context.problems.length > 0) {
    console.error(`\nProblems:\n${context.problems.map((problem) => `- ${problem}`).join("\n")}`);
    process.exitCode = 1;
  }
}

async function listAll(sources: JobSource[], problems: string[]): Promise<SourceRun[]> {
  return Promise.all(
    sources.map(async (source) => {
      try {
        const jobs = await source.listJobs();
        if (jobs.length === 0) throw new Error("the board returned 0 jobs");
        return { source, jobs };
      } catch (error) {
        problems.push(`${source.company}: listing failed: ${errorMessage(error)}`);
        return { source, jobs: null };
      }
    }),
  );
}

function removeCrossSourceDuplicates(runs: SourceRun[]): void {
  const owners = new Map<string, string>();
  for (const run of runs) {
    if (!run.jobs) continue;
    const company = run.source.company;
    run.jobs = run.jobs.filter((job) => {
      if (!job.dedupeKey) return true;
      const owner = owners.get(job.dedupeKey);
      if (owner === undefined) owners.set(job.dedupeKey, company);
      return owner === undefined || owner === company;
    });
  }
}

async function evaluateSource(source: JobSource, jobs: JobListing[], context: RunContext): Promise<Notification[]> {
  const started = Date.now();
  const prefix = sourceKey(source.company);
  const keyed = jobs.map((job) => ({ job, key: `${prefix}:${job.id}` }));
  const needsDescription: { job: JobListing; record: JobRecord }[] = [];

  for (const { job, key } of keyed) {
    const record = (context.state.jobs[key] ??= { firstSeen: context.today });
    delete record.missingSince;
    if (record.notified) continue;
    if (EXCLUDED_TITLES.test(job.title)) {
      delete record.match;
      record.checked = true;
      continue;
    }

    const titleMatch = matchTitle(job.title);
    if (titleMatch) {
      record.match = titleMatch;
    } else if (job.description !== undefined) {
      applyDescription(record, source, job, job.description, context);
    } else if (!record.checked) {
      if (SKIP_DESCRIPTION_TITLES.test(job.title)) record.checked = true;
      else needsDescription.push({ job, record });
    }
  }

  let failures = 0;
  await mapWithConcurrency(needsDescription, DESCRIPTION_CONCURRENCY, async ({ job, record }) => {
    try {
      applyDescription(record, source, job, await source.fetchDescription(job), context);
    } catch (error) {
      failures++;
      if (failures <= 3) console.warn(`  ${source.company}: description failed for ${job.url}: ${errorMessage(error)}`);
    }
  });
  if (failures > 0) {
    const message = `${source.company}: ${failures} of ${needsDescription.length} description fetches failed; they will be retried next run`;
    if (failures > Math.max(3, needsDescription.length * MAX_DESCRIPTION_FAILURE_RATIO)) context.problems.push(message);
    else console.warn(`  ${message}`);
  }

  pruneMissing(prefix, new Set(keyed.map(({ key }) => key)), context);
  console.log(
    `  ${source.company}: ${jobs.length} jobs, ${needsDescription.length} descriptions fetched, ${secondsSince(started)}s`,
  );

  return keyed.flatMap(({ job, key }) => {
    const record = context.state.jobs[key];
    if (!record?.match || record.notified) return [];
    return [{ key, company: source.company, job, match: record.match }];
  });
}

function applyDescription(
  record: JobRecord,
  source: JobSource,
  job: JobListing,
  description: string,
  context: RunContext,
): void {
  record.checked = true;
  const match = matchDescription(description);
  if (match) record.match = match;
  else delete record.match;
  if (args.dump) {
    context.dumpedDescriptions.push({ company: source.company, title: job.title, url: job.url, description });
  }
}

function pruneMissing(prefix: string, presentKeys: Set<string>, context: RunContext): void {
  for (const [key, record] of Object.entries(context.state.jobs)) {
    if (!key.startsWith(`${prefix}:`) || presentKeys.has(key)) continue;
    if (!record.notified) {
      delete context.state.jobs[key];
      continue;
    }
    record.missingSince ??= context.today;
    if (daysBetween(record.missingSince, context.today) >= NOTIFIED_RETENTION_DAYS) {
      delete context.state.jobs[key];
    }
  }
}

function selectSources(only: string | undefined): JobSource[] {
  if (!only) return SOURCES;
  const terms = only.toLowerCase().split(",").map((term) => term.trim());
  const selected = SOURCES.filter((source) => terms.some((term) => source.company.toLowerCase().includes(term)));
  if (selected.length === 0) throw new Error(`--only "${only}" matched no companies`);
  return selected;
}

function sourceKey(company: string): string {
  return company.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set. Pass --dry-run to check without posting.`);
  return value;
}

function daysBetween(from: string, to: string): number {
  return (Date.parse(to) - Date.parse(from)) / 86_400_000;
}

function secondsSince(startedMs: number): string {
  return ((Date.now() - startedMs) / 1000).toFixed(1);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
