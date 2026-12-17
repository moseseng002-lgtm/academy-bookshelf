// Custom collections and saved questions (public/js/collections.js): the data rules only.
const test = require('node:test');
const assert = require('node:assert');
const C = require('../public/js/collections.js');

test('normalize: anything broken gives empty collections, never an error', () => {
  for (const bad of [null, undefined, 42, 'text', {}, { list: 'x' }, [null, 1, 'a', []], { v: 1, list: [{}] }]) {
    assert.deepStrictEqual(C.normalize(bad), { v: 1, list: [] });
  }
});

test('normalize: cleans names, drops repeats, keeps only text book ids', () => {
  const s = C.normalize({ v: 1, list: [
    { id: 'c-1', name: '  This   Week\u0000s Unit ', books: ['a', 'a', 7, '', 'b', null] },
    { id: 'c-1', name: 'this week s unit', books: ['z'] }, // same name (any case): dropped
    { id: 'bad id!', name: 'Fast Finishers', books: 'nope' },
    { name: 'x'.repeat(100) },
  ] });
  assert.strictEqual(s.list.length, 3);
  assert.deepStrictEqual(s.list[0], { id: 'c-1', name: 'This Week s Unit', books: ['a', 'b'] });
  assert.match(s.list[1].id, /^c-/);
  assert.notStrictEqual(s.list[1].id, 'bad id!');
  assert.deepStrictEqual(s.list[1].books, []);
  assert.strictEqual(s.list[2].name.length, C.NAME_MAX);
});

test('create, add a book, rename and delete', () => {
  let r = C.create(null, 'Holiday Picks');
  assert.ok(r.id);
  const id = r.id;
  r = C.create(r.state, 'holiday picks');
  assert.strictEqual(r.existed, true);
  assert.strictEqual(r.id, id);
  assert.ok(C.create(r.state, '   ').error);
  let s = C.setMember(r.state, id, 'book-1', true).state;
  s = C.setMember(s, id, 'book-1', true).state; // twice: still once
  s = C.setMember(s, id, 'book-2', true).state;
  assert.deepStrictEqual(s.list[0].books, ['book-1', 'book-2']);
  s = C.setMember(s, id, 'book-1', false).state;
  assert.deepStrictEqual(s.list[0].books, ['book-2']);
  const other = C.create(s, 'Fast Finishers');
  assert.ok(C.rename(other.state, other.id, 'HOLIDAY PICKS').error, 'two collections can not share a name');
  s = C.rename(other.state, other.id, 'Early Finishers').state;
  assert.deepStrictEqual(s.list.map((c) => c.name), ['Holiday Picks', 'Early Finishers']);
  s = C.remove(s, id).state;
  assert.deepStrictEqual(s.list.map((c) => c.name), ['Early Finishers']);
});

test('saved questions: cleaned, no repeats, broken parts dropped', () => {
  const q = C.normalizeQuestions({ v: 1, books: { b1: ['  What do you see? ', 'What do you see?', 5, ''], b2: 'x', b3: [] } });
  assert.deepStrictEqual(q, { v: 1, books: { b1: ['What do you see?'] } });
  assert.deepStrictEqual(C.normalizeQuestions('garbage'), { v: 1, books: {} });
});

test('export and import round trip', () => {
  const s = C.setMember(C.create(null, 'Unit 3').state, C.create(null, 'Unit 3').id, 'x', true).state;
  // (the id of a fresh create is new each time, so add by the saved id)
  const id = s.list[0].id;
  const withBook = C.setMember(s, id, 'odbc1', true).state;
  const file = JSON.stringify(C.exportData(withBook, { v: 1, books: { odbc1: ['Who is in your family?'] } }, new Date('2026-12-17T00:00:00Z')));
  const back = C.parseImport(file);
  assert.deepStrictEqual(back.collections.list, withBook.list);
  assert.deepStrictEqual(back.questions.books, { odbc1: ['Who is in your family?'] });
});

test('import: friendly errors for files that are not backups', () => {
  assert.throws(() => C.parseImport(''), /empty/);
  assert.throws(() => C.parseImport('{not json'), /could not be read as JSON/);
  assert.throws(() => C.parseImport('"text"'), /not a collections backup/);
  assert.throws(() => C.parseImport(JSON.stringify({ app: 'other', collections: [{ name: 'A' }] })), /another app/);
  assert.throws(() => C.parseImport(JSON.stringify({ app: 'academy-bookshelf', version: 3, collections: [{ name: 'A' }] })), /newer bookshelf/);
  assert.throws(() => C.parseImport(JSON.stringify({ app: 'academy-bookshelf', collections: [] })), /No collections/);
  // A bare list of collections is fine too, and a byte order mark at the start is ignored
  assert.strictEqual(C.parseImport('\uFEFF' + JSON.stringify([{ name: 'A', books: ['b'] }])).collections.list[0].name, 'A');
});

test('merge: same name adds books, new names are added, nothing is deleted', () => {
  const here = C.normalize([{ id: 'c-a', name: 'Unit 1', books: ['b1'] }, { id: 'c-b', name: 'Keep me', books: [] }]);
  const file = C.normalize([{ id: 'c-a', name: 'unit 1', books: ['b1', 'b2'] }, { id: 'c-b', name: 'Brand new', books: ['b9'] }]);
  const m = C.merge(here, file);
  assert.strictEqual(m.added, 1);
  assert.strictEqual(m.updated, 1);
  assert.deepStrictEqual(m.state.list.map((c) => [c.name, c.books]), [['Unit 1', ['b1', 'b2']], ['Keep me', []], ['Brand new', ['b9']]]);
  // The new one had an id already used here: it gets its own
  assert.strictEqual(new Set(m.state.list.map((c) => c.id)).size, 3);
  const mq = C.mergeQuestions({ books: { b1: ['A'] } }, { books: { b1: ['A', 'B'], b2: ['C'] } });
  assert.deepStrictEqual(mq.state.books, { b1: ['A', 'B'], b2: ['C'] });
  assert.strictEqual(mq.added, 2);
});
