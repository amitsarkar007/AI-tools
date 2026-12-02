# AI Nexus

A search-first directory of AI tools, with short explainers on AI concepts. Live at https://ai-nexus.tech.

It is a static website. Pages are generated from structured data by a Python script and served as plain HTML, CSS and a small amount of JavaScript. There is no framework, server or database. Hosting is Netlify (site `aisolutionshub`), as before.

## Quick start

```bash
python3 -m pip install pillow     # used only to make thumbnails at build time
npm install                       # dev tools only: Playwright, axe-core, Lighthouse
python3 build.py                  # validate data and generate the site into the repository root
npm run serve                     # preview on http://localhost:4173
npm test                          # validation, unit tests and browser tests
```

## Where things live

| Path | What it is |
|---|---|
| `data/tools.json` | Source of truth for every tool (see "Tool records") |
| `data/categories.json` | Categories, descriptions and related categories |
| `data/learn.json`, `data/learn/*.html` | Learn articles (metadata and body) |
| `build.py` | Validates data, generates every page, sitemaps, `robots.txt`, `llms.txt`, `llms-full.txt`, `_redirects`, `_headers`, `data/public/tools.json` |
| `src/assets/` | Hand-written CSS and JavaScript (copied to `assets/` on build) |
| `images/` | Original tool screenshots and logo. `build.py` makes small WebP copies in `assets/img/` |
| `AIwebsites.csv` | The previous data file. Kept for reference. `data/tools.json` replaces it |
| `docs/` | Design tokens, redirect inventory, baseline and after screenshots, audit notes |
| `tests/`, `scripts/` | Tests, local server, link checker, screenshot script |

Generated files (`index.html`, `tools/`, `categories/`, `learn/`, `about/`, `sitemap.xml`, and so on) are committed because the host serves the repository root. Do not edit them by hand. Edit the data or `build.py` and rebuild.

## Tool records

Each tool in `data/tools.json` has:

`id`, `slug`, `name`, `description`, `website`, `categories` (list of category slugs), and optional `screenshot` (file in `images/`), `dateAdded`, `lastVerified` (YYYY-MM-DD), `platforms`, `documentation`, `sources` (list of URLs), `status`.

Optional fields are left empty when the information is not verified. Nothing is guessed. The site shows "Not yet verified" or "Not recorded" for missing facts. AI Nexus does not show pricing.

`python3 build.py --check` rejects: duplicate IDs and slugs, missing required fields, unknown categories, invalid URLs, bad or future dates, `lastVerified` before `dateAdded`, missing screenshots, and warns on duplicate names or websites. The build refuses to run if validation fails.

## Adding or updating a tool

1. Add a record to `data/tools.json` (copy an existing one). Use a lowercase hyphenated `slug`.
2. Optional: save a screenshot as `images/<Name_with_underscores>.png` and set `screenshot`.
3. Run `python3 build.py`, then `npm test`.
4. When you check a tool against its official site, set `lastVerified` to that date and add the source URL to `sources`.
5. To retire a tool, set `status` to `archived` rather than deleting the record. (The current build lists all records; archived handling is a follow-up.)

## Checking links

`node scripts/check-links.mjs` requests each official website and writes `reports/links.json`. It separates temporary errors (timeouts, rate limits, blocked bots) from client errors. A single failed request is never a reason to remove a tool. Do not run it more often than needed and keep to the sites' terms.

## Tests

* `npm run validate`: data validation.
* `npm run test:unit`: search, filtering, sorting and validation (Node test runner).
* `npm run test:e2e`: Playwright (system Chrome) tests: navigation, mobile menu, search, URL parameters, filters, sorting, bookmarks, themes, nine viewport widths from 320 to 1920px, keyboard, touch targets, axe-core in light and dark, metadata, structured data, sitemaps, robots, llms files, redirects, 404, headers, internal links, no-JavaScript content and no third-party requests.
* `npm run links`: external link check (network required).

Automated checks cover only part of accessibility. Manual screen-reader and zoom testing is still needed. See `docs/audit.md`.

## Crawler policy

`robots.txt` allows all crawlers, as the previous site did. No AI-training crawler is blocked yet. That is the site owner's decision. `llms.txt` and `llms-full.txt` are supplementary and do not guarantee inclusion in any AI system.

## Credits

Website designed by A2JS Technologies (https://a2js.tech). Founder: Amit Sarkar.
