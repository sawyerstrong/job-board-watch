import { getJson } from "../http.js";
import { htmlToText } from "../text.js";
import type { JobListing, JobSource } from "../types.js";
import { assertComplete } from "./common.js";

const PAGE_SIZE = 100;

interface OracleListResponse {
  items: {
    TotalJobsCount: number;
    requisitionList: {
      Id: string;
      Title: string;
      PostedDate?: string;
      PrimaryLocation?: string;
    }[];
  }[];
}

interface OracleDetailResponse {
  items: {
    ExternalDescriptionStr?: string;
    ExternalResponsibilitiesStr?: string;
    ExternalQualificationsStr?: string;
  }[];
}

/** Oracle Recruiting Cloud (Candidate Experience) job sites. */
export function oracleRecruiting(options: {
  company: string;
  host: string;
  siteNumber: string;
}): JobSource {
  const api = `https://${options.host}/hcmRestApi/resources/latest`;

  return {
    company: options.company,

    async listJobs() {
      const jobs: JobListing[] = [];
      let total = Number.NaN;
      for (let offset = 0; offset === 0 || offset < total; offset += PAGE_SIZE) {
        // Some sites omit TotalJobsCount unless facetsList is present.
        const finder = `findReqs;siteNumber=${options.siteNumber},facetsList=LOCATIONS%3BTITLES,limit=${PAGE_SIZE},offset=${offset},sortBy=POSTING_DATES_DESC`;
        const page = await getJson<OracleListResponse>(
          `${api}/recruitingCEJobRequisitions?onlyData=true&expand=requisitionList&finder=${finder}`,
        );
        const result = page.items[0];
        if (!result) throw new Error("search response had no items");
        if (offset === 0) total = result.TotalJobsCount;
        if (result.requisitionList.length === 0) break;

        for (const requisition of result.requisitionList) {
          jobs.push({
            id: requisition.Id,
            title: requisition.Title,
            url: `https://${options.host}/hcmUI/CandidateExperience/en/sites/${options.siteNumber}/job/${requisition.Id}`,
            location: requisition.PrimaryLocation,
            posted: requisition.PostedDate,
          });
        }
      }
      assertComplete(jobs.length, total);
      return jobs;
    },

    async fetchDescription(job) {
      const finder = `ById;Id=%22${job.id}%22,siteNumber=${options.siteNumber}`;
      const detail = await getJson<OracleDetailResponse>(
        `${api}/recruitingCEJobRequisitionDetails?expand=all&onlyData=true&finder=${finder}`,
      );
      const item = detail.items[0];
      if (!item) throw new Error(`no detail returned for requisition ${job.id}`);
      const sections = [
        item.ExternalDescriptionStr,
        item.ExternalResponsibilitiesStr,
        item.ExternalQualificationsStr,
      ];
      return htmlToText(sections.filter(Boolean).join(" "));
    },
  };
}
