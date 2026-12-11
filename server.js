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
const express = require('express');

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

function makeSession(role) {
  const expires = Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000;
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
  if (role !== 'teacher' && role !== 'student') return null;
  return role;
}

function requireLogin(req, res, next) {
  const role = getRole(req);
  if (!role) return res.status(401).json({ error: 'Please log in.' });
  req.role = role;
  next();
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

function titleFromFolder(name) {
  return name.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
}

async function readBookFolder(folder) {
  const dir = path.join(LIBRARY_DIR, folder);
  let entries;
  try {
    entries = await fsp.readdir(dir, { withFileTypes: true });
  } catch {
    return null;
  }
  const files = entries.filter((e) => e.isFile()).map((e) => e.name);

  let config = {};
  if (files.includes('book.json')) {
    try {
      config = JSON.parse(await fsp.readFile(path.join(dir, 'book.json'), 'utf8'));
    } catch (err) {
      console.warn(`[bookshelf] Could not read ${folder}/book.json: ${err.message}`);
      config = { problem: `book.json has a mistake in it: ${err.message}` };
    }
  }

  // Which PDF? The one named in book.json, otherwise the first PDF in the folder.
  const pdf = config.pdf || files.filter((f) => f.toLowerCase().endsWith('.pdf')).sort()[0];
  if (!pdf) return null;

  const cover = config.cover || files.find((f) => /^cover\.(jpe?g|png|webp)$/i.test(f)) || null;

  return {
    id: folder,
    title: config.title || titleFromFolder(folder),
    subtitle: config.subtitle || '',
    shelf: config.shelf || 'Books',
    level: config.level || '',
    color: config.color || '',
    order: typeof config.order === 'number' ? config.order : 1000,
    pdf,
    cover,
    pageOffset: Number(config.pageOffset) || 0,
    startPage: Number(config.startPage) || 1,
    spread: config.spread !== false,
    hotspots: Array.isArray(config.hotspots) ? config.hotspots : [],
    answers: Array.isArray(config.answers) ? config.answers : [],
    problem: config.problem || null,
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
  const folders = entries.filter((e) => e.isDirectory() && !isHiddenName(e.name)).map((e) => e.name);
  const books = (await Promise.all(folders.map(readBookFolder))).filter(Boolean);
  books.sort((a, b) => a.shelf.localeCompare(b.shelf) || a.order - b.order || a.title.localeCompare(b.title));
  return books;
}

function fileUrl(bookId, file) {
  return `/library/${encodeURIComponent(bookId)}/${file.split('/').map(encodeURIComponent).join('/')}`;
}

// ---------------------------------------------------------------------------
// Web server
// ---------------------------------------------------------------------------
const app = express();
app.disable('x-powered-by');
if (process.env.TRUST_PROXY) app.set('trust proxy', process.env.TRUST_PROXY);
app.use(express.json({ limit: '1mb' }));

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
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
  res.setHeader(
    'Set-Cookie',
    `${COOKIE_NAME}=${encodeURIComponent(makeSession(role))}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}`
  );
  res.json({ role });
});

app.post('/api/logout', (req, res) => {
  res.setHeader('Set-Cookie', `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
  res.json({ ok: true });
});

app.get('/api/books', requireLogin, async (req, res) => {
  const books = await listBooks();
  res.json({
    siteName: SITE_NAME,
    role: req.role,
    books: books.map((b) => ({
      id: b.id,
      title: b.title,
      subtitle: b.subtitle,
      shelf: b.shelf,
      level: b.level,
      color: b.color,
      pdfUrl: fileUrl(b.id, b.pdf),
      coverUrl: b.cover ? fileUrl(b.id, b.cover) : null,
      problem: b.problem,
    })),
  });
});

// Only accept names of folders that really exist in the library.
async function isBookFolder(id) {
  const folders = (await fsp.readdir(LIBRARY_DIR).catch(() => [])).filter((n) => !isHiddenName(n));
  return folders.includes(id);
}

app.get('/api/books/:id', requireLogin, async (req, res) => {
  const id = req.params.id;
  if (!(await isBookFolder(id))) return res.status(404).json({ error: 'Book not found.' });
  const book = await readBookFolder(id);
  if (!book) return res.status(404).json({ error: 'Book not found.' });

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
      .filter((h) => h.type !== 'answer' || (Array.isArray(h.fields) && h.fields.length))
      .map((h) => (h.type === 'answer'
        ? { page: h.page, type: 'answer', locked: true, fields: h.fields.map(({ x, y, w, h: fh, kind }) => ({ x, y, w, h: fh, ...(kind ? { kind } : {}) })) }
        : h));
  res.json({
    siteName: SITE_NAME,
    role: req.role,
    book: {
      id: book.id,
      title: book.title,
      subtitle: book.subtitle,
      pdfUrl: fileUrl(id, book.pdf),
      pageOffset: book.pageOffset,
      startPage: book.startPage,
      spread: book.spread,
      hotspots: visible.map(withUrl),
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

// Upload a sound or video file into the book's "audio" or "video" folder.
// The file is sent as the request body; its name comes in ?name=
app.put('/api/books/:id/upload', requireTeacher, async (req, res) => {
  const id = req.params.id;
  if (!(await isBookFolder(id))) return res.status(404).json({ error: 'Book not found.' });
  const original = path.basename(String(req.query.name || '')).replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').trim();
  const ext = path.extname(original).toLowerCase();
  if (!original || isHiddenName(original) || !MEDIA_EXT.includes(ext)) {
    return res.status(400).json({ error: 'Please choose an MP3 (sound) or MP4 (video) file.' });
  }
  const folder = VIDEO_EXT.includes(ext) ? 'video' : 'audio';
  const dir = path.join(LIBRARY_DIR, id, folder);
  try {
    await fsp.mkdir(dir, { recursive: true });
  } catch (err) {
    return res.status(500).json({ error: explainWriteError(err) });
  }
  // Never overwrite: "track.mp3" becomes "track (2).mp3" if the name is taken.
  const stem = original.slice(0, original.length - ext.length);
  let name = original;
  for (let n = 2; fs.existsSync(path.join(dir, name)); n++) name = `${stem} (${n})${ext}`;
  const target = path.join(dir, name);
  const partial = target + '.uploading';
  const out = fs.createWriteStream(partial);
  let failed = false;
  const fail = (err) => {
    if (failed) return;
    failed = true;
    out.destroy();
    fs.rm(partial, { force: true }, () => {});
    if (!res.headersSent) res.status(500).json({ error: explainWriteError(err) });
  };
  out.on('error', fail);
  req.on('error', fail);
  req.on('aborted', () => fail(new Error('The upload was interrupted.')));
  out.on('finish', async () => {
    if (failed) return;
    try {
      await fsp.rename(partial, target);
      res.json({ file: `${folder}/${name}`, type: folder, url: fileUrl(id, `${folder}/${name}`) });
    } catch (err) {
      fail(err);
    }
  });
  req.pipe(out);
});

// Book files (PDF, audio, video). Supports seeking in audio/video.
app.use(
  '/library',
  requireLogin,
  (req, res, next) => {
    const parts = req.path.split('/').filter(Boolean);
    if (parts.some((p) => isHiddenName(decodeURIComponent(p)) || /^book\.json/i.test(p))) {
      return res.status(404).end();
    }
    next();
  },
  express.static(LIBRARY_DIR, { dotfiles: 'deny', index: false, fallthrough: false, maxAge: '1h' })
);

// PDF.js (the PDF reader engine), served from our own server so it works offline.
const pdfjsDir = path.dirname(require.resolve('pdfjs-dist/package.json'));
app.use('/vendor/pdfjs', express.static(path.join(pdfjsDir, 'legacy', 'build'), { maxAge: '7d' }));
app.use('/vendor/pdfjs/cmaps', express.static(path.join(pdfjsDir, 'cmaps'), { maxAge: '7d' }));
app.use('/vendor/pdfjs/standard_fonts', express.static(path.join(pdfjsDir, 'standard_fonts'), { maxAge: '7d' }));
app.use('/vendor/pdfjs/wasm', express.static(path.join(pdfjsDir, 'wasm'), { maxAge: '7d' }));

// The website itself (pages, styles, scripts).
app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'] }));

app.use((err, req, res, next) => {
  if (err && (err.status === 404 || err.statusCode === 404)) return res.status(404).send('Not found');
  if (err && err.status === 403) return res.status(403).send('Not allowed');
  console.error(err);
  res.status(500).send('Something went wrong');
});

if (require.main === module) {
  if (!fs.existsSync(LIBRARY_DIR)) {
    console.warn(`[bookshelf] The library folder ${LIBRARY_DIR} does not exist yet.`);
  }
  app.listen(PORT, () => {
    console.log(`[bookshelf] ${SITE_NAME} is running on port ${PORT}`);
    console.log(`[bookshelf] Reading books from ${LIBRARY_DIR}`);
  });
}

module.exports = app;
