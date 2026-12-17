// Safe saving in this browser (localStorage) for every page. Load before common.js.
//
// Nothing in here ever throws, so a full, broken or blocked storage can never stop a page from starting:
//   - storage switched off or blocked by the browser (window.localStorage itself throws): reads give the
//     default, saves are skipped and return false;
//   - "storage is full" (QuotaExceededError): the cover pictures cache is emptied and the save is tried
//     once more, so notes, ink and settings win over pictures that can be drawn again;
//   - a saved value that is not valid JSON, or the wrong kind of thing ("{}" where a list belongs), gives
//     the default instead;
//   - a setting with a value that is no longer allowed (e.g. an old theme name) gives the default.
//
// Store.get(key, fallback)                 text, or fallback
// Store.set(key, value)                    true when saved
// Store.remove(key)
// Store.getChoice(key, allowed, fallback)  one of the allowed values, else fallback (or allowed[0])
// Store.getJSON(key, fallback, check)      parsed JSON, else fallback; check(value) must say true when given
// Store.setJSON(key, value)                true when saved
// Store.isList / Store.isObject            ready-made checks for getJSON
// Store.covers                             the cache of cover pictures drawn from page 1 of a PDF
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory;
  else root.Store = factory(() => root.localStorage);
})(typeof self !== 'undefined' ? self : this, function makeStore(getStorage) {
  'use strict';

  const COVER_PREFIX = 'cover:';
  const COVER_MAX = 60; // pictures kept; each is roughly 20-60 KB

  function storage() {
    try { return getStorage() || null; } catch (e) { return null; } // blocked: SecurityError
  }

  const isQuota = (e) => Boolean(e) && (e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED' || e.code === 22 || e.code === 1014);

  function keys(prefix) {
    const s = storage();
    const out = [];
    if (!s) return out;
    try {
      for (let i = 0; i < s.length; i++) {
        const k = s.key(i);
        if (k != null && (!prefix || k.startsWith(prefix))) out.push(k);
      }
    } catch (e) { /* blocked */ }
    return out;
  }

  function get(key, fallback = null) {
    const s = storage();
    if (!s) return fallback;
    try {
      const v = s.getItem(key);
      return v == null ? fallback : v;
    } catch (e) {
      return fallback;
    }
  }

  function remove(key) {
    const s = storage();
    if (!s) return;
    try { s.removeItem(key); } catch (e) { /* blocked */ }
  }

  function set(key, value) {
    const s = storage();
    if (!s) return false;
    const text = String(value);
    try {
      s.setItem(key, text);
      return true;
    } catch (e) {
      if (!isQuota(e) || key.startsWith(COVER_PREFIX)) return false;
      // Full: make room by dropping the cover pictures (they are drawn again when needed), then try once more.
      covers.clear();
      try { s.setItem(key, text); return true; } catch (e2) { return false; }
    }
  }

  function getChoice(key, allowed, fallback) {
    const v = get(key);
    if (allowed.includes(v)) return v;
    return fallback === undefined ? allowed[0] : fallback;
  }

  function getJSON(key, fallback, check) {
    const raw = get(key);
    if (raw == null) return fallback;
    try {
      const v = JSON.parse(raw);
      if (v == null) return fallback;
      return !check || check(v) ? v : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function setJSON(key, value) {
    let text;
    try { text = JSON.stringify(value); } catch (e) { return false; } // a loop in the value
    return text === undefined ? false : set(key, text);
  }

  const isList = (v) => Array.isArray(v);
  const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

  // ---------------------------------------------------------------- Cover pictures
  // Kept under "cover:" + the PDF's address. The server adds ?v=<when the file changed> to that
  // address, so a PDF replaced between classes gets a new key and its old picture is never shown.
  // Old pictures (books removed or replaced) are removed by prune(); at most COVER_MAX are kept.
  const covers = {
    key: (pdfUrl) => COVER_PREFIX + String(pdfUrl || ''),
    get(pdfUrl) {
      const v = get(covers.key(pdfUrl));
      return typeof v === 'string' && v.startsWith('data:image/') ? v : null;
    },
    put(pdfUrl, dataUrl) {
      if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) return false;
      const key = covers.key(pdfUrl);
      if (set(key, dataUrl)) return true;
      // Full: drop the other pictures (never notes or settings) and try once more.
      keys(COVER_PREFIX).forEach((k) => { if (k !== key) remove(k); });
      return set(key, dataUrl);
    },
    /**
     * Tidy up, given the PDF addresses of the books on the shelf now:
     * 1. a picture of an older version of one of these PDFs (same address, other ?v=, or none) is removed;
     * 2. then, if more than COVER_MAX are kept, pictures of books not on this shelf go first.
     * Pictures of books on the other side (English / Korean) are kept while there is room.
     */
    prune(pdfUrls) {
      const current = new Set((Array.isArray(pdfUrls) ? pdfUrls : []).map(covers.key));
      const base = (k) => k.replace(/\?.*$/, '');
      const currentBases = new Set([...current].map(base));
      let all = keys(COVER_PREFIX);
      all.forEach((k) => { if (!current.has(k) && currentBases.has(base(k))) remove(k); });
      all = keys(COVER_PREFIX);
      if (all.length <= COVER_MAX) return;
      const others = all.filter((k) => !current.has(k));
      let extra = all.length - COVER_MAX;
      for (const k of others) { if (extra-- <= 0) break; remove(k); }
    },
    clear() {
      keys(COVER_PREFIX).forEach(remove);
    },
  };

  return { get, set, remove, getChoice, getJSON, setJSON, isList, isObject, keys, covers, available: () => Boolean(storage()) };
});
