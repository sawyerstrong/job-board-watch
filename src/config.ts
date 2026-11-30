import { avature } from "./sources/avature.js";
import { brassRing } from "./sources/brassring.js";
import { greenhouse } from "./sources/greenhouse.js";
import { oracleRecruiting } from "./sources/oracle.js";
import { successFactors } from "./sources/successfactors.js";
import { ukg } from "./sources/ukg.js";
import { workday } from "./sources/workday.js";
import type { JobSource } from "./types.js";

export const SOURCES: JobSource[] = [
  greenhouse({ company: "Natera", board: "natera" }),
  greenhouse({ company: "GeneDx", board: "genedx" }),
  greenhouse({ company: "BillionToOne", board: "billiontoone" }),
  // Ambry must come before Tempus: Tempus's board repeats Ambry's postings, and the first source keeps them.
  workday({ company: "Ambry Genetics", host: "tempus.wd5.myworkdayjobs.com", tenant: "tempus", site: "Ambry_Careers" }),
  workday({ company: "Tempus AI", host: "tempus.wd5.myworkdayjobs.com", tenant: "tempus", site: "Tempus_Careers" }),
  workday({ company: "Labcorp", host: "labcorp.wd1.myworkdayjobs.com", tenant: "labcorp", site: "External" }),
  oracleRecruiting({ company: "Myriad Genetics", host: "ekgn.fa.us6.oraclecloud.com", siteNumber: "CX_2001" }),
  oracleRecruiting({ company: "Quest Diagnostics", host: "hdox.fa.us6.oraclecloud.com", siteNumber: "CX_1" }),
  ukg({
    company: "Baylor Genetics",
    boardUrl: "https://recruiting2.ultipro.com/BAY1006BML/JobBoard/0669eed3-5441-4f8e-a7b1-c5df596a4dfe",
  }),
  ukg({
    company: "Ionis Pharmaceuticals",
    boardUrl: "https://recruiting.ultipro.com/ISI1000ISIS/JobBoard/14a66400-68fa-4847-8593-af776328cfd2",
  }),
  successFactors({ company: "Baylor College of Medicine", baseUrl: "https://jobs.bcm.edu" }),
  avature({ company: "Broad Institute", careersUrl: "https://broadinstitute.avature.net/en_US/careers" }),
  brassRing({ company: "Boston Children's Hospital", partnerId: "368", siteId: "5205" }),
];

/** A title matching any of these is reported without reading the description. */
export const TITLE_PATTERNS: RegExp[] = [
  /genetics? counsell?or/i,
  /\bvariant (analyst|scientist|curat\w*|interpret\w*)/i,
  /\bgenomics? (variant )?(analyst|scientist)/i,
  /medical science liaison/i,
  /\bMSL\b/,
  /clinical science liaison/i,
  /clinical account associate/i,
  /\bCAA\b/,
  /product specialist/i,
];

/** Titles never reported, even when another rule matches: roles above the level being searched for. */
export const EXCLUDED_TITLES = /\b(senior|sr|president|vp|director)\b/i;

/** Catches roles with unusual titles that still ask for a genetic counseling degree or certification. */
export const DESCRIPTION_PATTERNS: RegExp[] = [
  /\b(master[’']?s|M\.?S\.?c?|graduate)\b[\s\S]{0,80}?genetic counsel(l)?ing/i,
  /genetic counsel(l)?ing (degree|program|master)/i,
  /\bABGC\b|American Board of Genetic Counseling/i,
  /\bACGC\b|Accreditation Council for Genetic Counseling/i,
];

/** Titles that can't be a match. Their descriptions are never fetched, which saves thousands of requests. */
export const SKIP_DESCRIPTION_TITLES =
  /phlebotom|courier|driver|patient services? (technician|representative)|specimen (processor|accession)|accession|warehouse|custodian|housekeep|janitor|mail ?room|security officer/i;
