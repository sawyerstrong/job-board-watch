export interface JobListing {
  /** Stable within its source. */
  id: string;
  title: string;
  url: string;
  location?: string;
  posted?: string;
  /** Plain text. Set only when the board's list call already includes descriptions. */
  description?: string;
  /** Jobs sharing a dedupeKey across sources are reported once, under the first source in config order. */
  dedupeKey?: string;
}

export interface JobSource {
  company: string;
  listJobs(): Promise<JobListing[]>;
  fetchDescription(job: JobListing): Promise<string>;
}

export interface Match {
  kind: "title" | "description";
  evidence: string;
}

export interface Notification {
  key: string;
  company: string;
  job: JobListing;
  match: Match;
}
