// Academy Bookshelf - a small web server for the academy's digital books.
//
// It does four things:
//   1. Shows a login page and checks the password.
//   2. Lists the books found in the library folder (one folder per book).
//   3. Sends each book's settings (book.json) to the reader.
//   4. Sends the PDF, audio and video files to the browser.
//
// Settings come from environment variables (see README.md / docker-compose.yml).

'use strict';

const path = require('path');
const fs = require('fs');
const fsp = require('fs/promises');
const crypto = require('crypto');
const os = require('os');
const express = require('express');
const BookData = require('./public/js/bookdata.js'); // cleans book.json settings; also used by the shelf page
const AnswerCheck = require('./public/js/check.js'); // right or wrong answers; also used by the reader

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------
// Settings can also come from a settings.json file next to this one (handy on a
// Windows PC or when running without Docker). Environment variables win.
(function loadSettingsFile() {
  const file = process.env.SETTINGS_FILE || path.join(__dirname, 'settings.json');
  if (!fs.existsSync(file)) return;
  try {
    const settings = JSON.parse(fs.readFileSync(file, 'utf8'));
    for (const [key, value] of Object.entries(settings)) {
      if (process.env[key] === undefined && value !== null && value !== '') process.env[key] = String(value);
    }
    console.log(`[bookshelf] Using settings from ${file}`);
  } catch (err) {
    console.error(`[bookshelf] settings.json has a mistake in it: ${err.message}`);
    process.exit(1);
  }
})();

const PORT = Number(process.env.PORT) || 3000;
const LIBRARY_DIR = path.resolve(process.env.LIBRARY_DIR || path.join(__dirname, 'sample-library'));
const SITE_NAME = process.env.SITE_NAME || 'Academy Bookshelf';
const TEACHER_PASSWORD = process.env.TEACHER_PASSWORD || '';
const STUDENT_PASSWORD = process.env.STUDENT_PASSWORD || '';
// If no secret is given, a random one is made at start-up. That only means
// everyone has to log in again after the app restarts.
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const SESSION_DAYS = Number(process.env.SESSION_DAYS) || 30;
const COOKIE_NAME = 'ab_session';

if (!TEACHER_PASSWORD) {
  console.warn('[bookshelf] TEACHER_PASSWORD is not set. Using the default password "teacher". Please change it.');
}
const PASSWORDS = {
  teacher: TEACHER_PASSWORD || 'teacher',
  student: STUDENT_PASSWORD || null,
};

// ---------------------------------------------------------------------------
// Sessions: a small signed cookie "role.expiry.signature"
// ---------------------------------------------------------------------------
function sign(value) {
  return crypto.createHmac('sha256', SESSION_SECRET).update(value).digest('base64url');
}

function makeSession(role, days = SESSION_DAYS) {
  const expires = Date.now() + days * 24 * 60 * 60 * 1000;
  const value = `${role}.${expires}`;
  return `${value}.${sign(value)}`;
}

function readCookie(req, name) {
  const header = req.headers.cookie || '';
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > -1 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return null;
}

function sameText(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

function getRole(req) {
  const raw = readCookie(req, COOKIE_NAME);
  if (!raw) return null;
  const [role, expires, sig] = raw.split('.');
  if (!role || !expires || !sig) return null;
  if (!sameText(sig, sign(`${role}.${expires}`))) return null;
  if (Number(expires) < Date.now()) return null;
  if (role === 'teacher' || role === 'student') return role;
  // Students who opened the student link: "listener-<tag>". A new link (or turning it off) changes the tag.
  if (role.startsWith('listener-') && listenLink.tag && sameText(role.slice(9), listenLink.tag)) return 'listener';
  return null;
}

// Books, answers and teachers' pages need the teacher or student password. The student link only opens
// the Audio and Videos pages (see allowListener), so a listener is sent there instead.
function requireLogin(req, res, next) {
  const role = getRole(req);
  if (role === 'listener') return res.status(401).json({ error: 'This page needs a password.', listener: true });
  if (!role) return res.status(401).json({ error: 'Please log in.' });
  req.role = role;
  next();
}
function allowListener(req, res, next) {
  const role = getRole(req);
  if (!role) return res.status(401).json({ error: 'Please log in.' });
  req.role = role;
  next();
}

// ---------------------------------------------------------------------------
// The student link: students open /listen/<code> once (by link or QR code) and can then play the
// books' audio and videos, with no password. No PDFs, no answers. Teachers make, change or turn off
// the link from the Menu. Kept in the data folder as listen-link.json.
// ---------------------------------------------------------------------------
const LISTEN_DAYS = 365;
const listenLink = { code: null, tag: null };
function setListenCode(code) {
  listenLink.code = code || null;
  listenLink.tag = code ? sign(`listen.${code}`).slice(0, 16) : null;
}
const listenFile = async () => path.join(await getDataDir(), 'listen-link.json');
// Read once the whole file has loaded (the data folder helpers are further down).
const listenReady = new Promise((resolve) => setImmediate(resolve)).then(async () => {
  try { setListenCode((await readJson(await listenFile(), {})).code); } catch { /* no data folder yet */ }
});
async function saveListenCode(code) {
  await writeJson(await listenFile(), { code: code || null });
  setListenCode(code);
}

// Slow down password guessing: 10 wrong tries per address per 10 minutes.
const failedLogins = new Map();
function tooManyTries(ip) {
  const now = Date.now();
  const entry = failedLogins.get(ip);
  if (!entry || now - entry.first > 10 * 60 * 1000) return false;
  return entry.count >= 10;
}
function noteFailedLogin(ip) {
  const now = Date.now();
  const entry = failedLogins.get(ip);
  if (!entry || now - entry.first > 10 * 60 * 1000) failedLogins.set(ip, { first: now, count: 1 });
  else entry.count += 1;
}

// ---------------------------------------------------------------------------
// Library: every folder inside LIBRARY_DIR is one book.
// ---------------------------------------------------------------------------

// Synology adds hidden helper folders like "@eaDir" and "#recycle"; skip them.
function isHiddenName(name) {
  return name.startsWith('.') || name.startsWith('@') || name.startsWith('#');
}

const titleFromFolder = BookData.titleFromFolder;

// A file's version for its web address (?v=...): changes whenever the file is replaced, so browsers
// fetch the new PDF or cover at once instead of showing a copy they kept from before.
async function fileVersion(file) {
  try {
    const st = await fsp.stat(file);
    return st.isFile() ? `${Math.floor(st.mtimeMs).toString(36)}-${st.size.toString(36)}` : null;
  } catch {
    return null;
  }
}
const isFileThere = (file) => fsp.stat(file).then((st) => st.isFile(), () => false);
// Inside the book folder (never ../ outside it).
const insideDir = (dir, rel) => path.resolve(dir, rel).startsWith(path.resolve(dir) + path.sep);

async function readBookFolder(folder) {
  const dir = path.join(LIBRARY_DIR, folder);
  let entries;
  try {
    entries = await fsp.readdir(dir, { withFileTypes: true });
  } catch {
    return null;
  }
  const files = entries.filter((e) => e.isFile()).map((e) => e.name);

  // book.json is optional, and anything wrong in it (a typo, a Notepad BOM, a missing or wrong-kind
  // setting) falls back to a safe default with a note for the teacher, instead of hiding the book or
  // breaking the whole shelf. See public/js/bookdata.js for every case.
  let parsed = { config: {}, problem: null };
  if (files.includes('book.json')) {
    try {
      parsed = BookData.parseBookJson(await fsp.readFile(path.join(dir, 'book.json'), 'utf8'));
    } catch (err) {
      parsed = { config: {}, problem: `book.json could not be read: ${err.message}` };
    }
    if (parsed.problem) console.warn(`[bookshelf] ${folder}/book.json: ${parsed.problem}`);
  }
  const config = BookData.normalizeBookConfig(parsed.config, folder);
  const problems = [parsed.problem, config.problem];

  // Which PDF? The one named in book.json (if it is really there), otherwise the first PDF in the folder.
  const firstPdf = files.filter((f) => f.toLowerCase().endsWith('.pdf')).sort()[0];
  let pdf = config.pdf;
  if (pdf && !(insideDir(dir, pdf) && (await isFileThere(path.join(dir, pdf))))) {
    if (firstPdf) problems.push(`book.json names the PDF "${pdf}", which is not in the folder, so ${firstPdf} is shown instead.`);
    pdf = '';
  }
  pdf = pdf || firstPdf;
  if (!pdf) return null;

  // A cover named in book.json is only used if the file is really there, so the shelf never asks
  // for a missing picture (which would show up as an error in the browser).
  let named = config.cover || null;
  if (named && !(insideDir(dir, named) && (await isFileThere(path.join(dir, named))))) named = null;
  const cover = named || files.find((f) => /^cover\.(jpe?g|png|webp)$/i.test(f)) || null;
  const [pdfVersion, coverVersion] = await Promise.all([fileVersion(path.join(dir, pdf)), cover ? fileVersion(path.join(dir, cover)) : null]);

  return {
    ...config,
    id: folder,
    pdf,
    cover,
    pdfVersion,
    coverVersion,
    problem: problems.filter(Boolean).join(' ') || null,
  };
}

async function listBooks() {
  let entries;
  try {
    entries = await fsp.readdir(LIBRARY_DIR, { withFileTypes: true });
  } catch (err) {
    console.warn(`[bookshelf] Could not open the library folder ${LIBRARY_DIR}: ${err.message}`);
    return [];
  }
  const folders = entries.filter((e) => !isHiddenName(e.name) && isFolder(e)).map((e) => e.name);
  const books = (await Promise.all(folders.map(readBookFolder))).filter(Boolean);
  return BookData.sortBooks(books); // shelf, order, level, title; "Level 2" before "Level 10"
}

// The two sides of the bookshelf: the English side and the Korean teachers' side.
// Each book says which side it is on (book.json "side": "korean"); English is the default.
const SIDES = ['english', 'korean'];
const reqSide = (req) => (String((req.query && req.query.side) || (req.body && req.body.side) || '') === 'korean' ? 'korean' : 'english');

function fileUrl(bookId, file, version) {
  return `/library/${encodeURIComponent(bookId)}/${file.split('/').map(encodeURIComponent).join('/')}${version ? `?v=${version}` : ''}`;
}

// ---------------------------------------------------------------------------
// Web server
// ---------------------------------------------------------------------------
const app = express();
app.disable('x-powered-by');
// TRUST_PROXY: how many proxies sit in front (for example "1" for Caddy), "true", or their addresses.
if (process.env.TRUST_PROXY) {
  const trust = process.env.TRUST_PROXY.trim();
  app.set('trust proxy', /^\d+$/.test(trust) ? Number(trust) : trust === 'true' ? true : trust);
}
app.use(express.json({ limit: '1mb' }));

// On an https address (an online server behind Caddy, see online/), mark every login cookie
// "Secure" so the browser only ever sends it over https.
app.use((req, res, next) => {
  if (req.secure) {
    const setHeader = res.setHeader.bind(res);
    res.setHeader = (name, value) => {
      if (String(name).toLowerCase() === 'set-cookie') {
        value = [].concat(value).map((c) => (/;\s*Secure/i.test(c) ? c : `${c}; Secure`));
      }
      return setHeader(name, value);
    };
  }
  next();
});

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  next();
});

// Caching: nothing old is ever shown after books or the app are updated between classes.
// - /api answers (the book list, settings): the browser asks again every time ("no-cache"); an unchanged
//   answer is a tiny "304 Not Modified".
// - The pages, scripts and styles: the same, so after an update every smartboard runs the new version
//   (never an old common.js next to a new shelf.js).
// - Book files with ?v= in the address (PDFs and covers on the shelf): kept for 30 days, because a
//   replaced file gets a new ?v= (see fileVersion). Without ?v= (audio, video): checked every time.
const NO_CACHE = 'no-cache';
const KEEP_VERSIONED = 'private, max-age=2592000, immutable';
app.use('/api', (req, res, next) => {
  res.setHeader('Cache-Control', NO_CACHE);
  next();
});

app.get('/healthz', (req, res) => res.json({ ok: true }));

app.get('/api/me', (req, res) => {
  const role = getRole(req);
  res.json({ siteName: SITE_NAME, role, studentLogin: Boolean(PASSWORDS.student) });
});

app.post('/api/login', (req, res) => {
  const ip = req.ip || 'unknown';
  if (tooManyTries(ip)) {
    return res.status(429).json({ error: 'Too many wrong tries. Please wait 10 minutes.' });
  }
  const password = String((req.body && req.body.password) || '');
  let role = null;
  if (password && sameText(password, PASSWORDS.teacher)) role = 'teacher';
  else if (password && PASSWORDS.student && sameText(password, PASSWORDS.student)) role = 'student';
  if (!role) {
    noteFailedLogin(ip);
    return res.status(401).json({ error: 'That password is not right.' });
  }
  failedLogins.delete(ip);
  res.setHeader('Set-Cookie', [
    `${COOKIE_NAME}=${encodeURIComponent(makeSession(role))}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}`,
    profileCookie(null), // a new login always starts with "Who's teaching?"
  ]);
  res.json({ role });
});

app.post('/api/logout', (req, res) => {
  res.setHeader('Set-Cookie', [`${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`, profileCookie(null)]);
  res.json({ ok: true });
});

app.get('/api/books', requireLogin, async (req, res) => {
  const side = reqSide(req);
  const all = await listBooks();
  const books = all.filter((b) => b.side === side);
  res.json({
    siteName: SITE_NAME,
    role: req.role,
    canManage: req.role === 'teacher' && (await libraryWritable()),
    side,
    sideCounts: Object.fromEntries(SIDES.map((x) => [x, all.filter((b) => b.side === x).length])),
    books: books.map((b) => ({
      id: b.id,
      title: b.title,
      subtitle: b.subtitle,
      shelf: b.shelf,
      level: b.level,
      description: b.description,
      tags: b.tags,
      color: b.color,
      pdfUrl: fileUrl(b.id, b.pdf, b.pdfVersion),
      coverUrl: b.cover ? fileUrl(b.id, b.cover, b.coverVersion) : null,
      featured: b.featured,
      problem: b.problem,
    })),
  });
});

// Only accept names of folders that really exist in the library.
async function isBookFolder(id) {
  const entries = await fsp.readdir(LIBRARY_DIR, { withFileTypes: true }).catch(() => []);
  return entries.some((e) => e.name === id && !isHiddenName(e.name) && isFolder(e));
}

// A folder, or a shortcut (link) to a folder.
function isFolder(entry) {
  if (entry.name === '_resources') return false; // Videos and Teacher resources, not a book
  if (entry.isDirectory()) return true;
  if (!entry.isSymbolicLink()) return false;
  try { return fs.statSync(path.join(LIBRARY_DIR, entry.name)).isDirectory(); } catch { return false; }
}

// The Student Book's partner (Workbook) and back: named in book.json as "companion",
// otherwise found by swapping "Student Book" and "Workbook" in the title.
function findCompanion(book, books) {
  if (book.companion) return books.find((b) => b.id === book.companion) || null;
  const norm = (t) => t.toLowerCase().replace(/student'?s? book|workbook|activity book/g, '#').replace(/\s+/g, ' ').trim();
  if (!/student'?s? book|workbook|activity book/i.test(book.title)) return null;
  const key = norm(book.title);
  return books.find((b) => b.id !== book.id && norm(b.title) === key) || null;
}

async function libraryWritable() {
  try {
    await fsp.access(LIBRARY_DIR, fs.constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

app.get('/api/books/:id', requireLogin, async (req, res) => {
  const id = req.params.id;
  if (!(await isBookFolder(id))) return res.status(404).json({ error: 'Book not found.' });
  const book = await readBookFolder(id);
  if (!book) return res.status(404).json({ error: 'Book not found.' });
  const companion = findCompanion(book, await listBooks());

  const dir = path.join(LIBRARY_DIR, id);
  const exists = (file) => fs.existsSync(path.join(dir, ...String(file).split('/')));
  const withUrl = (item) => {
    let out = item.file ? { ...item, url: fileUrl(id, item.file), missing: !exists(item.file) } : item;
    // A sound button can also have a read-along video (shown as a "Video" button in the player).
    if (out.video && exists(out.video)) out = { ...out, videoUrl: fileUrl(id, out.video) };
    return out;
  };
  // Answer buttons are for teachers only.
  // Answers are for teachers only. Students keep the empty answer boxes (to type in), without the answers.
  const visible = req.role === 'teacher'
    ? book.hotspots
    : book.hotspots
      .map((h, ref) => (h.type === 'answer'
        ? (Array.isArray(h.fields) && h.fields.length ? { page: h.page, type: 'answer', locked: true, ref, fields: h.fields.map(({ x, y, w, h: fh, kind, group }) => ({ x, y, w, h: fh, ...(kind ? { kind } : {}), ...(group ? { group: String(group).slice(0, 40) } : {}) })) } : null)
        : h))
      .filter(Boolean);
  res.json({
    siteName: SITE_NAME,
    role: req.role,
    book: {
      id: book.id,
      title: book.title,
      subtitle: book.subtitle,
      pdfUrl: fileUrl(id, book.pdf, book.pdfVersion),
      pageOffset: book.pageOffset,
      startPage: book.startPage,
      spread: book.spread,
      hotspots: visible.map(withUrl),
      units: book.units
        .filter((u) => u && Number(u.page) >= 1)
        .map((u) => ({ title: String(u.title || '').slice(0, 80), page: Math.floor(Number(u.page)) })),
      companion: companion ? { id: companion.id, title: companion.title, units: companion.units.map((u) => ({ title: String(u.title || '').slice(0, 80), page: Math.floor(Number(u.page)) })) } : null,
      // Students never receive the answers.
      answers: req.role === 'teacher' ? book.answers : [],
      problem: book.problem,
    },
  });
});

// ---------------------------------------------------------------------------
// Editing play buttons (teachers only)
// ---------------------------------------------------------------------------
const AUDIO_EXT = ['.mp3', '.m4a', '.aac', '.wav', '.ogg'];
const VIDEO_EXT = ['.mp4', '.m4v', '.webm', '.mov'];
const MEDIA_EXT = [...AUDIO_EXT, ...VIDEO_EXT];

app.get('/listen/:code', async (req, res) => {
  await listenReady;
  const ip = req.ip || 'unknown';
  if (tooManyTries(ip)) return res.status(429).send('Too many wrong tries. Please wait 10 minutes.');
  if (!listenLink.code || !sameText(String(req.params.code), listenLink.code)) {
    noteFailedLogin(ip);
    return res.redirect('/login?link=old');
  }
  const role = getRole(req);
  // Someone already logged in with a password keeps their login.
  if (role !== 'teacher' && role !== 'student') {
    res.setHeader('Set-Cookie', [
      `${COOKIE_NAME}=${encodeURIComponent(makeSession(`listener-${listenLink.tag}`, LISTEN_DAYS))}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${LISTEN_DAYS * 86400}`,
      profileCookie(null),
    ]);
  }
  res.redirect('/audio');
});

// This computer's addresses on the academy network (for example 192.168.0.35), best first.
// Shown when the app starts, and used for the student link when a teacher opened the
// bookshelf as "localhost" on this computer (phones cannot open "localhost").
function lanAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list || []) {
      if ((a.family === 'IPv4' || a.family === 4) && !a.internal && !a.address.startsWith('169.254.')) out.push(a.address);
    }
  }
  const rank = (ip) => (/^192\.168\./.test(ip) ? 0 : /^10\./.test(ip) ? 1 : /^172\.(1[6-9]|2\d|3[01])\./.test(ip) ? 2 : 3);
  return [...new Set(out)].sort((a, b) => rank(a) - rank(b));
}

// For teachers: the student link (null when it is off), a new one, or turn it off.
app.get('/api/listen-link', requireTeacher, async (req, res) => {
  await listenReady;
  res.json({ code: listenLink.code, lan: lanAddresses() });
});
app.post('/api/listen-link', requireTeacher, async (req, res) => {
  try {
    await saveListenCode(crypto.randomBytes(9).toString('base64url'));
    res.json({ code: listenLink.code, lan: lanAddresses() });
  } catch (err) {
    res.status(500).json({ error: explainWriteError(err) });
  }
});
app.delete('/api/listen-link', requireTeacher, async (req, res) => {
  try {
    await saveListenCode(null);
    res.json({ code: null });
  } catch (err) {
    res.status(500).json({ error: explainWriteError(err) });
  }
});

function requireTeacher(req, res, next) {
  requireLogin(req, res, () => {
    if (req.role !== 'teacher') return res.status(403).json({ error: 'Only teachers can change books.' });
    next();
  });
}

function explainWriteError(err) {
  if (err && (err.code === 'EROFS' || err.code === 'EACCES' || err.code === 'EPERM')) {
    return 'The app is not allowed to change files in this book folder. Check that the folder is not read-only (see the README).';
  }
  return `Could not save: ${err && err.message}`;
}

// All sound and video files inside a book folder (and its sub-folders).
async function listMedia(dir, prefix = '', depth = 0) {
  if (depth > 3) return [];
  const entries = await fsp.readdir(dir, { withFileTypes: true }).catch(() => []);
  const out = [];
  for (const e of entries) {
    if (isHiddenName(e.name)) continue;
    const rel = prefix ? `${prefix}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...(await listMedia(path.join(dir, e.name), rel, depth + 1)));
    else if (MEDIA_EXT.includes(path.extname(e.name).toLowerCase())) {
      out.push({ file: rel, type: VIDEO_EXT.includes(path.extname(e.name).toLowerCase()) ? 'video' : 'audio' });
    }
  }
  return out.sort((a, b) => a.file.localeCompare(b.file, undefined, { numeric: true }));
}

// Check answers for students, whose pages have no answers in them: right or wrong for each box they
// filled in, without sending the answers. items: [{ ref (the answer button's number), i (its box), mine }].
app.post('/api/books/:id/check', requireLogin, async (req, res) => {
  const id = req.params.id;
  if (!(await isBookFolder(id))) return res.status(404).json({ error: 'Book not found.' });
  const book = await readBookFolder(id);
  if (!book) return res.status(404).json({ error: 'Book not found.' });
  const items = Array.isArray(req.body && req.body.items) ? req.body.items.slice(0, 400) : [];
  const results = items.map((it) => {
    const h = book.hotspots[Number.isInteger(it && it.ref) ? it.ref : -1];
    if (!h || h.type !== 'answer' || !Array.isArray(h.fields)) return null;
    const f = h.fields[Number.isInteger(it.i) ? it.i : -1];
    return f ? AnswerCheck.checkField(f, String(it.mine == null ? '' : it.mine).slice(0, 300), h.fields) : null;
  });
  res.json({ results });
});

app.get('/api/books/:id/media', requireTeacher, async (req, res) => {
  const id = req.params.id;
  if (!(await isBookFolder(id))) return res.status(404).json({ error: 'Book not found.' });
  res.json({ files: await listMedia(path.join(LIBRARY_DIR, id)) });
});

function cleanHotspot(h) {
  const type = ['audio', 'video', 'link', 'answer'].includes(h && h.type) ? h.type : 'audio';
  const num = (v) => Math.round(Math.min(100, Math.max(0, Number(v) || 0)) * 10) / 10;
  const out = { page: Math.max(1, parseInt(h.page, 10) || 1), x: num(h.x), y: num(h.y), type };
  const text = (v, max) => String(v || '').trim().slice(0, max);
  if (type === 'link') {
    const url = text(h.url, 500);
    if (/^https?:\/\//i.test(url)) out.url = url;
  } else if (type === 'answer') {
    out.text = text(h.text, 4000);
    // Answer boxes on the page: position and size in percent, and the answer that fills the box.
    if (Array.isArray(h.fields)) {
      out.fields = h.fields.slice(0, 80).map((f) => ({
        x: num(f.x), y: num(f.y), w: Math.max(0.5, num(f.w)), h: Math.max(0.5, num(f.h)), text: text(f.text, 300),
        ...(['tick', 'circle'].includes(f.kind) ? { kind: f.kind } : {}),
        ...(f.kind === 'circle' && text(f.group, 40) ? { group: text(f.group, 40) } : {}),
      }));
      if (!out.fields.length) delete out.fields;
    }
    // Matching activities: lines to draw when the answers are shown (x1, y1 to x2, y2 in percent).
    if (Array.isArray(h.lines)) {
      out.lines = h.lines.slice(0, 40).map((l) => ({ x1: num(l.x1), y1: num(l.y1), x2: num(l.x2), y2: num(l.y2) }));
      if (!out.lines.length) delete out.lines;
    }
  } else {
    const safe = (v) => {
      const f = text(v, 300).replace(/\\/g, '/');
      return f && !f.split('/').some((p) => p === '..' || p === '' || isHiddenName(p)) ? f : '';
    };
    if (safe(h.file)) out.file = safe(h.file);
    if (type === 'audio' && safe(h.video)) out.video = safe(h.video);
  }
  if (text(h.label, 20)) out.label = text(h.label, 20);
  if (text(h.title, 120)) out.title = text(h.title, 120);
  return out;
}

// Save the list of play buttons into the book's book.json (other settings are kept).
app.put('/api/books/:id/hotspots', requireTeacher, async (req, res) => {
  const id = req.params.id;
  if (!(await isBookFolder(id))) return res.status(404).json({ error: 'Book not found.' });
  const list = req.body && req.body.hotspots;
  if (!Array.isArray(list) || list.length > 5000) return res.status(400).json({ error: 'No buttons were sent.' });
  const hotspots = list.map(cleanHotspot).sort((a, b) => a.page - b.page || a.y - b.y || a.x - b.x);

  const dir = path.join(LIBRARY_DIR, id);
  const jsonPath = path.join(dir, 'book.json');
  let config = {};
  try {
    const raw = await fsp.readFile(jsonPath, 'utf8');
    config = JSON.parse(raw);
    await fsp.writeFile(path.join(dir, 'book.json.bak'), raw); // keep the previous version, just in case
  } catch (err) {
    if (err.code !== 'ENOENT') {
      if (err instanceof SyntaxError) return res.status(400).json({ error: 'book.json has a mistake in it, so it was not changed. Fix it first.' });
      return res.status(500).json({ error: explainWriteError(err) });
    }
  }
  config.hotspots = hotspots;
  try {
    await fsp.writeFile(jsonPath, JSON.stringify(config, null, 2) + '\n');
  } catch (err) {
    return res.status(500).json({ error: explainWriteError(err) });
  }
  res.json({
    hotspots: hotspots.map((h) => (h.file
      ? { ...h, url: fileUrl(id, h.file), missing: !fs.existsSync(path.join(dir, ...h.file.split('/'))) }
      : h)),
  });
});

// ---------------------------------------------------------------------------
// Adding and managing books from the browser (teachers only)
// ---------------------------------------------------------------------------
const PDF_EXT = ['.pdf'];
const IMAGE_EXT = ['.jpg', '.jpeg', '.png', '.webp'];

// A name that is safe as a folder or file name on Windows, Mac and the NAS.
function safeName(name, max = 100) {
  return String(name || '')
    .replace(/[\\/:*?"<>|\x00-\x1f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[.@#~]+/, '')
    .slice(0, max)
    .replace(/[. ]+$/, '')
    .trim();
}

// A path inside a book folder such as "audio/Unit_1/Track 1.mp3", or '' if it is not safe.
function safeRelPath(p) {
  const parts = String(p || '').replace(/\\/g, '/').split('/').filter((x) => x !== '' && x !== '.');
  if (!parts.length || parts.length > 6) return '';
  if (parts.some((x) => x === '..' || isHiddenName(x) || /[:*?"<>|\x00-\x1f]/.test(x) || x.length > 150)) return '';
  return parts.join('/');
}

// The book.json settings as they are, for changing and saving back (a Notepad BOM is fine).
// Throws a SyntaxError when it is broken or not a { ... } object, so it is never overwritten by mistake.
async function readConfig(dir) {
  let text;
  try {
    text = await fsp.readFile(path.join(dir, 'book.json'), 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') return {};
    throw err;
  }
  const { config, problem } = BookData.parseBookJson(text);
  if (problem) throw new SyntaxError(problem);
  return config;
}

async function writeConfig(dir, config) {
  const file = path.join(dir, 'book.json');
  if (fs.existsSync(file)) await fsp.copyFile(file, file + '.bak'); // keep the previous version, just in case
  await fsp.writeFile(file, JSON.stringify(config, null, 2) + '\n');
}

// Save the request body (the uploaded file) to target. A half-finished upload never replaces a good file.
function saveUpload(req, target) {
  return new Promise((resolve, reject) => {
    const partial = `${target}.${process.pid}-${Date.now()}.uploading`;
    const out = fs.createWriteStream(partial);
    let done = false;
    const fail = (err) => {
      if (done) return;
      done = true;
      out.destroy();
      fs.rm(partial, { force: true }, () => {});
      reject(err);
    };
    out.on('error', fail);
    req.on('error', fail);
    req.on('close', () => { if (!req.complete) fail(new Error('The upload was interrupted.')); });
    out.on('finish', async () => {
      if (done) return;
      try {
        await fsp.rename(partial, target);
        done = true;
        resolve();
      } catch (err) {
        fail(err);
      }
    });
    req.pipe(out);
  });
}

function uniqueName(dir, name) {
  const ext = path.extname(name);
  const stem = name.slice(0, name.length - ext.length);
  let out = name;
  for (let n = 2; fs.existsSync(path.join(dir, out)); n++) out = `${stem} (${n})${ext}`;
  return out;
}

async function countFiles(dir, exts, depth = 0) {
  if (depth > 4) return 0;
  let n = 0;
  for (const e of await fsp.readdir(dir, { withFileTypes: true }).catch(() => [])) {
    if (isHiddenName(e.name)) continue;
    if (e.isDirectory()) n += await countFiles(path.join(dir, e.name), exts, depth + 1);
    else if (exts.includes(path.extname(e.name).toLowerCase())) n += 1;
  }
  return n;
}

// Everything the Manage Books page needs, including folders that do not have a PDF yet.
app.get('/api/manage', requireTeacher, async (req, res) => {
  const entries = await fsp.readdir(LIBRARY_DIR, { withFileTypes: true }).catch(() => []);
  const folders = entries.filter((e) => !isHiddenName(e.name) && isFolder(e)).map((e) => e.name);
  const books = await Promise.all(folders.map(async (id) => {
    const dir = path.join(LIBRARY_DIR, id);
    const book = await readBookFolder(id);
    let raw = {};
    try { raw = await readConfig(dir); } catch { raw = {}; }
    const config = book || BookData.normalizeBookConfig(raw, id);
    return {
      id,
      title: config.title,
      subtitle: config.subtitle,
      shelf: config.shelf,
      level: config.level,
      side: config.side,
      hasPdf: Boolean(book),
      coverUrl: book && book.cover ? fileUrl(id, book.cover, book.coverVersion) : null,
      audio: await countFiles(dir, AUDIO_EXT),
      video: await countFiles(dir, VIDEO_EXT),
      buttons: book ? book.hotspots.length : 0,
      problem: book ? book.problem : null,
    };
  }));
  books.sort((a, b) => BookData.compareText(a.shelf, b.shelf) || BookData.compareText(a.title, b.title));
  const side = req.query.side ? reqSide(req) : null;
  const shown = side ? books.filter((b) => b.side === side) : books;
  res.json({
    writable: await libraryWritable(),
    side,
    otherSide: side ? books.length - shown.length : 0,
    shelves: [...new Set(shown.map((b) => b.shelf))].sort(BookData.compareText),
    books: shown,
  });
});

function bookDetails(body) {
  const text = (v, max) => String(v == null ? '' : v).trim().slice(0, max);
  const out = {};
  for (const [key, max] of [['title', 120], ['subtitle', 120], ['shelf', 60], ['level', 40]]) {
    if (body && body[key] !== undefined) out[key] = text(body[key], max);
  }
  if (body && body.color !== undefined) out.color = /^#[0-9a-f]{3,8}$/i.test(String(body.color)) ? String(body.color) : '';
  // English is the default side, so only "korean" is written into book.json.
  if (body && body.side !== undefined) out.side = body.side === 'korean' ? 'korean' : '';
  return out;
}

// Make a new, empty book folder. The PDF is uploaded next.
app.post('/api/books', requireTeacher, async (req, res) => {
  const details = bookDetails(req.body);
  if (details.side === undefined && reqSide(req) === 'korean') details.side = 'korean';
  if (!details.title) return res.status(400).json({ error: 'Please type the book title.' });
  const base = safeName(details.title, 80) || 'New book';
  try {
    await fsp.mkdir(LIBRARY_DIR, { recursive: true });
    const id = uniqueName(LIBRARY_DIR, base);
    const dir = path.join(LIBRARY_DIR, id);
    await fsp.mkdir(dir);
    const config = { title: details.title };
    for (const key of ['subtitle', 'shelf', 'level', 'color', 'side']) if (details[key]) config[key] = details[key];
    config.hotspots = [];
    await writeConfig(dir, config);
    res.status(201).json({ id });
  } catch (err) {
    res.status(500).json({ error: explainWriteError(err) });
  }
});

// Change a book's title, shelf, level and so on (everything else in book.json is kept).
app.patch('/api/books/:id', requireTeacher, async (req, res) => {
  const id = req.params.id;
  if (!(await isBookFolder(id))) return res.status(404).json({ error: 'Book not found.' });
  const dir = path.join(LIBRARY_DIR, id);
  try {
    const config = await readConfig(dir);
    const details = bookDetails(req.body);
    if (details.title === '') delete details.title;
    for (const [key, value] of Object.entries(details)) {
      if (value) config[key] = value;
      else delete config[key];
    }
    await writeConfig(dir, config);
    res.json({ ok: true });
  } catch (err) {
    if (err instanceof SyntaxError) return res.status(400).json({ error: 'book.json has a mistake in it, so it was not changed. Fix it first.' });
    res.status(500).json({ error: explainWriteError(err) });
  }
});

// "Delete" moves the book into a hidden #deleted folder inside the library, so it can be brought back.
app.delete('/api/books/:id', requireTeacher, async (req, res) => {
  const id = req.params.id;
  if (!(await isBookFolder(id))) return res.status(404).json({ error: 'Book not found.' });
  try {
    const bin = path.join(LIBRARY_DIR, '#deleted');
    await fsp.mkdir(bin, { recursive: true });
    const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
    await fsp.rename(path.join(LIBRARY_DIR, id), path.join(bin, uniqueName(bin, `${id} ${stamp}`)));
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: explainWriteError(err) });
  }
});

// Upload one file into a book. The file is the request body; its name comes in ?name=
//  - a PDF becomes the book's PDF,
//  - a picture becomes the cover,
//  - sound and video files go into the "audio" or "video" folder. With ?path= (from a folder upload)
//    the sub-folders are kept, for example audio/Unit_1/Track_1-01.mp3, and a file with the same
//    name is replaced. Without it a file is never replaced: "track.mp3" becomes "track (2).mp3".
app.put('/api/books/:id/upload', requireTeacher, async (req, res) => {
  const id = req.params.id;
  if (!(await isBookFolder(id))) return res.status(404).json({ error: 'Book not found.' });
  const original = safeName(path.basename(String(req.query.name || '').replace(/\\/g, '/')), 150);
  const ext = path.extname(original).toLowerCase();
  const bookDir = path.join(LIBRARY_DIR, id);
  if (!original || ![...MEDIA_EXT, ...PDF_EXT, ...IMAGE_EXT].includes(ext)) {
    return res.status(400).json({ error: 'Please choose a PDF, a picture (JPG or PNG), an MP3 (sound) or an MP4 (video) file.' });
  }
  try {
    if (PDF_EXT.includes(ext) || IMAGE_EXT.includes(ext)) {
      const isPdf = PDF_EXT.includes(ext);
      const name = isPdf ? original : `cover${ext}`;
      await saveUpload(req, path.join(bookDir, name));
      const config = await readConfig(bookDir);
      if (isPdf) config.pdf = name;
      else config.cover = name;
      await writeConfig(bookDir, config);
      return res.json({ file: name, type: isPdf ? 'pdf' : 'cover', url: fileUrl(id, name) });
    }
    const folder = VIDEO_EXT.includes(ext) ? 'video' : 'audio';
    let rel = req.query.path ? safeRelPath(req.query.path) : '';
    if (req.query.path && (!rel || path.extname(rel).toLowerCase() !== ext)) {
      return res.status(400).json({ error: `This file's folder name is not allowed: ${String(req.query.path).slice(0, 100)}` });
    }
    let replace = Boolean(rel);
    if (rel) {
      // Keep the folders, but always inside "audio" or "video".
      if (!['audio', 'video'].includes(rel.split('/')[0].toLowerCase())) rel = `${folder}/${rel}`;
    } else {
      rel = `${folder}/${original}`;
    }
    const target = path.join(bookDir, ...rel.split('/'));
    await fsp.mkdir(path.dirname(target), { recursive: true });
    if (!replace) {
      const name = uniqueName(path.dirname(target), path.basename(target));
      rel = `${path.posix.dirname(rel)}/${name}`;
    }
    await saveUpload(req, path.join(bookDir, ...rel.split('/')));
    res.json({ file: rel, type: folder, url: fileUrl(id, rel) });
  } catch (err) {
    if (err instanceof SyntaxError) return res.status(400).json({ error: 'book.json has a mistake in it. Fix it first.' });
    if (!res.headersSent) res.status(500).json({ error: explainWriteError(err) });
  }
});

// ---------------------------------------------------------------------------
// Adding books from a zip file (for example "ODBC6 books for the bookshelf.zip")
// ---------------------------------------------------------------------------
const yauzl = require('yauzl');
const ZIP_KEEP_EXT = [...PDF_EXT, ...MEDIA_EXT, ...IMAGE_EXT];
const ZIP_MAX_FILES = 20000;
const ZIP_MAX_BYTES = 40 * 1024 ** 3;

function openZip(file) {
  return new Promise((resolve, reject) => {
    yauzl.open(file, { lazyEntries: true, autoClose: false, validateEntrySizes: true, strictFileNames: false }, (err, zip) => (err ? reject(err) : resolve(zip)));
  });
}

function zipEntries(zip) {
  return new Promise((resolve, reject) => {
    const list = [];
    zip.on('entry', (e) => {
      list.push(e);
      if (list.length > ZIP_MAX_FILES * 2) return reject(new Error('This zip has too many files.'));
      zip.readEntry();
    });
    zip.on('end', () => resolve(list));
    zip.on('error', reject);
    zip.readEntry();
  });
}

function extractEntry(zip, entry, target) {
  return new Promise((resolve, reject) => {
    zip.openReadStream(entry, (err, stream) => {
      if (err) return reject(err);
      const partial = `${target}.${process.pid}.unzipping`;
      const out = fs.createWriteStream(partial);
      const fail = (e) => { out.destroy(); fs.rm(partial, { force: true }, () => {}); reject(e); };
      stream.on('error', fail);
      out.on('error', fail);
      out.on('finish', () => fsp.rename(partial, target).then(resolve, fail));
      stream.pipe(out);
    });
  });
}

// Work out which books are in the zip. It can hold one book (a PDF at the top),
// several book folders, or book folders inside one outer folder.
function planZip(names, zipName) {
  let files = names.filter((n) => !n.split('/').includes('__MACOSX')).map((n) => ({ from: n, to: n }));
  const top = (f) => f.to.split('/')[0];
  const isBookFile = (f) => !f.to.includes('/') && (f.to.toLowerCase().endsWith('.pdf') || f.to === 'book.json');
  const strip = (list) => list.map((f) => ({ from: f.from, to: f.to.split('/').slice(1).join('/') }));
  for (let i = 0; i < 3; i++) {
    if (files.some(isBookFile)) break;
    const tops = new Set(files.map(top));
    if (tops.size !== 1 || files.some((f) => !f.to.includes('/'))) break;
    // One outer folder: it is either a book itself or a folder of books.
    const inner = strip(files);
    if (inner.some(isBookFile)) return [{ folder: [...tops][0], files: inner }];
    files = inner;
  }
  if (files.some(isBookFile)) {
    return [{ folder: safeName(zipName.replace(/\.zip$/i, ''), 80) || 'New book', files }];
  }
  const groups = new Map();
  for (const f of files) {
    if (!f.to.includes('/')) continue;
    if (!groups.has(top(f))) groups.set(top(f), []);
    groups.get(top(f)).push(f);
  }
  return [...groups].map(([folder, list]) => ({ folder, files: strip(list) }));
}

async function importZip(file, zipName, side = '') {
  const zip = await openZip(file);
  try {
    const entries = (await zipEntries(zip)).filter((e) => !/\/$/.test(e.fileName));
    if (entries.length > ZIP_MAX_FILES) throw new Error('This zip has too many files.');
    const total = entries.reduce((sum, e) => sum + e.uncompressedSize, 0);
    if (total > ZIP_MAX_BYTES) throw new Error('This zip is too big to unpack.');
    // The plan works on cleaned-up names; remember which zip entry each name came from.
    const byName = new Map();
    for (const e of entries) {
      const clean = safeRelPath(e.fileName);
      if (clean && !byName.has(clean)) byName.set(clean, e);
    }
    const report = [];
    // A folder called "Teacher resources" (anywhere outside a book) goes to the Teacher resources page:
    // "Teacher resources/ODBC6/Tests.pdf" -> group "ODBC6"; files right inside it go to the group "Other".
    // A folder called "Tests" goes to the Tests page in the same way. Inside a book's own folder
    // (one with the book's PDF in it) these folders are left alone and stay with the book.
    const bookTops = new Set([...byName.keys()].map((n) => n.split('/')).filter((p) => p.length === 2 && PDF_EXT.includes(path.extname(p[1]).toLowerCase())).map((p) => p[0]));
    const resPlan = new Map();
    for (const name of [...byName.keys()]) {
      const parts = name.split('/');
      let area = null;
      const at = parts.findIndex((p) => {
        if (/^teacher[ _-]?resources$/i.test(p)) area = 'teacher';
        else if (/^tests?$/i.test(p)) area = 'tests';
        else return false;
        return true;
      });
      if (at < 0 || at > 1 || parts.length - at < 2) continue;
      if (area === 'tests' && at === 1 && bookTops.has(parts[0])) continue;
      const entry = byName.get(name);
      byName.delete(name);
      const rest = parts.slice(at + 1);
      const group = rest.length > 1 ? safeName(rest[0], 60) : 'Other';
      const file = safeName(rest[rest.length - 1], 150);
      if (!group || !file || isHiddenName(file) || !RES_AREAS[area].ext.includes(path.extname(file).toLowerCase())) continue;
      const key = `${area}\n${group}`;
      if (!resPlan.has(key)) resPlan.set(key, []);
      resPlan.get(key).push({ entry, file });
    }
    for (const [key, files] of resPlan) {
      const [area, group] = key.split('\n');
      const dir = path.join(resRoot(side), RES_AREAS[area].folder, group);
      await fsp.mkdir(dir, { recursive: true });
      let added = 0;
      for (const { entry, file } of files) {
        if (!entry) continue;
        await extractEntry(zip, entry, path.join(dir, file));
        added += 1;
      }
      report.push({ id: `${area === 'tests' ? 'Tests' : 'Teacher resources'}: ${group}`, files: added, area });
    }
    const plan = byName.size ? planZip([...byName.keys()], zipName) : [];
    for (const book of plan) {
      const folder = safeName(book.folder, 100);
      if (!folder || isHiddenName(folder)) continue;
      const dir = path.join(LIBRARY_DIR, folder);
      const existed = fs.existsSync(dir);
      const keep = book.files.filter(({ to }) => {
        const ext = path.extname(to).toLowerCase();
        return to === 'book.json' || ZIP_KEEP_EXT.includes(ext);
      });
      const hasPdf = keep.some(({ to }) => !to.includes('/') && to.toLowerCase().endsWith('.pdf'));
      if (!existed && !hasPdf) {
        report.push({ id: folder, skipped: 'No PDF in this folder, and there is no book with this name yet.' });
        continue;
      }
      await fsp.mkdir(dir, { recursive: true });
      let added = 0;
      for (const { from, to } of keep) {
        const entry = byName.get(from);
        if (!entry) continue;
        const target = path.join(dir, ...to.split('/'));
        if (!target.startsWith(dir + path.sep)) continue;
        await fsp.mkdir(path.dirname(target), { recursive: true });
        if (to === 'book.json' && fs.existsSync(target)) await fsp.copyFile(target, target + '.bak');
        await extractEntry(zip, entry, target);
        added += 1;
      }
      // A new book added from the Korean side goes on the Korean side (a book already on the shelf stays where it is).
      if (side === 'korean' && !existed) {
        const config = await readConfig(dir).catch(() => ({}));
        if (config.side !== 'korean') await writeConfig(dir, { ...config, side: 'korean', hotspots: config.hotspots || [] });
      }
      report.push({ id: folder, files: added, updated: existed });
    }
    return report;
  } finally {
    zip.close();
  }
}

app.put('/api/library/import', requireTeacher, async (req, res) => {
  const zipName = path.basename(String(req.query.name || 'books.zip'));
  if (!zipName.toLowerCase().endsWith('.zip')) return res.status(400).json({ error: 'Please choose a .zip file.' });
  const work = path.join(LIBRARY_DIR, '#uploads');
  let tmp = null;
  try {
    await fsp.mkdir(work, { recursive: true });
    tmp = path.join(work, `upload-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.zip`);
    await saveUpload(req, tmp);
    const books = await importZip(tmp, zipName, req.query.side === 'korean' ? 'korean' : '');
    if (!books.length) return res.status(400).json({ error: 'No books were found in this zip. Each book needs a folder with a PDF inside.' });
    res.json({ books });
  } catch (err) {
    if (res.headersSent) return;
    if (err && /zip|central directory|signature/i.test(err.message) && !err.code) {
      return res.status(400).json({ error: `This zip could not be opened: ${err.message}` });
    }
    res.status(500).json({ error: explainWriteError(err) });
  } finally {
    if (tmp) fs.rm(tmp, { force: true }, () => {});
  }
});

// ---------------------------------------------------------------------------
// Videos and Teacher resources (the other sections beside Books)
// ---------------------------------------------------------------------------
// They live in the "_resources" folder inside the library:
//   _resources/videos/<group>/<file>    videos for everyone (teachers and students)
//   _resources/teacher/<group>/<file>   worksheets and other files, teachers only
//   _resources/tests/<group>/<file>     tests to view and print, teachers only
// The books' own videos (each book's "video" folder) are shown in Videos too.
const RES_DIR = path.join(LIBRARY_DIR, '_resources');
// The Korean side keeps its own Videos, Audio and Teacher resources in _resources/korean/<area>/<group>/<file>.
const resRoot = (side) => (side === 'korean' ? path.join(RES_DIR, 'korean') : RES_DIR);
const RES_AREAS = {
  videos: { folder: 'videos', ext: VIDEO_EXT, teacherOnly: false },
  audio: { folder: 'audio', ext: AUDIO_EXT, teacherOnly: false },
  teacher: {
    folder: 'teacher',
    ext: [...PDF_EXT, ...IMAGE_EXT, ...MEDIA_EXT, '.doc', '.docx', '.ppt', '.pptx', '.xls', '.xlsx', '.hwp', '.hwpx', '.txt', '.zip'],
    teacherOnly: true,
  },
};
// Tests: printable tests and quizzes, teachers only. _resources/tests/<group>/<file>
RES_AREAS.tests = { folder: 'tests', ext: RES_AREAS.teacher.ext, teacherOnly: true };

function resUrl(area, rel, side) {
  return `/resources-files/${side === 'korean' ? 'korean/' : ''}${area}/${rel.split('/').map(encodeURIComponent).join('/')}`;
}

function niceTitle(file) {
  return path.basename(file, path.extname(file)).replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim();
}

async function listArea(area, side) {
  const conf = RES_AREAS[area];
  const dir = path.join(resRoot(side), conf.folder);
  const groups = new Map();
  const walk = async (sub, depth) => {
    if (depth > 2) return;
    const entries = await fsp.readdir(path.join(dir, ...sub), { withFileTypes: true }).catch(() => []);
    for (const e of entries) {
      if (isHiddenName(e.name)) continue;
      if (e.isDirectory()) await walk([...sub, e.name], depth + 1);
      else if (conf.ext.includes(path.extname(e.name).toLowerCase())) {
        const group = sub[0] || 'Other';
        const rel = [...sub, e.name].join('/');
        const stat = await fsp.stat(path.join(dir, ...sub, e.name)).catch(() => null);
        if (!groups.has(group)) groups.set(group, []);
        groups.get(group).push({ title: niceTitle(e.name), file: rel, url: resUrl(area, rel, side), ext: path.extname(e.name).slice(1).toLowerCase(), size: stat ? stat.size : 0 });
      }
    }
  };
  await walk([], 0);
  const out = [...groups].map(([group, items]) => ({ group, items: items.sort((a, b) => a.file.localeCompare(b.file, undefined, { numeric: true })) }));
  return out.sort((a, b) => a.group.localeCompare(b.group, undefined, { numeric: true }));
}

// The videos in each book's own "video" folder (not the read-along videos in its sub-folders).
async function bookVideos(side) {
  const out = [];
  for (const book of (await listBooks()).filter((b) => b.side === side)) {
    const dir = path.join(LIBRARY_DIR, book.id, 'video');
    const files = (await fsp.readdir(dir, { withFileTypes: true }).catch(() => []))
      .filter((e) => e.isFile() && !isHiddenName(e.name) && VIDEO_EXT.includes(path.extname(e.name).toLowerCase()))
      .map((e) => e.name)
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    if (files.length) {
      out.push({
        group: book.title,
        book: book.id,
        items: files.map((f) => {
          // "unit-3.mp4" is shown with the unit's name, e.g. "Unit 3 · Where do animals live?"
          const n = (niceTitle(f).match(/^unit[ -]?(\d+)$/i) || [])[1];
          const unit = n && book.units.find((u) => new RegExp(`^Unit ${n}\\b`).test(String(u.title)));
          const title = unit ? String(unit.title) : n ? `Unit ${n}` : niceTitle(f);
          return { title, file: `video/${f}`, url: fileUrl(book.id, `video/${f}`), ext: path.extname(f).slice(1) };
        }),
      });
    }
  }
  return out;
}

// Every book's sound files, in the order of the book: "audio/Unit_1/Track_1-03_Reading.mp3" becomes
// { section: "Unit 1 · Who are your family and friends?", number: "1-03", title: "Reading", page: 10 }.
async function bookAudio(side) {
  const out = [];
  for (const book of (await listBooks()).filter((b) => b.side === side)) {
    const dir = path.join(LIBRARY_DIR, book.id);
    const files = (await listMedia(dir)).filter((m) => m.type === 'audio' && m.file.startsWith('audio/'));
    if (!files.length) continue;
    const buttons = new Map();
    for (const h of book.hotspots) if (h && h.type === 'audio' && h.file && !buttons.has(h.file)) buttons.set(h.file, h);
    const exists = (f) => fs.existsSync(path.join(dir, ...String(f).split('/')));
    const items = files.map(({ file }) => {
      const parts = file.split('/');
      const folder = parts.length > 2 ? parts[1] : '';
      const unitNo = (folder.match(/unit[ _-]?(\d+)/i) || [])[1];
      const unit = unitNo && book.units.find((u) => new RegExp(`^Unit ${unitNo}\\b`).test(String(u.title)));
      const stem = path.basename(file, path.extname(file));
      const m = stem.match(/^(?:track[ _-]*)?(\d+[-.]\d+)[ _-]*(.*)$/i);
      const h = buttons.get(file);
      return {
        section: unit ? unit.title : unitNo ? `Unit ${unitNo}` : folder.replace(/_/g, ' ') || 'Tracks',
        number: m ? m[1] : '',
        title: (m ? m[2] : stem).replace(/_/g, ' ').trim() || (h && h.title) || stem,
        file,
        url: fileUrl(book.id, file),
        page: h ? Number(h.page) : null,
        videoUrl: h && h.video && exists(h.video) ? fileUrl(book.id, h.video) : null,
      };
    });
    out.push({ group: book.title, book: book.id, items });
  }
  return out;
}

// The Tests page: the files in the Tests folder, and any Teacher resources file with "test" (or 시험)
// in its name, such as "ODBC6 Tests and Review Answer Keys.pdf". Those stay in Teacher resources too.
const TEST_NAME = /(?<![a-z])(tests?|quiz(zes)?)(?![a-z])|시험/i;
async function listTests(side) {
  const groups = new Map();
  const add = (group, items) => {
    if (!items.length) return;
    if (!groups.has(group)) groups.set(group, []);
    const list = groups.get(group);
    for (const it of items) if (!list.some((x) => x.title === it.title && x.ext === it.ext)) list.push(it);
  };
  for (const g of await listArea('tests', side)) add(g.group, g.items.map((it) => ({ ...it, area: 'tests' })));
  for (const g of await listArea('teacher', side)) add(g.group, g.items.filter((it) => TEST_NAME.test(it.title)).map((it) => ({ ...it, area: 'teacher' })));
  return [...groups].map(([group, items]) => ({ group, items: items.sort((a, b) => a.title.localeCompare(b.title, undefined, { numeric: true })) }))
    .sort((a, b) => a.group.localeCompare(b.group, undefined, { numeric: true }));
}

app.get('/api/resources', allowListener, async (req, res) => {
  const teacher = req.role === 'teacher';
  const side = reqSide(req);
  res.json({
    siteName: SITE_NAME,
    role: req.role,
    side,
    canManage: teacher && (await libraryWritable()),
    videos: [...(await listArea('videos', side)), ...(await bookVideos(side))],
    audio: [...(await listArea('audio', side)), ...(await bookAudio(side))],
    teacher: teacher ? await listArea('teacher', side) : [],
    tests: teacher ? await listTests(side) : [],
  });
});

// Upload a file into Videos or Teacher resources: ?area=videos|teacher&group=Bridging Course 1&name=file
app.put('/api/resources/upload', requireTeacher, async (req, res) => {
  const conf = RES_AREAS[req.query.area];
  if (!conf) return res.status(400).json({ error: 'Unknown section.' });
  const name = safeName(path.basename(String(req.query.name || '').replace(/\\/g, '/')), 150);
  const ext = path.extname(name).toLowerCase();
  if (!name || !conf.ext.includes(ext)) {
    const want = { videos: 'Please choose an MP4 video.', audio: 'Please choose an MP3 sound file.' };
    return res.status(400).json({ error: want[req.query.area] || 'This kind of file cannot be added here.' });
  }
  const group = safeName(req.query.group || '', 60) || 'Other';
  const side = reqSide(req);
  const dir = path.join(resRoot(side), conf.folder, group);
  try {
    await fsp.mkdir(dir, { recursive: true });
    const file = uniqueName(dir, name);
    await saveUpload(req, path.join(dir, file));
    res.json({ file: `${group}/${file}`, url: resUrl(req.query.area, `${group}/${file}`, side) });
  } catch (err) {
    if (!res.headersSent) res.status(500).json({ error: explainWriteError(err) });
  }
});

// Remove a file from Videos or Teacher resources (it is moved into the library's #deleted folder).
app.delete('/api/resources', requireTeacher, async (req, res) => {
  const conf = RES_AREAS[req.query.area];
  const rel = safeRelPath(req.query.file);
  if (!conf || !rel) return res.status(400).json({ error: 'Unknown file.' });
  const from = path.join(resRoot(reqSide(req)), conf.folder, ...rel.split('/'));
  if (!fs.existsSync(from)) return res.status(404).json({ error: 'File not found.' });
  try {
    const bin = path.join(LIBRARY_DIR, '#deleted');
    await fsp.mkdir(bin, { recursive: true });
    await fsp.rename(from, path.join(bin, uniqueName(bin, path.basename(from))));
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: explainWriteError(err) });
  }
});

// The files themselves. Teacher resources are for teachers only.
const serveResources = (side) => (req, res, next) => {
  const conf = RES_AREAS[req.params.area];
  if (!conf) return res.status(404).end();
  if (conf.teacherOnly && req.role !== 'teacher') return res.status(403).end();
  const parts = req.path.split('/').filter(Boolean).map((p) => decodeURIComponent(p));
  if (parts.some((p) => isHiddenName(p))) return res.status(404).end();
  res.setHeader('Cache-Control', NO_CACHE); // a teacher may replace a file between classes
  express.static(path.join(resRoot(side), conf.folder), { dotfiles: 'deny', index: false, fallthrough: false, cacheControl: false })(req, res, next);
};
app.use('/resources-files/korean/:area', allowListener, serveResources('korean'));
app.use('/resources-files/:area', allowListener, serveResources('english'));

// Book files (PDF, audio, video). Supports seeking in audio/video.
app.use(
  '/library',
  allowListener,
  (req, res, next) => {
    const parts = req.path.split('/').filter(Boolean);
    // With the student link: only sound and video files, never the PDFs.
    if (req.role === 'listener' && !MEDIA_EXT.includes(path.extname(req.path).toLowerCase())) return res.status(404).end();
    if (parts.some((p) => isHiddenName(decodeURIComponent(p)) || /^book\.json/i.test(p)) || decodeURIComponent(parts[0] || '') === '_resources') {
      return res.status(404).end();
    }
    res.setHeader('Cache-Control', req.query.v ? KEEP_VERSIONED : NO_CACHE);
    next();
  },
  express.static(LIBRARY_DIR, { dotfiles: 'deny', index: false, fallthrough: false, cacheControl: false })
);

// PDF.js (the PDF reader engine), served from our own server so it works offline.
const pdfjsDir = path.dirname(require.resolve('pdfjs-dist/package.json'));
// Draws the student link's QR code in the browser.
// The Android app for the smartboards (see android/ and the "Get the app" page, /get-app).
// Anyone on the network may download it: it holds no books and no passwords.
const APPS_DIR = path.join(__dirname, 'apps');
const REPO = (() => {
  const url = String((require('./package.json').repository || {}).url || '');
  const m = url.match(/github\.com[/:]([^/]+\/[^/.]+)/);
  return m ? m[1] : null;
})();
app.get('/api/apps', (req, res) => {
  const has = (name) => fs.existsSync(path.join(APPS_DIR, name));
  res.json({
    android: has('academy-bookshelf.apk') ? '/apps/academy-bookshelf.apk' : null,
    androidOnline: REPO ? `https://github.com/${REPO}/releases/latest/download/academy-bookshelf.apk` : null,
  });
});
app.use('/apps', express.static(APPS_DIR, {
  index: false,
  fallthrough: false,
  setHeaders: (res, file) => {
    res.setHeader('Cache-Control', NO_CACHE);
    if (file.endsWith('.apk')) res.setHeader('Content-Type', 'application/vnd.android.package-archive');
  },
}));

app.get('/vendor/qrcode.js', (req, res) => res.sendFile(require.resolve('qrcode-generator'), { maxAge: '7d' }));
app.use('/vendor/pdfjs', express.static(path.join(pdfjsDir, 'legacy', 'build'), { maxAge: '7d' }));
app.use('/vendor/pdfjs/cmaps', express.static(path.join(pdfjsDir, 'cmaps'), { maxAge: '7d' }));
app.use('/vendor/pdfjs/standard_fonts', express.static(path.join(pdfjsDir, 'standard_fonts'), { maxAge: '7d' }));
app.use('/vendor/pdfjs/wasm', express.static(path.join(pdfjsDir, 'wasm'), { maxAge: '7d' }));

// ---------------------------------------------------------------------------
// Teacher profiles: after the teacher password, each teacher taps their name and types a 4-digit PIN.
// Their own recent books, pages, bookmarks, notes and class lists are kept on this computer, so they
// follow the teacher to any smartboard. Kept in the library's hidden #data folder (or DATA_DIR).
// ---------------------------------------------------------------------------
const PROFILE_COOKIE = 'ab_teacher';
const PROFILE_COLORS = ['#e8613c', '#1f8a8a', '#5b5bd6', '#c2410c', '#15803d', '#b45309', '#be185d', '#0369a1', '#6d28d9', '#4d7c0f'];
const PROFILE_DATA_MAX = 2 * 1024 * 1024;
let dataDir = null;
async function getDataDir() {
  if (dataDir) return dataDir;
  const tries = [process.env.DATA_DIR, path.join(LIBRARY_DIR, '#data'), path.join(__dirname, 'data')].filter(Boolean);
  for (const dir of tries) {
    try {
      await fsp.mkdir(dir, { recursive: true });
      await fsp.access(dir, fs.constants.W_OK);
      dataDir = dir;
      return dir;
    } catch { /* try the next place */ }
  }
  throw new Error('There is no folder where teacher profiles can be saved.');
}
async function readJson(file, fallback) {
  try { return JSON.parse(await fsp.readFile(file, 'utf8')); } catch { return fallback; }
}
async function writeJson(file, value) {
  const tmp = `${file}.${process.pid}.tmp`;
  await fsp.mkdir(path.dirname(file), { recursive: true });
  await fsp.writeFile(tmp, JSON.stringify(value));
  await fsp.rename(tmp, file);
}
const teachersFile = async () => path.join(await getDataDir(), 'teachers.json');
const teacherDataFile = async (id) => path.join(await getDataDir(), `teacher-${id}.json`);
async function loadTeachers() {
  const list = await readJson(await teachersFile(), []);
  return Array.isArray(list) ? list : [];
}
function hashPin(pin, salt) {
  return crypto.scryptSync(String(pin), salt, 32).toString('hex');
}
const validPin = (pin) => /^\d{4}$/.test(String(pin || ''));
const publicTeacher = (t) => ({ id: t.id, name: t.name, color: t.color, side: t.side === 'korean' ? 'korean' : 'english' });

function getProfileId(req) {
  const raw = readCookie(req, PROFILE_COOKIE);
  if (!raw) return null;
  const [id, expires, sig] = raw.split('.');
  if (!id || !expires || !sig || !/^[a-f0-9]{8,16}$/.test(id)) return null;
  if (!sameText(sig, sign(`p.${id}.${expires}`))) return null;
  if (Number(expires) < Date.now()) return null;
  return id;
}
function profileCookie(id) {
  if (!id) return `${PROFILE_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
  const expires = Date.now() + SESSION_DAYS * 86400000;
  return `${PROFILE_COOKIE}=${encodeURIComponent(`${id}.${expires}.${sign(`p.${id}.${expires}`)}`)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}`;
}
// The chosen teacher, if the cookie names one that still exists.
async function currentTeacher(req) {
  const id = getProfileId(req);
  if (!id) return null;
  return (await loadTeachers()).find((t) => t.id === id) || null;
}
// A wrong PIN is counted like a wrong password: 10 per address per 10 minutes.
function checkPin(req, teacher, pin) {
  const ip = req.ip || 'unknown';
  if (tooManyTries(ip)) return 'Too many wrong tries. Please wait 10 minutes.';
  if (!validPin(pin) || !sameText(hashPin(pin, teacher.salt), teacher.pin)) {
    noteFailedLogin(ip);
    return 'That PIN is not right.';
  }
  return null;
}

app.get('/api/teachers', requireTeacher, async (req, res) => {
  try {
    const list = await loadTeachers();
    const me = await currentTeacher(req);
    res.json({ teachers: list.map(publicTeacher), current: me ? publicTeacher(me) : null, siteName: SITE_NAME });
  } catch (err) {
    res.status(500).json({ error: explainWriteError(err) });
  }
});

app.post('/api/teachers', requireTeacher, async (req, res) => {
  const name = String((req.body && req.body.name) || '').replace(/\s+/g, ' ').trim().slice(0, 40);
  const pin = String((req.body && req.body.pin) || '');
  if (!name) return res.status(400).json({ error: 'Please type a name.' });
  if (!validPin(pin)) return res.status(400).json({ error: 'The PIN must be 4 numbers.' });
  try {
    const list = await loadTeachers();
    if (list.length >= 60) return res.status(400).json({ error: 'There are already 60 teachers.' });
    if (list.some((t) => t.name.toLowerCase() === name.toLowerCase())) return res.status(400).json({ error: 'There is already a teacher with this name.' });
    const salt = crypto.randomBytes(16).toString('hex');
    const side = req.body && req.body.side === 'korean' ? 'korean' : 'english';
    const t = { id: crypto.randomBytes(5).toString('hex'), name, side, color: PROFILE_COLORS[list.length % PROFILE_COLORS.length], salt, pin: hashPin(pin, salt) };
    list.push(t);
    await writeJson(await teachersFile(), list);
    res.setHeader('Set-Cookie', profileCookie(t.id));
    res.json({ teacher: publicTeacher(t) });
  } catch (err) {
    res.status(500).json({ error: explainWriteError(err) });
  }
});

app.post('/api/teachers/:id/select', requireTeacher, async (req, res) => {
  const t = (await loadTeachers()).find((x) => x.id === req.params.id);
  if (!t) return res.status(404).json({ error: 'This teacher is not on the list any more.' });
  const problem = checkPin(req, t, req.body && req.body.pin);
  if (problem) return res.status(problem.startsWith('Too many') ? 429 : 403).json({ error: problem });
  failedLogins.delete(req.ip || 'unknown');
  res.setHeader('Set-Cookie', profileCookie(t.id));
  res.json({ teacher: publicTeacher(t) });
});

app.post('/api/teachers/leave', requireTeacher, (req, res) => {
  res.setHeader('Set-Cookie', profileCookie(null));
  res.json({ ok: true });
});

// Change a teacher's name or PIN, or remove them. Needs their PIN, or the teacher password if the PIN is forgotten.
async function teacherForChange(req, res) {
  const list = await loadTeachers();
  const t = list.find((x) => x.id === req.params.id);
  if (!t) { res.status(404).json({ error: 'This teacher is not on the list any more.' }); return null; }
  const body = req.body || {};
  if (body.password) {
    if (tooManyTries(req.ip || 'unknown')) { res.status(429).json({ error: 'Too many wrong tries. Please wait 10 minutes.' }); return null; }
    if (!sameText(String(body.password), PASSWORDS.teacher)) {
      noteFailedLogin(req.ip || 'unknown');
      res.status(403).json({ error: 'That teacher password is not right.' });
      return null;
    }
  } else {
    const problem = checkPin(req, t, body.pin);
    if (problem) { res.status(problem.startsWith('Too many') ? 429 : 403).json({ error: problem }); return null; }
  }
  return { list, t };
}

app.patch('/api/teachers/:id', requireTeacher, async (req, res) => {
  try {
    const found = await teacherForChange(req, res);
    if (!found) return;
    const { list, t } = found;
    const body = req.body || {};
    if (body.name !== undefined) {
      const name = String(body.name).replace(/\s+/g, ' ').trim().slice(0, 40);
      if (!name) return res.status(400).json({ error: 'Please type a name.' });
      if (list.some((x) => x !== t && x.name.toLowerCase() === name.toLowerCase())) return res.status(400).json({ error: 'There is already a teacher with this name.' });
      t.name = name;
    }
    if (body.side !== undefined) t.side = body.side === 'korean' ? 'korean' : 'english';
    if (body.newPin !== undefined) {
      if (!validPin(body.newPin)) return res.status(400).json({ error: 'The PIN must be 4 numbers.' });
      t.salt = crypto.randomBytes(16).toString('hex');
      t.pin = hashPin(body.newPin, t.salt);
    }
    await writeJson(await teachersFile(), list);
    res.json({ teacher: publicTeacher(t) });
  } catch (err) {
    res.status(500).json({ error: explainWriteError(err) });
  }
});

app.delete('/api/teachers/:id', requireTeacher, async (req, res) => {
  try {
    const found = await teacherForChange(req, res);
    if (!found) return;
    const { list, t } = found;
    await writeJson(await teachersFile(), list.filter((x) => x !== t));
    await fsp.rm(await teacherDataFile(t.id), { force: true });
    if (getProfileId(req) === t.id) res.setHeader('Set-Cookie', profileCookie(null));
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: explainWriteError(err) });
  }
});

// The chosen teacher's saved things. Only these kinds of keys are kept.
const PROFILE_KEY = /^(recent-books|pinned-books|shelf-collections|warmup-questions|bar-side|shelf-tab|audio-group|notes-hidden|side|lang|(last|spread|marks|notes|tools|folds):[^\n]{1,300})$/;
app.get('/api/teachers/me/data', allowListener, async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.role !== 'teacher') return res.json({ role: req.role, teacher: null });
  try {
    const list = await loadTeachers();
    const id = getProfileId(req);
    const me = id && list.find((t) => t.id === id);
    if (!me) return res.json({ role: 'teacher', teacher: null, needTeacher: true, teachers: list.length });
    const data = await readJson(await teacherDataFile(me.id), {});
    res.json({ role: 'teacher', teacher: publicTeacher(me), data });
  } catch (err) {
    // Nowhere to keep profiles (for example a read-only library): carry on without them.
    res.json({ role: 'teacher', teacher: null, unavailable: true });
  }
});

app.put('/api/teachers/me/data', requireTeacher, async (req, res) => {
  const me = await currentTeacher(req).catch(() => null);
  if (!me) return res.status(400).json({ error: 'No teacher is chosen.' });
  const set = (req.body && req.body.set) || {};
  const remove = (req.body && req.body.remove) || [];
  try {
    const file = await teacherDataFile(me.id);
    const data = await readJson(file, {});
    for (const [k, v] of Object.entries(set)) if (PROFILE_KEY.test(k) && typeof v === 'string') data[k] = v;
    for (const k of Array.isArray(remove) ? remove : []) delete data[k];
    if (JSON.stringify(data).length > PROFILE_DATA_MAX) return res.status(413).json({ error: 'Too much saved for this teacher.' });
    await writeJson(file, data);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: explainWriteError(err) });
  }
});

// The website itself (pages, styles, scripts).
app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'], cacheControl: false, setHeaders: (res) => res.setHeader('Cache-Control', NO_CACHE) }));

app.use((err, req, res, next) => {
  if (err && (err.status === 404 || err.statusCode === 404)) return res.status(404).send('Not found');
  if (err && err.status === 403) return res.status(403).send('Not allowed');
  console.error(err);
  res.status(500).send('Something went wrong');
});

// Starts listening. Run directly (node server.js) or from the Windows app (desktop/launcher.js),
// which passes onListening to open the browser and onFatal to keep its window open on errors.
function startBookshelf({ onListening, onFatal } = {}) {
  const fatal = onFatal || (() => process.exit(1));
  if (!fs.existsSync(LIBRARY_DIR)) {
    console.warn(`[bookshelf] The library folder ${LIBRARY_DIR} does not exist yet.`);
  }
  const server = app.listen(PORT, () => {
    console.log(`[bookshelf] ${SITE_NAME} is running on port ${PORT}`);
    console.log(`[bookshelf] Reading books from ${LIBRARY_DIR}`);
    const ips = lanAddresses();
    if (ips.length) {
      console.log('[bookshelf] Open it on a smartboard or another computer at:');
      for (const ip of ips) console.log(`[bookshelf]     http://${ip}:${PORT}`);
    } else {
      console.log('[bookshelf] This computer has no network address yet. Check its network cable or Wi-Fi.');
    }
    if (onListening) onListening({ port: PORT, ips });
  });
  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`[bookshelf] Port ${PORT} is already in use. Is the bookshelf already running in another window?`);
      console.error('[bookshelf] Close that window, or change PORT in settings.json.');
    } else {
      console.error(`[bookshelf] Could not start: ${err.message}`);
    }
    fatal(err);
  });
  return server;
}

if (require.main === module) startBookshelf();

module.exports = app;
module.exports.startBookshelf = startBookshelf;
