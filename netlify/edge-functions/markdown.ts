// Serves pre-generated Markdown (md/*.md) to clients that ask for it with "Accept: text/markdown".
// Everyone else gets the normal site. Regenerate the files with scripts/generate-markdown.mjs.
import type { Config, Context } from "https://edge.netlify.com";

export default async (request: Request, context: Context) => {
  if (request.method !== "GET" && request.method !== "HEAD") return;
  const accept = request.headers.get("accept") || "";
  // Only when markdown is explicitly requested and ranked ahead of html.
  const md = accept.toLowerCase().indexOf("text/markdown");
  if (md === -1) return;
  const html = accept.toLowerCase().indexOf("text/html");
  if (html !== -1 && html < md) return;

  const url = new URL(request.url);
  let route = url.pathname.replace(/\/+$/, "").replace(/\.(md|html)$/, "").replace(/\/index$/, "");
  if (route === "") route = "/index";
  const target = new URL(`/md${route}.md`, url);
  const res = await fetch(target);
  const type = res.headers.get("content-type") || "";
  if (!res.ok || type.includes("text/html")) return; // no markdown for this path: fall through to the normal page
  const body = await res.text();
  return new Response(request.method === "HEAD" ? null : body, {
    status: 200,
    headers: {
      "content-type": "text/markdown; charset=utf-8",
      "vary": "Accept",
      "x-markdown-tokens": String(Math.ceil(body.length / 4)),
      "cache-control": "public, max-age=0, must-revalidate",
    },
  });
};

export const config: Config = {
  path: "/*",
  excludedPath: ["/md/*", "/assets/*", "/*.png", "/*.jpg", "/*.jpeg", "/*.webp", "/*.gif", "/*.svg", "/*.ico", "/*.js", "/*.css", "/*.txt", "/*.xml", "/*.json", "/*.pdf", "/*.woff", "/*.woff2", "/*.mp3", "/*.mp4"],
};
