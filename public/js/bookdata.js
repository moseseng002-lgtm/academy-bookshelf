// Book data helpers: turn whatever is in a book.json (or the /api/books list) into a clean book
// record, and search and sort books. No screen code here, so the same file is used by:
//   - the server (server.js: require('./public/js/bookdata.js')) when it reads each book folder,
//   - the browser (<script src="/js/bookdata.js">, as the global BookData) on the bookshelf page,
//   - the tests (test/bookdata.test.js).
// Every function accepts anything (null, numbers, arrays, broken text) and never throws.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BookData = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /**
   * @typedef {Object} BookFields  What a book.json may say (all optional), after cleaning.
   * @property {string}   title
   * @property {string}   subtitle
   * @property {string}   shelf        The series / shelf name ("series" is accepted as another name for it).
   * @property {string}   level
   * @property {string}   description
   * @property {string[]} tags
   * @property {string}   side         'english' or 'korean'
   * @property {string}   color        A safe CSS colour, or ''
   * @property {number}   order
   * @property {string}   pdf          The PDF file named in book.json, or ''
   * @property {string}   cover        The cover file named in book.json, or ''
   * @property {number}   pageOffset
   * @property {number}   startPage
   * @property {boolean}  spread
   * @property {Array}    hotspots
   * @property {Array}    units
   * @property {string}   companion
   * @property {boolean}  featured     Shown in the Spotlight banner at the top of the bookshelf.
   * @property {Array}    answers
   * @property {?string}  problem      A message for the teacher when book.json had something wrong in it.
   */

  const MAX_TEXT = 200;
  const MAX_LONG_TEXT = 2000;
  const MAX_TAGS = 20;
  const DEFAULT_SHELF = 'Books';
  const DEFAULT_ORDER = 1000;

  const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

  /** Text from anything: strings and numbers are kept (trimmed, inner spaces squeezed), the rest becomes fallback. */
  function cleanText(value, fallback = '', max = MAX_TEXT) {
    if (typeof value === 'number' && Number.isFinite(value)) value = String(value);
    if (typeof value !== 'string') return fallback;
    const out = value.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
    return out || fallback;
  }

  /** A whole number from anything, kept between min and max; fallback when it is not a number. */
  function cleanNumber(value, fallback, min = -Infinity, max = Infinity) {
    const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
    if (typeof n !== 'number' || !Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  }

  /** Tags: an array or a comma-separated string; cleaned, without repeats (ignoring case), at most 20. */
  function cleanTags(value) {
    const list = Array.isArray(value) ? value : typeof value === 'string' ? value.split(',') : [];
    const seen = new Set();
    const out = [];
    for (const t of list) {
      const tag = cleanText(t, '', 40);
      const key = tag.toLowerCase();
      if (!tag || seen.has(key)) continue;
      seen.add(key);
      out.push(tag);
      if (out.length >= MAX_TAGS) break;
    }
    return out;
  }

  /** Only colours that cannot break out of a style="" attribute: #abc, #aabbcc(dd), rgb()/hsl() with plain numbers, or a colour name. */
  function cleanColor(value) {
    const c = cleanText(value, '', 40);
    if (/^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(c)) return c;
    if (/^(rgb|rgba|hsl|hsla)\(\s*[\d.%\s,/deg-]+\)$/i.test(c)) return c;
    if (/^[a-z]{3,20}$/i.test(c)) return c.toLowerCase();
    return '';
  }

  /** A file name inside the book folder: a string, no absolute path, no "..". Otherwise ''. */
  function cleanFileName(value) {
    if (typeof value !== 'string') return '';
    const f = value.trim().replace(/\\/g, '/');
    if (!f || f.startsWith('/') || /^[a-z]:/i.test(f) || f.split('/').some((p) => p === '..' || p === '')) return '';
    return f;
  }

  /** A link the page may put in <img src>: only our own /paths, http(s) or data:image. Otherwise null. */
  function cleanUrl(value) {
    if (typeof value !== 'string') return null;
    const u = value.trim();
    if (/^\/(?!\/)/.test(u) || /^https?:\/\//i.test(u) || /^data:image\//i.test(u)) return u;
    return null;
  }

  /**
   * Read the text of a book.json. Handles the UTF-8 "BOM" that Windows Notepad puts at the start,
   * an empty file, and a file that is valid JSON but not a { ... } object (like [] or "hello").
   * @returns {{ config: Object, problem: ?string }}
   */
  function parseBookJson(text) {
    const raw = String(text == null ? '' : text).replace(/^\uFEFF/, '');
    if (!raw.trim()) return { config: {}, problem: null }; // an empty book.json is the same as none
    let value;
    try {
      value = JSON.parse(raw);
    } catch (err) {
      return { config: {}, problem: `book.json has a mistake in it: ${err.message}` };
    }
    if (!isPlainObject(value)) return { config: {}, problem: 'book.json should start with { and end with }. Its settings were not used.' };
    return { config: value, problem: null };
  }

  /**
   * Clean the settings of one book.json. Anything missing or of the wrong kind falls back to a safe default.
   * @param {*} config         The parsed book.json (anything).
   * @param {string} folder    The folder name, used for the title when book.json has none.
   * @returns {BookFields}
   */
  function normalizeBookConfig(config, folder = '') {
    const c = isPlainObject(config) ? config : {};
    const list = (v) => (Array.isArray(v) ? v.filter(isPlainObject) : []);
    return {
      title: cleanText(c.title, titleFromFolder(folder) || 'Untitled book'),
      subtitle: cleanText(c.subtitle),
      shelf: cleanText(c.shelf, cleanText(c.series, DEFAULT_SHELF)),
      level: cleanText(c.level),
      description: cleanText(c.description, '', MAX_LONG_TEXT),
      tags: cleanTags(c.tags),
      side: c.side === 'korean' ? 'korean' : 'english',
      color: cleanColor(c.color),
      order: cleanNumber(c.order, DEFAULT_ORDER),
      pdf: cleanFileName(c.pdf),
      cover: cleanFileName(c.cover),
      pageOffset: Math.trunc(cleanNumber(c.pageOffset, 0, -10000, 10000)),
      startPage: Math.trunc(cleanNumber(c.startPage, 1, 1, 100000)),
      spread: c.spread !== false,
      hotspots: list(c.hotspots),
      units: list(c.units),
      companion: cleanText(c.companion),
      featured: c.featured === true,
      answers: list(c.answers),
      problem: null, // set by the server when book.json itself could not be used
    };
  }

  function titleFromFolder(name) {
    return cleanText(String(name || '').replace(/[_-]+/g, ' '));
  }

  /**
   * One book from the /api/books list, made safe for the page: always has an id, a title, text fields
   * as strings, tags as an array, progress between 0 and 100, and links that are null when unusable.
   * Returns null for something that is not a book at all (no id).
   */
  function normalizeBook(b) {
    if (!isPlainObject(b)) return null;
    const id = cleanText(b.id, '', 300);
    if (!id) return null;
    return {
      ...b,
      id,
      title: cleanText(b.title, id),
      subtitle: cleanText(b.subtitle),
      shelf: cleanText(b.shelf, cleanText(b.series, DEFAULT_SHELF)),
      level: cleanText(b.level),
      description: cleanText(b.description, '', MAX_LONG_TEXT),
      tags: cleanTags(b.tags),
      color: cleanColor(b.color),
      progress: cleanNumber(b.progress, 0, 0, 100),
      pdfUrl: cleanUrl(b.pdfUrl),
      coverUrl: cleanUrl(b.coverUrl),
      featured: b.featured === true,
      problem: typeof b.problem === 'string' && b.problem ? b.problem : null,
    };
  }

  /** A list of books from the server: not an array gives [], broken entries and repeated ids are left out. */
  function normalizeBooks(list) {
    if (!Array.isArray(list)) return [];
    const seen = new Set();
    const out = [];
    for (const raw of list) {
      const b = normalizeBook(raw);
      if (!b || seen.has(b.id)) continue;
      seen.add(b.id);
      out.push(b);
    }
    return out;
  }

  // ---------------------------------------------------------------- Search
  /**
   * Text made ready for comparing: NFKC (so full-width letters and numbers typed with a Korean
   * keyboard match normal ones), lower case, and all spaces squeezed to one.
   */
  function foldText(value) {
    let s = String(value == null ? '' : value);
    try { s = s.normalize('NFKC'); } catch (e) { /* very old browser */ }
    return s.toLowerCase().replace(/\s+/g, ' ').trim();
  }

  /** Everything a search looks through for one book. */
  function searchText(b) {
    if (!b) return '';
    return foldText([b.title, b.subtitle, b.level, b.shelf, b.description, ...(Array.isArray(b.tags) ? b.tags : [])].join(' \u0001 '));
  }

  /**
   * Does this book match what was typed? Every word must be found (in any order, in any field),
   * so "level 2 reader" finds "Reader ... Level 2". An empty search matches every book.
   */
  function matchesQuery(b, query) {
    const words = foldText(query).split(' ').filter(Boolean);
    if (!words.length) return true;
    const text = b && b._search != null ? b._search : searchText(b);
    return words.every((w) => text.includes(w));
  }

  // ---------------------------------------------------------------- Sorting
  // "Level 2" before "Level 10", and capital letters do not matter.
  let collator = null;
  try { collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' }); } catch (e) { /* no Intl */ }
  function compareText(a, b) {
    const x = cleanText(a);
    const y = cleanText(b);
    if (x === y) return 0;
    if (!x) return 1; // empty values go last
    if (!y) return -1;
    return collator ? collator.compare(x, y) : x.toLowerCase() < y.toLowerCase() ? -1 : 1;
  }

  /** The shelf order: by shelf, then the book.json "order", then level, then title, then id (so it is always the same). */
  function compareBooks(a, b) {
    return compareText(a.shelf, b.shelf)
      || (cleanNumber(a.order, DEFAULT_ORDER) - cleanNumber(b.order, DEFAULT_ORDER))
      || compareText(a.level, b.level)
      || compareText(a.title, b.title)
      || compareText(a.id, b.id);
  }

  /** A sorted copy (the list given is not changed). */
  function sortBooks(list) {
    return (Array.isArray(list) ? list.slice() : []).sort(compareBooks);
  }

  // ---------------------------------------------------------------- "Continue where you left off"
  /**
   * The saved list of books opened last. Keeps only entries with an id, a page and a real time;
   * one entry per book (the newest); newest first; at most `max`.
   */
  function normalizeRecent(list, max = 8) {
    if (!Array.isArray(list)) return [];
    const now = Date.now();
    const seen = new Set();
    return list
      .filter(isPlainObject)
      .map((r) => ({ id: cleanText(r.id, '', 300), page: cleanText(r.page, '', 20), t: cleanNumber(r.t, 0, 0, now + 60000) }))
      .filter((r) => r.id && r.page && r.t > 0)
      .sort((a, b) => b.t - a.t)
      .filter((r) => (seen.has(r.id) ? false : seen.add(r.id)))
      .slice(0, max);
  }

  return {
    cleanText, cleanNumber, cleanTags, cleanColor, cleanFileName, cleanUrl,
    parseBookJson, normalizeBookConfig, titleFromFolder,
    normalizeBook, normalizeBooks,
    foldText, searchText, matchesQuery,
    compareText, compareBooks, sortBooks,
    normalizeRecent,
  };
});
