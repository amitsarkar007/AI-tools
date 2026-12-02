// Checks every official website and source URL in data/tools.json.
// A single failed request is reported as "needs review", never as a reason to delete a tool.
// Usage: node scripts/check-links.mjs [--limit N] [--out reports/links.json]
import fs from 'node:fs';
const tools = JSON.parse(fs.readFileSync('data/tools.json', 'utf8'));
const limit = +(process.argv[process.argv.indexOf('--limit') + 1]) || tools.length;
const out = process.argv.includes('--out') ? process.argv[process.argv.indexOf('--out') + 1] : 'reports/links.json';
const results = [];
async function check(t) {
  for (const method of ['HEAD', 'GET']) {
    try {
      const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 15000);
      const r = await fetch(t.website, { method, redirect: 'follow', signal: ctl.signal, headers: { 'user-agent': 'AI-Nexus-link-check/1.0 (+https://ai-nexus.tech/methodology/)' } });
      clearTimeout(timer);
      if (r.status < 400) return { id: t.id, url: t.website, status: r.status, final: r.url, result: 'ok' };
      if (method === 'GET') return { id: t.id, url: t.website, status: r.status, result: [401, 403, 429, 999].includes(r.status) ? 'blocked-or-rate-limited (not evidence the site is gone)' : r.status >= 500 ? 'server-error (temporary?)' : 'client-error (needs review)' };
    } catch (e) { if (method === 'GET') return { id: t.id, url: t.website, result: 'network-error (temporary or blocked; retry later)', error: String(e.cause?.code || e.message) }; }
  }
}
const queue = tools.slice(0, limit); const workers = Array.from({ length: 8 }, async () => { while (queue.length) { const t = queue.shift(); results.push(await check(t)); } });
await Promise.all(workers);
fs.mkdirSync('reports', { recursive: true });
const summary = results.reduce((a, r) => (a[r.result] = (a[r.result] || 0) + 1, a), {});
fs.writeFileSync(out, JSON.stringify({ checked: new Date().toISOString(), summary, results: results.sort((a, b) => a.id.localeCompare(b.id)) }, null, 1));
console.log(summary, '->', out);
