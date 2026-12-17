// Book data helpers (public/js/bookdata.js): every odd book.json and saved list we know of.
const test = require('node:test');
const assert = require('node:assert');
const B = require('../public/js/bookdata.js');

test('book.json text: BOM, empty, broken, and not an object', () => {
  assert.deepStrictEqual(B.parseBookJson('\uFEFF{"title":"A"}'), { config: { title: 'A' }, problem: null });
  assert.deepStrictEqual(B.parseBookJson(''), { config: {}, problem: null });
  assert.deepStrictEqual(B.parseBookJson('   \n'), { config: {}, problem: null });
  assert.match(B.parseBookJson('{"title": "A",}').problem, /mistake/);
  for (const t of ['null', '[]', '"hello"', '42', 'true']) {
    const r = B.parseBookJson(t);
    assert.deepStrictEqual(r.config, {});
    assert.match(r.problem, /start with \{/);
  }
});

test('book.json settings: missing or wrong-kind values get safe defaults', () => {
  const c = B.normalizeBookConfig(null, 'Oxford_Discover-1');
  assert.strictEqual(c.title, 'Oxford Discover 1');
  assert.strictEqual(c.shelf, 'Books');
  assert.strictEqual(c.level, '');
  assert.deepStrictEqual(c.tags, []);
  assert.strictEqual(c.description, '');
  assert.strictEqual(c.order, 1000);
  assert.strictEqual(c.startPage, 1);
  assert.deepStrictEqual(c.hotspots, []);
  assert.strictEqual(c.featured, false);

  const d = B.normalizeBookConfig({
    title: '   ', subtitle: 12, series: '  Oxford   Discover ', level: 2, tags: 'phonics, Phonics ,, songs',
    order: '3', startPage: -5, pageOffset: 'x', color: 'red;background:url(x)', pdf: '../secret.pdf',
    cover: 'C:\\cover.jpg', hotspots: [null, { page: 1 }, 'x'], units: {}, answers: 'no', side: 'KOREAN', problem: 'fake',
  }, 'book');
  assert.strictEqual(d.title, 'book');
  assert.strictEqual(d.subtitle, '12');
  assert.strictEqual(d.shelf, 'Oxford Discover');
  assert.strictEqual(d.level, '2');
  assert.deepStrictEqual(d.tags, ['phonics', 'songs']);
  assert.strictEqual(d.order, 3);
  assert.strictEqual(d.startPage, 1);
  assert.strictEqual(d.pageOffset, 0);
  assert.strictEqual(d.color, '');
  assert.strictEqual(d.pdf, '');
  assert.strictEqual(d.cover, '');
  assert.deepStrictEqual(d.hotspots, [{ page: 1 }]);
  assert.deepStrictEqual(d.units, []);
  assert.deepStrictEqual(d.answers, []);
  assert.strictEqual(d.side, 'english');
  assert.strictEqual(d.problem, null);
  assert.strictEqual(B.normalizeBookConfig({ shelf: 'A', series: 'B' }).shelf, 'A');
  assert.strictEqual(B.normalizeBookConfig({ pdf: 'files/book.pdf' }).pdf, 'files/book.pdf');
  // "featured" puts a book in the Spotlight banner; only a real true counts.
  assert.strictEqual(B.normalizeBookConfig({ featured: true }).featured, true);
  for (const v of ['true', 1, 'yes', null]) assert.strictEqual(B.normalizeBookConfig({ featured: v }).featured, false, String(v));
  assert.strictEqual(B.normalizeBook({ id: 'a', featured: true }).featured, true);
  assert.strictEqual(B.normalizeBook({ id: 'a', featured: 'yes' }).featured, false);
});

test('colours: only values that are safe inside style=""', () => {
  for (const ok of ['#abc', '#A1B2C3', '#a1b2c3d4', 'rgb(10, 20, 30)', 'hsl(200 50% 40%)', 'Teal']) assert.ok(B.cleanColor(ok), ok);
  for (const bad of ['red;x:y', 'url(x)', 'expression(1)', '#12', 'rgb(1,2,3);a', 42, null]) assert.strictEqual(B.cleanColor(bad), '', String(bad));
});

test('books from the server: anything odd becomes a safe record', () => {
  assert.deepStrictEqual(B.normalizeBooks(null), []);
  assert.deepStrictEqual(B.normalizeBooks({ books: [] }), []);
  const list = B.normalizeBooks([null, 'x', {}, { id: 'a' }, { id: 'a', title: 'dup' }, { id: 7, title: null, level: null, tags: null, progress: 250, coverUrl: 'javascript:alert(1)', pdfUrl: '/library/x.pdf' }]);
  assert.strictEqual(list.length, 2);
  assert.strictEqual(list[0].title, 'a');
  assert.strictEqual(list[0].shelf, 'Books');
  assert.strictEqual(list[0].coverUrl, null);
  assert.strictEqual(list[1].id, '7');
  assert.strictEqual(list[1].level, '');
  assert.deepStrictEqual(list[1].tags, []);
  assert.strictEqual(list[1].progress, 100);
  assert.strictEqual(list[1].coverUrl, null);
  assert.strictEqual(list[1].pdfUrl, '/library/x.pdf');
  assert.strictEqual(B.normalizeBook({ id: 'b', progress: -3 }).progress, 0);
  assert.strictEqual(B.cleanUrl('//evil.example/x.png'), null);
});

test('search ignores case, extra spaces and full-width letters, and needs every word', () => {
  const b = { title: 'Oxford Discover  Student Book', level: 'Level 2', shelf: 'Oxford', tags: ['Phonics'], description: 'Big questions' };
  assert.ok(B.matchesQuery(b, '  oxford   DISCOVER '));
  assert.ok(B.matchesQuery(b, 'student level 2'));
  assert.ok(B.matchesQuery(b, 'ＬＥＶＥＬ　２')); // full-width, as typed with a Korean keyboard
  assert.ok(B.matchesQuery(b, 'phonics'));
  assert.ok(B.matchesQuery(b, 'questions'));
  assert.ok(B.matchesQuery(b, ''));
  assert.ok(!B.matchesQuery(b, 'workbook'));
  assert.ok(!B.matchesQuery(b, 'level 3'));
  assert.ok(B.matchesQuery({ title: null, level: undefined }, ''));
  assert.ok(!B.matchesQuery(null, 'x'));
});

test('sorting: natural numbers, any case, empty values last, always the same order', () => {
  const books = [
    { id: '4', shelf: 'oxford', title: 'Book 10', level: 'Level 10' },
    { id: '3', shelf: 'Oxford', title: 'Book 2', level: 'Level 2' },
    { id: '5', shelf: 'Oxford', title: 'Book 2', level: '' },
    { id: '1', shelf: 'Activities', title: 'b', order: 2 },
    { id: '2', shelf: 'activities', title: 'a', order: 'x' },
    { id: '6', shelf: 'Activities', title: 'c', order: 1 },
  ];
  assert.deepStrictEqual(B.sortBooks(books).map((b) => b.id), ['6', '1', '2', '3', '4', '5']);
  assert.deepStrictEqual(B.sortBooks(null), []);
  assert.strictEqual(books[0].id, '4'); // the list given is not changed
});

test('recent books: broken entries, repeats and bad times are dropped', () => {
  const now = Date.now();
  const r = B.normalizeRecent([null, 5, { id: 'a', page: 3, t: now - 1000 }, { id: 'a', page: 9, t: now - 5000 }, { id: 'b', page: '', t: now },
    { id: 'c', page: 'iv', t: 'yesterday' }, { id: 'd', page: 1, t: now + 1e12 }, { id: 'e', page: 2, t: now - 10 }]);
  assert.deepStrictEqual(r.map((x) => [x.id, x.page]), [['d', '1'], ['e', '2'], ['a', '3']]);
  // normalizeRecent reads the clock itself, a moment after `now` above, so compare with the time after the call.
  assert.ok(r[0].t <= Date.now() + 60000);
  assert.deepStrictEqual(B.normalizeRecent('{}'), []);
  assert.strictEqual(B.normalizeRecent(Array.from({ length: 20 }, (_, i) => ({ id: 'x' + i, page: 1, t: now - i }))).length, 8);
});
