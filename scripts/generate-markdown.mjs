// Builds one Markdown file per public page from the rendered live page, for "Accept: text/markdown" requests.
// Usage (needs Google Chrome and `npm i --no-save cheerio`):
//   ORIGIN=https://example.com OUT=public/md node scripts/generate-markdown.mjs
// Routes come from sitemap.txt / sitemap.xml in the repo. Commit the output. Served by netlify/edge-functions/markdown.ts.
import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import * as cheerio from "cheerio";
const run = promisify(execFile);

const root = process.env.ROOT || path.resolve(import.meta.dirname, "..");
const origin = (process.env.ORIGIN || "").replace(/\/$/, "");
const out = path.join(root, process.env.OUT || "public/md");
const chrome = process.env.CHROME_BIN || "google-chrome";
const budget = process.env.BUDGET || "8000";
if (!origin) throw new Error("Set ORIGIN, e.g. https://example.com");

const find = (names) => names.map((n) => path.join(root, n)).find((p) => fs.existsSync(p));
const sm = find(["public/sitemap.txt", "sitemap.txt", "public/sitemap.xml", "sitemap.xml"]);
let urls = ["/"];
if (sm) {
  const t = fs.readFileSync(sm, "utf8");
  urls = sm.endsWith(".xml") ? [...t.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => m[1]) : t.split("\n").map((l) => l.trim()).filter(Boolean);
}
const routes = [...new Set(urls.map((u) => { try { const x = new URL(u, origin); return x.host === new URL(origin).host ? x.pathname.replace(/(^|\/)index\.html$/, "$1").replace(/\.html$/, "") || "/" : null; } catch { return null; } }).filter(Boolean))];

const clean = (s) => s.replace(/\s+/g, " ").trim();
function md($, el) {
  const parts = [];
  $(el).contents().each((_, n) => {
    if (n.type === "text") { parts.push(n.data.replace(/\s+/g, " ")); return; }
    if (n.type !== "tag") return;
    const t = n.name;
    if (["script", "style", "svg", "noscript", "nav", "button", "iframe", "form", "input", "select", "textarea", "img", "picture", "video"].includes(t)) return;
    if ($(n).attr("aria-hidden") === "true" && !$(n).text().trim()) return;
    const inner = () => md($, n);
    if (/^h[1-6]$/.test(t)) { const s = clean(inner()); if (s) parts.push(`\n\n${"#".repeat(+t[1])} ${s}\n\n`); }
    else if (t === "p") parts.push(`\n\n${clean(inner())}\n\n`);
    else if (t === "li") parts.push(`\n- ${clean(inner())}`);
    else if (t === "ul" || t === "ol") parts.push(`\n${inner()}\n`);
    else if (t === "a") {
      const href = $(n).attr("href"); const s = clean(inner());
      if (!s) return;
      let link = null;
      try { link = href && !href.startsWith("#") && !/^(javascript|tel|mailto):/.test(href) ? new URL(href, origin + "/").href : href && /^(tel|mailto):/.test(href) ? href : null; } catch {}
      parts.push(link ? `[${s}](${link})` : s);
    }
    else if (t === "strong" || t === "b") { const s = clean(inner()); if (s) parts.push(`**${s}**`); }
    else if (t === "em" || t === "i") { const s = clean(inner()); if (s) parts.push(`*${s}*`); }
    else if (t === "br") parts.push("\n");
    else if (t === "blockquote") parts.push(`\n\n> ${clean(inner())}\n\n`);
    else if (t === "tr") parts.push(`\n| ${$(n).children("th,td").map((_, c) => clean(md($, c))).get().join(" | ")} |`);
    else if (t === "table") parts.push(`\n${inner()}\n`);
    else if (["div", "section", "article", "main", "header", "footer", "aside", "details", "summary", "figure", "figcaption", "dl", "dt", "dd"].includes(t)) parts.push(`\n${inner()}\n`);
    else parts.push(` ${inner()} `);
  });
  return parts.join("");
}

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
const index = [];
async function one(route) {
  const url = origin + route;
  let html;
  try { ({ stdout: html } = await run(chrome, ["--headless=new", "--no-sandbox", "--disable-gpu", `--virtual-time-budget=${budget}`, "--dump-dom", url], { maxBuffer: 50e6, timeout: 60000 })); }
  catch (e) { console.log("FAIL", route, e.message.slice(0, 80)); return; }
  const $ = cheerio.load(html);
  const title = clean($("head title").first().text());
  const desc = $('meta[name="description"]').attr("content") || "";
  const main = $("main").length ? $("main").first() : $("body");
  main.find("nav, footer, [role=dialog], [data-radix-popper-content-wrapper]").remove();
  const body = md($, main[0]).replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  const text = `# ${title}\n\nSource: ${url}\n\n${desc ? `> ${desc}\n\n` : ""}${body}\n`;
  const file = path.join(out, route === "/" ? "index.md" : `${route.replace(/^\/|\/$/g, "")}.md`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  index.push({ route, title, desc });
  console.log(route, text.length, "chars");
}
const queue = [...routes];
await Promise.all(Array.from({ length: 5 }, async () => { while (queue.length) await one(queue.shift()); }));
fs.writeFileSync(path.join("/tmp", `md-index-${new URL(origin).host}.json`), JSON.stringify(index.sort((a, b) => a.route.localeCompare(b.route)), null, 1));
