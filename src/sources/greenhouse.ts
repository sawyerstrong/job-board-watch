import { getJson } from "../http.js";
import { decodeEntities, htmlToText } from "../text.js";
import type { JobSource } from "../types.js";

interface GreenhouseResponse {
  jobs: {
    id: number;
    title: string;
    absolute_url: string;
    location?: { name?: string };
    first_published?: string;
    content?: string;
  }[];
}

export function greenhouse(options: { company: string; board: string }): JobSource {
  const url = `https://boards-api.greenhouse.io/v1/boards/${options.board}/jobs?content=true`;

  return {
    company: options.company,

    async listJobs() {
      const data = await getJson<GreenhouseResponse>(url);
      return data.jobs.map((job) => ({
        id: String(job.id),
        title: job.title,
        url: job.absolute_url,
        location: job.location?.name,
        posted: job.first_published?.slice(0, 10),
        description: htmlToText(decodeEntities(job.content ?? "")),
      }));
    },

    async fetchDescription(job) {
      return job.description ?? "";
    },
  };
}
