// Tiny static server for local review and tests. Honours _redirects (301) and serves 404.html.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.xml': 'application/xml',
  '.txt': 'text/plain; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml' };

function loadRedirects(dir) {
  const f = path.join(dir, '_redirects'); const map = new Map();
  if (fs.existsSync(f)) for (const l of fs.readFileSync(f, 'utf8').split('\n')) {
    const p = l.trim().split(/\s+/); if (p.length >= 3 && !l.startsWith('#')) map.set(p[0], [p[1], +p[2]]);
  }
  return map;
}
function loadHeaders(dir) {
  const f = path.join(dir, '_headers'); const rules = []; let cur = null;
  if (fs.existsSync(f)) for (const l of fs.readFileSync(f, 'utf8').split('\n')) {
    if (!l.trim()) continue;
    if (!l.startsWith(' ')) { cur = { pat: l.trim(), h: {} }; rules.push(cur); }
    else { const i = l.indexOf(':'); cur.h[l.slice(0, i).trim()] = l.slice(i + 1).trim(); }
  }
  return rules;
}
export function createServer(dir = root) {
  const redirects = loadRedirects(dir), rules = loadHeaders(dir);
  return http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x'); let p = decodeURIComponent(u.pathname);
    const r = redirects.get(p);
    if (r) { res.writeHead(r[1], { Location: r[0] + u.search }); return res.end(); }
    let file = path.join(dir, p);
    if (!file.startsWith(dir)) { res.writeHead(403); return res.end(); }
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) {
      if (!p.endsWith('/')) { res.writeHead(301, { Location: p + '/' + u.search }); return res.end(); }
      file = path.join(file, 'index.html');
    }
    const headers = {};
    for (const rule of rules) {
      const pat = rule.pat; if (pat === '/*' || pat === p || (pat.endsWith('/*') && p.startsWith(pat.slice(0, -1)))) Object.assign(headers, rule.h);
    }
    if (!fs.existsSync(file)) {
      const nf = path.join(dir, '404.html');
      res.writeHead(404, { 'Content-Type': TYPES['.html'], ...headers }); return res.end(fs.existsSync(nf) ? fs.readFileSync(nf) : 'Not found');
    }
    const type = headers['Content-Type'] || TYPES[path.extname(file)] || 'application/octet-stream';
    res.writeHead(200, { ...headers, 'Content-Type': type }); fs.createReadStream(file).pipe(res);
  });
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = +process.env.PORT || 4173; const dir = process.env.SITE_DIR ? path.resolve(process.env.SITE_DIR) : root;
  createServer(dir).listen(port, () => console.log('AI Nexus preview on http://localhost:' + port));
}
