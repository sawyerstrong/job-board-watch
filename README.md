# job-board-watch

> A frozen snapshot of a personal project, published as-is. It is not maintained, and the daily schedule is turned off.

Checks a fixed list of company job boards once a day for genetic counseling and related roles, and posts one message a day to a Discord channel with anything new.

It reads each company's hiring system directly rather than scraping a browser page:

| System | Companies |
|---|---|
| Greenhouse | Natera, GeneDx, BillionToOne |
| Workday | Ambry Genetics, Tempus AI, Labcorp |
| Oracle Recruiting | Myriad Genetics, Quest Diagnostics |
| UKG | Baylor Genetics, Ionis Pharmaceuticals |
| SuccessFactors | Baylor College of Medicine |
| Avature (HTML) | Broad Institute |
| IBM BrassRing | Boston Children's Hospital |

## Matching

All rules live in [src/config.ts](src/config.ts).

- `TITLE_PATTERNS` flag a job by title alone: genetic counselor, variant analyst/scientist, genomic analyst/scientist, MSL, clinical science liaison, clinical account associate, product specialist.
- `EXCLUDED_TITLES` drops any job whose title says senior, Sr, director, president or VP, even when another rule matched it.
- `DESCRIPTION_PATTERNS` catch odd titles by reading the posting: a master's near "genetic counseling", a genetic counseling degree or program, or ABGC/ACGC.
- `SKIP_DESCRIPTION_TITLES` lists titles that can't match (phlebotomist, courier, …). Their descriptions are never fetched, which roughly halves the requests to Labcorp and Quest.

Title rules run on every job each day, so a new title rule applies to jobs already on the boards. Description rules run once per job, when it first appears (Greenhouse is the exception: it sends descriptions with the list, so they are rechecked daily). A new description rule only applies to jobs posted after the change unless you delete `data/state.json`, which also re-sends every current match.

## The daily message

Each run posts exactly one message: new matches grouped by company, or "No new matching jobs today" when there are none, plus a line naming any board that couldn't be checked. If the matches don't fit in one Discord message (10 embeds, 6,000 characters), the rest are held for the next run's message.

## State

`data/state.json` records every job seen, whether its description was checked, and which matches were posted. The workflow commits it after each run. A job is posted once. A board that fails to load keeps its previous state, so it doesn't re-post when it comes back.

## Running locally

```bash
npm ci
npm run check -- --dry-run
```

Options: `--dry-run` prints the Discord message without sending it or saving state; `--only labcorp,natera` limits the run to companies whose names contain those terms; `--state path.json` uses another state file; `--dump out.jsonl` writes every fetched description, for tuning the rules.

## GitHub Actions

[.github/workflows/check-jobs.yml](.github/workflows/check-jobs.yml) was scheduled daily at 10:30 AM Eastern. In this snapshot the schedule is removed, so it runs only when started by hand from the Actions tab, with a `dry_run` option.

| Setting | Kind | Required | Purpose |
|---|---|---|---|
| `DISCORD_WEBHOOK_URL` | secret | yes | Channel that receives the daily message |
| `DISCORD_MENTION_USER_ID` | variable | no | Discord user ID to @mention when there are new matches |

When a board fails to load, the run still posts, then fails so GitHub emails the repo owner.

## Adding a company

Find the company's job board system (the "Apply" link usually shows it), then add one line to `SOURCES` in `src/config.ts` using the matching adapter in `src/sources/`. A company on a system not listed above needs a new adapter.
