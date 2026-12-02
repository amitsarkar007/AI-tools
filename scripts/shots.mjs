import { chromium } from 'playwright-core';
import fs from 'node:fs';
const base = process.env.BASE || 'http://localhost:4173';
const outdir = process.argv[2] || 'docs/screenshots'; fs.mkdirSync(outdir, { recursive: true });
const pages = { home: '/', tools: '/tools/', 'tools-search': '/tools/?q=transcribe', 'category-development': '/categories/development/', 'tool-lovable': '/tools/lovable/', 'learn-tokens': '/learn/tokens/', about: '/about/', categories: '/categories/' };
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
for (const scheme of ['light', 'dark']) for (const [vp, w, h] of [['desktop', 1440, 900], ['mobile', 390, 844]]) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, colorScheme: scheme, deviceScaleFactor: 1 });
  const p = await ctx.newPage();
  for (const [n, u] of Object.entries(pages)) {
    await p.goto(base + u, { waitUntil: 'networkidle' });
    await p.waitForTimeout(250);
    await p.screenshot({ path: `${outdir}/${n}-${vp}-${scheme}.png` });
  }
  await ctx.close();
}
await b.close();
