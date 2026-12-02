#!/usr/bin/env python3
"""AI Nexus static site builder.

Source of truth: data/tools.json, data/categories.json, data/learn.json (+ data/learn/*.html), data/site.json.
Output: static HTML written to the repository root (the existing hosting serves the root), plus
sitemap.xml, sitemap.txt, robots.txt, llms.txt, llms-full.txt, data/public/tools.json, _redirects, _headers.

Usage:  python3 build.py            build everything (validates first, fails on errors)
        python3 build.py --check    validate data only
"""
import json, os, re, sys, shutil, html, datetime
from urllib.parse import urlparse

ROOT = os.path.dirname(os.path.abspath(__file__))
os.chdir(ROOT)
SITE = "https://ai-nexus.tech"
BUILD_DATE = os.environ.get("NEXUS_BUILD_DATE") or datetime.date.today().isoformat()
esc = lambda s: html.escape(str(s), quote=True)

# ------------------------------------------------------------------ data + validation
def load(p):
    with open(p, encoding="utf-8") as f:
        return json.load(f)

tools = load("data/tools.json")
cats = load("data/categories.json")
learn = load("data/learn.json")
cat_by = {c["slug"]: c for c in cats}
tool_by = {}

def validate():
    errors, warns = [], []
    ids, slugs, urls, names = set(), set(), {}, {}
    today = datetime.date.today().isoformat()
    for t in tools:
        for k in ("id", "slug", "name", "description", "website", "categories"):
            if not t.get(k):
                errors.append(f"{t.get('id') or t.get('name')}: missing required field {k}")
        if t["id"] in ids: errors.append(f"duplicate id {t['id']}")
        ids.add(t["id"])
        if t["slug"] in slugs: errors.append(f"duplicate slug {t['slug']}")
        slugs.add(t["slug"])
        if not re.fullmatch(r"[a-z0-9]+(-[a-z0-9]+)*", t["slug"]): errors.append(f"bad slug {t['slug']}")
        u = urlparse(t["website"])
        if u.scheme not in ("http", "https") or not u.netloc: errors.append(f"{t['id']}: invalid website URL {t['website']}")
        for c in t["categories"]:
            if c not in cat_by: errors.append(f"{t['id']}: unknown category {c}")
        key = (u.netloc.lower().removeprefix("www."), u.path.rstrip("/"))
        if key in urls: warns.append(f"possible duplicate website: {t['id']} and {urls[key]}")
        urls[key] = t["id"]
        nk = re.sub(r"[^a-z0-9]", "", t["name"].lower())
        if nk in names: warns.append(f"possible duplicate name: {t['id']} and {names[nk]}")
        names[nk] = t["id"]
        for f in ("dateAdded", "lastVerified"):
            v = t.get(f)
            if v:
                try: datetime.date.fromisoformat(v)
                except ValueError: errors.append(f"{t['id']}: bad {f} {v}")
                else:
                    if v > today: errors.append(f"{t['id']}: {f} in the future")
        if t.get("lastVerified") and t.get("dateAdded") and t["lastVerified"] < t["dateAdded"]:
            errors.append(f"{t['id']}: lastVerified before dateAdded")
        if t.get("pricingModel") not in (None, "free", "freemium", "paid", "open-source"):
            errors.append(f"{t['id']}: bad pricingModel")
        if t.get("screenshot") and not os.path.exists("images/" + t["screenshot"]):
            errors.append(f"{t['id']}: screenshot missing images/{t['screenshot']}")
        for s in t.get("sources", []):
            if urlparse(s).scheme not in ("http", "https"): errors.append(f"{t['id']}: bad source URL")
    for c in cats:
        for r in c.get("related", []):
            if r not in cat_by: errors.append(f"category {c['slug']}: unknown related {r}")
    for a in learn:
        for r in a.get("relatedCategories", []):
            if r not in cat_by: errors.append(f"learn {a['slug']}: unknown category {r}")
        if not os.path.exists(f"data/learn/{a['slug']}.html"): errors.append(f"learn {a['slug']}: missing body")
    for e in errors: print("ERROR", e)
    for w in warns: print("WARN ", w)
    print(f"validated {len(tools)} tools, {len(cats)} categories, {len(learn)} articles: {len(errors)} errors, {len(warns)} warnings")
    return errors

if "--check" in sys.argv:
    sys.exit(1 if validate() else 0)
if validate():
    sys.exit(1)

for i, t in enumerate(tools):
    t["order"] = i
    tool_by[t["id"]] = t
for c in cats:
    c["tools"] = sorted([t for t in tools if c["slug"] in t["categories"]], key=lambda t: t["name"].lower())
    c["count"] = len(c["tools"])
tools_az = sorted(tools, key=lambda t: t["name"].lower())
recent = sorted(tools, key=lambda t: (t.get("dateAdded") or "", t["order"]), reverse=True)

# ------------------------------------------------------------------ generated-output cleanup
GENERATED_DIRS = ["tools", "categories", "learn", "about", "methodology", "about-this-website", "privacy", "sitemap"]
OLD_PAGES = ["index.html", "about.html", "credit.html", "explore.html", "agi.html", "bias.html", "tokens.html"] + [c["name"] + ".html" for c in cats]
for d in GENERATED_DIRS:
    shutil.rmtree(d, ignore_errors=True)

def write(path, content):
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        f.write(content)

# ------------------------------------------------------------------ thumbnails
def make_images():
    from PIL import Image
    os.makedirs("assets/img/t", exist_ok=True)
    os.makedirs("assets/img/l", exist_ok=True)
    made = 0
    for t in tools:
        if not t.get("screenshot"): continue
        src = "images/" + t["screenshot"]
        for folder, w, h, q in (("t", 480, 300, 70), ("l", 960, 600, 74)):
            out = f"assets/img/{folder}/{t['slug']}.webp"
            if os.path.exists(out) and os.path.getmtime(out) >= os.path.getmtime(src): continue
            im = Image.open(src).convert("RGB")
            iw, ih = im.size
            target = w / h
            if iw / ih > target:       # too wide: crop sides
                nw = int(ih * target); x = (iw - nw) // 2; im = im.crop((x, 0, x + nw, ih))
            else:                      # too tall: keep the top
                im = im.crop((0, 0, iw, int(iw / target)))
            im = im.resize((w, h), Image.LANCZOS)
            im.save(out, "WEBP", quality=q, method=6)
            made += 1
    # brand assets from the existing logo (images/favicon.png)
    logo = Image.open("images/favicon.png").convert("RGBA")
    os.makedirs("assets/img", exist_ok=True)
    for name, size in (("logo-72.webp", 72), ("logo-192.png", 192), ("apple-touch-icon.png", 180), ("favicon-32.png", 32)):
        out = "assets/img/" + name
        if os.path.exists(out): continue
        im = logo.resize((size, size), Image.LANCZOS)
        im.save(out, "WEBP" if name.endswith("webp") else "PNG", **({"quality": 85} if name.endswith("webp") else {}))
    if not os.path.exists("assets/img/og-default.png"):
        from PIL import ImageDraw, ImageFont
        W, H = 1200, 630
        og = Image.new("RGB", (W, H), (19, 35, 64))
        l = logo.resize((220, 220), Image.LANCZOS)
        og.paste(l, (90, 205), l)
        d = ImageDraw.Draw(og)
        def font(sz, bold=False):
            for p in ("/usr/share/fonts/truetype/dejavu/DejaVuSans%s.ttf" % ("-Bold" if bold else ""),):
                if os.path.exists(p): return ImageFont.truetype(p, sz)
            return ImageFont.load_default()
        d.text((350, 215), "AI Nexus", font=font(84, True), fill=(237, 242, 247))
        d.text((350, 330), "Discover the right AI tool.", font=font(40), fill=(144, 205, 244))
        d.text((350, 400), f"{len(tools)} AI tools in {len(cats)} categories", font=font(30), fill=(160, 174, 192))
        og.save("assets/img/og-default.png", optimize=True)
    return made

# ------------------------------------------------------------------ layout helpers
NAV = [("Discover", "/", "home"), ("Categories", "/categories/", "categories"), ("All tools", "/tools/", "tools"),
       ("Learn", "/learn/", "learn"), ("About", "/about/", "about")]
SOCIAL = [("LinkedIn", "https://linkedin.com/in/amitsarkar007"), ("X", "https://x.com/amit_Sarkar007"), ("GitHub", "https://github.com/amitsarkar007")]
sitemap_pages = []   # (path, lastmod)

def abs_url(path): return SITE + path

def jsonld(*objs):
    return "".join('<script type="application/ld+json">' + json.dumps(o, ensure_ascii=False).replace("</", "<\\/") + "</script>\n" for o in objs)

def breadcrumbs_ld(trail):
    return {"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [
        {"@type": "ListItem", "position": i + 1, "name": n, "item": abs_url(p)} for i, (n, p) in enumerate(trail)]}

def crumbs_html(trail):
    items = []
    for i, (n, p) in enumerate(trail):
        if i == len(trail) - 1: items.append(f'<li aria-current="page">{esc(n)}</li>')
        else: items.append(f'<li><a href="{p}">{esc(n)}</a></li>')
    return '<nav class="crumbs" aria-label="Breadcrumb"><ol>' + "".join(items) + "</ol></nav>"

def page(path, title, desc, body, active="", extra_ld=(), og_image=None, page_id="", noindex=False, lastmod=None, in_sitemap=True, og_type="website", scripts=True, trail=None):
    canon = abs_url(path)
    img = og_image or "/assets/img/og-default.png"
    full_title = title if title.startswith("AI Nexus") else f"{title} | AI Nexus"
    nav = "".join(f'<a href="{h}"' + (' aria-current="page"' if k == active else "") + f">{l}</a>" for l, h, k in NAV)
    ld = list(extra_ld)
    if trail: ld.append(breadcrumbs_ld(trail))
    head = f"""<!DOCTYPE html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{esc(full_title)}</title>
<meta name="description" content="{esc(desc)}">
<link rel="canonical" href="{canon}">
{'<meta name="robots" content="noindex">' if noindex else ''}
<meta name="author" content="Amit Sarkar">
<meta name="theme-color" content="#132340">
<meta property="og:site_name" content="AI Nexus">
<meta property="og:locale" content="en_GB">
<meta property="og:type" content="{og_type}">
<meta property="og:title" content="{esc(full_title)}">
<meta property="og:description" content="{esc(desc)}">
<meta property="og:url" content="{canon}">
<meta property="og:image" content="{SITE}{img}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:creator" content="@amit_Sarkar007">
<meta name="twitter:title" content="{esc(full_title)}">
<meta name="twitter:description" content="{esc(desc)}">
<meta name="twitter:image" content="{SITE}{img}">
<link rel="icon" type="image/png" sizes="32x32" href="/assets/img/favicon-32.png">
<link rel="apple-touch-icon" href="/assets/img/apple-touch-icon.png">
<link rel="alternate" type="text/markdown" href="/llms.txt" title="llms.txt">
<link rel="stylesheet" href="/assets/style.css?v={BUILD_DATE}">
<script src="/assets/theme-init.js"></script>
{jsonld(*ld)}</head>
"""
    body_html = f"""<body data-page="{page_id}">
<a class="skip-link" href="#main">Skip to main content</a>
<header class="site-header">
  <div class="header-inner">
    <a class="brand" href="/"><img src="/assets/img/logo-72.webp" width="36" height="36" alt="" aria-hidden="true"><span>AI Nexus</span></a>
    <nav class="nav" id="site-nav" aria-label="Main">{nav}</nav>
    <div class="header-tools">
      <button class="btn" id="theme-toggle" type="button" aria-label="Theme: system. Select to change."><span aria-hidden="true">&#9680;</span><span class="theme-label">Auto</span></button>
      <button class="btn menu-toggle" id="menu-toggle" type="button" aria-expanded="false" aria-controls="site-nav">Menu</button>
    </div>
  </div>
</header>
<main id="main" tabindex="-1">
{body}
</main>
<div id="live-status" class="visually-hidden" role="status" aria-live="polite"></div>
<footer class="site-footer">
  <div class="footer-inner">
    <div><h2>AI Nexus</h2><p class="muted">A hand-maintained directory of AI tools, with plain-English explainers.</p></div>
    <nav aria-label="Explore"><h2>Explore</h2><ul><li><a href="/tools/">All tools</a></li><li><a href="/categories/">Categories</a></li><li><a href="/learn/">Learn about AI</a></li></ul></nav>
    <nav aria-label="About this website"><h2>About</h2><ul><li><a href="/about/">About AI Nexus</a></li><li><a href="/methodology/">Methodology</a></li><li><a href="/about-this-website/">About this website</a></li><li><a href="/privacy/">Privacy</a></li><li><a href="/sitemap/">Sitemap</a></li></ul></nav>
    <nav aria-label="Elsewhere"><h2>Elsewhere</h2><ul>{''.join(f'<li><a href="{u}" rel="noopener noreferrer" target="_blank">{n}<span class="visually-hidden"> (opens in a new tab)</span></a></li>' for n, u in SOCIAL)}</ul></nav>
  </div>
  <p class="footer-bottom">&copy; AI Nexus 2026. Website designed by <a href="https://a2js.tech" rel="noopener noreferrer" target="_blank">A2JS Technologies<span class="visually-hidden"> (opens in a new tab)</span></a>.</p>
</footer>
{'<script src="/assets/search.js" defer></script><script src="/assets/app.js" defer></script>' if scripts else ''}
</body>
</html>
"""
    out = path.rstrip("/") + "/index.html" if path.endswith("/") else path
    write(out.lstrip("/"), head + body_html)
    if in_sitemap and not noindex:
        sitemap_pages.append((path, lastmod or BUILD_DATE))

def thumb(t, lazy=True, eager=False):
    if t.get("screenshot"):
        return (f'<img src="/assets/img/t/{t["slug"]}.webp" width="480" height="300" alt="" '
                + ('loading="eager" fetchpriority="high"' if eager else 'loading="lazy" decoding="async"') + ">")
    return f'<span class="thumb-fallback" aria-hidden="true">{esc(t["name"][:1].upper())}</span>'

def card(t, tag="li"):
    cat_tags = "".join(f'<a class="tag" href="/categories/{c}/">{esc(cat_by[c]["name"])}</a>' for c in t["categories"])
    pricing = ""
    if t.get("pricingModel"):
        pricing = f'<span class="tag">{esc({"free":"Free","freemium":"Freemium","paid":"Paid","open-source":"Open source"}[t["pricingModel"]])}</span>'
    return (f'<{tag} class="card" data-id="{t["id"]}" data-name="{esc(t["name"])}" data-desc="{esc(t["description"])}" '
            f'data-cats="{"|".join(t["categories"])}" data-added="{t.get("dateAdded") or ""}" data-order="{t["order"]}">'
            f'<div class="card-thumb">{thumb(t)}</div><div class="card-body">'
            f'<h3><a class="card-name" href="/tools/{t["slug"]}/">{esc(t["name"])}</a></h3>'
            f'<p class="card-desc">{esc(t["description"])}</p>'
            f'<div class="card-meta">{cat_tags}{pricing}</div>'
            f'<div class="card-actions"><a class="link-ext" href="{esc(t["website"])}" rel="noopener noreferrer" target="_blank">Visit site<span class="visually-hidden">: {esc(t["name"])} official website (opens in a new tab)</span> &#8599;</a>'
            f'<button class="save-btn" type="button" data-id="{t["id"]}" data-name="{esc(t["name"])}" aria-pressed="false" aria-label="Save {esc(t["name"])}"><span aria-hidden="true">&#9734;</span><span class="save-text">Save</span></button></div>'
            f'</div></{tag}>')

def search_form(action="/tools/", value="", cls="searchbar", input_id="hero-q", label="Search AI tools"):
    return (f'<form class="{cls}" role="search" action="{action}" method="get"><label class="visually-hidden" for="{input_id}">{label}</label>'
            f'<input id="{input_id}" type="search" name="q" value="{esc(value)}" placeholder="Search by name, use or category, for example &quot;transcribe&quot;" autocomplete="off" enterkeyhint="search">'
            f'<button class="btn btn-primary" type="submit">Search</button></form>')

def item_list_ld(name, ts, url):
    return {"@context": "https://schema.org", "@type": "ItemList", "name": name, "numberOfItems": len(ts),
            "itemListElement": [{"@type": "ListItem", "position": i + 1, "name": t["name"], "url": abs_url(f"/tools/{t['slug']}/")} for i, t in enumerate(ts)]}

ORG = {"@type": "Organization", "@id": SITE + "/#org", "name": "AI Nexus", "url": SITE + "/", "logo": SITE + "/assets/img/logo-192.png",
       "founder": {"@type": "Person", "name": "Amit Sarkar"},
       "sameAs": [u for _, u in SOCIAL]}
WEBSITE = {"@type": "WebSite", "@id": SITE + "/#website", "url": SITE + "/", "name": "AI Nexus", "inLanguage": "en-GB", "publisher": {"@id": SITE + "/#org"},
           "potentialAction": {"@type": "SearchAction", "target": {"@type": "EntryPoint", "urlTemplate": SITE + "/tools/?q={search_term_string}"}, "query-input": "required name=search_term_string"}}

latest_date = max((t.get("dateAdded") or "") for t in tools) or BUILD_DATE

# ------------------------------------------------------------------ home
def build_home():
    top = sorted(cats, key=lambda c: -c["count"])[:6]
    chips = "".join(f'<li><a href="/categories/{c["slug"]}/">{esc(c["name"])} <span class="muted">&nbsp;{c["count"]}</span></a></li>' for c in top)
    rec = "".join(card(t) for t in recent[:8])
    catcards = "".join(f'<li class="cat-card"><a href="/categories/{c["slug"]}/"><strong><span>{esc(c["name"])}</span><span class="count">{c["count"]}</span></strong><span class="d">{esc(c["description"][:90].rsplit(" ",1)[0] if len(c["description"])>90 else c["description"])}{"&hellip;" if len(c["description"])>90 else ""}</span></a></li>' for c in cats)
    learncards = "".join(f'<li class="learn-card"><a href="/learn/{a["slug"]}/"><strong>{esc(a["title"])}</strong><span>{esc(a["summary"])}</span></a></li>' for a in learn)
    body = f"""<section class="hero" aria-labelledby="h1">
  <div class="hero-brand"><img src="/assets/img/logo-72.webp" width="44" height="44" alt="AI Nexus logo"><span>AI Nexus</span></div>
  <h1 id="h1">Discover the right AI tool.</h1>
  <p class="lead">Explore {len(tools)} artificial intelligence tools for work, creativity, learning and everyday life.</p>
  {search_form()}
  <ul class="chips" aria-label="Popular categories">{chips}<li><a href="/tools/">All {len(tools)} tools &rarr;</a></li></ul>
</section>
<section class="section" aria-labelledby="recent-h"><div class="section-head"><h2 id="recent-h">Recently added</h2><a href="/tools/?sort=recent">See all by date added</a></div>
<p class="muted">Ordered by the date each tool was first added to the AI Nexus data file. These are not rankings.</p>
<ul class="grid">{rec}</ul></section>
<section class="section" aria-labelledby="cat-h"><div class="section-head"><h2 id="cat-h">Browse categories</h2><a href="/categories/">All categories</a></div>
<ul class="cat-grid">{catcards}</ul></section>
<section class="section" aria-labelledby="learn-h"><div class="section-head"><h2 id="learn-h">Learn about AI</h2><a href="/learn/">All explainers</a></div>
<ul class="learn-grid">{learncards}</ul></section>"""
    page("/", "AI Nexus: Discover the right AI tool", f"Search and browse {len(tools)} AI tools across {len(cats)} categories, with plain-English explainers on tokens, AGI and AI bias.",
         body, active="home", page_id="home", lastmod=latest_date,
         extra_ld=[{"@context": "https://schema.org", "@graph": [ORG, WEBSITE, {"@type": "WebPage", "@id": SITE + "/#webpage", "url": SITE + "/", "name": "AI Nexus: Discover the right AI tool", "isPartOf": {"@id": SITE + "/#website"}, "inLanguage": "en-GB"}]}])

# ------------------------------------------------------------------ tools directory
def directory_controls(scope=None):
    cat_boxes = "".join(f'<li><label><input type="checkbox" name="category" value="{c["slug"]}"><span>{esc(c["name"])} <span class="muted">({c["count"]})</span></span></label></li>' for c in cats) if not scope else ""
    filters = ""
    if not scope:
        filters = f"""<details class="filters js-only" id="filters"><summary>Filter by category<span id="filter-badge"></span></summary>
<fieldset class="filter-fieldset"><legend class="visually-hidden">Categories</legend><ul class="filter-list">{cat_boxes}
<li><label><input type="checkbox" id="saved-only" name="saved" value="1"><span>Saved on this device (<span id="saved-count">0</span>)</span></label></li></ul></fieldset></details>"""
    else:
        filters = '<div class="js-only"><label class="visually-hidden" for="saved-only">Saved only</label><input type="checkbox" id="saved-only" hidden></div><span id="saved-count" hidden>0</span>'
    sort_opts = ('<option value="">Relevance (when searching), otherwise A to Z</option><option value="az">Name, A to Z</option><option value="za">Name, Z to A</option><option value="recent">Recently added</option>')
    return f"""<div class="controls js-only"><form id="directory-form" role="search" action="#" method="get">
  <div class="field"><label for="q">Search {'this category' if scope else 'all tools'}</label>
  <input id="q" type="search" name="q" placeholder="Name, description or use, for example &quot;transcribe&quot;" autocomplete="off" class="q-input"></div>
  <div class="controls-row"><div class="field"><label for="sort">Sort by</label><select id="sort" name="sort">{sort_opts}</select></div>
  <button type="button" class="btn reset-filters" hidden>Reset search and filters</button></div>
  {filters}
</form></div>"""

def build_tools_index():
    body = f"""{crumbs_html([("Home", "/"), ("All tools", "/tools/")])}
<h1>All AI tools</h1>
<p class="muted">{len(tools)} tools in {len(cats)} categories. Search by name, description or category. Results update as you type and the address bar keeps your search so you can share it.</p>
<div class="noscript-note no-js-only" role="note">Search and filters need JavaScript. The full list below works without it, and every category has its own page: <a href="/categories/">browse categories</a>.</div>
{directory_controls()}
<div class="status-line"><span id="result-count" class="js-only">{len(tools)} tools</span><span class="no-js-only">{len(tools)} tools, A to Z</span></div>
<div id="empty-state" class="empty" hidden><h2>No tools match that search</h2><p>Try fewer words, a category name such as &ldquo;audio&rdquo;, or a different spelling.</p><button type="button" class="btn reset-filters">Reset search and filters</button></div>
<ul class="grid" id="tool-grid">{"".join(card(t) for t in tools_az)}</ul>"""
    page("/tools/", "All AI tools", f"Browse and search all {len(tools)} AI tools in the AI Nexus directory by name, description and category.", body, active="tools", page_id="tools",
         lastmod=latest_date, trail=[("Home", "/"), ("All tools", "/tools/")],
         extra_ld=[{"@context": "https://schema.org", "@type": "CollectionPage", "name": "All AI tools", "url": abs_url("/tools/"), "isPartOf": {"@id": SITE + "/#website"}, "inLanguage": "en-GB"}, item_list_ld("All AI tools", tools_az, "/tools/")])

# ------------------------------------------------------------------ categories
def build_categories():
    cards_ = "".join(f'<li class="cat-card"><a href="/categories/{c["slug"]}/"><strong><span>{esc(c["name"])}</span><span class="count">{c["count"]}</span></strong><span class="d">{esc(c["description"])}</span></a></li>' for c in cats)
    page("/categories/", "AI tool categories", f"Browse AI tools by category: {', '.join(c['name'] for c in cats[:5])} and more. {len(cats)} categories, {len(tools)} tools.",
         f"""{crumbs_html([("Home", "/"), ("Categories", "/categories/")])}<h1>Categories</h1><p class="muted">Tool counts are calculated from the directory data.</p><ul class="cat-grid">{cards_}</ul>""",
         active="categories", page_id="categories", lastmod=latest_date, trail=[("Home", "/"), ("Categories", "/categories/")],
         extra_ld=[{"@context": "https://schema.org", "@type": "CollectionPage", "name": "AI tool categories", "url": abs_url("/categories/")}])
    for c in cats:
        rel = "".join(f'<li><a href="/categories/{r}/">{esc(cat_by[r]["name"])} <span class="muted">&nbsp;{cat_by[r]["count"]}</span></a></li>' for r in c["related"])
        art = [a for a in learn if c["slug"] in a.get("relatedCategories", [])]
        art_html = ""
        if art:
            art_html = f'<section class="section"><h2>Learn more</h2><ul class="learn-grid">' + "".join(f'<li class="learn-card"><a href="/learn/{a["slug"]}/"><strong>{esc(a["title"])}</strong><span>{esc(a["summary"])}</span></a></li>' for a in art) + "</ul></section>"
        d = max((t.get("dateAdded") or "") for t in c["tools"])
        body = f"""{crumbs_html([("Home", "/"), ("Categories", "/categories/"), (c["name"], f"/categories/{c['slug']}/")])}
<h1>{esc(c["name"])} AI tools</h1>
<p>{esc(c["description"])}</p>
<p class="muted">{c["count"]} {"tool" if c["count"]==1 else "tools"} in this category.</p>
{directory_controls(scope=c["slug"])}
<div class="status-line"><span id="result-count" class="js-only">{c["count"]} tools</span></div>
<div id="empty-state" class="empty" hidden><h2>No tools match that search</h2><button type="button" class="btn reset-filters">Reset search</button></div>
<ul class="grid" id="tool-grid" data-scope="{c["slug"]}">{"".join(card(t) for t in c["tools"])}</ul>
<section class="section"><h2>Related categories</h2><ul class="chips">{rel}</ul></section>{art_html}"""
        page(f"/categories/{c['slug']}/", f"{c['name']} AI tools", f"{c['description']} {c['count']} {'tool' if c['count']==1 else 'tools'} listed on AI Nexus.", body, active="categories", page_id="tools",
             lastmod=d or BUILD_DATE, trail=[("Home", "/"), ("Categories", "/categories/"), (c["name"], f"/categories/{c['slug']}/")],
             extra_ld=[{"@context": "https://schema.org", "@type": "CollectionPage", "name": f"{c['name']} AI tools", "url": abs_url(f"/categories/{c['slug']}/"), "description": c["description"], "isPartOf": {"@id": SITE + "/#website"}, "inLanguage": "en-GB"}, item_list_ld(f"{c['name']} AI tools", c["tools"], "")])

# ------------------------------------------------------------------ tool pages
def build_tool_pages():
    for t in tools:
        cn = [cat_by[c] for c in t["categories"]]
        primary = cn[0]
        peers = primary["tools"]
        idx = [x["id"] for x in peers].index(t["id"])
        related = [peers[(idx + k) % len(peers)] for k in range(1, min(6, len(peers) - 1) + 1)]
        host = urlparse(t["website"]).netloc.removeprefix("www.")
        facts = [
            ("Categories", ", ".join(f'<a href="/categories/{c["slug"]}/">{esc(c["name"])}</a>' for c in cn)),
            ("Official website", f'<a href="{esc(t["website"])}" rel="noopener noreferrer" target="_blank">{esc(host)}<span class="visually-hidden"> (opens in a new tab)</span> &#8599;</a>'),
            ("Pricing", esc({"free": "Free", "freemium": "Freemium", "paid": "Paid", "open-source": "Open source"}[t["pricingModel"]]) if t.get("pricingModel") else 'Unknown. AI Nexus has not recorded or verified pricing. Check the official website.'),
            ("Supported platforms", ", ".join(esc(p) for p in t["platforms"]) if t.get("platforms") else "Not recorded"),
            ("Added to AI Nexus", esc(t["dateAdded"]) + " (from the data file's history)" if t.get("dateAdded") else "Not recorded"),
            ("Last verified", esc(t["lastVerified"]) if t.get("lastVerified") else "Not yet verified"),
        ]
        if t.get("documentation"): facts.insert(2, ("Documentation", f'<a href="{esc(t["documentation"])}" rel="noopener noreferrer" target="_blank">{esc(t["documentation"])}</a>'))
        dl = "".join(f"<dt>{k}</dt><dd>{v}</dd>" for k, v in facts)
        shot = ""
        if t.get("screenshot"):
            shot = (f'<figure class="shot"><img src="/assets/img/l/{t["slug"]}.webp" width="960" height="600" loading="eager" fetchpriority="high" alt="Screenshot of the {esc(t["name"])} website">'
                    f'<figcaption>Screenshot of the {esc(t["name"])} website, captured for AI Nexus. The capture date was not recorded, so the site may look different now.</figcaption></figure>')
        rel_html = "".join(card(r) for r in related)
        body = f"""{crumbs_html([("Home", "/"), ("All tools", "/tools/"), (t["name"], f"/tools/{t['slug']}/")])}
<h1>{esc(t["name"])}</h1>
<p class="lead muted">{esc(t["description"])}</p>
<div class="detail-actions"><a class="btn btn-primary" href="{esc(t["website"])}" rel="noopener noreferrer" target="_blank">Visit {esc(t["name"])}<span class="visually-hidden"> official website (opens in a new tab)</span> &#8599;</a>
<button class="save-btn" type="button" data-id="{t["id"]}" data-name="{esc(t["name"])}" aria-pressed="false" aria-label="Save {esc(t["name"])}"><span aria-hidden="true">&#9734;</span><span class="save-text">Save</span></button></div>
<div class="detail">
<div>{shot}</div>
<aside class="panel" aria-labelledby="facts-h"><h2 id="facts-h">At a glance</h2><dl class="facts">{dl}</dl>
<p class="muted small note-top">The summary above is the short description held in the AI Nexus directory. It has not been independently verified, and AI Nexus does not rate, rank or review tools. <a href="/methodology/">How the directory works</a>.</p></aside>
</div>
<section class="section" aria-labelledby="rel-h"><h2 id="rel-h">More {esc(primary["name"])} tools</h2><ul class="grid">{rel_html}</ul>
<p><a href="/categories/{primary["slug"]}/">See all {primary["count"]} {esc(primary["name"])} tools</a></p></section>"""
        sw = {"@context": "https://schema.org", "@type": "SoftwareApplication", "name": t["name"], "description": t["description"],
              "url": t["website"], "applicationCategory": primary["name"] + " AI tool",
              "mainEntityOfPage": abs_url(f"/tools/{t['slug']}/")}
        if t.get("screenshot"): sw["screenshot"] = SITE + f"/assets/img/l/{t['slug']}.webp"
        og = f"/assets/img/l/{t['slug']}.webp" if t.get("screenshot") else None
        page(f"/tools/{t['slug']}/", f"{t['name']}: {primary['name']} AI tool", f"{t['name']}: {t['description'].rstrip('.')}. Listed in {', '.join(c['name'] for c in cn)} on AI Nexus.", body, active="tools",
             page_id="tool", lastmod=t.get("dateAdded") or BUILD_DATE, og_image=og, trail=[("Home", "/"), ("All tools", "/tools/"), (t["name"], f"/tools/{t['slug']}/")], extra_ld=[sw])

# ------------------------------------------------------------------ learn
def build_learn():
    cards_ = "".join(f'<li class="learn-card"><a href="/learn/{a["slug"]}/"><strong>{esc(a["title"])}</strong><span>{esc(a["summary"])}</span></a></li>' for a in learn)
    page("/learn/", "Learn about AI", "Plain-English explainers on AI tokens, artificial general intelligence and bias in AI.",
         f"""{crumbs_html([("Home", "/"), ("Learn", "/learn/")])}<h1>Learn about AI</h1><p class="muted">Short explainers on key ideas behind the tools in the directory.</p><ul class="learn-grid">{cards_}</ul>""",
         active="learn", page_id="learn", lastmod=max(a["updated"] for a in learn), trail=[("Home", "/"), ("Learn", "/learn/")],
         extra_ld=[{"@context": "https://schema.org", "@type": "CollectionPage", "name": "Learn about AI", "url": abs_url("/learn/")}])
    for a in learn:
        bodyhtml = open(f"data/learn/{a['slug']}.html", encoding="utf-8").read()
        rel_art = "".join(f'<li><a href="/learn/{x["slug"]}/">{esc(x["title"])}</a></li>' for x in learn if x["slug"] in a.get("relatedArticles", []))
        rel_cat = "".join(f'<li><a href="/categories/{c}/">{esc(cat_by[c]["name"])} tools</a></li>' for c in a.get("relatedCategories", []))
        srcs = "".join(f'<li><a href="{esc(u)}" rel="noopener noreferrer" target="_blank">{esc(n)}</a></li>' for n, u in a.get("sources", []))
        src_html = f'<h2>Sources and further reading</h2><ul>{srcs}</ul>' if srcs else '<h2>Sources</h2><p>This explainer does not yet cite external sources.</p>'
        body = f"""{crumbs_html([("Home", "/"), ("Learn", "/learn/"), (a["title"], f"/learn/{a['slug']}/")])}
<article class="prose"><h1>{esc(a["title"])}</h1><p class="muted">Last updated {a["updated"]}.</p>
{bodyhtml}
{src_html}
<h2>Related</h2><ul>{rel_art}{rel_cat}</ul></article>"""
        ld = {"@context": "https://schema.org", "@type": "Article", "headline": a["title"], "description": a["summary"], "dateModified": a["updated"],
              "author": {"@type": "Person", "name": "Amit Sarkar"}, "publisher": {"@id": SITE + "/#org"}, "inLanguage": "en-GB", "mainEntityOfPage": abs_url(f"/learn/{a['slug']}/")}
        dt = {"@context": "https://schema.org", "@type": "DefinedTerm", "name": a["term"], "description": a["definition"], "inDefinedTermSet": abs_url("/learn/")}
        page(f"/learn/{a['slug']}/", a["title"], a["summary"], body, active="learn", page_id="learn-article", lastmod=a["updated"], og_type="article",
             trail=[("Home", "/"), ("Learn", "/learn/"), (a["title"], f"/learn/{a['slug']}/")], extra_ld=[ld, dt], scripts=True)

# ------------------------------------------------------------------ static info pages
def build_info():
    about = f"""{crumbs_html([("Home", "/"), ("About", "/about/")])}
<div class="prose"><h1>About AI Nexus</h1>
<div class="founder"><img class="avatar" src="/assets/img/amit-sarkar.webp" width="144" height="144" alt="Amit Sarkar">
<div><h2 class="no-top">Amit Sarkar, founder</h2>
<p>Amit Sarkar is the person behind <strong>AI Nexus</strong>, a platform dedicated to showcasing innovative AI tools available online.</p>
<p>With expertise in software engineering, AI and automation, Amit aims to bridge the gap between AI innovations and the people who could use them.</p></div></div>
<h2>Inspiration</h2><p>AI is changing many industries, but finding the right AI tool can be overwhelming. AI Nexus was created to simplify this by categorising and showcasing AI-powered tools.</p>
<h2>Vision</h2><p>AI Nexus is committed to making AI accessible to everyone: developers, businesses and creatives. The aim is to be a go-to place for discovering AI tools.</p>
<h2>How the directory works</h2>
<ul><li>The directory currently lists {len(tools)} tools in {len(cats)} categories, held in one data file that is edited by hand.</li>
<li>Tool counts, category pages and search results are calculated from that file. Nothing is counted manually.</li>
<li>Pricing is not recorded, so every tool shows &ldquo;Unknown&rdquo; until it is verified against an official source.</li>
<li>AI Nexus does not rate, rank or review tools, and it has no popularity data.</li>
</ul>
<p>Read the full <a href="/methodology/">methodology</a>, including what is and is not verified.</p>
<h2>Reporting a correction</h2><p>If a tool is missing, has the wrong description or link, or should be removed, message Amit on <a href="https://linkedin.com/in/amitsarkar007" rel="noopener noreferrer" target="_blank">LinkedIn</a>, <a href="https://x.com/amit_Sarkar007" rel="noopener noreferrer" target="_blank">X</a> or <a href="https://github.com/amitsarkar007" rel="noopener noreferrer" target="_blank">GitHub</a>.</p>
<h2>Affiliate links and sponsorship</h2><p>AI Nexus does not currently include affiliate links or sponsored listings. Links to tools go to each tool's own website. If that ever changes, it will be stated here and on the affected listings.</p></div>"""
    page("/about/", "About AI Nexus", "About AI Nexus, a hand-maintained directory of AI tools, and its founder Amit Sarkar.", about, active="about", page_id="about", lastmod=BUILD_DATE,
         trail=[("Home", "/"), ("About", "/about/")], extra_ld=[{"@context": "https://schema.org", "@type": "AboutPage", "name": "About AI Nexus", "url": abs_url("/about/"), "about": {"@id": SITE + "/#org"}}])

    meth = f"""{crumbs_html([("Home", "/"), ("Methodology", "/methodology/")])}
<div class="prose"><h1>Methodology</h1>
<p>This page explains what the AI Nexus directory contains, where its information comes from and what has not been checked.</p>
<h2>What is recorded for each tool</h2>
<div class="table-wrap"><table><caption>Fields in the tool data file</caption><thead><tr><th scope="col">Field</th><th scope="col">Status today</th></tr></thead><tbody>
<tr><th scope="row">Name, short description, official website, category</th><td>Present for every tool. Taken from the existing AI Nexus directory. Not independently re-verified.</td></tr>
<tr><th scope="row">Date added</th><td>Derived from the history of the data file. It is the date the tool first appeared in the file, not a launch date.</td></tr>
<tr><th scope="row">Pricing model, pricing link</th><td>Not recorded. Shown as &ldquo;Unknown&rdquo;. Pricing is never inferred.</td></tr>
<tr><th scope="row">Supported platforms, capabilities, tags</th><td>Not recorded. These fields are supported by the data format and will be shown only when verified.</td></tr>
<tr><th scope="row">Last verified date</th><td>Not recorded for any tool yet. Shown as &ldquo;Not yet verified&rdquo;.</td></tr>
</tbody></table></div>
<h2>Categories</h2><p>Each tool belongs to one or more of {len(cats)} categories. Categories were kept as they were in the original directory. Some overlap (for example Learning and Education) and may be merged later if that makes browsing easier.</p>
<h2>Search</h2><p>Search runs in your browser over the tool name, description and category. It matches word beginnings, tolerates small typos in longer words and understands a few everyday synonyms (for example &ldquo;voice&rdquo; finds Audio and Dictation tools). Results are ordered by how well the words match, not by popularity.</p>
<h2>Keeping the data fresh</h2><p>The repository includes a validation script (<code>python3 build.py --check</code>) that rejects duplicate IDs, bad URLs and unknown categories, and a link checker (<code>node scripts/check-links.mjs</code>) that reports unreachable official websites. A single failed request is treated as a temporary error, not as evidence a tool has closed. Tools are never removed automatically.</p>
<h2>Limitations</h2><ul><li>Descriptions are short and may be out of date.</li><li>The directory is not complete and is not a recommendation list.</li><li>Screenshots show the tools' own sites at the time they were captured. Capture dates were not recorded.</li></ul></div>"""
    page("/methodology/", "Methodology", "How the AI Nexus directory is compiled, what each field means and what has not been verified.", meth, active="about", page_id="info", lastmod=BUILD_DATE,
         trail=[("Home", "/"), ("Methodology", "/methodology/")])

    atw = f"""{crumbs_html([("Home", "/"), ("About this website", "/about-this-website/")])}
<div class="prose"><h1>About this website</h1>
<h2>Technology</h2><ul>
<li>Static HTML, CSS and a small amount of JavaScript. No framework, no runtime server and no database.</li>
<li>Pages are generated by a Python script (<code>build.py</code>) from structured JSON data files in the <code>data</code> folder.</li>
<li>Tool screenshots are converted to small WebP images at build time with Pillow.</li>
<li>Search, filters, themes and saved tools run in the browser. Saved tools stay on your device.</li>
<li>Hosted on Netlify. The source is on <a href="https://github.com/amitsarkar007/AI-tools" rel="noopener noreferrer" target="_blank">GitHub</a>.</li></ul>
<h2>Accessibility</h2><p>The site aims for WCAG 2.2 Level AA. It uses semantic HTML, keyboard-operable controls, visible focus and supports light, dark and system themes and reduced motion. Automated checks (axe-core) are run during development, but automated tools find only some problems, so full conformance has not been claimed. If you find a barrier, please tell us (see <a href="/about/">About</a>).</p>
<h2>Testing</h2><p>The repository contains unit tests for search, filtering and data validation, and browser tests (Playwright) for navigation, search, themes, saved tools, metadata, sitemaps and the no-JavaScript experience.</p>
<h2>Credits</h2><ul><li>Website designed by <a href="https://a2js.tech" rel="noopener noreferrer" target="_blank">A2JS Technologies</a>.</li>
<li>Earlier versions of AI Nexus credited Tailwind CSS, Font Awesome, Unsplash, OpenAI ChatGPT, Netlify, GitHub, Visual Studio Code and Python. This version no longer uses Tailwind CSS, Font Awesome or Unsplash images. ChatGPT assisted with the original content.</li></ul></div>"""
    page("/about-this-website/", "About this website", "The technology, hosting, accessibility approach, testing and credits behind the AI Nexus website.", atw, active="about", page_id="info", lastmod=BUILD_DATE,
         trail=[("Home", "/"), ("About this website", "/about-this-website/")])

    priv = f"""{crumbs_html([("Home", "/"), ("Privacy", "/privacy/")])}
<div class="prose"><h1>Privacy</h1>
<p>AI Nexus does not ask you to create an account and does not include analytics, advertising or tracking scripts.</p>
<h2>What is stored on your device</h2><ul><li><strong>Theme</strong>: if you choose light or dark, the choice is saved in your browser's local storage.</li>
<li><strong>Saved tools</strong>: if you use Save, the tool IDs are kept in your browser's local storage. They are never sent to AI Nexus.</li></ul>
<p>You can remove both by clearing the site's data in your browser.</p>
<h2>Third parties</h2><p>Pages load no third-party fonts, scripts or images. Links to tools' own websites leave AI Nexus, and those sites have their own privacy practices. The site is hosted on Netlify, which, like any web host, may process technical request data such as IP addresses to deliver and secure the site.</p>
<h2>Contact</h2><p>See <a href="/about/">About</a> for how to reach the site owner.</p></div>"""
    page("/privacy/", "Privacy", "What AI Nexus stores on your device and what it does not collect.", priv, active="about", page_id="info", lastmod=BUILD_DATE, trail=[("Home", "/"), ("Privacy", "/privacy/")])

    nf = f"""<div class="prose"><h1>Page not found</h1><p>That page does not exist, or has moved.</p>
{search_form(input_id="nf-q")}
<p><a href="/tools/">Browse all tools</a>, <a href="/categories/">browse categories</a> or <a href="/sitemap/">see the sitemap</a>.</p></div>"""
    page("/404.html", "Page not found", "This page could not be found.", nf, page_id="404", noindex=True, in_sitemap=False, scripts=False)

def build_html_sitemap():
    lst = lambda items: "<ul class='sitemap-list'>" + "".join(f'<li><a href="{h}">{esc(n)}</a></li>' for n, h in items) + "</ul>"
    body = f"""{crumbs_html([("Home", "/"), ("Sitemap", "/sitemap/")])}<h1>Sitemap</h1>
<h2>Main pages</h2>{lst([("Home", "/"), ("All tools", "/tools/"), ("Categories", "/categories/"), ("Learn about AI", "/learn/"), ("About AI Nexus", "/about/"), ("Methodology", "/methodology/"), ("About this website", "/about-this-website/"), ("Privacy", "/privacy/")])}
<h2>Categories</h2>{lst([(f"{c['name']} ({c['count']})", f"/categories/{c['slug']}/") for c in cats])}
<h2>Learn</h2>{lst([(a["title"], f"/learn/{a['slug']}/") for a in learn])}
<h2>All tools A to Z</h2>{lst([(t["name"], f"/tools/{t['slug']}/") for t in tools_az])}
<h2>For machines</h2>{lst([("sitemap.xml", "/sitemap.xml"), ("llms.txt", "/llms.txt"), ("llms-full.txt", "/llms-full.txt"), ("Tool data (JSON)", "/data/public/tools.json")])}"""
    page("/sitemap/", "Sitemap", "Every page on AI Nexus: categories, learn articles and all tool pages.", body, active="", page_id="info", lastmod=latest_date, trail=[("Home", "/"), ("Sitemap", "/sitemap/")])

# ------------------------------------------------------------------ machine-readable files
def build_machine():
    # sitemap.xml
    urls = sorted(set(sitemap_pages))
    write("sitemap.xml", '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
          "".join(f"  <url><loc>{abs_url(p)}</loc><lastmod>{m}</lastmod></url>\n" for p, m in urls) + "</urlset>\n")
    write("sitemap.txt", "\n".join(abs_url(p) for p, _ in urls) + "\n")
    write("robots.txt", f"""# AI Nexus robots policy.
# Behaviour is unchanged from the previous site: all crawlers are allowed. The owner has not yet decided
# whether to block AI model-training crawlers; see README ("Crawler policy").
User-agent: *
Allow: /

Sitemap: {SITE}/sitemap.xml
Sitemap: {SITE}/sitemap.txt
""")
    # public dataset
    pub = [{"id": t["id"], "name": t["name"], "description": t["description"], "website": t["website"], "categories": t["categories"],
            "pageUrl": abs_url(f"/tools/{t['slug']}/"), "dateAdded": t.get("dateAdded"), "lastVerified": t.get("lastVerified"), "pricingModel": t.get("pricingModel")} for t in tools_az]
    write("data/public/tools.json", json.dumps({"name": "AI Nexus tool directory", "generated": BUILD_DATE, "count": len(pub),
          "note": "dateAdded comes from data-file history. pricingModel and lastVerified are null where not verified. Descriptions are short summaries from the AI Nexus directory.", "tools": pub}, indent=1, ensure_ascii=False) + "\n")
    # llms.txt
    L = [f"# AI Nexus", "", f"> AI Nexus is a hand-maintained directory of {len(tools)} AI tools in {len(cats)} categories, with plain-English explainers on tokens, AGI and AI bias. Pricing and last-verified dates are not yet recorded for tools and are shown as unknown. AI Nexus does not rate or rank tools.", "",
         "## Main pages", "", f"- [Home]({SITE}/): search-first introduction", f"- [All tools]({SITE}/tools/): searchable list of every tool",
         f"- [Categories]({SITE}/categories/): browse by category", f"- [Learn about AI]({SITE}/learn/): explainers",
         f"- [Methodology]({SITE}/methodology/): how data is compiled and what is unverified", f"- [About AI Nexus]({SITE}/about/)", f"- [Sitemap]({SITE}/sitemap/)", "",
         "## Categories", ""]
    L += [f"- [{c['name']}]({SITE}/categories/{c['slug']}/): {c['description']} ({c['count']} tools)" for c in cats]
    L += ["", "## Learn", ""] + [f"- [{a['title']}]({SITE}/learn/{a['slug']}/): {a['summary']}" for a in learn]
    L += ["", "## Optional", "", f"- [Full directory as Markdown]({SITE}/llms-full.txt): every tool with description and official website", f"- [Tool data as JSON]({SITE}/data/public/tools.json): machine-readable directory", f"- [XML sitemap]({SITE}/sitemap.xml)"]
    write("llms.txt", "\n".join(L) + "\n")
    F = ["# AI Nexus: full directory", "", f"> {len(tools)} AI tools in {len(cats)} categories. Generated {BUILD_DATE} from the same data as the website. Descriptions are short summaries held in the AI Nexus directory and are not independently verified. Pricing, platforms and last-verified dates are not recorded (unknown). Date added is derived from data-file history.", ""]
    for c in cats:
        F += [f"## {c['name']}", "", c["description"], "", f"Category page: {SITE}/categories/{c['slug']}/", ""]
        for t in c["tools"]:
            F += [f"### {t['name']}", "", t["description"], "", f"- Official website: {t['website']}", f"- AI Nexus page: {SITE}/tools/{t['slug']}/"]
            if len(t["categories"]) > 1: F.append("- Categories: " + ", ".join(cat_by[x]["name"] for x in t["categories"]))
            if t.get("dateAdded"): F.append(f"- Added to AI Nexus: {t['dateAdded']}")
            F.append("- Pricing: unknown (not verified)" if not t.get("pricingModel") else f"- Pricing model: {t['pricingModel']}")
            F.append("")
    F += ["## Learn", ""]
    for a in learn:
        F += [f"### {a['title']}", "", a["definition"], "", f"- {SITE}/learn/{a['slug']}/", ""]
    write("llms-full.txt", "\n".join(F))

def build_redirects_headers():
    R = ["# Permanent redirects from the previous AI Nexus URLs. Generated by build.py.",
         "/index.html / 301", "/about.html /about/ 301", "/about /about/ 301", "/credit.html /about-this-website/ 301", "/credit /about-this-website/ 301",
         "/explore.html /learn/ 301", "/explore /learn/ 301", "/tokens.html /learn/tokens/ 301", "/tokens /learn/tokens/ 301",
         "/agi.html /learn/agi/ 301", "/agi /learn/agi/ 301", "/bias.html /learn/bias/ 301", "/bias /learn/bias/ 301"]
    for c in cats:
        for src in {f"/{c['name']}.html", f"/{c['name'].lower()}.html", f"/{c['name']}", f"/{c['name'].lower()}"}:
            R.append(f"{src} /categories/{c['slug']}/ 301")
    R.append("/index /  301")
    write("_redirects", "\n".join(R) + "\n")
    csp = "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; object-src 'none'"
    write("_headers", f"""/*
  Content-Security-Policy: {csp}
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=(), interest-cohort=()
  Strict-Transport-Security: max-age=31536000; includeSubDomains
/assets/*
  Cache-Control: public, max-age=31536000, immutable
/assets/style.css
  Cache-Control: public, max-age=3600
/assets/app.js
  Cache-Control: public, max-age=3600
/assets/search.js
  Cache-Control: public, max-age=3600
/assets/theme-init.js
  Cache-Control: public, max-age=3600
/llms.txt
  Content-Type: text/plain; charset=utf-8
/llms-full.txt
  Content-Type: text/plain; charset=utf-8
""")
    with open("docs/redirects.md", "w", encoding="utf-8") as f:
        f.write("# Redirect inventory\n\nGenerated from `_redirects` by `build.py`. All are 301 (permanent).\n\n| From | To |\n|---|---|\n")
        for line in R[1:]:
            a, b, *_ = line.split()
            f.write(f"| `{a}` | `{b}` |\n")

# ------------------------------------------------------------------ run
def copy_assets():
    os.makedirs("assets/img", exist_ok=True)
    for fn in os.listdir("src/assets"):
        shutil.copy(os.path.join("src/assets", fn), os.path.join("assets", fn))
    if not os.path.exists("assets/img/amit-sarkar.webp") and os.path.exists("images/profile.jpeg"):
        from PIL import Image
        Image.open("images/profile.jpeg").convert("RGB").resize((288, 288)).save("assets/img/amit-sarkar.webp", "WEBP", quality=82)

if __name__ == "__main__":
    os.makedirs("docs", exist_ok=True)
    copy_assets()
    n = make_images()
    build_home(); build_tools_index(); build_categories(); build_tool_pages(); build_learn(); build_info(); build_html_sitemap()
    build_machine(); build_redirects_headers()
    for p in OLD_PAGES:
        if p == "index.html": continue
        if os.path.exists(p): os.remove(p)
    print(f"built {len(sitemap_pages)} indexable pages, generated {n} new images")
