// Usage history for Library insights (public/js/usage.js), on a pretend localStorage.
const test = require('node:test');
const assert = require('node:assert');
const makeStore = require('../public/js/store.js');
const Usage = require('../public/js/usage.js');

const DAY = 24 * 60 * 60 * 1000;
function fakeStorage() {
  const m = new Map();
  return {
    get length() { return m.size; },
    key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => m.delete(k),
    _map: m,
  };
}

test('openings are counted and ranked for the last 7 days', () => {
  const st = fakeStorage();
  const S = makeStore(() => st);
  const now = 100 * DAY;
  Usage.logOpen(S, 'a', now - 1 * DAY);
  Usage.logOpen(S, 'b', now - 2 * DAY);
  Usage.logOpen(S, 'b', now - 3 * DAY);
  Usage.logOpen(S, 'c', now - 10 * DAY); // older than a week
  assert.deepStrictEqual(Usage.topOpened(S, 7, 5, now), [{ id: 'b', count: 2 }, { id: 'a', count: 1 }]);
  assert.deepStrictEqual(Usage.topOpened(S, 7, 1, now), [{ id: 'b', count: 2 }]);
});

test('old and broken entries are dropped, nothing throws', () => {
  const st = fakeStorage();
  const S = makeStore(() => st);
  const now = 100 * DAY;
  st.setItem('book-opens', JSON.stringify({ a: [now - 40 * DAY, 'x', now - DAY], b: 'nope', c: [now - 31 * DAY] }));
  assert.deepStrictEqual(Usage.opens(S, now), { a: [now - DAY] });
  st.setItem('book-opens', '{broken');
  assert.deepStrictEqual(Usage.opens(S, now), {});
  assert.strictEqual(Usage.logOpen(S, '', now), false);
  assert.deepStrictEqual(Usage.topOpened(S, 7, 5, now), []);
});

test('reset removes only usage history, and restore puts it back', () => {
  const st = fakeStorage();
  const S = makeStore(() => st);
  const keep = {
    'pinned-books': '["a"]', 'ink:a:3': '[1]', 'notes:a': '{}', 'marks:a': '[2]',
    'spread:a': '1', theme: 'dark', 'cover:/x.pdf': 'data:image/png;base64,', 'shelf-tab': 'All',
  };
  for (const [k, v] of Object.entries(keep)) st.setItem(k, v);
  Usage.logOpen(S, 'a');
  st.setItem('recent-books', '[{"id":"a","page":"3","t":1}]');
  st.setItem('last:a', '3');
  const snap = Usage.resetHistory(S);
  assert.deepStrictEqual(Object.keys(snap).sort(), ['book-opens', 'last:a', 'recent-books']);
  assert.deepStrictEqual(Object.fromEntries(st._map), keep);
  Usage.restore(S, snap);
  assert.strictEqual(st.getItem('last:a'), '3');
  assert.ok(st.getItem('book-opens'));
  Usage.restore(S, { theme: 'light' }); // only history keys can be put back
  assert.strictEqual(st.getItem('theme'), 'dark');
});
