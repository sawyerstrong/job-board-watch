const USER_AGENT = "Mozilla/5.0 (compatible; job-board-watch/1.0)";
const MAX_ATTEMPTS = 4;
const TIMEOUT_MS = 30_000;
const MAX_RETRY_AFTER_MS = 60_000;
/** Rate-limited responses without a Retry-After header wait longer than other failures. */
const RATE_LIMIT_BASE_DELAY_MS = 5_000;
const RETRYABLE_STATUSES = new Set([408, 425, 429, 500, 502, 503, 504]);

export interface RequestOptions {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
}

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly url: string,
    bodySnippet: string,
  ) {
    super(`HTTP ${status} from ${url}: ${bodySnippet}`);
  }
}

export async function request(url: string, options: RequestOptions = {}): Promise<Response> {
  for (let attempt = 1; ; attempt++) {
    let delayMs = 1000 * 2 ** (attempt - 1);
    try {
      const response = await fetch(url, {
        method: options.method,
        body: options.body,
        headers: { "User-Agent": USER_AGENT, ...options.headers },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (response.ok) return response;

      const snippet = (await response.text()).slice(0, 200);
      const error = new HttpError(response.status, url, snippet);
      if (!RETRYABLE_STATUSES.has(response.status) || attempt >= MAX_ATTEMPTS) throw error;
      const fallbackMs = response.status === 429 ? RATE_LIMIT_BASE_DELAY_MS * attempt : delayMs;
      delayMs = parseRetryAfter(response.headers.get("retry-after")) ?? fallbackMs;
    } catch (error) {
      // HttpErrors that reach here are final; network errors and timeouts get retried.
      if (error instanceof HttpError || attempt >= MAX_ATTEMPTS) throw error;
    }
    await sleep(delayMs);
  }
}

export async function getJson<T>(url: string): Promise<T> {
  const response = await request(url, { headers: { Accept: "application/json" } });
  return (await response.json()) as T;
}

export async function postJson<T>(url: string, body: unknown): Promise<T> {
  const response = await request(url, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return (await response.json()) as T;
}

export async function getText(url: string): Promise<string> {
  const response = await request(url, { headers: { Accept: "text/html" } });
  return response.text();
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseRetryAfter(header: string | null): number | undefined {
  const seconds = Number(header);
  if (!header || !Number.isFinite(seconds)) return undefined;
  return Math.min(seconds * 1000, MAX_RETRY_AFTER_MS);
}
