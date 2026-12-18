// Check answers (public/js/check.js) and the students' check endpoint, which must never send the answers.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const C = require('../public/js/check.js');

test('typed answers: case, punctuation and quotes do not matter', () => {
  assert.strictEqual(C.checkText('gold', 'Gold!'), true);
  assert.strictEqual(C.checkText("didn't", 'didn’t'), true);
  assert.strictEqual(C.checkText('gold', 'silver'), false);
  assert.strictEqual(C.checkText('big / large', 'large'), true);
  assert.strictEqual(C.checkText('big; large', 'big'), true);
  assert.strictEqual(C.checkText('restoration (bringing back)', 'restoration'), true);
  assert.strictEqual(C.checkText('gold', '   '), null);
  assert.strictEqual(C.checkText('', 'x'), null);
  // An open answer (a long sentence) is for the teacher to check
  assert.strictEqual(C.checkText('No. The bears never became extinct as a species at all', 'no'), null);
});

test('tick boxes and circled words', () => {
  assert.strictEqual(C.checkField({ kind: 'tick', text: '✓' }, '✓'), true);
  assert.strictEqual(C.checkField({ kind: 'tick', text: '✗' }, '✓'), false);
  assert.strictEqual(C.checkField({ kind: 'tick', text: '' }, '✓'), null);
  const t = { kind: 'circle', group: 'q1', text: '✓' };
  const f = { kind: 'circle', group: 'q1' };
  const other = { kind: 'circle', group: 'q2' };
  const fields = [t, f, other];
  assert.strictEqual(C.checkField(t, '1', fields), true);
  assert.strictEqual(C.checkField(f, '1', fields), false);
  assert.strictEqual(C.checkField(f, '', fields), null);
  assert.strictEqual(C.checkField(other, '1', fields), null); // its question has no right word in the key
});

test('students check answers on the server without getting them', async () => {
  const lib = fs.mkdtempSync(path.join(os.tmpdir(), 'check-lib-'));
  fs.mkdirSync(path.join(lib, 'b1'));
  fs.copyFileSync(path.join(__dirname, '..', 'sample-library', 'sample-book', 'book.pdf'), path.join(lib, 'b1', 'book.pdf'));
  fs.writeFileSync(path.join(lib, 'b1', 'book.json'), JSON.stringify({ title: 'B1', hotspots: [
    { page: 1, x: 5, y: 5, type: 'audio', file: 'a.mp3' },
    { page: 2, x: 9, y: 9, type: 'answer', text: 'Key text', fields: [
      { x: 1, y: 1, w: 10, h: 3, text: 'gold' },
      { x: 1, y: 5, w: 3, h: 3, kind: 'circle', group: 'q1', text: '✓' },
      { x: 5, y: 5, w: 3, h: 3, kind: 'circle', group: 'q1', text: '' },
    ] },
  ] }));
  process.env.LIBRARY_DIR = lib;
  process.env.TEACHER_PASSWORD = 'teach';
  process.env.STUDENT_PASSWORD = 'learn';
  process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'check-data-'));
  const app = require('../server');
  const server = await new Promise((r) => { const s = app.listen(0, () => r(s)); });
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const login = await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: 'learn' }) });
    const cookie = (login.headers.get('set-cookie') || '').split(';')[0];
    const { book } = await (await fetch(base + '/api/books/b1', { headers: { cookie } })).json();
    const set = book.hotspots.find((h) => h.type === 'answer');
    assert.strictEqual(set.locked, true);
    assert.strictEqual(set.ref, 1);
    assert.ok(!JSON.stringify(book.hotspots).includes('gold'));
    assert.ok(!JSON.stringify(book.hotspots).includes('Key text'));
    assert.strictEqual(set.fields[1].group, 'q1');

    const check = (items) => fetch(base + '/api/books/b1/check', { method: 'POST', headers: { cookie, 'Content-Type': 'application/json' }, body: JSON.stringify({ items }) });
    const res = await check([{ ref: 1, i: 0, mine: 'Gold' }, { ref: 1, i: 0, mine: 'iron' }, { ref: 1, i: 2, mine: '1' }, { ref: 1, i: 1, mine: '1' }, { ref: 0, i: 0, mine: 'x' }, { ref: 9, i: 0, mine: 'x' }, null]);
    assert.strictEqual(res.status, 200);
    assert.deepStrictEqual((await res.json()).results, [true, false, false, true, null, null, null]);
    assert.strictEqual((await fetch(base + '/api/books/b1/check', { method: 'POST' })).status, 401);
    assert.strictEqual((await check([])).status, 200);
  } finally {
    server.close();
  }
});
