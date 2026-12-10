// Basic checks for the server. Run with: npm test
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');

process.env.LIBRARY_DIR = path.join(__dirname, '..', 'sample-library');
process.env.TEACHER_PASSWORD = 'teach';
process.env.STUDENT_PASSWORD = 'learn';
const app = require('../server');

let base;
let server;
test.before(() => new Promise((resolve) => {
  server = app.listen(0, () => { base = `http://127.0.0.1:${server.address().port}`; resolve(); });
}));
test.after(() => server.close());

async function login(password) {
  const res = await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password }) });
  return { res, cookie: (res.headers.get('set-cookie') || '').split(';')[0] };
}

test('books are private until you log in', async () => {
  assert.strictEqual((await fetch(base + '/api/books')).status, 401);
  assert.strictEqual((await fetch(base + '/library/sample-book/book.pdf')).status, 401);
});

test('a wrong password is refused', async () => {
  const { res } = await login('nope');
  assert.strictEqual(res.status, 401);
});

test('teachers see the books, hotspots and answers', async () => {
  const { cookie } = await login('teach');
  const list = await (await fetch(base + '/api/books', { headers: { cookie } })).json();
  assert.strictEqual(list.role, 'teacher');
  assert.ok(list.books.some((b) => b.id === 'sample-book'));
  const one = await (await fetch(base + '/api/books/sample-book', { headers: { cookie } })).json();
  assert.ok(one.book.hotspots.length > 0);
  assert.ok(one.book.hotspots[0].url.startsWith('/library/sample-book/'));
  assert.ok(one.book.answers.length > 0);
  const pdf = await fetch(base + one.book.pdfUrl, { headers: { cookie } });
  assert.strictEqual(pdf.status, 200);
});

test('students do not receive the answers', async () => {
  const { cookie } = await login('learn');
  const one = await (await fetch(base + '/api/books/sample-book', { headers: { cookie } })).json();
  assert.strictEqual(one.role, 'student');
  assert.strictEqual(one.book.answers.length, 0);
});

test('audio supports seeking and book.json stays hidden', async () => {
  const { cookie } = await login('teach');
  const part = await fetch(base + '/library/sample-book/audio/track-01.mp3', { headers: { cookie, range: 'bytes=0-9' } });
  assert.strictEqual(part.status, 206);
  assert.strictEqual((await fetch(base + '/library/sample-book/book.json', { headers: { cookie } })).status, 404);
  assert.strictEqual((await fetch(base + '/library/..%2fserver.js', { headers: { cookie } })).status, 404);
  assert.strictEqual((await fetch(base + '/api/books/..', { headers: { cookie } })).status, 404);
});
