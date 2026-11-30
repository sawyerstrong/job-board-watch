import * as cheerio from "cheerio";
import { getText, postJson } from "../http.js";
import { decodeEntities, htmlToText } from "../text.js";
import type { JobListing, JobSource } from "../types.js";
import { assertComplete } from "./common.js";

/** The server picks the page size; this only stops a runaway loop. */
const MAX_PAGES = 500;

interface SuccessFactorsListResponse {
  totalJobs: number;
  /** Missing on the page after the last one. */
  jobSearchResult?: {
    response: {
      id: string;
      unifiedStandardTitle: string;
      urlTitle: string;
      jobLocationShort?: string[];
      unifiedStandardStart?: string;
    };
  }[];
}

/** SAP SuccessFactors Career Site Builder sites. */
export function successFactors(options: { company: string; baseUrl: string }): JobSource {
  return {
    company: options.company,

    async listJobs() {
      const jobs = new Map<string, JobListing>();
      let total = Number.NaN;
      let pageLimit = MAX_PAGES;
      for (let pageNumber = 0; pageNumber < pageLimit; pageNumber++) {
        const page = await postJson<SuccessFactorsListResponse>(`${options.baseUrl}/services/recruiting/v1/jobs`, {
          locale: "en_US",
          pageNumber,
          // The default sort returns overlapping pages that skip about 1 job in 8; date order pages cleanly.
          sortBy: "date",
          keywords: "",
          location: "",
          facetFilters: {},
          brand: "",
          skills: [],
          categoryId: 0,
          alertId: "",
          rcmCandidateId: "",
        });
        const results = page.jobSearchResult ?? [];
        if (pageNumber === 0) {
          total = page.totalJobs;
          pageLimit = Math.min(MAX_PAGES, Math.ceil(total / Math.max(results.length, 1)) + 1);
        }
        if (results.length === 0) break;

        for (const { response } of results) {
          jobs.set(response.id, {
            id: response.id,
            title: decodeEntities(response.unifiedStandardTitle),
            url: `${options.baseUrl}/job/${response.urlTitle}/${response.id}-en_US/`,
            location: response.jobLocationShort?.[0]?.replace(/[,\s]+$/, ""),
            posted: response.unifiedStandardStart,
          });
        }
        if (jobs.size >= total) break;
      }
      assertComplete(jobs.size, total);
      return [...jobs.values()];
    },

    async fetchDescription(job) {
      const $ = cheerio.load(await getText(job.url));
      // The itemprop="description" spans are empty or hold only the EEO notice; the posting is inside .jobDisplay.
      const text = htmlToText($(".jobDisplay").html() ?? "");
      if (!text) throw new Error("no .jobDisplay content on job page");
      return text;
    },
  };
}
