# CaseHorizon

How long Indian courts take, from public records. No login.

## What it shows

- **Judgments:** High Court decisions with registration date, decision date, outcome and the order PDF, plus recent reported Supreme Court judgments. Each opens a full view: timeline, comparison with the court's usual time, judges, outcome in plain words, and the order itself.
- **Court timelines:** median time from registration to decision for each High Court, and how it differs by case type.
- **News and video:** about 60 feeds covering the legal press, national papers, crime news and every High Court, plus the courts' own YouTube channels. The open page checks for new items every minute.
- **Cases everyone is covering:** reports on the same matter are grouped automatically and ranked by number of publishers.
- **Citation tools:** turns mixed IPC/BNS/CrPC/BNSS citations into one format, and reads daily orders.
- **Case triage:** ranks your own CSV of cases by stall risk, in the browser. The case files listed there are invented samples.

## Data

| File in `web/public/data` | Source | Script | Schedule |
|---|---|---|---|
| `judgments.json` | [High Court](https://registry.opendata.aws/indian-high-court-judgments/) and [Supreme Court](https://registry.opendata.aws/indian-supreme-court-judgments/) archives by Dattam Labs (CC BY 4.0) | `pipeline/sync_judgments.py` | Daily |
| `stories.json`, `media_feed.json`, `youtube_feed.json`, `meta.json` | Public RSS and Atom feeds listed in the script | `pipeline/sync_live_intelligence.py` | Live on the site, at most every 5 minutes; also every 5 while `npm run dev` runs |
| `cases.json` | Invented samples in `pipeline/seed_registry.py` | `pipeline/sync_live_intelligence.py` | Live on the site, at most every 5 minutes; also every 5 while `npm run dev` runs |
| `web/public/courts/*.jpg` | Wikimedia Commons, credited in `web/src/lib/courtPhotos.ts` | Added by hand | |

Limits worth knowing:

- The archives hold decided cases only. Pending cases are missing, so real waits are longer than the figures shown.
- Coverage differs by court. Courts under 500 decisions are marked and left out of the ranking.
- Delhi and Allahabad records have no outcome, so some may be interim orders.
- Case types are inferred from case-number prefixes and are approximate.
- High Court party names are left out on purpose.
- `sync_judgments.py` reads about 190 MB of archives into memory each run. It saves only the summary.

## Run locally

Needs Python 3.10+ and Node.js 22.18+.

```bash
python pipeline/sync_judgments.py          # optional: refresh judgments
cd web
npm install
npm run dev
```

`npm run dev` also keeps the news syncing in the background.

Tests: `python pipeline/test_pipeline.py` and, in `web`, `npm test`.

## Publish

The site runs on Vercel, set up in `vercel.json`: a static page plus `api/live.py`, which reads the news feeds and is cached for 5 minutes. If it fails, the page uses the saved copy in `web/public/data`.

`.github/workflows/sync-judgments.yml` refreshes the judgments daily and commits them. With the repository connected to Vercel, that commit redeploys the site.

For research and legal-aid work. Not legal advice.
