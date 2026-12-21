#!/usr/bin/env node
// Bring the books of Claudi's "Digital Bookshelf" (MLI_Digital_Bookshelf, LUA_..., GIIL_...) into this bookshelf.
//
//   node tools/import-mli.js <MLI_Digital_Bookshelf folder> <library folder> [--videos <MLI_Starter_Videos folder>] [--only giil,lua] [--prefix mli-]
//
// For each book it makes a book folder in the library (named <prefix><book id>, e.g. "mli-odbc-sb") with:
//   book.pdf     the page pictures (p-001.jpg ...) put into one PDF as they are (no re-compressing, no quality lost)
//   cover.jpg    page 1
//   book.json    title, shelf (the course), level, units (from the contents list), and
//                - play buttons: audio (with its read-along video), video and web links, where Claudi put them
//                - answers: one answer button per page with its answer boxes (typing, tick boxes, choices to
//                  circle) and matching lines, plus the answer-key and quiz pop-ups as answer buttons
//   audio/, video/  only the files the book uses. Read-along videos go in video/read-along (not listed on the
//                Videos page); the Moses Starter English videos go in video/ so they are listed on the Videos page.
// Course audio and videos that no page uses go to _resources/audio/<course> and _resources/videos/<course>;
// listening tests go to _resources/tests/<course> (the Tests page, teachers only).
//
// Running it again replaces those book folders (teachers' own button changes in them are lost), so it can be
// run whenever Claudi sends new versions. Nothing else in the library is touched.
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

// ---------------------------------------------------------------- Reading Claudi's data files
/** library.js sets window.LIB; each data/<book>.js calls BOOK({...}). */
function readLibrary(src) {
  const sandbox = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(src, 'data', 'library.js'), 'utf8'), sandbox, { timeout: 5000 });
  const lib = sandbox.window.LIB;
  if (!lib || !Array.isArray(lib.courses)) throw new Error('data/library.js has no list of courses. Is this a Digital Bookshelf folder?');
  return lib;
}
function readBook(src, id) {
  let book = null;
  const file = path.join(src, 'data', `${id}.js`);
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), { BOOK: (b) => { book = b; }, window: {} }, { timeout: 5000 });
  if (!book) throw new Error(`${file} has no book in it.`);
  return book;
}

// ---------------------------------------------------------------- JPEG pages into one PDF
/** Width, height and colour channels of a baseline or progressive JPEG. */
function jpegInfo(buf) {
  if (buf[0] !== 0xff || buf[1] !== 0xd8) throw new Error('not a JPEG');
  let i = 2;
  while (i + 9 < buf.length) {
    if (buf[i] !== 0xff) { i++; continue; }
    const m = buf[i + 1];
    if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; }
    const len = buf.readUInt16BE(i + 2);
    if ((m >= 0xc0 && m <= 0xc3) || (m >= 0xc5 && m <= 0xc7) || (m >= 0xc9 && m <= 0xcb) || (m >= 0xcd && m <= 0xcf)) {
      return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7), comps: buf[i + 9] };
    }
    i += 2 + len;
  }
  throw new Error('no picture size found in the JPEG');
}

/**
 * Writes a PDF with one JPEG per page, each page sized to its picture (595 points wide, like A4).
 * The JPEG bytes go in as they are (DCTDecode), so the pages look exactly like the pictures.
 */
function writeImagePdf(outFile, jpegFiles, pageWidth = 595) {
  const fd = fs.openSync(outFile, 'w');
  let pos = 0;
  const offsets = [];
  const write = (data) => {
    const b = Buffer.isBuffer(data) ? data : Buffer.from(data, 'latin1');
    fs.writeSync(fd, b);
    pos += b.length;
  };
  const obj = (n, body) => { offsets[n] = pos; write(`${n} 0 obj\n`); body(); write('\nendobj\n'); };
  try {
    write('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
    const n = jpegFiles.length;
    // 1 catalog, 2 pages, then 3 objects per page: page, contents, image
    const pageObj = (i) => 3 + i * 3;
    obj(1, () => write('<< /Type /Catalog /Pages 2 0 R >>'));
    obj(2, () => write(`<< /Type /Pages /Count ${n} /Kids [${jpegFiles.map((_, i) => `${pageObj(i)} 0 R`).join(' ')}] >>`));
    jpegFiles.forEach((file, i) => {
      const jpg = fs.readFileSync(file);
      const info = jpegInfo(jpg);
      const w = pageWidth;
      const h = Math.round((pageWidth * info.height / info.width) * 100) / 100;
      const p = pageObj(i);
      obj(p, () => write(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /Im0 ${p + 2} 0 R >> >> /Contents ${p + 1} 0 R >>`));
      const content = `q ${w} 0 0 ${h} 0 0 cm /Im0 Do Q`;
      obj(p + 1, () => write(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`));
      const cs = info.comps === 1 ? '/DeviceGray' : info.comps === 4 ? '/DeviceCMYK /Decode [1 0 1 0 1 0 1 0]' : '/DeviceRGB';
      obj(p + 2, () => {
        write(`<< /Type /XObject /Subtype /Image /Width ${info.width} /Height ${info.height} /ColorSpace ${cs} /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>\nstream\n`);
        write(jpg);
        write('\nendstream');
      });
    });
    const xref = pos;
    const count = 3 + n * 3;
    let table = `xref\n0 ${count}\n0000000000 65535 f \n`;
    for (let k = 1; k < count; k++) table += String(offsets[k]).padStart(10, '0') + ' 00000 n \n';
    write(table);
    write(`trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  } finally {
    fs.closeSync(fd);
  }
}

// ---------------------------------------------------------------- Claudi's buttons and answers to book.json
const round = (v) => Math.round(Number(v) * 100) / 100;
const isBox = (b) => Array.isArray(b) && b.length === 4 && b.every((v) => Number.isFinite(Number(v)));
const center = (b) => ({ x: round(Number(b[0]) + Number(b[2]) / 2), y: round(Number(b[1]) + Number(b[3]) / 2) });
const shortLabel = (lab) => String(lab || '').replace(/^Track\s+/i, '').trim().slice(0, 12);

/**
 * Turns one of Claudi's books into hotspots for book.json.
 * media(kind, file) is told about every audio / video file a button uses and gives the path to use in the
 * book folder (or null when the file is missing, so the button is left out).
 */
function convertPages(book, { trackTitle = () => '', media }) {
  const hotspots = [];
  const pages = Math.max(book.count || 0, (book.hs || []).length, (book.ans || []).length);
  const report = { audio: 0, video: 0, link: 0, fields: 0, lines: 0, popups: 0, skipped: 0 };
  for (let p = 1; p <= pages; p++) {
    // Play buttons placed on the page
    for (const h of (book.hs && book.hs[p - 1]) || []) {
      if (!h || !isBox(h.b)) { report.skipped++; continue; }
      const at = center(h.b);
      if (h.t === 'a' && h.au) {
        const file = media('audio', h.au);
        if (!file) { report.skipped++; continue; }
        const video = h.vi ? media('read-along', h.vi) : null;
        hotspots.push({ page: p, ...at, type: 'audio', file, ...(video ? { video } : {}), label: shortLabel(h.lab), title: trackTitle(h.au) || String(h.lab || '') });
        report.audio++;
      } else if (h.t === 'v' && h.vi) {
        const file = media('video', h.vi);
        if (!file) { report.skipped++; continue; }
        hotspots.push({ page: p, ...at, type: 'video', file, title: String(h.lab || '') });
        report.video++;
      } else if (h.t === 'l' && /^https?:\/\//i.test(String(h.url || ''))) {
        hotspots.push({ page: p, ...at, type: 'link', url: String(h.url), title: String(h.lab || 'Web link') });
        report.link++;
      } else report.skipped++;
    }
    // Tracks for the whole page with no place on it (Moses Starter English): a column of buttons in the right margin
    ((book.media && book.media[p - 1]) || []).forEach((m, i) => {
      const file = m && m.au ? media('audio', m.au) : null;
      if (!file) { report.skipped++; return; }
      const video = m.vi ? media('page-video', m.vi) : null;
      const lab = String(m.lab || '');
      hotspots.push({ page: p, x: 95, y: round(6 + i * 5), type: 'audio', file, ...(video ? { video } : {}), label: shortLabel(lab.split('·')[0]), title: lab.replace(/^Track\s+\S+\s*·\s*/, '') || lab });
      report.audio++;
    });
    // Answers: boxes and lines into one answer button for the page; pop-ups into their own buttons
    const fields = [];
    const lines = [];
    for (const a of (book.ans && book.ans[p - 1]) || []) {
      if (!a) continue;
      if (a.k === 'l' && Array.isArray(a.l) && a.l.length === 4) {
        const [x1, y1, x2, y2] = a.l.map(round);
        lines.push({ x1, y1, x2, y2 });
        report.lines++;
      } else if (a.k === 't' && isBox(a.box)) {
        const text = String(a.a == null ? '' : a.a);
        const [x, y, w, h] = a.box.map(round);
        fields.push({ x, y, w, h, text, ...(/^[✓✔✗✘xX]$/.test(text.trim()) ? { kind: 'tick', text: /^[✓✔]$/.test(text.trim()) ? '✓' : '✗' } : {}) });
        report.fields++;
      } else if (a.k === 'c' && isBox(a.box)) {
        const [x, y, w, h] = a.box.map(round);
        // A choice to circle; the right one keeps text, so "show answers" circles it
        fields.push({ x, y, w, h, kind: 'circle', ...(a.ok ? { text: '✓' } : {}), ...(a.g ? { group: String(a.g) } : {}) });
        report.fields++;
      } else if (a.k === 'p' && isBox(a.box) && a.a) {
        hotspots.push({ page: p, ...center(a.box), type: 'answer', label: 'Key', title: String(a.t || 'Answers'), text: (a.q ? `${a.q}\n\n` : '') + String(a.a) });
        report.popups++;
      } else report.skipped++;
    }
    if (fields.length || lines.length) {
      hotspots.push({ page: p, x: 97, y: 2.5, type: 'answer', label: 'p' + p, title: `Answers, page ${p}`, ...(fields.length ? { fields } : {}), ...(lines.length ? { lines } : {}) });
    }
  }
  return { hotspots, report };
}

/**
 * Moses Starter English: a course track that Claudi's data puts on no page, though the page prints its
 * number and name (e.g. "03" and "Bolt Says" on page 9), gets a sound button in that page's margin column.
 */
function addPrintedTracks(book, hotspots, tracks, media, usedInCourse = new Set()) {
  // Only books that have tracks per page (the Student Book), and only tracks no page of the course uses
  if (!Array.isArray(book.media) || !book.media.some((m) => Array.isArray(m) && m.length) || !Array.isArray(book.text)) return 0;
  const norm = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const usedNames = new Set(hotspots.filter((h) => h.file).map((h) => path.basename(h.file)));
  let added = 0;
  for (const t of tracks) {
    if (!t || typeof t.au !== 'string' || usedInCourse.has(t.au) || usedNames.has(path.basename(t.au))) continue;
    const num = String(t.id || (path.basename(t.au).match(/(\d{2,3})/) || [])[1] || '');
    const title = norm(t.title);
    if (!num || !title) continue;
    book.text.forEach((text, i) => {
      const page = i + 1;
      const words = String(text || '').split(/\s+/);
      // The printed track number, not the page number at the foot of the page
      if (!words.filter((w, k) => w === num && !(k === words.length - 1 && Number(w) === page)).length || !norm(text).includes(title)) return;
      const file = media('audio', t.au);
      if (!file) return;
      const video = t.vi ? media('page-video', t.vi) : null;
      const column = hotspots.filter((h) => h.page === page && h.type === 'audio' && h.x === 95).length;
      hotspots.push({ page, x: 95, y: round(6 + column * 5), type: 'audio', file, ...(video ? { video } : {}), label: num, title: String(t.title) });
      added++;
    });
  }
  return added;
}

/** book.json settings for one of Claudi's books. */
function bookJson(course, book, hotspots, companion) {
  const level = (String(course.subtitle || '').match(/Oxford Discover [\d–-]+|Starter/i) || [''])[0].replace(/^Oxford Discover/i, 'OD');
  return {
    title: String(course.title || book.title || 'Book'),
    subtitle: String(book.title || ''),
    shelf: String(course.title || 'Moses Language Institute'),
    ...(level ? { level } : {}),
    description: String(course.subtitle || ''),
    tags: ['MLI', String(course.id || '')].filter(Boolean),
    pdf: 'book.pdf',
    spread: true,
    units: (Array.isArray(book.toc) ? book.toc : []).filter((t) => Array.isArray(t) && Number(t[0]) >= 1).map(([page, title]) => ({ title: String(title), page: Math.floor(Number(page)) })),
    ...(companion ? { companion } : {}),
    hotspots,
    answers: [],
  };
}

// ---------------------------------------------------------------- The import
function copyFile(from, to) {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
}

function importAll({ src, library, videos, only, prefix = 'mli-', log = console.log }) {
  const lib = readLibrary(src);
  const courses = lib.courses.filter((c) => !only || only.includes(c.id));
  const done = [];
  for (const course of courses) {
    const base = path.join(src, course.base || `courses/${course.id}/`);
    const tracks = (course.media && Array.isArray(course.media.tracks)) ? course.media.tracks : [];
    const trackTitle = (au) => (tracks.find((t) => t.au === au) || {}).title || '';
    const used = new Set(); // course files a page uses
    // Videos sit in the course folder, or (Moses Starter English) in the separate MLI_Starter_Videos folder.
    const findSource = (rel) => {
      if (typeof rel !== 'string' || !rel || rel.endsWith('/') || rel.includes('..')) return null;
      const isFile = (f) => { try { return fs.statSync(f).isFile(); } catch (e) { return false; } };
      const inCourse = path.join(base, rel);
      if (isFile(inCourse)) return inCourse;
      if (videos && /^video\//.test(rel)) {
        const alt = path.join(videos, path.basename(rel));
        if (isFile(alt)) return alt;
      }
      return null;
    };
    const bookIds = (course.books || []).filter((id) => fs.existsSync(path.join(src, 'data', `${id}.js`)));
    for (const id of bookIds) {
      const book = readBook(src, id);
      const folder = prefix + id;
      const dest = path.join(library, folder);
      fs.rmSync(dest, { recursive: true, force: true });
      fs.mkdirSync(dest, { recursive: true });
      // Starter English videos are listed on the Videos page; other read-along videos are kept out of it.
      const listOnVideosPage = course.id === 'mse';
      const missing = [];
      const media = (kind, rel) => {
        const from = findSource(rel);
        if (!from) { missing.push(rel); return null; }
        used.add(rel);
        const name = path.basename(rel);
        const to = kind === 'audio' ? `audio/${name}`
          : kind === 'video' || listOnVideosPage ? `video/${name}`
          : `video/read-along/${name}`;
        if (!fs.existsSync(path.join(dest, to))) copyFile(from, path.join(dest, to));
        return to;
      };
      const { hotspots, report } = convertPages(book, { trackTitle, media });
      report.audio += addPrintedTracks(book, hotspots, tracks, media, used);
      const imgDir = path.join(base, book.img || `books/${id.split('-').pop()}/`);
      const pages = [];
      for (let p = 1; p <= book.count; p++) {
        const f = path.join(imgDir, `p-${String(p).padStart(3, '0')}.jpg`);
        if (!fs.existsSync(f)) throw new Error(`Page picture missing: ${f}`);
        pages.push(f);
      }
      writeImagePdf(path.join(dest, 'book.pdf'), pages);
      fs.copyFileSync(pages[0], path.join(dest, 'cover.jpg'));
      const other = bookIds.find((x) => x !== id);
      fs.writeFileSync(path.join(dest, 'book.json'), JSON.stringify(bookJson(course, book, hotspots, other ? prefix + other : null), null, 2) + '\n');
      done.push({ folder, title: `${course.title} · ${book.title}`, pages: book.count, ...report, missing });
      log(`${folder}: ${book.count} pages, ${report.audio} audio, ${report.video} video, ${report.link} links, ${report.fields} answer boxes, ${report.lines} lines, ${report.popups} answer pop-ups${missing.length ? `, ${missing.length} missing files` : ''}`);
    }
    // Course audio and videos that no page uses (tests, extra videos, hooks) go to the Audio and Videos pages.
    const extra = [];
    const testFiles = new Set(); // listening tests go to the Tests page (teachers only), not the Audio page
    const media = course.media || {};
    for (const [kind, list] of Object.entries(media)) {
      for (const t of Array.isArray(list) ? list : []) {
        for (const rel of [t && t.au, t && t.vi, t && t.file].filter((x) => typeof x === 'string')) {
          if (used.has(rel)) continue;
          extra.push(rel);
          if (kind === 'tests') testFiles.add(rel);
        }
      }
    }
    for (const rel of [...new Set(extra)]) {
      const from = findSource(rel);
      if (!from) continue;
      const area = testFiles.has(rel) ? 'tests' : /\.mp3$|\.m4a$|\.wav$/i.test(rel) ? 'audio' : 'videos';
      // Moses Starter English: keep all its videos together, in the first book's video folder.
      if (area === 'videos' && course.id === 'mse' && bookIds.length) copyFile(from, path.join(library, prefix + bookIds[0], 'video', path.basename(rel)));
      else copyFile(from, path.join(library, '_resources', area, String(course.title).replace(/[\\/:*?"<>|]/g, '-'), path.basename(rel)));
    }
    if (extra.length) log(`${course.id}: ${extra.length} more course files on the Audio and Videos pages`);
  }
  return done;
}

module.exports = { jpegInfo, writeImagePdf, convertPages, addPrintedTracks, bookJson, importAll, readLibrary, readBook };

if (require.main === module) {
  const args = process.argv.slice(2);
  const opt = (name) => { const i = args.indexOf(name); if (i < 0) return null; const v = args[i + 1]; args.splice(i, 2); return v; };
  const videos = opt('--videos');
  const only = opt('--only');
  const prefix = opt('--prefix');
  const [src, library] = args;
  if (!src || !library) {
    console.log('Usage: node tools/import-mli.js <MLI_Digital_Bookshelf folder> <library folder> [--videos <MLI_Starter_Videos folder>] [--only giil,lua] [--prefix mli-]');
    process.exit(1);
  }
  try {
    importAll({ src, library, videos, only: only ? only.split(',') : null, prefix: prefix == null ? 'mli-' : prefix });
  } catch (e) {
    console.error('Import stopped: ' + e.message);
    process.exit(1);
  }
}
