import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import AxeBuilder from '@axe-core/playwright';
import fs from 'node:fs';
import { createServer } from '../scripts/serve.mjs';

const PORT = 4180, BASE = process.env.BASE || `http://localhost:${PORT}`;
let server, browser;
const tools = JSON.parse(fs.readFileSync('data/tools.json', 'utf8'));
const cats = JSON.parse(fs.readFileSync('data/categories.json', 'utf8'));
before(async () => {
  if (!process.env.BASE) { server = createServer(); await new Promise((r) => server.listen(PORT, r)); }
  browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
});
after(async () => { await browser?.close(); server?.close(); });

async function withPage(opts, fn) {
  const ctx = await browser.newContext(opts); const page = await ctx.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  try { await fn(page, errors); } finally { await ctx.close(); }
}
const desktop = { viewport: { width: 1280, height: 800 } };

test('homepage: hero, search, categories, no console errors', () => withPage(desktop, async (p, errors) => {
  await p.goto(BASE + '/');
  assert.match(await p.locator('h1').innerText(), /Discover the right AI tool/);
  assert.equal(await p.locator('.cat-card').count(), cats.length);
  assert.equal(await p.locator('form[role=search] input[type=search]').first().isVisible(), true);
  assert.deepEqual(errors, []);
}));

test('main navigation links work', () => withPage(desktop, async (p) => {
  for (const [name, re] of [['Categories', /Categories/], ['All tools', /All AI tools/], ['Learn', /Learn about AI/], ['About', /About AI Nexus/]]) {
    await p.goto(BASE + '/');
    await p.getByRole('navigation', { name: 'Main' }).getByRole('link', { name, exact: true }).click();
    assert.match(await p.locator('h1').innerText(), re);
  }
}));

test('mobile navigation opens, closes with Escape and keeps focus on the button', () => withPage({ viewport: { width: 390, height: 800 } }, async (p) => {
  await p.goto(BASE + '/');
  const btn = p.locator('#menu-toggle');
  assert.equal(await p.locator('#site-nav').isVisible(), false);
  await btn.click(); assert.equal(await btn.getAttribute('aria-expanded'), 'true'); assert.equal(await p.locator('#site-nav').isVisible(), true);
  await p.keyboard.press('Escape'); assert.equal(await btn.getAttribute('aria-expanded'), 'false');
  assert.equal(await p.evaluate(() => document.activeElement.id), 'menu-toggle');
}));

test('universal search: results, count, highlighting, URL param, back/forward, keyboard focus stays', () => withPage(desktop, async (p) => {
  await p.goto(BASE + '/tools/');
  await p.locator('#q').click(); await p.keyboard.type('transcribe');
  await p.waitForTimeout(700);
  const count = await p.locator('#result-count').innerText();
  assert.match(count, /tool.*transcribe/);
  assert.ok(await p.locator('.card:visible').count() > 0);
  assert.ok(await p.locator('.card:visible mark').count() > 0);
  assert.equal(await p.evaluate(() => document.activeElement.id), 'q', 'typing must not move focus');
  assert.match(await p.evaluate(() => location.search), /q=transcribe/);
  await p.fill('#q', ''); await p.keyboard.press('Enter');
  await p.goBack(); await p.waitForTimeout(200);
  assert.equal(await p.locator('#q').inputValue(), 'transcribe');
}));

test('search from URL parameter and no-results empty state with reset', () => withPage(desktop, async (p) => {
  await p.goto(BASE + '/tools/?q=lovable');
  assert.equal(await p.locator('.card:visible').count(), 1);
  await p.goto(BASE + '/tools/?q=qqzzxxvv');
  assert.equal(await p.locator('#empty-state').isVisible(), true);
  assert.equal(await p.locator('.card:visible').count(), 0);
  await p.locator('#empty-state .reset-filters').click();
  assert.equal(await p.locator('.card:visible').count(), tools.length);
  assert.equal(await p.locator('#empty-state').isHidden(), true);
  assert.equal(await p.evaluate(() => location.search), '');
}));

test('home hero search goes to directory with results', () => withPage(desktop, async (p) => {
  await p.goto(BASE + '/'); await p.fill('#hero-q', 'robot'); await p.keyboard.press('Enter');
  await p.waitForURL(/\/tools\/\?q=robot/); assert.ok(await p.locator('.card:visible').count() > 3);
}));

test('category filters (multi), sort and reset', () => withPage(desktop, async (p) => {
  await p.goto(BASE + '/tools/');
  if (!(await p.locator('#filters').evaluate((e) => e.open))) await p.locator('#filters summary').click();
  await p.locator('input[name=category][value=audio]').check();
  await p.locator('input[name=category][value=travel]').check();
  const want = tools.filter((t) => t.categories.some((c) => ['audio', 'travel'].includes(c))).length;
  assert.equal(await p.locator('.card:visible').count(), want);
  await p.selectOption('#sort', 'za');
  const names = await p.locator('.card:visible .card-name').allInnerTexts();
  assert.deepEqual(names, [...names].sort((a, b) => b.localeCompare(a, 'en', { sensitivity: 'base' })));
  await p.locator('.reset-filters').first().click();
  assert.equal(await p.locator('.card:visible').count(), tools.length);
}));

test('category pages list the right tools server-side (no JS)', () => withPage({ ...desktop, javaScriptEnabled: false }, async (p) => {
  for (const c of cats) {
    await p.goto(`${BASE}/categories/${c.slug}/`);
    const n = tools.filter((t) => t.categories.includes(c.slug)).length;
    assert.equal(await p.locator('#tool-grid .card').count(), n, c.slug);
    assert.ok((await p.locator('.card-desc').first().innerText()).length > 3);
  }
}));

test('full directory, tool page and article are readable without JavaScript', () => withPage({ ...desktop, javaScriptEnabled: false }, async (p) => {
  await p.goto(BASE + '/tools/'); assert.equal(await p.locator('#tool-grid .card').count(), tools.length);
  await p.goto(BASE + '/tools/lovable/'); assert.match(await p.locator('h1').innerText(), /Lovable/); assert.doesNotMatch(await p.locator('main').innerText(), /pricing/i);
  await p.goto(BASE + '/learn/tokens/'); assert.match(await p.locator('main').innerText(), /Byte Pair Encoding/);
}));

test('tool page: official link opens safely, no pricing shown, unverified facts labelled', () => withPage(desktop, async (p) => {
  await p.goto(BASE + '/tools/lovable/');
  const a = p.locator('.btn-primary'); assert.equal(await a.getAttribute('rel'), 'noopener noreferrer'); assert.equal(await a.getAttribute('target'), '_blank');
  const facts = await p.locator('.facts').innerText();
  assert.doesNotMatch(facts, /pric/i); assert.match(facts, /Not yet verified/);
  assert.ok(await p.locator('.card').count() >= 3, 'related tools');
}));

test('bookmarks persist locally and toggle accessibly', () => withPage(desktop, async (p) => {
  await p.goto(BASE + '/tools/lovable/');
  const b = p.locator('.save-btn').first();
  assert.equal(await b.getAttribute('aria-pressed'), 'false'); await b.click(); assert.equal(await b.getAttribute('aria-pressed'), 'true');
  await p.reload(); assert.equal(await p.locator('.save-btn').first().getAttribute('aria-pressed'), 'true');
  await p.locator('.save-btn').first().click(); assert.equal(await p.locator('.save-btn').first().getAttribute('aria-pressed'), 'false');
}));

test('learn articles render with sources and related links', () => withPage(desktop, async (p) => {
  for (const s of ['tokens', 'agi', 'bias']) {
    await p.goto(`${BASE}/learn/${s}/`);
    assert.ok(await p.locator('article h2').count() >= 3);
    assert.ok(await p.getByRole('heading', { name: /Related/ }).count() === 1);
  }
}));

test('theme: system default, switch to dark/light, persistence, no flash', () => withPage({ ...desktop, colorScheme: 'dark' }, async (p) => {
  await p.goto(BASE + '/');
  const bg = () => p.evaluate(() => getComputedStyle(document.body).backgroundColor);
  assert.equal(await bg(), 'rgb(14, 22, 39)', 'follows system dark');
  await p.click('#theme-toggle'); // system -> light
  assert.equal(await p.evaluate(() => document.documentElement.dataset.theme), 'light'); assert.equal(await bg(), 'rgb(247, 250, 252)');
  await p.reload();
  assert.equal(await p.evaluate(() => document.documentElement.dataset.theme), 'light', 'persisted');
  // no flash: theme attribute is set before first paint (script is blocking in <head>)
  const html = await (await p.request.get(BASE + '/')).text();
  assert.ok(html.indexOf('theme-init.js') < html.indexOf('</head>'));
  await p.click('#theme-toggle'); assert.equal(await p.evaluate(() => document.documentElement.dataset.theme), 'dark');
  await p.click('#theme-toggle'); assert.equal(await p.evaluate(() => document.documentElement.dataset.theme), undefined);
}));

test('reduced motion is respected (no transitions)', () => withPage({ ...desktop, reducedMotion: 'reduce' }, async (p) => {
  await p.goto(BASE + '/tools/');
  assert.equal(await p.locator('.card').first().evaluate((e) => getComputedStyle(e).transitionDuration), '0s');
}));

for (const w of [320, 375, 390, 414, 768, 1024, 1280, 1440, 1920]) {
  test(`responsive ${w}px: no horizontal scroll on key pages`, () => withPage({ viewport: { width: w, height: 900 } }, async (p) => {
    for (const u of ['/', '/tools/', '/categories/development/', '/tools/lovable/', '/learn/tokens/', '/about/', '/sitemap/']) {
      await p.goto(BASE + u);
      const over = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      assert.ok(over <= 0, `${u} overflows by ${over}px at ${w}px`);
    }
  }));
}

test('long tool names do not break layout', () => withPage({ viewport: { width: 320, height: 800 } }, async (p) => {
  const longest = tools.reduce((a, b) => (b.name.length > a.name.length ? b : a));
  await p.goto(`${BASE}/tools/${longest.slug}/`);
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth));
}));

test('keyboard: skip link works and focus is visible', () => withPage(desktop, async (p) => {
  await p.goto(BASE + '/tools/');
  await p.keyboard.press('Tab');
  assert.equal(await p.evaluate(() => document.activeElement.className), 'skip-link');
  await p.keyboard.press('Enter');
  assert.equal(await p.evaluate(() => document.activeElement.id), 'main');
  await p.keyboard.press('Tab');
  const outline = await p.evaluate(() => getComputedStyle(document.activeElement).outlineStyle);
  assert.notEqual(outline, 'none');
}));

test('touch targets: interactive controls are at least 44px tall on mobile', () => withPage({ viewport: { width: 390, height: 800 } }, async (p) => {
  await p.goto(BASE + '/tools/?q=lovable');
  for (const sel of ['#theme-toggle', '#menu-toggle', '#q', '.save-btn:visible', '.link-ext:visible']) {
    const box = await p.locator(sel).first().boundingBox(); assert.ok(box.height >= 43.5, `${sel} is ${box.height}px`);
  }
}));

const AXE_PAGES = ['/', '/tools/', '/tools/?q=voice', '/categories/', '/categories/audio/', '/tools/lovable/', '/learn/', '/learn/tokens/', '/about/', '/methodology/', '/sitemap/', '/404.html'];
for (const scheme of ['light', 'dark']) {
  test(`axe-core: no violations, ${scheme} theme`, () => withPage({ ...desktop, colorScheme: scheme }, async (p) => {
    const problems = [];
    for (const u of AXE_PAGES) {
      await p.goto(BASE + u);
      if (scheme === 'dark') await p.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
      const r = await new AxeBuilder({ page: p }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze();
      r.violations.forEach((v) => problems.push(`${u} ${v.id} (${v.nodes.length}): ${v.nodes[0].target}`));
    }
    assert.deepEqual(problems, []);
  }));
}
test('axe-core on mobile width', () => withPage({ viewport: { width: 375, height: 800 } }, async (p) => {
  const problems = [];
  for (const u of ['/', '/tools/', '/tools/lovable/']) {
    await p.goto(BASE + u);
    const r = await new AxeBuilder({ page: p }).withTags(['wcag2a', 'wcag2aa', 'wcag22aa']).analyze();
    r.violations.forEach((v) => problems.push(`${u} ${v.id}`));
  }
  assert.deepEqual(problems, []);
}));

test('metadata: unique title, unique description, canonical, OG on every indexable page', async () => {
  const urls = (fs.readFileSync('sitemap.txt', 'utf8').trim().split('\n'));
  const titles = new Set(), descs = new Set(), problems = [];
  for (const u of urls) {
    const html = await (await fetch(BASE + new URL(u).pathname)).text();
    const t = /<title>(.*?)<\/title>/.exec(html)?.[1], d = /<meta name="description" content="(.*?)">/.exec(html)?.[1];
    const c = /<link rel="canonical" href="(.*?)">/.exec(html)?.[1];
    if (!t || titles.has(t)) problems.push('title ' + u); titles.add(t);
    if (!d || descs.has(d)) problems.push('desc ' + u); descs.add(d);
    if (c !== u) problems.push(`canonical ${u} vs ${c}`);
    for (const k of ['og:title', 'og:description', 'og:image', 'og:url', 'twitter:card']) if (!html.includes(`"${k}"`)) problems.push(`${k} ${u}`);
    if (!/<html lang="en-GB">/.test(html)) problems.push('lang ' + u);
    if ((html.match(/<h1[ >]/g) || []).length !== 1) problems.push('h1 ' + u);
  }
  assert.deepEqual(problems.slice(0, 10), []);
});

test('structured data parses and matches visible content', async () => {
  const check = async (path, types) => {
    const html = await (await fetch(BASE + path)).text();
    const blocks = [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)].map((m) => JSON.parse(m[1]));
    const flat = blocks.flatMap((b) => b['@graph'] || [b]).map((b) => b['@type']);
    for (const t of types) assert.ok(flat.includes(t), `${path} missing ${t}: ${flat}`);
    return { html, blocks: blocks.flatMap((b) => b['@graph'] || [b]) };
  };
  await check('/', ['Organization', 'WebSite', 'WebPage']);
  const tp = await check('/tools/lovable/', ['SoftwareApplication', 'BreadcrumbList']);
  const app = tp.blocks.find((b) => b['@type'] === 'SoftwareApplication');
  assert.equal(app.name, 'Lovable'); assert.ok(tp.html.includes('Idea to app in seconds')); assert.equal(app.offers, undefined); assert.equal(app.aggregateRating, undefined);
  const cp = await check('/categories/audio/', ['CollectionPage', 'ItemList']);
  assert.equal(cp.blocks.find((b) => b['@type'] === 'ItemList').numberOfItems, tools.filter((t) => t.categories.includes('audio')).length);
  await check('/learn/bias/', ['Article', 'DefinedTerm']);
});

test('sitemap.xml, sitemap.txt, HTML sitemap and robots.txt are consistent', async () => {
  const xml = await (await fetch(BASE + '/sitemap.xml')).text();
  const locs = [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]);
  assert.ok(locs.length >= tools.length + cats.length + 10, 'count');
  assert.ok(locs.includes('https://ai-nexus.tech/tools/lovable/')); assert.ok(!locs.some((l) => l.includes('?') || l.includes('404')));
  assert.equal(new Set(locs).size, locs.length);
  const txt = (await (await fetch(BASE + '/sitemap.txt')).text()).trim().split('\n');
  assert.deepEqual(txt, locs);
  const robots = await (await fetch(BASE + '/robots.txt')).text();
  assert.match(robots, /Sitemap: https:\/\/ai-nexus\.tech\/sitemap\.xml/);
  const html = await (await fetch(BASE + '/sitemap/')).text();
  for (const l of locs.filter((x) => /\/tools\/[^/]+\/$/.test(x)).slice(0, 20)) assert.ok(html.includes(new URL(l).pathname));
  for (const l of locs) assert.ok(xml.includes(`<loc>${l}</loc><lastmod>`) && /^\d{4}-\d{2}-\d{2}$/.test(new RegExp(`<loc>${l}</loc><lastmod>(.*?)</lastmod>`).exec(xml)?.[1] ?? ''), l);
});

test('llms.txt and llms-full.txt follow the Markdown structure and use absolute canonical URLs', async () => {
  const l = await (await fetch(BASE + '/llms.txt')).text();
  assert.match(l, /^# AI Nexus\n\n> /); assert.ok(l.includes('## Categories'));
  for (const c of cats) assert.ok(l.includes(`https://ai-nexus.tech/categories/${c.slug}/`));
  const full = await (await fetch(BASE + '/llms-full.txt')).text();
  assert.ok(full.startsWith('# AI Nexus: full directory'));
  for (const t of tools) assert.ok(full.includes(`### ${t.name}\n`) && full.includes(`https://ai-nexus.tech/tools/${t.slug}/`), t.name);
  assert.ok(!/localhost|netlify\.app/.test(l + full));
  const data = await (await fetch(BASE + '/data/public/tools.json')).json(); assert.equal(data.count, tools.length);
});

test('redirects from old URLs are permanent and land on live pages', async () => {
  const map = { '/about.html': '/about/', '/credit.html': '/about-this-website/', '/explore': '/learn/', '/tokens': '/learn/tokens/', '/agi.html': '/learn/agi/', '/Development.html': '/categories/development/', '/development': '/categories/development/', '/Robotics.html': '/categories/robotics/', '/index.html': '/' };
  for (const c of cats) map[`/${c.name}.html`] = `/categories/${c.slug}/`;
  for (const [from, to] of Object.entries(map)) {
    const r = await fetch(BASE + from, { redirect: 'manual' });
    assert.equal(r.status, 301, from); assert.equal(new URL(r.headers.get('location'), BASE).pathname, to, from);
    assert.equal((await fetch(BASE + to)).status, 200);
  }
});

test('custom 404 is helpful and has the right status', async () => {
  const r = await fetch(BASE + '/definitely-not-here'); assert.equal(r.status, 404);
  const t = await r.text(); assert.match(t, /Page not found/); assert.match(t, /href="\/tools\/"/); assert.match(t, /noindex/);
});

test('security headers and CSP are present', async () => {
  const r = await fetch(BASE + '/');
  assert.match(r.headers.get('content-security-policy'), /default-src 'self'/);
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff'); assert.ok(r.headers.get('referrer-policy'));
});

test('internal links: every link on every page resolves (crawl from sitemap)', async () => {
  const urls = fs.readFileSync('sitemap.txt', 'utf8').trim().split('\n').map((u) => new URL(u).pathname);
  const seen = new Set(), bad = [];
  for (const path of urls) {
    const html = await (await fetch(BASE + path)).text();
    for (const m of html.matchAll(/(?:href|src)="(\/[^"#?]*)(?:[?#][^"]*)?"/g)) {
      const l = m[1]; if (seen.has(l)) continue; seen.add(l);
      let r = await fetch(BASE + l, { redirect: 'manual' }); if (r.status !== 200) bad.push(`${l} (${r.status}) on ${path}`);
    }
  }
  assert.deepEqual(bad.slice(0, 10), []);
});

test('no third-party requests on page load (privacy, CSP)', () => withPage(desktop, async (p) => {
  const external = []; p.on('request', (r) => { if (!r.url().startsWith(BASE) && !r.url().startsWith('data:')) external.push(r.url()); });
  for (const u of ['/', '/tools/', '/tools/lovable/', '/learn/tokens/']) await p.goto(BASE + u, { waitUntil: 'networkidle' });
  assert.deepEqual(external, []);
}));
