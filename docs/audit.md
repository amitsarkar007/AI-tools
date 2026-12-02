# Audit and results

## Baseline (previous live site, https://ai-nexus.tech/, mobile Lighthouse, run 1 Dec 2026)

Performance 97, Accessibility 85, Best Practices 100, SEO 100. Screenshots in `docs/baseline/`.

Findings on the old site: Tailwind 2 loaded from a CDN, Font Awesome kit and Google Fonts loaded remotely, full-height hero using a hotlinked stock image, three unverified testimonials, tool images up to 2.8 MB each displayed at about 300px, no tool detail pages, no search, no structured data, no `llms.txt`, plain-text sitemap only, duplicate category/home markup, emoji used as icons.

## After (local build, mobile Lighthouse defaults)

See `reports/lh-*.json`. Home 100/100/100/100, tool page 100/100/100/100, category 100/100/100/100, article 100/100/100/100. The All tools page (255 cards) scored Performance 92 (LCP about 2.8 s) in the local run.
These are lab numbers from a local server, not field data.

## What is and is not verified

* axe-core (WCAG 2.0 to 2.2 A and AA, best-practice rules) reports no violations on 12 page types in light and dark and on 3 pages at 375px.
* Keyboard (skip link, focus visibility, Escape closes the menu), touch target size and reflow at 320px were tested automatically.
* Not done: manual screen-reader testing, manual zoom testing to 400%, real-device testing. Full WCAG 2.2 AA conformance is not claimed.
* Visual regression: screenshots in `docs/screenshots/` were inspected by eye. Automated pixel comparison is not set up.
