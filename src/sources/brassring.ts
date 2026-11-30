import * as cheerio from "cheerio";
import { request } from "../http.js";
import { decodeEntities, htmlToText } from "../text.js";
import type { JobListing, JobSource } from "../types.js";
import { assertComplete } from "./common.js";

const BASE_URL = "https://sjobs.brassring.com";

interface BrassRingSearchResponse {
  JobsCount: number;
  Jobs?: {
    Job?: {
      Link: string;
      Questions: { QuestionName: string; Value: string | null }[];
    }[];
  };
}

/** Values from the search page that every search call must send back. */
interface BrassRingSession {
  cookies: Map<string, string>;
  token: string;
  sessionValue: string;
  keywordFields: string;
  locationFields: string;
  descriptionField: string;
}

/** IBM Kenexa BrassRing (Talent Gateway) job sites. Full descriptions come with the search results. */
export function brassRing(options: { company: string; partnerId: string; siteId: string }): JobSource {
  return {
    company: options.company,

    async listJobs() {
      const session = await openSession(options.partnerId, options.siteId);
      const search = {
        partnerId: options.partnerId,
        siteId: options.siteId,
        keyword: "",
        location: "",
        keywordCustomSolrFields: session.keywordFields,
        locationCustomSolrFields: session.locationFields,
        linkId: "",
        Latitude: 0,
        Longitude: 0,
        facetfilterfields: { Facet: [] },
        powersearchoptions: { PowerSearchOption: [] },
        SortType: "LastUpdated",
      };

      const jobs = new Map<string, JobListing>();
      const first = await post<BrassRingSearchResponse>("MatchedJobs", session, {
        ...search,
        encryptedsessionvalue: session.sessionValue,
      });
      const total = first.JobsCount;
      const firstPageSize = addJobs(jobs, first, session.descriptionField);
      const pageLimit = Math.ceil(total / Math.max(firstPageSize, 1)) + 1;

      // MatchedJobs ignores page numbers; later pages come from the "show more" call.
      for (let pageNumber = 2; jobs.size < total && pageNumber <= pageLimit; pageNumber++) {
        const page = await post<BrassRingSearchResponse>("ProcessSortAndShowMoreJobs", session, {
          ...search,
          pageNumber,
          encryptedSessionValue: session.sessionValue,
        });
        if (addJobs(jobs, page, session.descriptionField) === 0) break;
      }
      assertComplete(jobs.size, total);
      return [...jobs.values()];
    },

    async fetchDescription(job) {
      return job.description ?? "";
    },
  };
}

async function openSession(partnerId: string, siteId: string): Promise<BrassRingSession> {
  const response = await request(`${BASE_URL}/TGnewUI/Search/Home/Home?partnerid=${partnerId}&siteid=${siteId}`, {
    headers: { Accept: "text/html" },
  });
  const cookies = new Map<string, string>();
  storeCookies(cookies, response);

  const $ = cheerio.load(await response.text());
  const token = $('input[name="__RequestVerificationToken"]').val();
  const sessionValue = $("#CookieValue").val();
  if (typeof token !== "string" || !token || typeof sessionValue !== "string") {
    throw new Error("search page is missing its session token");
  }
  const preload = JSON.parse(String($("#searchResults").val() ?? "{}")) as {
    KeywordCustomSolrFields?: string;
    LocationCustomSolrFields?: string;
    JobFieldsToDisplay?: { Summary?: string };
  };

  return {
    cookies,
    token,
    sessionValue,
    keywordFields: preload.KeywordCustomSolrFields ?? "",
    locationFields: preload.LocationCustomSolrFields ?? "",
    // The field the site shows as each result's summary. On Boston Children's it holds the full description.
    descriptionField: preload.JobFieldsToDisplay?.Summary ?? "formtext13",
  };
}

async function post<T>(action: string, session: BrassRingSession, body: unknown): Promise<T> {
  const response = await request(`${BASE_URL}/TgNewUI/Search/Ajax/${action}`, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      Cookie: [...session.cookies].map(([name, value]) => `${name}=${value}`).join("; "),
      RFT: session.token,
      "X-Requested-With": "XMLHttpRequest",
    },
    body: JSON.stringify(body),
  });
  storeCookies(session.cookies, response);
  return (await response.json()) as T;
}

function storeCookies(cookies: Map<string, string>, response: Response): void {
  for (const header of response.headers.getSetCookie()) {
    const pair = header.split(";")[0];
    const separator = pair.indexOf("=");
    if (separator > 0) cookies.set(pair.slice(0, separator).trim(), pair.slice(separator + 1));
  }
}

/** Adds the response's jobs and returns how many were new. */
function addJobs(jobs: Map<string, JobListing>, response: BrassRingSearchResponse, descriptionField: string): number {
  let added = 0;
  for (const job of response.Jobs?.Job ?? []) {
    const fields = new Map(job.Questions.map((question) => [question.QuestionName, question.Value ?? ""]));
    const id = fields.get("reqid");
    if (!id || jobs.has(id)) continue;
    jobs.set(id, {
      id,
      title: decodeEntities(fields.get("jobtitle") ?? ""),
      url: job.Link,
      posted: fields.get("lastupdated"),
      description: htmlToText(fields.get(descriptionField) ?? ""),
    });
    added++;
  }
  return added;
}
