// Safe browser storage (public/js/store.js), with a pretend localStorage that can be full, blocked or broken.
const test = require('node:test');
const assert = require('node:assert');
const makeStore = require('../public/js/store.js');

function fakeStorage({ limit = Infinity } = {}) {
  const m = new Map();
  const size = () => [...m].reduce((n, [k, v]) => n + k.length + v.length, 0);
  return {
    get length() { return m.size; },
    key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem(k, v) {
      const old = m.get(k);
      m.set(k, String(v));
      if (size() > limit) {
        if (old === undefined) m.delete(k); else m.set(k, old);
        throw Object.assign(new Error('full'), { name: 'QuotaExceededError' });
      }
    },
    removeItem: (k) => m.delete(k),
    _map: m,
  };
}

test('blocked storage: reads give defaults, saves say false, nothing throws', () => {
  const S = makeStore(() => { throw Object.assign(new Error('denied'), { name: 'SecurityError' }); });
  assert.strictEqual(S.available(), false);
  assert.strictEqual(S.get('theme', 'light'), 'light');
  assert.strictEqual(S.set('theme', 'dark'), false);
  assert.deepStrictEqual(S.getJSON('x', []), []);
  S.remove('x');
  S.covers.prune(['/a']);
  assert.strictEqual(S.covers.get('/a'), null);
});

test('getItem that throws is treated as empty', () => {
  const s = fakeStorage();
  s.getItem = () => { throw new Error('broken'); };
  assert.strictEqual(makeStore(() => s).get('k', 'd'), 'd');
});

test('broken or wrong-kind saved values give the default', () => {
  const s = fakeStorage();
  const S = makeStore(() => s);
  s.setItem('a', '{not json');
  s.setItem('b', 'null');
  s.setItem('c', '{"x":1}');
  s.setItem('d', '[1,2]');
  assert.deepStrictEqual(S.getJSON('a', []), []);
  assert.deepStrictEqual(S.getJSON('b', []), []);
  assert.deepStrictEqual(S.getJSON('c', [], S.isList), []);
  assert.deepStrictEqual(S.getJSON('d', [], S.isList), [1, 2]);
  assert.deepStrictEqual(S.getJSON('d', {}, S.isObject), {});
  s.setItem('bar-side', 'top');
  assert.strictEqual(S.getChoice('bar-side', ['bottom', 'left', 'right']), 'bottom');
  assert.strictEqual(S.getChoice('missing', ['1', '0'], null), null);
  const loop = {}; loop.self = loop;
  assert.strictEqual(S.setJSON('loop', loop), false);
  assert.strictEqual(S.setJSON('u', undefined), false);
});

test('storage full: cover pictures make room for notes and settings', () => {
  const s = fakeStorage({ limit: 400 });
  const S = makeStore(() => s);
  assert.ok(S.covers.put('/library/a.pdf?v=1', 'data:image/jpeg;base64,' + 'A'.repeat(300)));
  assert.ok(S.covers.get('/library/a.pdf?v=1'));
  assert.strictEqual(S.set('notes:book', 'N'.repeat(200)), true); // would not fit without dropping the cover
  assert.strictEqual(S.covers.get('/library/a.pdf?v=1'), null);
  assert.strictEqual(S.get('notes:book').length, 200);
  // A cover that does not fit is simply not kept; notes are never removed for it.
  assert.strictEqual(S.covers.put('/library/b.pdf', 'data:image/jpeg;base64,' + 'B'.repeat(300)), false);
  assert.strictEqual(S.get('notes:book').length, 200);
  assert.strictEqual(S.covers.put('/x', 'not a picture'), false);
});

test('covers: an older version of a PDF is forgotten, other books are kept while there is room', () => {
  const s = fakeStorage();
  const S = makeStore(() => s);
  const pic = 'data:image/jpeg;base64,AAAA';
  S.covers.put('/library/a/book.pdf', pic); // from before versions were added
  S.covers.put('/library/a/book.pdf?v=old', pic);
  S.covers.put('/library/b/book.pdf?v=1', pic); // a book on the other side
  s.setItem('cover:/library/c/book.pdf?v=1', 'garbage');
  S.covers.prune(['/library/a/book.pdf?v=new', '/library/c/book.pdf?v=1']);
  assert.deepStrictEqual(S.keys('cover:').sort(), ['cover:/library/b/book.pdf?v=1', 'cover:/library/c/book.pdf?v=1']);
  assert.strictEqual(S.covers.get('/library/c/book.pdf?v=1'), null); // not a picture: treated as missing
  for (let i = 0; i < 70; i++) S.covers.put(`/library/x${i}.pdf`, pic);
  S.covers.prune(['/library/b/book.pdf?v=1']);
  assert.ok(S.keys('cover:').length <= 60);
  assert.ok(S.covers.get('/library/b/book.pdf?v=1'));
});
