// The book list with odd book.json files, and the caching rules that keep smartboards up to date.
// Uses its own library folder in a temp directory.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const lib = fs.mkdtempSync(path.join(os.tmpdir(), 'bookshelf-lib-'));
const pdf = fs.readFileSync(path.join(__dirname, '..', 'sample-library', 'sample-book', 'book.pdf'));
function book(folder, json, files = { 'book.pdf': pdf }) {
  fs.mkdirSync(path.join(lib, folder), { recursive: true });
  if (json !== undefined) fs.writeFileSync(path.join(lib, folder, 'book.json'), json);
  for (const [name, data] of Object.entries(files)) fs.writeFileSync(path.join(lib, folder, name), data);
}
book('Notepad_BOM', '\uFEFF{"title":"Saved in Notepad","shelf":"Oxford","level":"Level 10"}');
book('Broken', '{"title": "Oops",}');
book('Array', '[1, 2]');
book('Null', 'null');
book('Empty', '');
book('Numbers', '{"title": 42, "shelf": 7, "level": 2, "order": "first", "tags": "songs, phonics", "color": "red;x:y"}');
book('Missing_pdf', '{"title":"Named PDF missing","pdf":"nope.pdf","shelf":"Oxford","level":"Level 2"}');
book('Escape', '{"title":"Escape","pdf":"../Broken/book.pdf","cover":"../../etc/passwd"}');
book('No_pdf_at_all', '{"title":"Nothing yet"}', {});
book('With_cover', '{"title":"Cover","cover":"cover.jpg"}', { 'book.pdf': pdf, 'cover.jpg': 'jpg' });

process.env.LIBRARY_DIR = lib;
process.env.TEACHER_PASSWORD = 'teach';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'bookshelf-data-'));
const app = require('../server');

let base;
let server;
let cookie;
test.before(() => new Promise((resolve) => {
  server = app.listen(0, async () => {
    base = `http://127.0.0.1:${server.address().port}`;
    const res = await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: 'teach' }) });
    cookie = (res.headers.get('set-cookie') || '').split(';')[0];
    resolve();
  });
}));
test.after(() => { server.close(); fs.rmSync(lib, { recursive: true, force: true }); });
const get = (url) => fetch(base + url, { headers: { cookie } });

test('every odd book.json still gives a book on the shelf, with a note for the teacher', async () => {
  const res = await get('/api/books');
  assert.strictEqual(res.status, 200);
  const { books } = await res.json();
  const by = Object.fromEntries(books.map((b) => [b.id, b]));
  assert.ok(!by.No_pdf_at_all, 'a folder without a PDF is not a book yet');
  assert.strictEqual(by.Notepad_BOM.title, 'Saved in Notepad');
  assert.strictEqual(by.Notepad_BOM.problem, null);
  assert.match(by.Broken.problem, /mistake/);
  assert.strictEqual(by.Broken.title, 'Broken');
  assert.match(by.Array.problem, /start with \{/);
  assert.match(by.Null.problem, /start with \{/);
  assert.strictEqual(by.Empty.problem, null);
  assert.strictEqual(by.Numbers.title, '42');
  assert.strictEqual(by.Numbers.shelf, '7');
  assert.deepStrictEqual(by.Numbers.tags, ['songs', 'phonics']);
  assert.strictEqual(by.Numbers.color, '');
  assert.match(by.Missing_pdf.problem, /nope\.pdf/);
  assert.match(by.Missing_pdf.pdfUrl, /^\/library\/Missing_pdf\/book\.pdf\?v=/);
  assert.match(by.Escape.pdfUrl, /^\/library\/Escape\/book\.pdf\?v=/);
  assert.strictEqual(by.Escape.coverUrl, null);
  assert.match(by.With_cover.coverUrl, /^\/library\/With_cover\/cover\.jpg\?v=/);
  // Natural order: Level 2 before Level 10 on the Oxford shelf
  const oxford = books.filter((b) => b.shelf === 'Oxford').map((b) => b.id);
  assert.deepStrictEqual(oxford, ['Missing_pdf', 'Notepad_BOM']);
  // Manage books copes with the same folders
  const manage = await (await get('/api/manage')).json();
  assert.ok(manage.books.some((b) => b.id === 'No_pdf_at_all' && b.title === 'Nothing yet'));
  assert.ok(manage.books.some((b) => b.id === 'Numbers' && b.shelf === '7'));
});

test('a replaced PDF gets a new address, so nobody sees the old one', async () => {
  const before = (await (await get('/api/books')).json()).books.find((b) => b.id === 'Empty').pdfUrl;
  const file = path.join(lib, 'Empty', 'book.pdf');
  fs.writeFileSync(file, Buffer.concat([pdf, Buffer.from('\n% new version\n')]));
  const after = (await (await get('/api/books')).json()).books.find((b) => b.id === 'Empty').pdfUrl;
  assert.notStrictEqual(before, after);
  const one = await (await get('/api/books/Empty')).json();
  assert.strictEqual(one.book.pdfUrl, after);
});

test('caching: versioned files are kept, everything else is checked again', async () => {
  const { books } = await (await get('/api/books')).json();
  const url = books.find((b) => b.id === 'Notepad_BOM').pdfUrl;
  assert.match((await get(url)).headers.get('cache-control'), /immutable/);
  assert.strictEqual((await get(url.replace(/\?.*$/, ''))).headers.get('cache-control'), 'no-cache');
  assert.strictEqual((await get('/api/books')).headers.get('cache-control'), 'no-cache');
  assert.strictEqual((await get('/js/shelf.js')).headers.get('cache-control'), 'no-cache');
  assert.strictEqual((await get('/js/bookdata.js')).status, 200);
  assert.strictEqual((await get('/api/teachers/me/data')).headers.get('cache-control'), 'no-store');
});

test('editing a book saved by Notepad (with a BOM) works and keeps its settings', async () => {
  const res = await fetch(base + '/api/books/Notepad_BOM', { method: 'PATCH', headers: { cookie, 'Content-Type': 'application/json' }, body: JSON.stringify({ subtitle: 'New' }) });
  assert.strictEqual(res.status, 200);
  const saved = JSON.parse(fs.readFileSync(path.join(lib, 'Notepad_BOM', 'book.json'), 'utf8'));
  assert.strictEqual(saved.title, 'Saved in Notepad');
  assert.strictEqual(saved.subtitle, 'New');
  // A book.json that is a list is refused, never overwritten
  const bad = await fetch(base + '/api/books/Array', { method: 'PATCH', headers: { cookie, 'Content-Type': 'application/json' }, body: JSON.stringify({ subtitle: 'x' }) });
  assert.strictEqual(bad.status, 400);
  assert.strictEqual(fs.readFileSync(path.join(lib, 'Array', 'book.json'), 'utf8'), '[1, 2]');
});
