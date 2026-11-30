import * as cheerio from "cheerio";
import { getText } from "../http.js";
import { collapseWhitespace, htmlToText } from "../text.js";
import type { JobListing, JobSource } from "../types.js";
import { assertComplete } from "./common.js";

const PAGE_SIZE = 50;

/** Avature career sites. They have no JSON API, so this parses the HTML search pages. */
export function avature(options: { company: string; careersUrl: string }): JobSource {
  return {
    company: options.company,

    async listJobs() {
      const jobs: JobListing[] = [];
      let total = Number.NaN;
      let received = 0;
      for (let offset = 0; offset === 0 || offset < total; offset += received) {
        const $ = cheerio.load(
          await getText(`${options.careersUrl}/SearchJobs/?jobRecordsPerPage=${PAGE_SIZE}&jobOffset=${offset}`),
        );
        if (offset === 0) {
          const label = $(".list-controls__text__legend").attr("aria-label") ?? "";
          total = Number(label.match(/\d+/)?.[0] ?? Number.NaN);
        }

        const links = $("article.article--result h3 a").toArray();
        received = links.length;
        if (received === 0) break;

        for (const link of links) {
          const href = $(link).attr("href");
          if (!href) continue;
          const location = $(link).closest("article").find(".list-item-location").text();
          jobs.push({
            id: href.split("/").pop() ?? href,
            title: collapseWhitespace($(link).text()),
            url: href,
            location: collapseWhitespace(location) || undefined,
          });
        }
      }
      assertComplete(jobs.length, total);
      return jobs;
    },

    async fetchDescription(job) {
      const $ = cheerio.load(await getText(job.url));
      // The first details section holds only metadata (location, ref #); the posting text is in a later one.
      const text = $(".article--details .article__content")
        .toArray()
        .map((element) => htmlToText($(element).html() ?? ""))
        .join(" ")
        .trim();
      if (!text) throw new Error("no .article--details content on job page");
      return text;
    },
  };
}
