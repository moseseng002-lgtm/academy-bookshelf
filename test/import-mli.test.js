// tools/import-mli.js: Claudi's Digital Bookshelf books into this bookshelf's book folders.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const M = require('../tools/import-mli.js');

const JPEG = Buffer.from('/9j/4AAQSkZJRgABAQAAAAAAAAD/2wBDAA0JCgsKCA0LCgsODg0PEyAVExISEyccHhcgLikxMC4pLSwzOko+MzZGNywtQFdBRkxOUlNSMj5aYVpQYEpRUk//wAALCAAcABQBAREA/8QAFQABAQAAAAAAAAAAAAAAAAAAAAf/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oACAEBAAA/AKcAAAD/2Q==', 'base64'); // 20 x 28, white

function fakeShelf() {
  const src = fs.mkdtempSync(path.join(os.tmpdir(), 'mli-src-'));
  const write = (rel, data) => { fs.mkdirSync(path.dirname(path.join(src, rel)), { recursive: true }); fs.writeFileSync(path.join(src, rel), data); };
  write('data/library.js', 'window.LIB = ' + JSON.stringify({
    title: 'MLI',
    courses: [{ id: 'giil', title: 'Gold Island', subtitle: 'Oxford Discover 5 Reader', base: 'courses/giil/', books: ['giil-sb', 'giil-wb'],
      media: { tracks: [{ au: 'audio/t01.mp3', title: 'Track 1 · Story' }, { au: 'audio/extra.mp3', title: 'Extra' }], videos: [{ vi: 'video/hook.mp4' }, { vi: '../escape.mp4' }, { vi: 'video/' }] } }],
  }) + ';');
  write('data/giil-sb.js', 'BOOK(' + JSON.stringify({
    id: 'giil-sb', title: 'Student Book', img: 'books/sb/', count: 2, toc: [[1, 'Cover'], [2, 'Unit 1']],
    hs: [[{ t: 'a', b: [10, 20, 4, 4], au: 'audio/t01.mp3', vi: 'video/t01.mp4', lab: 'Track 1' }, { t: 'l', b: [50, 50, 10, 2], url: 'https://example.org', lab: 'Site' }, { t: 'l', b: [1, 1, 1, 1], url: 'javascript:alert(1)' }], [{ t: 'a', b: [5, 5, 2, 2], au: 'audio/missing.mp3' }]],
    ans: [[], [
      { k: 't', box: [10, 10, 30, 3], a: 'gold' },
      { k: 't', box: [10, 15, 3, 3], a: '✔' },
      { k: 'c', g: 'q1', ok: true, box: [10, 20, 8, 3] },
      { k: 'c', g: 'q1', box: [20, 20, 8, 3] },
      { k: 'l', l: [1, 2, 3, 4] },
      { k: 'p', box: [80, 90, 10, 4], t: 'Quiz', q: 'Why?', a: 'Because.' },
    ]],
  }) + ');');
  write('courses/giil/books/sb/p-001.jpg', JPEG);
  write('courses/giil/books/sb/p-002.jpg', JPEG);
  write('courses/giil/audio/t01.mp3', 'mp3');
  write('courses/giil/audio/extra.mp3', 'mp3');
  write('courses/giil/video/t01.mp4', 'mp4');
  write('courses/giil/video/hook.mp4', 'mp4');
  return src;
}

test('jpegInfo reads the picture size', () => {
  const info = M.jpegInfo(JPEG);
  assert.strictEqual(info.width, 20);
  assert.strictEqual(info.height, 28);
  assert.throws(() => M.jpegInfo(Buffer.from('not a jpeg')));
});

test('importAll makes a book folder with a PDF, cover, media and book.json', () => {
  const src = fakeShelf();
  const library = fs.mkdtempSync(path.join(os.tmpdir(), 'mli-lib-'));
  const done = M.importAll({ src, library, log: () => {} });
  assert.strictEqual(done.length, 1); // giil-wb has no data file: skipped
  const dir = path.join(library, 'mli-giil-sb');
  const pdf = fs.readFileSync(path.join(dir, 'book.pdf'), 'latin1');
  assert.match(pdf, /^%PDF-1\.\d/);
  assert.strictEqual((pdf.match(/\/Type\s*\/Page\b/g) || []).length, 2);
  assert.match(pdf, /\/DCTDecode/);
  assert.match(pdf, /%%EOF\s*$/);
  assert.ok(fs.existsSync(path.join(dir, 'cover.jpg')));
  assert.ok(fs.existsSync(path.join(dir, 'audio', 't01.mp3')));
  assert.ok(fs.existsSync(path.join(dir, 'video', 'read-along', 't01.mp4')));

  const book = JSON.parse(fs.readFileSync(path.join(dir, 'book.json'), 'utf8'));
  assert.strictEqual(book.title, 'Gold Island');
  assert.strictEqual(book.subtitle, 'Student Book');
  assert.strictEqual(book.level, 'OD 5');
  assert.strictEqual(book.companion, undefined); // the Workbook has no data file, so no companion link
  assert.deepStrictEqual(book.units, [{ title: 'Cover', page: 1 }, { title: 'Unit 1', page: 2 }]);

  const audio = book.hotspots.filter((h) => h.type === 'audio');
  assert.strictEqual(audio.length, 1); // the missing file is left out
  assert.deepStrictEqual({ ...audio[0], label: undefined }, { page: 1, x: 12, y: 22, type: 'audio', file: 'audio/t01.mp3', video: 'video/read-along/t01.mp4', label: undefined, title: 'Track 1 · Story' });
  const links = book.hotspots.filter((h) => h.type === 'link');
  assert.deepStrictEqual(links.map((h) => h.url), ['https://example.org']); // no javascript: links

  const key = book.hotspots.find((h) => h.type === 'answer' && h.label === 'p2');
  assert.strictEqual(key.fields.length, 4);
  assert.deepStrictEqual(key.fields[0], { x: 10, y: 10, w: 30, h: 3, text: 'gold' });
  assert.strictEqual(key.fields[1].kind, 'tick');
  assert.strictEqual(key.fields[1].text, '✓');
  assert.deepStrictEqual(key.fields[2], { x: 10, y: 20, w: 8, h: 3, kind: 'circle', text: '✓', group: 'q1' });
  assert.deepStrictEqual(key.fields[3], { x: 20, y: 20, w: 8, h: 3, kind: 'circle', group: 'q1' });
  assert.deepStrictEqual(key.lines, [{ x1: 1, y1: 2, x2: 3, y2: 4 }]);
  const popup = book.hotspots.find((h) => h.label === 'Key');
  assert.strictEqual(popup.text, 'Why?\n\nBecause.');

  // Course media no page uses goes to the Audio and Videos pages; paths that leave the course folder are ignored
  assert.ok(fs.existsSync(path.join(library, '_resources', 'audio', 'Gold Island', 'extra.mp3')));
  assert.ok(fs.existsSync(path.join(library, '_resources', 'videos', 'Gold Island', 'hook.mp4')));
  assert.ok(!fs.existsSync(path.join(library, '_resources', 'videos', 'Gold Island', 'escape.mp4')));

  // Running again replaces the book folder
  fs.writeFileSync(path.join(dir, 'old.txt'), 'x');
  M.importAll({ src, library, log: () => {} });
  assert.ok(!fs.existsSync(path.join(dir, 'old.txt')));
});

test('a track the page prints but Claudi gave no button gets one in the margin', () => {
  const book = {
    media: [[], [{ au: 'audio/Track_11_Numbers.mp3' }]],
    text: ['Cover 03 Bolt Says 1', 'Listen 11 Play Bolt Says! 03 Bolt says: jump! 2', 'Words 3'],
  };
  const hotspots = [{ page: 2, x: 95, y: 6, type: 'audio', file: 'audio/Track_11_Numbers.mp3' }];
  const tracks = [
    { id: '03', title: 'Bolt Says', au: 'audio/Track_03_Bolt_Says.mp3', vi: 'video/Track_03_Bolt_Says.mp4' },
    { id: '11', title: 'Numbers', au: 'audio/Track_11_Numbers.mp3' },
    { id: '3', title: 'Words', au: 'audio/Track_3_Words.mp3' }, // the "3" at the foot of page 3 is its page number
  ];
  const media = (kind, rel) => (kind === 'audio' ? 'audio/' : 'video/') + rel.split('/').pop();
  // used elsewhere in the course: no button
  assert.strictEqual(M.addPrintedTracks(book, [...hotspots], tracks, media, new Set(['audio/Track_03_Bolt_Says.mp3'])), 0);
  const added = M.addPrintedTracks(book, hotspots, tracks, media);
  assert.strictEqual(added, 2); // page 1 and page 2 both print "03" and "Bolt Says"
  assert.deepStrictEqual(hotspots.find((h) => h.page === 2 && h.label === '03'),
    { page: 2, x: 95, y: 11, type: 'audio', file: 'audio/Track_03_Bolt_Says.mp3', video: 'video/Track_03_Bolt_Says.mp4', label: '03', title: 'Bolt Says' });
  // A book with no tracks per page (a Workbook) gets none
  assert.strictEqual(M.addPrintedTracks({ media: [[], []], text: book.text }, [], tracks, media), 0);
});
