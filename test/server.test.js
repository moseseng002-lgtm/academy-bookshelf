// Basic checks for the server. Run with: npm test
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');

process.env.LIBRARY_DIR = path.join(__dirname, '..', 'sample-library');
process.env.TEACHER_PASSWORD = 'teach';
process.env.STUDENT_PASSWORD = 'learn';
process.env.TRUST_PROXY = '1';
process.env.DATA_DIR = require('fs').mkdtempSync(path.join(require('os').tmpdir(), 'bookshelf-data-'));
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

// A tiny zip maker for the tests (files are stored, not compressed).
function makeZip(files) {
  const zlib = require('zlib');
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const data = Buffer.from(content);
    const nameBuf = Buffer.from(name);
    const crc = zlib.crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(nameBuf.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20); central.writeUInt32LE(data.length, 24); central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, nameBuf, data);
    centrals.push(central, nameBuf);
    offset += 30 + nameBuf.length + data.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(files).length, 8); end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

test('teachers can add, change and remove books, and add books from a zip', async () => {
  const fs = require('fs');
  const lib = path.join(__dirname, '..', 'sample-library');
  const made = [];
  const { cookie } = await login('teach');
  const json = { cookie, 'Content-Type': 'application/json' };
  try {
    // A new book: folder, then its PDF and a sound file in a sub-folder.
    const res = await fetch(base + '/api/books', { method: 'POST', headers: json, body: JSON.stringify({ title: 'Zz Test: Book?', shelf: 'Tests' }) });
    assert.strictEqual(res.status, 201);
    const { id } = await res.json();
    made.push(id);
    assert.strictEqual(id, 'Zz Test Book'); // characters Windows does not allow are removed
    const pdf = fs.readFileSync(path.join(lib, 'sample-book', 'book.pdf'));
    const up = await fetch(`${base}/api/books/${encodeURIComponent(id)}/upload?name=My%20Book.pdf`, { method: 'PUT', headers: { cookie }, body: pdf });
    assert.strictEqual((await up.json()).type, 'pdf');
    const snd = await fetch(`${base}/api/books/${encodeURIComponent(id)}/upload?name=a.mp3&path=Unit_1%2Fa.mp3`, { method: 'PUT', headers: { cookie }, body: 'abc' });
    assert.strictEqual((await snd.json()).file, 'audio/Unit_1/a.mp3');
    const evil = await fetch(`${base}/api/books/${encodeURIComponent(id)}/upload?name=a.mp3&path=..%2F..%2Fa.mp3`, { method: 'PUT', headers: { cookie }, body: 'abc' });
    assert.strictEqual(evil.status, 400);
    const exe = await fetch(`${base}/api/books/${encodeURIComponent(id)}/upload?name=run.exe`, { method: 'PUT', headers: { cookie }, body: 'abc' });
    assert.strictEqual(exe.status, 400);
    let manage = await (await fetch(base + '/api/manage', { headers: { cookie } })).json();
    const mine = manage.books.find((b) => b.id === id);
    assert.ok(mine.hasPdf && mine.audio === 1 && mine.shelf === 'Tests');

    // Change the details; other settings stay.
    await fetch(`${base}/api/books/${encodeURIComponent(id)}`, { method: 'PATCH', headers: json, body: JSON.stringify({ level: 'Level 9' }) });
    const saved = JSON.parse(fs.readFileSync(path.join(lib, id, 'book.json'), 'utf8'));
    assert.strictEqual(saved.level, 'Level 9');
    assert.strictEqual(saved.pdf, 'My Book.pdf');
    assert.strictEqual(saved.title, 'Zz Test: Book?');

    // Students cannot change anything.
    const student = await login('learn');
    const denied = await fetch(base + '/api/books', { method: 'POST', headers: { cookie: student.cookie, 'Content-Type': 'application/json' }, body: '{"title":"x"}' });
    assert.strictEqual(denied.status, 403);

    // A zip with two books inside an outer folder, plus junk that must be skipped.
    const zip = makeZip({
      'Library/Zz Zip One/one.pdf': pdf,
      'Library/Zz Zip One/book.json': JSON.stringify({ title: 'Zip One', units: [{ title: 'Unit 1', page: 1 }] }),
      'Library/Zz Zip One/audio/Unit_1/t.mp3': 'abc',
      'Library/Zz Zip One/run.exe': 'nope',
      'Library/Zz Zip Two/two.pdf': pdf,
      '__MACOSX/Library/._junk': 'x',
      'Library/Zz No Pdf/audio/x.mp3': 'abc',
    });
    const imp = await fetch(base + '/api/library/import?name=books.zip', { method: 'PUT', headers: { cookie }, body: zip });
    assert.strictEqual(imp.status, 200);
    const report = (await imp.json()).books;
    made.push('Zz Zip One', 'Zz Zip Two');
    assert.deepStrictEqual(report.map((b) => b.id).sort(), ['Zz No Pdf', 'Zz Zip One', 'Zz Zip Two']);
    assert.ok(report.find((b) => b.id === 'Zz No Pdf').skipped);
    assert.strictEqual(report.find((b) => b.id === 'Zz Zip One').files, 3);
    assert.ok(fs.existsSync(path.join(lib, 'Zz Zip One', 'audio', 'Unit_1', 't.mp3')));
    assert.ok(!fs.existsSync(path.join(lib, 'Zz Zip One', 'run.exe')));
    const one = await (await fetch(base + '/api/books/' + encodeURIComponent('Zz Zip One'), { headers: { cookie } })).json();
    assert.strictEqual(one.book.units[0].title, 'Unit 1');
    // A "Teacher resources" folder in the zip goes to the Teacher resources page, grouped by its subfolders.
    const zip2 = makeZip({
      'Pack/Zz Zip Three/three.pdf': pdf,
      'Pack/Teacher resources/Zz Group/Answer Key.pdf': pdf,
      'Pack/Teacher resources/Zz Group/plan.docx': 'doc',
      'Pack/Teacher resources/Zz Group/run.exe': 'nope',
    });
    const imp2 = await fetch(base + '/api/library/import?name=pack.zip', { method: 'PUT', headers: { cookie }, body: zip2 });
    assert.strictEqual(imp2.status, 200);
    const report2 = (await imp2.json()).books;
    made.push('Zz Zip Three', path.join('_resources', 'teacher', 'Zz Group'));
    assert.deepStrictEqual(report2.map((b) => b.id).sort(), ['Teacher resources: Zz Group', 'Zz Zip Three']);
    assert.strictEqual(report2.find((b) => b.area === 'teacher').files, 2);
    assert.ok(fs.existsSync(path.join(lib, '_resources', 'teacher', 'Zz Group', 'Answer Key.pdf')));
    assert.ok(!fs.existsSync(path.join(lib, '_resources', 'teacher', 'Zz Group', 'run.exe')));
    assert.ok(!fs.existsSync(path.join(lib, 'Teacher resources')));
    const areas = await (await fetch(base + '/api/resources', { headers: { cookie } })).json();
    assert.ok(areas.teacher.some((g) => g.group === 'Zz Group' && g.items.length === 2));

    // A "Tests" folder goes to the Tests page; a book's own "Tests" folder stays with the book.
    const zip3 = makeZip({
      'Tests/Zz Tests/Unit 1 test.pdf': pdf,
      'Tests/Zz Tests/notes.exe': 'nope',
      'Zz Zip Four/four.pdf': pdf,
      'Zz Zip Four/Tests/inside.pdf': pdf,
    });
    const imp3 = await fetch(base + '/api/library/import?name=tests.zip', { method: 'PUT', headers: { cookie }, body: zip3 });
    assert.strictEqual(imp3.status, 200);
    const report3 = (await imp3.json()).books;
    made.push('Zz Zip Four', path.join('_resources', 'tests', 'Zz Tests'));
    assert.deepStrictEqual(report3.map((b) => b.id).sort(), ['Tests: Zz Tests', 'Zz Zip Four']);
    assert.strictEqual(report3.find((b) => b.area === 'tests').files, 1);
    assert.ok(fs.existsSync(path.join(lib, '_resources', 'tests', 'Zz Tests', 'Unit 1 test.pdf')));
    assert.ok(!fs.existsSync(path.join(lib, '_resources', 'tests', 'Zz Tests', 'notes.exe')));
    const withTests = await (await fetch(base + '/api/resources', { headers: { cookie } })).json();
    const testFile = withTests.tests.find((g) => g.group === 'Zz Tests').items[0];
    assert.strictEqual(testFile.ext, 'pdf');
    assert.strictEqual((await fetch(base + testFile.url, { headers: { cookie } })).status, 200);
    // Teacher resources files with "test" in the name show on the Tests page too.
    const zip4 = makeZip({ 'Teacher resources/Zz Mixed/Unit 2 Test.pdf': pdf, 'Teacher resources/Zz Mixed/Latest plan.pdf': pdf });
    assert.strictEqual((await fetch(base + '/api/library/import?name=mixed.zip', { method: 'PUT', headers: { cookie }, body: zip4 })).status, 200);
    made.push(path.join('_resources', 'teacher', 'Zz Mixed'));
    const mixed = (await (await fetch(base + '/api/resources', { headers: { cookie } })).json()).tests.find((g) => g.group === 'Zz Mixed');
    assert.deepStrictEqual(mixed.items.map((it) => [it.title, it.area]), [['Unit 2 Test', 'teacher']]);
    const pupil = await login('learn');
    assert.strictEqual((await fetch(base + testFile.url, { headers: { cookie: pupil.cookie } })).status, 403);
    assert.strictEqual((await (await fetch(base + '/api/resources', { headers: { cookie: pupil.cookie } })).json()).tests.length, 0);

    const bad = await fetch(base + '/api/library/import?name=x.zip', { method: 'PUT', headers: { cookie }, body: 'not a zip' });
    assert.strictEqual(bad.status, 400);

    // Delete moves the book into the hidden #deleted folder.
    const del = await fetch(`${base}/api/books/${encodeURIComponent(id)}`, { method: 'DELETE', headers: { cookie } });
    assert.strictEqual(del.status, 200);
    assert.ok(!fs.existsSync(path.join(lib, id)));
    manage = await (await fetch(base + '/api/manage', { headers: { cookie } })).json();
    assert.ok(!manage.books.some((b) => b.id === id));
  } finally {
    for (const d of made) fs.rmSync(path.join(lib, d), { recursive: true, force: true });
    for (const d of ['#deleted', '#uploads']) fs.rmSync(path.join(lib, d), { recursive: true, force: true });
  }
});

test('a Student Book finds its Workbook', async () => {
  const fs = require('fs');
  const lib = path.join(__dirname, '..', 'sample-library');
  const pdf = fs.readFileSync(path.join(lib, 'sample-book', 'book.pdf'));
  const books = { 'zz-sb': 'Course 1 Student Book', 'zz-wb': 'Course 1 Workbook' };
  try {
    for (const [dir, title] of Object.entries(books)) {
      fs.mkdirSync(path.join(lib, dir));
      fs.writeFileSync(path.join(lib, dir, 'b.pdf'), pdf);
      fs.writeFileSync(path.join(lib, dir, 'book.json'), JSON.stringify({ title, units: [{ title: 'Unit 1', page: 2 }] }));
    }
    const { cookie } = await login('learn');
    const sb = await (await fetch(base + '/api/books/zz-sb', { headers: { cookie } })).json();
    assert.strictEqual(sb.book.companion.id, 'zz-wb');
    assert.strictEqual(sb.book.companion.units[0].page, 2);
  } finally {
    for (const dir of Object.keys(books)) fs.rmSync(path.join(lib, dir), { recursive: true, force: true });
  }
});

test('Videos are for everyone; Teacher resources are for teachers only', async () => {
  const fs = require('fs');
  const lib = path.join(__dirname, '..', 'sample-library');
  const teacher = await login('teach');
  const student = await login('learn');
  try {
    const v = await fetch(base + '/api/resources/upload?area=videos&group=Songs&name=Hello%20Song.mp4', { method: 'PUT', headers: { cookie: teacher.cookie }, body: 'vid' });
    assert.strictEqual(v.status, 200);
    const t = await fetch(base + '/api/resources/upload?area=teacher&group=Tests&name=Unit%201%20test.docx', { method: 'PUT', headers: { cookie: teacher.cookie }, body: 'doc' });
    const tFile = await t.json();
    const exe = await fetch(base + '/api/resources/upload?area=teacher&name=x.exe', { method: 'PUT', headers: { cookie: teacher.cookie }, body: 'x' });
    assert.strictEqual(exe.status, 400);
    const up = await fetch(base + '/api/resources/upload?area=videos&name=x.mp4', { method: 'PUT', headers: { cookie: student.cookie }, body: 'x' });
    assert.strictEqual(up.status, 403);

    const forStudent = await (await fetch(base + '/api/resources', { headers: { cookie: student.cookie } })).json();
    assert.ok(forStudent.videos.some((g) => g.group === 'Songs' && g.items[0].title === 'Hello Song'));
    assert.ok(forStudent.videos.some((g) => g.book === 'sample-book')); // the book's own video
    const bookAudio = forStudent.audio.find((g) => g.book === 'sample-book');
    assert.ok(bookAudio && bookAudio.items.some((t) => t.file === 'audio/track-01.mp3' && t.page === 2)); // the book's tracks, with their page
    const a = await fetch(base + '/api/resources/upload?area=audio&group=Songs&name=Hello.mp3', { method: 'PUT', headers: { cookie: teacher.cookie }, body: 'snd' });
    assert.strictEqual(a.status, 200);
    const notMp3 = await fetch(base + '/api/resources/upload?area=audio&name=Hello.mp4', { method: 'PUT', headers: { cookie: teacher.cookie }, body: 'x' });
    assert.strictEqual(notMp3.status, 400);
    assert.strictEqual(forStudent.teacher.length, 0);
    assert.strictEqual((await fetch(base + tFile.url, { headers: { cookie: student.cookie } })).status, 403);
    assert.strictEqual((await fetch(base + '/library/_resources/teacher/Tests/Unit%201%20test.docx', { headers: { cookie: student.cookie } })).status, 404);
    assert.strictEqual((await fetch(base + tFile.url, { headers: { cookie: teacher.cookie } })).status, 200);
    const forTeacher = await (await fetch(base + '/api/resources', { headers: { cookie: teacher.cookie } })).json();
    assert.strictEqual(forTeacher.teacher[0].items[0].ext, 'docx');
    const books = await (await fetch(base + '/api/books', { headers: { cookie: teacher.cookie } })).json();
    assert.ok(!books.books.some((b) => b.id === '_resources'));

    const del = await fetch(base + '/api/resources?area=teacher&file=Tests%2FUnit%201%20test.docx', { method: 'DELETE', headers: { cookie: teacher.cookie } });
    assert.strictEqual(del.status, 200);
    assert.strictEqual((await fetch(base + tFile.url, { headers: { cookie: teacher.cookie } })).status, 404);
  } finally {
    for (const d of ['_resources', '#deleted']) fs.rmSync(path.join(lib, d), { recursive: true, force: true });
  }
});

test('each teacher picks their name with a PIN and gets their own saved things', async () => {
  const teacher = await login('teach');
  const student = await login('learn');
  const json = { 'Content-Type': 'application/json' };
  const call = (cookie, method, url, body) => fetch(base + url, { method, headers: { cookie, ...json }, body: body && JSON.stringify(body) });
  const cookieOf = (res, name) => (res.headers.getSetCookie() || []).map((c) => c.split(';')[0]).find((c) => c.startsWith(name + '='));

  // No teacher chosen yet: pages are told to ask "Who's teaching?". Students are not asked.
  let me = await (await call(teacher.cookie, 'GET', '/api/teachers/me/data')).json();
  assert.strictEqual(me.needTeacher, true);
  me = await (await call(student.cookie, 'GET', '/api/teachers/me/data')).json();
  assert.strictEqual(me.teacher, null);
  assert.ok(!me.needTeacher);
  assert.strictEqual((await call(student.cookie, 'GET', '/api/teachers')).status, 403);

  // Add two teachers. Adding one also chooses them.
  assert.strictEqual((await call(teacher.cookie, 'POST', '/api/teachers', { name: 'Ms. Kim', pin: '12a4' })).status, 400);
  const addKim = await call(teacher.cookie, 'POST', '/api/teachers', { name: 'Ms. Kim', pin: '1234' });
  assert.strictEqual(addKim.status, 200);
  const kim = (await addKim.json()).teacher;
  const kimCookie = `${teacher.cookie}; ${cookieOf(addKim, 'ab_teacher')}`;
  assert.strictEqual((await call(teacher.cookie, 'POST', '/api/teachers', { name: 'ms. kim', pin: '1111' })).status, 400);
  const lee = (await (await call(teacher.cookie, 'POST', '/api/teachers', { name: 'Mr. Lee', pin: '5678' })).json()).teacher;
  const list = await (await call(teacher.cookie, 'GET', '/api/teachers')).json();
  assert.deepStrictEqual(list.teachers.map((t) => t.name), ['Ms. Kim', 'Mr. Lee']);
  assert.ok(!JSON.stringify(list).includes('salt'));

  // Kim's things are saved and come back; unknown keys are ignored.
  const put = await call(kimCookie, 'PUT', '/api/teachers/me/data', { set: { 'recent-books': '[{"id":"sample-book","page":3}]', 'last:sample-book': '3', 'pinned-books': '["sample-book"]', 'shelf-collections': '{"v":1,"list":[]}', 'warmup-questions': '{"v":1,"books":{}}', 'ink:x:1': 'no', evil: 'x' } });
  assert.strictEqual(put.status, 200);
  me = await (await call(kimCookie, 'GET', '/api/teachers/me/data')).json();
  assert.strictEqual(me.teacher.name, 'Ms. Kim');
  assert.deepStrictEqual(Object.keys(me.data).sort(), ['last:sample-book', 'pinned-books', 'recent-books', 'shelf-collections', 'warmup-questions']);

  // Lee: a wrong PIN is refused; the right one gives Lee's (empty) things, not Kim's.
  assert.strictEqual((await call(teacher.cookie, 'POST', `/api/teachers/${lee.id}/select`, { pin: '0000' })).status, 403);
  const pickLee = await call(teacher.cookie, 'POST', `/api/teachers/${lee.id}/select`, { pin: '5678' });
  assert.strictEqual(pickLee.status, 200);
  const leeCookie = `${teacher.cookie}; ${cookieOf(pickLee, 'ab_teacher')}`;
  me = await (await call(leeCookie, 'GET', '/api/teachers/me/data')).json();
  assert.deepStrictEqual(me.data, {});

  // A student cannot use a teacher's profile cookie.
  me = await (await call(`${student.cookie}; ${cookieOf(pickLee, 'ab_teacher')}`, 'GET', '/api/teachers/me/data')).json();
  assert.strictEqual(me.teacher, null);

  // Change a PIN: needs the PIN now, or the teacher password when it is forgotten.
  assert.strictEqual((await call(teacher.cookie, 'PATCH', `/api/teachers/${kim.id}`, { pin: '9999', newPin: '4321' })).status, 403);
  assert.strictEqual((await call(teacher.cookie, 'PATCH', `/api/teachers/${kim.id}`, { password: 'teach', newPin: '4321', name: 'Mrs. Kim' })).status, 200);
  assert.strictEqual((await call(teacher.cookie, 'POST', `/api/teachers/${kim.id}/select`, { pin: '1234' })).status, 403);
  assert.strictEqual((await call(teacher.cookie, 'POST', `/api/teachers/${kim.id}/select`, { pin: '4321' })).status, 200);

  // Remove Lee (with Lee's PIN): Lee's things go too.
  assert.strictEqual((await call(teacher.cookie, 'DELETE', `/api/teachers/${lee.id}`, { pin: '5678' })).status, 200);
  const after = await (await call(teacher.cookie, 'GET', '/api/teachers')).json();
  assert.deepStrictEqual(after.teachers.map((t) => t.name), ['Mrs. Kim']);
  me = await (await call(leeCookie, 'GET', '/api/teachers/me/data')).json();
  assert.strictEqual(me.needTeacher, true);

  // Logging out forgets the chosen teacher.
  const out = await call(kimCookie, 'POST', '/api/logout');
  assert.ok((out.headers.getSetCookie() || []).some((c) => c.startsWith('ab_teacher=;')));
});

test('the English and Korean sides each have their own books and resources', async () => {
  const fs = require('fs');
  const lib = process.env.LIBRARY_DIR;
  const { cookie } = await login('teach');
  const json = { cookie, 'Content-Type': 'application/json' };
  let id;
  try {
    const made = await fetch(base + '/api/books?side=korean', { method: 'POST', headers: json, body: JSON.stringify({ title: 'Zz Korean Book' }) });
    assert.strictEqual(made.status, 201);
    id = (await made.json()).id;
    const pdf = '%PDF-1.4\n%%EOF\n';
    assert.strictEqual((await fetch(`${base}/api/books/${encodeURIComponent(id)}/upload?name=k.pdf`, { method: 'PUT', headers: { cookie }, body: pdf })).status, 200);
    const en = await (await fetch(base + '/api/books', { headers: { cookie } })).json();
    const ko = await (await fetch(base + '/api/books?side=korean', { headers: { cookie } })).json();
    assert.ok(!en.books.some((b) => b.id === id));
    assert.deepStrictEqual(ko.books.map((b) => b.id), [id]);
    assert.strictEqual(ko.side, 'korean');
    assert.strictEqual(en.sideCounts.korean, 1);
    const manageKo = await (await fetch(base + '/api/manage?side=korean', { headers: { cookie } })).json();
    assert.deepStrictEqual(manageKo.books.map((b) => b.id), [id]);

    // Move it to the English side.
    await fetch(`${base}/api/books/${encodeURIComponent(id)}`, { method: 'PATCH', headers: json, body: JSON.stringify({ side: 'english' }) });
    const en2 = await (await fetch(base + '/api/books', { headers: { cookie } })).json();
    assert.ok(en2.books.some((b) => b.id === id));

    // Resources are kept apart too.
    const up = await fetch(base + '/api/resources/upload?area=teacher&group=Korean&name=plan.pdf&side=korean', { method: 'PUT', headers: { cookie }, body: pdf });
    assert.strictEqual(up.status, 200);
    const url = (await up.json()).url;
    assert.ok(url.startsWith('/resources-files/korean/teacher/'));
    assert.strictEqual((await fetch(base + url, { headers: { cookie } })).status, 200);
    const resKo = await (await fetch(base + '/api/resources?side=korean', { headers: { cookie } })).json();
    const resEn = await (await fetch(base + '/api/resources', { headers: { cookie } })).json();
    assert.ok(resKo.teacher.some((g) => g.group === 'Korean'));
    assert.ok(!resEn.teacher.some((g) => g.group === 'Korean'));
    assert.ok(!resEn.teacher.some((g) => g.group === 'korean'));
  } finally {
    if (id) fs.rmSync(path.join(lib, id), { recursive: true, force: true });
    for (const d of ['_resources', '#deleted']) fs.rmSync(path.join(lib, d), { recursive: true, force: true });
  }
});

test('behind an https proxy the login cookies are marked Secure', async () => {
  const plain = await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: 'teach' }) });
  assert.ok(!/;\s*Secure/i.test(plain.headers.get('set-cookie')));
  const res = await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-Proto': 'https' }, body: JSON.stringify({ password: 'teach' }) });
  const cookies = res.headers.getSetCookie();
  assert.ok(cookies.length >= 2);
  for (const c of cookies) assert.ok(/;\s*Secure/i.test(c), c);
});

test('the student link opens audio and videos only, and stops working when changed', async () => {
  const { cookie: teacher } = await login('teach');
  assert.strictEqual((await (await fetch(base + '/api/listen-link', { headers: { cookie: teacher } })).json()).code, null);
  const { cookie: student } = await login('learn');
  assert.strictEqual((await fetch(base + '/api/listen-link', { method: 'POST', headers: { cookie: student } })).status, 403);
  const { code } = await (await fetch(base + '/api/listen-link', { method: 'POST', headers: { cookie: teacher } })).json();
  assert.ok(code && code.length >= 10);

  const wrong = await fetch(base + '/listen/nope', { redirect: 'manual' });
  assert.strictEqual(wrong.headers.get('location'), '/login?link=old');
  const open = await fetch(base + '/listen/' + code, { redirect: 'manual' });
  assert.strictEqual(open.headers.get('location'), '/audio');
  const cookie = open.headers.getSetCookie()[0].split(';')[0];

  const res = await (await fetch(base + '/api/resources', { headers: { cookie } })).json();
  assert.strictEqual(res.role, 'listener');
  assert.deepStrictEqual(res.teacher, []);
  assert.strictEqual((await fetch(base + '/library/sample-book/audio/track-01.mp3', { headers: { cookie } })).status, 200);
  assert.strictEqual((await fetch(base + '/library/sample-book/book.pdf', { headers: { cookie } })).status, 404);
  const books = await fetch(base + '/api/books', { headers: { cookie } });
  assert.strictEqual(books.status, 401);
  assert.strictEqual((await books.json()).listener, true);
  assert.strictEqual((await fetch(base + '/api/books/sample-book', { headers: { cookie } })).status, 401);
  assert.strictEqual((await fetch(base + '/api/listen-link', { headers: { cookie } })).status, 401);

  // A new link: the old one and everyone who used it are out.
  await fetch(base + '/api/listen-link', { method: 'POST', headers: { cookie: teacher } });
  assert.strictEqual((await fetch(base + '/api/resources', { headers: { cookie } })).status, 401);
  assert.strictEqual((await fetch(base + '/listen/' + code, { redirect: 'manual' })).headers.get('location'), '/login?link=old');
  await fetch(base + '/api/listen-link', { method: 'DELETE', headers: { cookie: teacher } });
  assert.strictEqual((await (await fetch(base + '/api/listen-link', { headers: { cookie: teacher } })).json()).code, null);
  assert.strictEqual((await fetch(base + '/vendor/qrcode.js')).status, 200);
});

test('the student link tells teachers this computer\'s network addresses', async () => {
  const { cookie } = await login('teach');
  const res = await fetch(`${base}/api/listen-link`, { headers: { cookie } });
  assert.strictEqual(res.status, 200);
  const body = await res.json();
  assert.ok(Array.isArray(body.lan));
  for (const ip of body.lan) assert.match(ip, /^\d+\.\d+\.\d+\.\d+$/);
  assert.ok(!body.lan.includes('127.0.0.1'));
});

test('the Get the app page and the app download need no login', async () => {
  assert.strictEqual((await fetch(base + '/get-app')).status, 200);
  const manifest = await fetch(base + '/manifest.webmanifest');
  assert.strictEqual(manifest.status, 200);
  assert.strictEqual((await manifest.json()).name, 'Academy Bookshelf');
  const apps = await (await fetch(base + '/api/apps')).json();
  assert.match(apps.androidOnline, /^https:\/\/github\.com\/moseseng002-lgtm\/academy-bookshelf\/releases\/latest\/download\/academy-bookshelf\.apk$/);
  if (!apps.android) assert.strictEqual((await fetch(base + '/apps/academy-bookshelf.apk')).status, 404);
});
