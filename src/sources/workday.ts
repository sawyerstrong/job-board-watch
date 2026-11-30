import { getJson, postJson } from "../http.js";
import { htmlToText } from "../text.js";
import type { JobListing, JobSource } from "../types.js";
import { assertComplete } from "./common.js";

/** Workday rejects larger pages with HTTP 400. */
const PAGE_SIZE = 20;

interface WorkdayListResponse {
  total: number;
  jobPostings?: {
    title: string;
    externalPath?: string;
    locationsText?: string;
    postedOn?: string;
    bulletFields?: string[];
  }[];
}

interface WorkdayDetailResponse {
  jobPostingInfo: { jobDescription?: string };
}

export function workday(options: {
  company: string;
  host: string;
  tenant: string;
  site: string;
}): JobSource {
  const apiBase = `https://${options.host}/wday/cxs/${options.tenant}/${options.site}`;

  return {
    company: options.company,

    async listJobs() {
      const jobs: JobListing[] = [];
      let total = Number.NaN;
      for (let offset = 0; offset === 0 || offset < total; offset += PAGE_SIZE) {
        const page = await postJson<WorkdayListResponse>(`${apiBase}/jobs`, {
          appliedFacets: {},
          limit: PAGE_SIZE,
          offset,
          searchText: "",
        });
        if (offset === 0) total = page.total;
        const postings = page.jobPostings ?? [];
        if (postings.length === 0) break;

        for (const posting of postings) {
          // Workday has returned postings without a path. They can't be linked or fetched, so skip them.
          if (!posting.externalPath) continue;
          // Requisition IDs carry a -1/-2 suffix when one requisition is posted to several boards.
          const requisitionId = posting.bulletFields?.[0]?.replace(/-\d+$/, "");
          jobs.push({
            id: posting.externalPath,
            title: posting.title,
            url: `https://${options.host}/${options.site}${posting.externalPath}`,
            location: posting.locationsText,
            posted: posting.postedOn,
            dedupeKey: requisitionId ? `workday:${options.tenant}:${requisitionId}` : undefined,
          });
        }
      }
      assertComplete(jobs.length, total);
      return jobs;
    },

    async fetchDescription(job) {
      const detail = await getJson<WorkdayDetailResponse>(`${apiBase}${job.id}`);
      return htmlToText(detail.jobPostingInfo.jobDescription ?? "");
    },
  };
}
