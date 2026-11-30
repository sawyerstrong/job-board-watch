import * as cheerio from "cheerio";

const BLOCK_ELEMENTS = "br, p, div, li, tr, td, th, h1, h2, h3, h4, h5, h6";

/** Decodes a string of entity-escaped HTML (as Greenhouse returns it) back into HTML. */
export function decodeEntities(value: string): string {
  return cheerio.load(value, null, false).text();
}

export function htmlToText(html: string): string {
  const $ = cheerio.load(html, null, false);
  $("script, style").remove();
  // Without a separator, "<li>Master's</li><li>Genetic counseling</li>" would read as one word.
  $(BLOCK_ELEMENTS).after(" ");
  return $.root()
    .text()
    .replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, " ") // Workday double-encodes some entities
    .replace(/\s+/g, " ")
    .trim();
}

export function collapseWhitespace(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}
