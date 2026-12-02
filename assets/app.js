(function () {
  'use strict';
  var doc = document, html = doc.documentElement;

  /* ---- Theme: light / dark / system ---- */
  var themeBtn = doc.getElementById('theme-toggle');
  var MODES = ['system', 'light', 'dark'];
  function getMode() { try { var t = localStorage.getItem('nexus-theme'); return MODES.indexOf(t) > 0 ? t : 'system'; } catch (e) { return 'system'; } }
  function applyMode(m) {
    if (m === 'system') html.removeAttribute('data-theme'); else html.setAttribute('data-theme', m);
    try { if (m === 'system') localStorage.removeItem('nexus-theme'); else localStorage.setItem('nexus-theme', m); } catch (e) {}
    if (themeBtn) {
      var label = { system: 'Auto theme, follows your device', light: 'Light theme', dark: 'Dark theme' }[m];
      themeBtn.setAttribute('aria-label', label + '. Select to change.');
      themeBtn.querySelector('.theme-label').textContent = { system: 'Auto', light: 'Light', dark: 'Dark' }[m];
      themeBtn.setAttribute('data-mode', m);
    }
  }
  if (themeBtn) {
    applyMode(getMode());
    themeBtn.addEventListener('click', function () { applyMode(MODES[(MODES.indexOf(getMode()) + 1) % 3]); });
  }

  /* ---- Mobile nav ---- */
  var menuBtn = doc.getElementById('menu-toggle'), nav = doc.getElementById('site-nav');
  if (menuBtn && nav) {
    menuBtn.addEventListener('click', function () {
      var open = nav.classList.toggle('open');
      menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    doc.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && nav.classList.contains('open')) { nav.classList.remove('open'); menuBtn.setAttribute('aria-expanded', 'false'); menuBtn.focus(); }
    });
  }

  /* ---- Bookmarks (local only) ---- */
  var KEY = 'nexus-saved';
  function loadSaved() { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch (e) { return []; } }
  function storeSaved(a) { try { localStorage.setItem(KEY, JSON.stringify(a)); } catch (e) {} }
  var live = doc.getElementById('live-status');
  function say(msg) { if (live) { live.textContent = ''; setTimeout(function () { live.textContent = msg; }, 30); } }
  function syncSaveButtons() {
    var saved = loadSaved();
    doc.querySelectorAll('.save-btn').forEach(function (b) {
      var on = saved.indexOf(b.dataset.id) !== -1;
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.querySelector('.save-text').textContent = on ? 'Saved' : 'Save';
    });
    var counter = doc.getElementById('saved-count');
    if (counter) counter.textContent = saved.length;
  }
  doc.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('.save-btn');
    if (!b) return;
    var saved = loadSaved(), i = saved.indexOf(b.dataset.id);
    if (i === -1) { saved.push(b.dataset.id); say(b.dataset.name + ' saved on this device.'); }
    else { saved.splice(i, 1); say(b.dataset.name + ' removed from saved tools.'); }
    storeSaved(saved); syncSaveButtons();
    if (doc.body.dataset.page === 'tools') applyFromState(false);
  });
  syncSaveButtons();

  /* ---- Directory search / filter / sort ---- */
  var grid = doc.getElementById('tool-grid');
  if (!grid || !window.NexusSearch) return;
  var S = window.NexusSearch;
  var cards = Array.prototype.slice.call(grid.querySelectorAll('.card'));
  var items = cards.map(function (c, i) {
    return { id: c.dataset.id, name: c.dataset.name, description: c.dataset.desc, categories: c.dataset.cats.split('|'), dateAdded: c.dataset.added || '', order: +c.dataset.order };
  });
  // order index follows data file order, which is the order tools were added.
  var prepared = items.map(S.prepare);
  var form = doc.getElementById('directory-form');
  var qInput = doc.getElementById('q');
  var sortSel = doc.getElementById('sort');
  var catBoxes = Array.prototype.slice.call(doc.querySelectorAll('input[name="category"]'));
  var countEl = doc.getElementById('result-count');
  var emptyEl = doc.getElementById('empty-state');
  var resetBtns = doc.querySelectorAll('.reset-filters');
  var savedOnly = doc.getElementById('saved-only');
  var filtersDetails = doc.getElementById('filters');
  var filterBadge = doc.getElementById('filter-badge');
  var scopeCat = grid.dataset.scope || '';  // category pages are pre-scoped
  var total = cards.length, byId = {};
  cards.forEach(function (c) { byId[c.dataset.id] = c; });
  var origText = cards.map(function (c) { return { n: c.querySelector('.card-name'), d: c.querySelector('.card-desc') }; });
  origText.forEach(function (o, i) { o.nt = items[i].name; o.dt = items[i].description; });

  function readState() {
    var p = new URLSearchParams(location.search);
    return { q: p.get('q') || '', cats: p.getAll('category'), sort: p.get('sort') || '', saved: p.get('saved') === '1' };
  }
  function writeState(st, push) {
    var p = new URLSearchParams();
    if (st.q) p.set('q', st.q);
    st.cats.forEach(function (c) { p.append('category', c); });
    if (st.sort) p.set('sort', st.sort);
    if (st.saved) p.set('saved', '1');
    var url = location.pathname + (p.toString() ? '?' + p.toString() : '');
    if (url !== location.pathname + location.search) history[push ? 'pushState' : 'replaceState'](null, '', url);
  }
  function currentState() {
    return {
      q: qInput ? qInput.value.trim() : '', cats: catBoxes.filter(function (b) { return b.checked; }).map(function (b) { return b.value; }),
      sort: sortSel ? sortSel.value : '', saved: !!(savedOnly && savedOnly.checked)
    };
  }
  function setText(el, text, q) {
    el.textContent = '';
    S.highlight(text, q).forEach(function (seg) {
      if (seg.match) { var m = doc.createElement('mark'); m.textContent = seg.text; el.appendChild(m); }
      else el.appendChild(doc.createTextNode(seg.text));
    });
  }
  function render(st) {
    var ids = S.query(items, prepared, { q: st.q, cats: st.cats.length ? st.cats : (scopeCat ? [scopeCat] : []), sort: st.sort || (st.q ? 'relevance' : (scopeCat ? 'az' : 'az')) });
    if (st.saved) { var sv = loadSaved(); ids = ids.filter(function (id) { return sv.indexOf(id) !== -1; }); }
    var shown = {};
    ids.forEach(function (id, i) { shown[id] = true; var c = byId[id]; c.hidden = false; grid.appendChild(c); });
    cards.forEach(function (c, i) {
      if (!shown[c.dataset.id]) c.hidden = true;
      var o = origText[i];
      if (shown[c.dataset.id]) { setText(o.n, o.nt, st.q); setText(o.d, o.dt, st.q); }
    });
    var n = ids.length;
    var base = scopeCat ? cards.length : total;
    countEl.textContent = n + (n === 1 ? ' tool' : ' tools') + (st.q ? ' for \u201c' + st.q + '\u201d' : '') + (n !== base ? ' (of ' + base + ')' : '');
    if (emptyEl) emptyEl.hidden = n !== 0;
    var active = st.cats.length + (st.saved ? 1 : 0);
    if (filterBadge) filterBadge.textContent = active ? ' (' + active + ' selected)' : '';
    resetBtns.forEach(function (b) { b.hidden = !(st.q || active || st.sort); });
    return n;
  }
  var announceTimer;
  function announce(n, st) {
    clearTimeout(announceTimer);
    announceTimer = setTimeout(function () { say(n + (n === 1 ? ' tool' : ' tools') + ' found' + (st.q ? ' for ' + st.q : '') + '.'); }, 500);
  }
  function applyFromState(announceIt) {
    var st = currentState(); var n = render(st); if (announceIt) announce(n, st); return st;
  }
  function loadControls(st) {
    if (qInput) qInput.value = st.q;
    if (sortSel) sortSel.value = st.sort || '';
    catBoxes.forEach(function (b) { b.checked = st.cats.indexOf(b.value) !== -1; });
    if (savedOnly) savedOnly.checked = st.saved;
  }
  var typing;
  if (qInput) qInput.addEventListener('input', function () {
    var st = applyFromState(true); clearTimeout(typing); typing = setTimeout(function () { writeState(st, false); }, 300);
  });
  if (form) {
    form.addEventListener('submit', function (e) { e.preventDefault(); var st = applyFromState(true); writeState(st, true); });
    form.addEventListener('change', function (e) { if (e.target === qInput) return; var st = applyFromState(true); writeState(st, true); });
  }
  resetBtns.forEach(function (b) {
    b.addEventListener('click', function () {
      loadControls({ q: '', cats: [], sort: '', saved: false });
      var st = applyFromState(true); writeState(st, true); if (qInput) qInput.focus();
    });
  });
  window.addEventListener('popstate', function () { var st = readState(); loadControls(st); applyFromState(false); });
  if (filtersDetails && window.matchMedia('(min-width: 900px)').matches) filtersDetails.open = true;
  var st0 = readState(); loadControls(st0); render(st0);
  if (st0.cats.length && filtersDetails) filtersDetails.open = true;
})();
