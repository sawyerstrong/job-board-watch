import { getText, postJson } from "../http.js";
import { htmlToText } from "../text.js";
import type { JobListing, JobSource } from "../types.js";
import { assertComplete, extractJsonArgument } from "./common.js";

const PAGE_SIZE = 100;

interface UkgLocation {
  LocalizedName?: string | null;
  Address?: {
    City?: string | null;
    State?: { Code?: string | null } | null;
  } | null;
}

interface UkgListResponse {
  totalCount: number;
  opportunities: {
    Id: string;
    Title: string;
    PostedDate?: string;
    Locations?: UkgLocation[];
  }[];
}

/** UKG Pro (UltiPro) Recruiting job boards. */
export function ukg(options: { company: string; boardUrl: string }): JobSource {
  return {
    company: options.company,

    async listJobs() {
      const jobs: JobListing[] = [];
      let total = Number.NaN;
      for (let skip = 0; skip === 0 || skip < total; skip += PAGE_SIZE) {
        const page = await postJson<UkgListResponse>(`${options.boardUrl}/JobBoardView/LoadSearchResults`, {
          opportunitySearch: { Top: PAGE_SIZE, Skip: skip, QueryString: "", Filters: [] },
        });
        if (skip === 0) total = page.totalCount;
        if (page.opportunities.length === 0) break;

        for (const opportunity of page.opportunities) {
          jobs.push({
            id: opportunity.Id,
            title: opportunity.Title,
            url: `${options.boardUrl}/OpportunityDetail?opportunityId=${opportunity.Id}`,
            location: formatLocations(opportunity.Locations),
            posted: opportunity.PostedDate?.slice(0, 10),
          });
        }
      }
      assertComplete(jobs.length, total);
      return jobs;
    },

    async fetchDescription(job) {
      const html = await getText(job.url);
      const detail = extractJsonArgument<{ Description?: string }>(html, "CandidateOpportunityDetail(");
      return htmlToText(detail.Description ?? "");
    },
  };
}

function formatLocations(locations: UkgLocation[] = []): string | undefined {
  const names = locations
    .map((location) => {
      if (location.LocalizedName) return location.LocalizedName;
      const address = location.Address;
      return [address?.City, address?.State?.Code].filter(Boolean).join(", ");
    })
    .filter(Boolean);
  return names.length > 0 ? [...new Set(names)].join(" / ") : undefined;
}
