import { request } from "./http.js";
import type { Notification } from "./types.js";

// Discord's per-message limits are 10 embeds, 4096 characters per embed description,
// and 6000 embed characters in total. The total keeps a small margin.
const MAX_EMBEDS = 10;
const MAX_EMBED_DESCRIPTION_CHARS = 4096;
const MAX_TOTAL_EMBED_CHARS = 5900;
const MAX_TITLE_CHARS = 150;
const MAX_LOCATION_CHARS = 60;
const EMBED_COLOR = 0x2f855a;

export interface DailyReport {
  /** Sorted by company, so each company's jobs are contiguous. */
  notifications: Notification[];
  boardsChecked: number;
  boardsFailed: string[];
  jobsChecked: number;
}

interface Embed {
  title: string;
  description: string;
  color: number;
}

export interface DailyMessage {
  payload: {
    content: string;
    embeds: Embed[];
    allowed_mentions: { parse: string[]; users: string[] };
  };
  /** Notifications that fit in the message. The rest stay unnotified and go out with the next run. */
  included: Notification[];
}

export function buildDailyMessage(report: DailyReport, mentionUserId?: string): DailyMessage {
  const embeds: Embed[] = [];
  const included: Notification[] = [];
  let totalEmbedChars = 0;

  for (const notification of report.notifications) {
    const line = formatJobLine(notification);
    const current = embeds.at(-1);
    if (current?.title === notification.company) {
      const addedChars = line.length + 1;
      if (current.description.length + addedChars > MAX_EMBED_DESCRIPTION_CHARS) break;
      if (totalEmbedChars + addedChars > MAX_TOTAL_EMBED_CHARS) break;
      current.description += `\n${line}`;
      totalEmbedChars += addedChars;
    } else {
      const addedChars = notification.company.length + line.length;
      if (embeds.length === MAX_EMBEDS || totalEmbedChars + addedChars > MAX_TOTAL_EMBED_CHARS) break;
      embeds.push({ title: notification.company, description: line, color: EMBED_COLOR });
      totalEmbedChars += addedChars;
    }
    included.push(notification);
  }

  const mention = included.length > 0 ? mentionUserId : undefined;
  return {
    payload: {
      content: formatSummary(report, included.length, mention),
      embeds,
      allowed_mentions: { parse: [], users: mention ? [mention] : [] },
    },
    included,
  };
}

export async function postDailyMessage(webhookUrl: string, message: DailyMessage): Promise<void> {
  const url = new URL(webhookUrl);
  url.searchParams.set("wait", "true");
  await request(url.toString(), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(message.payload),
  });
}

export function formatForConsole(message: DailyMessage): string {
  const sections = message.payload.embeds.map((embed) => `\n[${embed.title}]\n${embed.description}`);
  return [message.payload.content, ...sections].join("\n");
}

function formatSummary(report: DailyReport, includedCount: number, mentionUserId: string | undefined): string {
  const totalBoards = report.boardsChecked + report.boardsFailed.length;
  const boardWord = totalBoards === 1 ? "board" : "boards";
  const boards =
    report.boardsFailed.length > 0
      ? `${report.boardsChecked} of ${totalBoards} ${boardWord}`
      : `${totalBoards} ${boardWord}`;
  const scope = `checked ${boards}, ${report.jobsChecked.toLocaleString("en-US")} jobs`;
  const count = report.notifications.length;

  const lines = [
    count === 0
      ? `No new matching jobs today (${scope})`
      : `${mentionUserId ? `<@${mentionUserId}> ` : ""}**${count} new matching job${count === 1 ? "" : "s"}** (${scope})`,
  ];
  const heldBack = count - includedCount;
  if (heldBack > 0) lines.push(`${heldBack} more didn't fit in this message and will be in the next one.`);
  if (report.boardsFailed.length > 0) lines.push(`⚠️ Couldn't check: ${report.boardsFailed.join(", ")}`);
  return lines.join("\n");
}

function formatJobLine({ job, match }: Notification): string {
  const title = escapeMarkdown(truncate(job.title, MAX_TITLE_CHARS));
  const location = job.location ? ` · ${escapeMarkdown(truncate(job.location, MAX_LOCATION_CHARS))}` : "";
  const reason = match.kind === "description" ? `\n↳ description: "${escapeMarkdown(match.evidence)}"` : "";
  return `• [${title}](${escapeUrl(job.url)})${location}${reason}`;
}

/** Parentheses and spaces would end a masked link early. */
function escapeUrl(url: string): string {
  return url.replace(/\(/g, "%28").replace(/\)/g, "%29").replace(/ /g, "%20");
}

function escapeMarkdown(value: string): string {
  return value.replace(/([*_~`|\\[\]])/g, "\\$1");
}

function truncate(value: string, max: number): string {
  return value.length <= max ? value : `${value.slice(0, max - 1)}…`;
}
