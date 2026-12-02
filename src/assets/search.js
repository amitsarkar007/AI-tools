/* AI Nexus search: small, dependency-free, usable in the browser and in Node tests. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.NexusSearch = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Basic synonyms. Each key expands to extra words that may match category names or text.
  var SYNONYMS = {
    code: ['development', 'developer', 'programming'], coding: ['development', 'developer', 'programming'],
    programming: ['development', 'developer', 'code'], developer: ['development', 'code'], dev: ['development'],
    image: ['visuals', 'images', 'picture'], images: ['visuals', 'image'], picture: ['visuals', 'image'],
    photo: ['visuals', 'image'], video: ['visuals', 'videos'], design: ['visuals', 'design'],
    voice: ['audio', 'dictation', 'speech'], speech: ['audio', 'dictation', 'voice'], transcribe: ['dictation', 'transcription'],
    transcription: ['dictation', 'transcribe'], music: ['audio'], sound: ['audio'],
    chat: ['chatbot', 'conversational'], assistant: ['chatbot'], bot: ['chatbot'],
    write: ['llm', 'text', 'writing'], writing: ['llm', 'text'], text: ['llm'],
    robot: ['robotics', 'humanoid'], robots: ['robotics', 'humanoid'], humanoid: ['robotics', 'robot'],
    study: ['learning', 'education'], learn: ['learning', 'education'], teach: ['education'], school: ['education'],
    job: ['career'], jobs: ['career'], cv: ['career'], resume: ['career'],
    scrape: ['scraper'], scraping: ['scraper'], crawl: ['scraper'], trip: ['travel'], holiday: ['travel'],
    automate: ['automation', 'workflow'], workflow: ['automation'], task: ['productivity'], tasks: ['productivity'],
    notes: ['productivity', 'meeting'], idea: ['ideation'], ideas: ['ideation'], brainstorm: ['ideation']
  };

  function normalise(s) {
    return String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  }
  function words(s) {
    return normalise(s).split(/[^a-z0-9]+/).filter(Boolean);
  }
  // Damerau-free Levenshtein with early exit; fine for short words.
  function within(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return false;
    var prev = [], cur = [], i, j;
    for (j = 0; j <= b.length; j++) prev[j] = j;
    for (i = 1; i <= a.length; i++) {
      cur[0] = i; var rowMin = i;
      for (j = 1; j <= b.length; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (cur[j] < rowMin) rowMin = cur[j];
      }
      if (rowMin > max) return false;
      var t = prev; prev = cur; cur = t;
    }
    return prev[b.length] <= max;
  }

  /** Prepare an item {id, name, description, categories[]} for searching. */
  function prepare(item) {
    var nameW = words(item.name), descW = words(item.description), catW = words((item.categories || []).join(' '));
    return {
      id: item.id, name: normalise(item.name), nameW: nameW, descW: descW, catW: catW,
      all: nameW.concat(descW, catW)
    };
  }

  function tokenScore(tok, p, loose) {
    var s = 0, i, w;
    if (p.name === tok) return 100;
    for (i = 0; i < p.nameW.length; i++) {
      w = p.nameW[i];
      if (w === tok) s = Math.max(s, 60); else if (w.indexOf(tok) === 0) s = Math.max(s, 45);
    }
    if (s === 0 && tok.length >= 3 && p.name.indexOf(tok) !== -1) s = 30;
    for (i = 0; i < p.catW.length; i++) {
      w = p.catW[i];
      if (w === tok) s = Math.max(s, loose ? 8 : 25); else if (w.indexOf(tok) === 0 && tok.length >= 3) s = Math.max(s, loose ? 5 : 15);
    }
    for (i = 0; i < p.descW.length; i++) {
      w = p.descW[i];
      if (w === tok) s = Math.max(s, loose ? 4 : 12); else if (w.indexOf(tok) === 0 && tok.length >= 3) s = Math.max(s, loose ? 3 : 8);
    }
    return s;
  }
  function typoScore(tok, p) {
    if (tok.length < 4) return 0;
    var max = tok.length >= 8 ? 2 : 1, i, best = 0;
    for (i = 0; i < p.all.length; i++) {
      if (p.all[i].length >= 4 && within(tok, p.all[i], max)) { best = i < p.nameW.length ? 10 : 4; if (best === 10) break; }
    }
    return best;
  }

  /** Returns [{id, score}] sorted by score desc. Every query word must match (directly, via a synonym, or as a typo). */
  function search(prepared, query) {
    var toks = words(query), out = [];
    if (!toks.length) return prepared.map(function (p) { return { id: p.id, score: 0 }; });
    prepared.forEach(function (p) {
      var total = 0, ok = true;
      for (var t = 0; t < toks.length; t++) {
        var tok = toks[t], best = tokenScore(tok, p, false);
        if (!best && SYNONYMS[tok]) {
          SYNONYMS[tok].forEach(function (syn) { best = Math.max(best, tokenScore(syn, p, true)); });
        }
        if (!best) best = typoScore(tok, p);
        if (!best) { ok = false; break; }
        total += best;
      }
      if (ok) out.push({ id: p.id, score: total });
    });
    out.sort(function (a, b) { return b.score - a.score; });
    return out;
  }

  /** Filter/sort. state: {q, cats[], sort}. items: [{id,name,categories,dateAdded,order}] */
  function query(items, prepared, state) {
    var cats = state.cats || [], byId = {}, results, sort = state.sort || (state.q ? 'relevance' : 'az');
    items.forEach(function (i) { byId[i.id] = i; });
    results = search(prepared, state.q || '').filter(function (r) {
      if (!cats.length) return true;
      return byId[r.id].categories.some(function (c) { return cats.indexOf(c) !== -1; });
    });
    function cmpName(a, b) { return byId[a.id].name.localeCompare(byId[b.id].name, 'en', { sensitivity: 'base' }); }
    if (sort === 'az') results.sort(cmpName);
    else if (sort === 'za') results.sort(function (a, b) { return cmpName(b, a); });
    else if (sort === 'recent') results.sort(function (a, b) {
      var A = byId[a.id], B = byId[b.id];
      if (A.dateAdded !== B.dateAdded) return (B.dateAdded || '').localeCompare(A.dateAdded || '');
      return B.order - A.order;
    });
    else results.sort(function (a, b) { return b.score - a.score || cmpName(a, b); });
    return results.map(function (r) { return r.id; });
  }

  /** Split text into [{text, match}] segments highlighting query words (for safe textContent rendering). */
  function highlight(text, q) {
    var toks = words(q).filter(function (t) { return t.length >= 2; });
    if (!toks.length) return [{ text: text, match: false }];
    var norm = normalise(text), mask = new Array(text.length), i, j;
    for (i = 0; i < mask.length; i++) mask[i] = false;
    toks.forEach(function (t) {
      var from = 0, at;
      while ((at = norm.indexOf(t, from)) !== -1) { for (j = at; j < at + t.length; j++) mask[j] = true; from = at + t.length; }
    });
    var segs = [], cur = '', state = mask[0];
    for (i = 0; i < text.length; i++) {
      if (mask[i] !== state) { segs.push({ text: cur, match: state }); cur = ''; state = mask[i]; }
      cur += text[i];
    }
    segs.push({ text: cur, match: state });
    return segs;
  }

  return { normalise: normalise, words: words, prepare: prepare, search: search, query: query, highlight: highlight, within: within, SYNONYMS: SYNONYMS };
});
