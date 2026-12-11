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

test('teachers can save buttons and upload files; students cannot', async () => {
  const fs = require('fs');
  const os = require('os');
  // Work on a copy so the sample book is not changed.
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bookshelf-'));
  fs.cpSync(path.join(__dirname, '..', 'sample-library', 'sample-book'), path.join(tmp, 'copy-book'), { recursive: true });
  const old = process.env.LIBRARY_DIR;
  // The server reads LIBRARY_DIR once, so link the copy into the sample library for this test.
  const link = path.join(__dirname, '..', 'sample-library', 'zz-test-copy');
  fs.symlinkSync(path.join(tmp, 'copy-book'), link);
  try {
    const { cookie } = await login('teach');
    const up = await fetch(base + '/api/books/zz-test-copy/upload?name=new%20track.mp3', { method: 'PUT', headers: { cookie }, body: Buffer.from('abc') });
    assert.strictEqual(up.status, 200);
    const upData = await up.json();
    assert.strictEqual(upData.file, 'audio/new track.mp3');
    const bad = await fetch(base + '/api/books/zz-test-copy/upload?name=..%2F..%2Fevil.js', { method: 'PUT', headers: { cookie }, body: 'x' });
    assert.strictEqual(bad.status, 400);

    const save = await fetch(base + '/api/books/zz-test-copy/hotspots', {
      method: 'PUT', headers: { cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ hotspots: [
        { page: 2, x: 10, y: 20, type: 'audio', file: upData.file, label: '1.01' },
        { page: 3, x: 50, y: 50, type: 'answer', text: '1 a 2 b', label: 'B', fields: [{ x: 10, y: 10, w: 5, h: 2, text: 'a' }] },
        { page: 3, x: 5, y: 5, type: 'audio', file: '../../server.js' },
      ] }),
    });
    assert.strictEqual(save.status, 200);
    const saved = JSON.parse(fs.readFileSync(path.join(tmp, 'copy-book', 'book.json'), 'utf8'));
    assert.strictEqual(saved.title, 'My Day'); // other settings kept
    assert.strictEqual(saved.hotspots.length, 3);
    assert.strictEqual(saved.hotspots[2].file, undefined); // unsafe path dropped
    assert.ok(fs.existsSync(path.join(tmp, 'copy-book', 'book.json.bak')));

    const student = await login('learn');
    const seen = await (await fetch(base + '/api/books/zz-test-copy', { headers: { cookie: student.cookie } })).json();
    const boxes = seen.book.hotspots.filter((h) => h.type === 'answer');
    assert.strictEqual(boxes.length, 1); // students get the empty boxes to type in...
    assert.ok(boxes[0].locked && !boxes[0].text && boxes[0].fields.every((f) => f.text === undefined)); // ...never the answers
    const denied = await fetch(base + '/api/books/zz-test-copy/hotspots', {
      method: 'PUT', headers: { cookie: student.cookie, 'Content-Type': 'application/json' }, body: '{"hotspots":[]}',
    });
    assert.strictEqual(denied.status, 403);
  } finally {
    fs.unlinkSync(link);
    fs.rmSync(tmp, { recursive: true, force: true });
    process.env.LIBRARY_DIR = old;
  }
});
