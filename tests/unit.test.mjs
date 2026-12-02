import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
const S = require('../src/assets/search.js');
const tools = JSON.parse(fs.readFileSync('data/tools.json', 'utf8'));
const items = tools.map((t, i) => ({ id: t.id, name: t.name, description: t.description, categories: t.categories, dateAdded: t.dateAdded || '', order: i }));
const prepared = items.map(S.prepare);
const q = (state) => S.query(items, prepared, state);

test('empty query returns every tool, A to Z', () => {
  const ids = q({ q: '', cats: [], sort: 'az' });
  assert.equal(ids.length, tools.length);
  const names = ids.map((id) => items.find((i) => i.id === id).name);
  assert.deepEqual(names, [...names].sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' })));
});
test('exact name ranks first', () => {
  assert.equal(q({ q: 'lovable', cats: [], sort: 'relevance' })[0], 'lovable');
});
test('typo tolerance finds Lovable', () => assert.ok(q({ q: 'lovble', cats: [], sort: 'relevance' }).includes('lovable')));
test('synonym: voice finds audio or dictation tools', () => {
  const ids = q({ q: 'voice', cats: [], sort: 'relevance' });
  assert.ok(ids.length > 0);
  assert.ok(ids.some((id) => items.find((i) => i.id === id).categories.some((c) => ['audio', 'dictation'].includes(c))));
});
test('nonsense query returns nothing', () => assert.equal(q({ q: 'qqzzxxvv', cats: [], sort: 'relevance' }).length, 0));
test('category filter only returns that category', () => {
  const ids = q({ q: '', cats: ['audio'], sort: 'az' });
  assert.equal(ids.length, tools.filter((t) => t.categories.includes('audio')).length);
  ids.forEach((id) => assert.ok(items.find((i) => i.id === id).categories.includes('audio')));
});
test('multiple categories are a union', () => {
  const n = q({ q: '', cats: ['travel', 'dictation'], sort: 'az' }).length;
  assert.equal(n, tools.filter((t) => t.categories.some((c) => ['travel', 'dictation'].includes(c))).length);
});
test('search and category filter combine (AND)', () => {
  const ids = q({ q: 'voice', cats: ['audio'], sort: 'relevance' });
  ids.forEach((id) => assert.ok(items.find((i) => i.id === id).categories.includes('audio')));
});
test('sort za reverses az', () => {
  const a = q({ q: '', cats: [], sort: 'az' }), z = q({ q: '', cats: [], sort: 'za' });
  assert.deepEqual(a.slice().reverse().length, z.length);
  assert.equal(items.find((i) => i.id === z[0]).name.localeCompare(items.find((i) => i.id === a[a.length - 1]).name, 'en', { sensitivity: 'base' }), 0);
});
test('recent sort is by date added, newest first', () => {
  const ids = q({ q: '', cats: [], sort: 'recent' });
  const dates = ids.map((id) => items.find((i) => i.id === id).dateAdded);
  assert.deepEqual(dates, [...dates].sort().reverse());
});
test('highlight returns safe text segments', () => {
  const segs = S.highlight('Idea to app', 'app');
  assert.equal(segs.map((s) => s.text).join(''), 'Idea to app');
  assert.ok(segs.some((s) => s.match && s.text === 'app'));
  assert.equal(S.highlight('<b>x</b>', 'x').map((s) => s.text).join(''), '<b>x</b>');
});
test('diacritics and case are ignored', () => assert.equal(S.normalise('CAFÉ'), 'cafe'));

test('data validation passes on the real data', () => {
  execFileSync('python3', ['build.py', '--check'], { stdio: 'pipe' });
});
test('data validation rejects bad records', () => {
  const bad = JSON.parse(JSON.stringify(tools.slice(0, 3)));
  bad[1].id = bad[0].id; bad[2].website = 'not a url'; bad[2].categories = ['nope'];
  fs.mkdirSync('/tmp/nexus-bad/data/learn', { recursive: true });
  for (const f of ['categories.json', 'learn.json']) fs.copyFileSync('data/' + f, '/tmp/nexus-bad/data/' + f);
  for (const f of fs.readdirSync('data/learn')) fs.copyFileSync('data/learn/' + f, '/tmp/nexus-bad/data/learn/' + f);
  fs.writeFileSync('/tmp/nexus-bad/data/tools.json', JSON.stringify(bad));
  fs.copyFileSync('build.py', '/tmp/nexus-bad/build.py');
  assert.throws(() => execFileSync('python3', ['build.py', '--check'], { cwd: '/tmp/nexus-bad', stdio: 'pipe' }));
});
