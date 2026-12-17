// How the books are used on this smartboard, for Library insights. Load after store.js.
//
// Kept only in this browser, under "book-opens": { bookId: [time, time, ...] }. Each time a book is opened
// in the reader one time is added (a refresh of the same book in the same tab is not counted again).
// Times older than KEEP_DAYS are dropped on every save, and at most MAX_PER_BOOK are kept for a book,
// so the list stays small however long the bookshelf runs.
//
// Usage.logOpen(store, bookId, now?)       remember one opening
// Usage.opens(store, now?)                 the cleaned list
// Usage.topOpened(store, days, limit, now?) [{ id, count }] most opened first, in the last `days` days
// Usage.HISTORY_KEYS / isHistoryKey(k)     what "Reset usage history" removes
// Usage.resetHistory(store)                removes it and returns a snapshot that restore() puts back
// Usage.restore(store, snapshot)
//
// Reset removes only usage history: the openings, "Continue where you left off" and the page each book
// was left on. Books, pins (Today's lesson), drawings, notes, bookmarks and settings are never touched.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Usage = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const KEY = 'book-opens';
  const DAY = 24 * 60 * 60 * 1000;
  const KEEP_DAYS = 30;
  const MAX_PER_BOOK = 60;
  const MAX_BOOKS = 500;

  // Openings, recent books, and the page each book was left on ("last:<book id>").
  const HISTORY_KEYS = [KEY, 'recent-books'];
  const isHistoryKey = (k) => typeof k === 'string' && (HISTORY_KEYS.includes(k) || /^last:.+/.test(k));

  function clean(raw, now) {
    const out = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    const since = now - KEEP_DAYS * DAY;
    let n = 0;
    for (const [id, times] of Object.entries(raw)) {
      if (!id || !Array.isArray(times)) continue;
      const kept = times.filter((t) => typeof t === 'number' && Number.isFinite(t) && t > since).slice(-MAX_PER_BOOK);
      if (!kept.length) continue;
      out[id] = kept;
      if (++n >= MAX_BOOKS) break;
    }
    return out;
  }

  function opens(store, now = Date.now()) {
    return clean(store.getJSON(KEY, {}, store.isObject), now);
  }

  function logOpen(store, bookId, now = Date.now()) {
    if (typeof bookId !== 'string' || !bookId) return false;
    const all = opens(store, now);
    all[bookId] = [...(all[bookId] || []), now].slice(-MAX_PER_BOOK);
    return store.setJSON(KEY, all);
  }

  function topOpened(store, days = 7, limit = 5, now = Date.now()) {
    const since = now - days * DAY;
    return Object.entries(opens(store, now))
      .map(([id, times]) => ({ id, count: times.filter((t) => t > since).length, last: Math.max(...times) }))
      .filter((x) => x.count > 0)
      .sort((a, b) => b.count - a.count || b.last - a.last)
      .slice(0, limit)
      .map(({ id, count }) => ({ id, count }));
  }

  function resetHistory(store) {
    const snapshot = {};
    for (const k of store.keys()) {
      if (!isHistoryKey(k)) continue;
      const v = store.get(k);
      if (v != null) snapshot[k] = v;
      store.remove(k);
    }
    return snapshot;
  }

  function restore(store, snapshot) {
    for (const [k, v] of Object.entries(snapshot || {})) if (isHistoryKey(k)) store.set(k, v);
  }

  return { KEY, HISTORY_KEYS, isHistoryKey, opens, logOpen, topOpened, resetHistory, restore };
});
