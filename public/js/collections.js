// Custom collections ("This Week's Unit", "Fast Finishers"...) and the teacher's saved warm-up questions.
// Load after store.js, common.js and ui.js, and before warmup.js and shelf.js.
//
// Both are kept in this browser (localStorage), each under its own key, apart from the book catalog:
//
//   "shelf-collections"  { "v": 1, "list": [ { "id": "c-lq2x9k3a", "name": "This Week's Unit", "books": ["<book id>", ...] } ] }
//   "warmup-questions"   { "v": 1, "books": { "<book id>": ["What do you see on the cover?", ...] } }
//
// A book id is the same id the shelf and the reader use (the book's folder). A collection keeps the ids of
// books that are not on this shelf right now (the other side, or a book taken out for a while), so they come
// back when the book does. Anything broken (not JSON, the wrong shape, odd entries) is cleaned or dropped
// when read: a damaged or cleared storage gives empty collections, never an error.
// With teacher profiles, both keys follow the teacher to any smartboard (see PROFILE_KEY in common.js).
//
// The data rules (normalize, merge, import, export) are plain functions with no page needed, so the tests
// in test/collections.test.js can check them. The rest (menus, drawers) runs only in the browser.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Collections = api.mount(root);
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const KEY = 'shelf-collections';
  const QKEY = 'warmup-questions';
  const MAX_COLLECTIONS = 60;
  const NAME_MAX = 40;
  const MAX_BOOKS = 1000; // in one collection
  const QUESTION_MAX = 300; // characters
  const QUESTIONS_PER_BOOK = 30;
  const MAX_QUESTION_BOOKS = 3000;
  const IMPORT_MAX = 2 * 1024 * 1024; // characters in an import file

  const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const isBookId = (x) => typeof x === 'string' && x.length > 0 && x.length <= 300;
  // eslint-disable-next-line no-control-regex
  const clean = (s, max) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max).trim();
  const cleanName = (s) => (typeof s === 'string' || typeof s === 'number' ? clean(s, NAME_MAX) : '');
  const cleanQuestion = (s) => (typeof s === 'string' ? clean(s, QUESTION_MAX) : '');
  const sameName = (a, b) => a.toLocaleLowerCase() === b.toLocaleLowerCase();
  const newId = () => 'c-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const empty = () => ({ v: 1, list: [] });

  /** Any value (saved, imported, or nonsense) to { v: 1, list: [...] }: good entries kept, bad ones dropped. */
  function normalize(raw) {
    const src = Array.isArray(raw) ? raw
      : isObj(raw) && Array.isArray(raw.list) ? raw.list
      : isObj(raw) && Array.isArray(raw.collections) ? raw.collections
      : [];
    const ids = new Set();
    const names = [];
    const list = [];
    for (const c of src) {
      if (list.length >= MAX_COLLECTIONS) break;
      if (!isObj(c)) continue;
      const name = cleanName(c.name);
      if (!name || names.some((n) => sameName(n, name))) continue;
      let id = typeof c.id === 'string' && /^[\w-]{1,40}$/.test(c.id) ? c.id : newId();
      while (ids.has(id)) id = newId();
      ids.add(id);
      names.push(name);
      const books = [...new Set((Array.isArray(c.books) ? c.books : []).filter(isBookId))].slice(0, MAX_BOOKS);
      list.push({ id, name, books });
    }
    return { v: 1, list };
  }

  /** Saved questions: { v: 1, books: { id: [text, ...] } }, cleaned the same way. */
  function normalizeQuestions(raw) {
    const src = isObj(raw) && isObj(raw.books) ? raw.books : isObj(raw) && !('v' in raw) ? raw : {};
    const books = {};
    let n = 0;
    for (const [id, qs] of Object.entries(src)) {
      if (n >= MAX_QUESTION_BOOKS) break;
      if (!isBookId(id) || !Array.isArray(qs)) continue;
      const list = [];
      for (const q of qs) {
        const t = cleanQuestion(q);
        if (t && !list.includes(t)) list.push(t);
        if (list.length >= QUESTIONS_PER_BOOK) break;
      }
      if (list.length) { books[id] = list; n++; }
    }
    return { v: 1, books };
  }

  // ---------------------------------------------------------------- Changes (each returns a new state)
  function create(state, name) {
    const s = normalize(state);
    const n = cleanName(name);
    if (!n) return { state: s, error: 'Type a name for the collection.' };
    const same = s.list.find((c) => sameName(c.name, n));
    if (same) return { state: s, id: same.id, existed: true };
    if (s.list.length >= MAX_COLLECTIONS) return { state: s, error: `You can keep up to ${MAX_COLLECTIONS} collections. Delete one first.` };
    const id = newId();
    s.list.push({ id, name: n, books: [] });
    return { state: s, id };
  }
  function rename(state, id, name) {
    const s = normalize(state);
    const n = cleanName(name);
    const c = s.list.find((x) => x.id === id);
    if (!c) return { state: s, error: 'That collection is gone.' };
    if (!n) return { state: s, error: 'Type a name for the collection.' };
    if (s.list.some((x) => x.id !== id && sameName(x.name, n))) return { state: s, error: `There is already a collection called “${n}”.` };
    c.name = n;
    return { state: s };
  }
  function remove(state, id) {
    const s = normalize(state);
    s.list = s.list.filter((c) => c.id !== id);
    return { state: s };
  }
  function setMember(state, id, bookId, on) {
    const s = normalize(state);
    const c = s.list.find((x) => x.id === id);
    if (!c || !isBookId(bookId)) return { state: s };
    const has = c.books.includes(bookId);
    if (on && !has) {
      if (c.books.length >= MAX_BOOKS) return { state: s, error: 'This collection is full.' };
      c.books.push(bookId);
    } else if (!on && has) c.books = c.books.filter((b) => b !== bookId);
    return { state: s };
  }

  /** Collections from a file go in beside the ones here. Same name (any case): the books are added to it. */
  function merge(current, incoming) {
    const s = normalize(current);
    let added = 0;
    let updated = 0;
    for (const c of normalize(incoming).list) {
      const same = s.list.find((x) => sameName(x.name, c.name));
      if (same) {
        const before = same.books.length;
        same.books = [...new Set([...same.books, ...c.books])].slice(0, MAX_BOOKS);
        if (same.books.length !== before) updated++;
      } else if (s.list.length < MAX_COLLECTIONS) {
        const id = s.list.some((x) => x.id === c.id) ? newId() : c.id;
        s.list.push({ id, name: c.name, books: c.books });
        added++;
      }
    }
    return { state: s, added, updated };
  }
  function mergeQuestions(current, incoming) {
    const out = normalizeQuestions(current);
    let added = 0;
    for (const [id, qs] of Object.entries(normalizeQuestions(incoming).books)) {
      const list = out.books[id] || [];
      for (const q of qs) if (!list.includes(q) && list.length < QUESTIONS_PER_BOOK) { list.push(q); added++; }
      if (list.length) out.books[id] = list;
    }
    return { state: out, added };
  }

  /** The backup file. */
  function exportData(collections, questions, now = new Date()) {
    return {
      app: 'academy-bookshelf',
      kind: 'collections',
      version: 1,
      exportedAt: now.toISOString(),
      collections: normalize(collections).list,
      questions: normalizeQuestions(questions).books,
    };
  }

  /**
   * Read a backup file's text. Gives { collections, questions } (both cleaned), or throws an Error whose
   * message can be shown to the teacher as it is.
   */
  function parseImport(text) {
    if (typeof text !== 'string' || !text.trim()) throw new Error('That file is empty.');
    if (text.length > IMPORT_MAX) throw new Error('That file is too big to be a collections backup.');
    let data;
    try { data = JSON.parse(text.replace(/^\uFEFF/, '')); } catch (e) {
      throw new Error('That file is not a collections backup (it could not be read as JSON).');
    }
    if (Array.isArray(data)) data = { collections: data };
    if (!isObj(data)) throw new Error('That file is not a collections backup.');
    if (data.app != null && data.app !== 'academy-bookshelf') throw new Error('That file is from another app, not the bookshelf.');
    if (data.version != null && !(Number(data.version) >= 1 && Number(data.version) < 2)) throw new Error('That backup was made by a newer bookshelf. Update this bookshelf first.');
    const collections = normalize(data.collections || data.list || []);
    const questions = normalizeQuestions(isObj(data.questions) ? { books: data.questions } : {});
    if (!collections.list.length && !Object.keys(questions.books).length) throw new Error('No collections or saved questions were found in that file.');
    return { collections, questions };
  }

  const core = {
    KEY, QKEY, NAME_MAX, QUESTION_MAX, QUESTIONS_PER_BOOK,
    normalize, normalizeQuestions, create, rename, remove, setMember, merge, mergeQuestions, exportData, parseImport, cleanName, cleanQuestion,
  };

  // ================================================================ In the browser
  core.mount = function mount(win) {
    const doc = win.document;
    const Store = win.Store;
    // ICONS (common.js) is a page-wide const, not a property of window.
    const icons = typeof ICONS !== 'undefined' ? ICONS : null; // eslint-disable-line no-undef
    if (icons) {
      Object.assign(icons, {
        collection: '<path d="M5 4h10a1 1 0 0 1 1 1v15l-6-3.5L4 20V5a1 1 0 0 1 1-1z"/><path d="M19 7v13"/><path d="M8 9h4M10 7v4"/>',
        download: icons.download || '<path d="M12 4v12M7 11l5 5 5-5"/><path d="M4 20h16"/>',
      });
    }
    const esc = (s) => (win.escapeHtml ? win.escapeHtml(s) : String(s).replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`));
    const ic = (n) => (win.icon ? win.icon(n) : '');
    const notify = (text, opts) => { if (win.UI) win.UI.notify(text, opts); };

    // Read once and parsed again only when the saved text changes (every card asks).
    const cache = { [KEY]: { raw: undefined, val: empty() }, [QKEY]: { raw: undefined, val: { v: 1, books: {} } } };
    function read(key) {
      const raw = Store ? Store.get(key) : null;
      const c = cache[key];
      if (raw !== c.raw) {
        c.raw = raw;
        let parsed = null;
        try { parsed = raw == null ? null : JSON.parse(raw); } catch (e) { parsed = null; }
        c.val = key === KEY ? normalize(parsed) : normalizeQuestions(parsed);
      }
      return c.val;
    }
    function write(key, value) {
      const ok = Store ? Store.setJSON(key, value) : false;
      if (!ok) notify('Could not save on this computer (its browser storage is full or switched off).');
      doc.dispatchEvent(new CustomEvent(key === KEY ? 'collections-change' : 'questions-change'));
      return ok;
    }
    // Another tab or window of this browser changed them
    win.addEventListener('storage', (e) => {
      if (e.key === KEY || e.key === null) doc.dispatchEvent(new CustomEvent('collections-change'));
      if (e.key === QKEY || e.key === null) doc.dispatchEvent(new CustomEvent('questions-change'));
    });

    const all = () => read(KEY);
    const list = () => all().list;
    const byId = (id) => list().find((c) => c.id === id) || null;
    const isIn = (bookId) => list().some((c) => c.books.includes(bookId));
    const commit = (res, quiet) => {
      if (res.error) { if (!quiet) notify(res.error); return false; }
      return write(KEY, res.state);
    };

    function createCollection(name, bookId) {
      const res = create(all(), name);
      if (res.error) { notify(res.error); return null; }
      let state = res.state;
      if (bookId) state = setMember(state, res.id, bookId, true).state;
      write(KEY, state);
      if (res.existed && !bookId) notify(`“${byId(res.id).name}” is already there`);
      return res.id;
    }
    const toggle = (id, bookId, on) => commit(setMember(all(), id, bookId, on));
    function renameCollection(id, name) {
      const res = rename(all(), id, name);
      return commit(res);
    }
    function deleteCollection(id) {
      const before = all();
      const c = byId(id);
      if (!c) return;
      write(KEY, remove(before, id).state);
      notify(`Deleted “${c.name}”`, { undo: () => write(KEY, before) });
    }

    // Saved questions for one book
    const questions = {
      get: (bookId) => (read(QKEY).books[bookId] || []).slice(),
      set(bookId, qs) {
        const next = normalizeQuestions(read(QKEY));
        const cleanList = normalizeQuestions({ books: { [bookId]: qs } }).books[bookId] || [];
        if (cleanList.length) next.books[bookId] = cleanList; else delete next.books[bookId];
        return write(QKEY, next);
      },
    };

    // ---------------------------------------------------------------- The checklist (card menu and drawer)
    // One row per collection with a checkbox, then a box to start a new collection with this book in it.
    // It redraws itself when collections change anywhere, and stops listening once it leaves the page.
    function checklist(book, { compact } = {}) {
      const el = doc.createElement('div');
      el.className = 'coll-checklist' + (compact ? ' compact' : '');
      const draw = () => {
        const had = el.contains(doc.activeElement) ? doc.activeElement : null;
        const hadKey = had && (had.dataset.id || (had.matches('input.coll-new-name') ? 'new' : had.className));
        const cs = list();
        el.innerHTML = `
          ${cs.length ? `<ul class="coll-list">${cs.map((c) => `
            <li><label class="coll-check">
              <input type="checkbox" data-id="${esc(c.id)}" ${c.books.includes(book.id) ? 'checked' : ''}>
              <span class="coll-box" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span>
              <span class="coll-name no-translate">${esc(c.name)}</span>
            </label></li>`).join('')}</ul>`
            : '<p class="coll-none">No collections yet. Make one below.</p>'}
          <form class="coll-new" autocomplete="off">
            <input class="coll-new-name" type="text" maxlength="${NAME_MAX}" placeholder="New collection" aria-label="New collection name">
            <button class="btn secondary small" type="submit">${ic('plus')}<span>Add</span></button>
          </form>`;
        if (hadKey) {
          const back = hadKey === 'new' ? el.querySelector('input.coll-new-name') : el.querySelector(`[data-id="${CSS.escape(hadKey)}"]`);
          if (back) back.focus({ preventScroll: true });
        }
      };
      const onChange = () => {
        if (!el.isConnected) { doc.removeEventListener('collections-change', onChange); return; }
        draw();
      };
      doc.addEventListener('collections-change', onChange);
      el.addEventListener('change', (e) => {
        const box = e.target.closest('input[type=checkbox][data-id]');
        if (box) toggle(box.dataset.id, book.id, box.checked);
      });
      el.addEventListener('submit', (e) => {
        e.preventDefault();
        const input = el.querySelector('.coll-new-name');
        if (!input.value.trim()) { input.focus(); return; }
        const id = createCollection(input.value, book.id);
        if (id) {
          notify(`Added to “${byId(id).name}”`);
          const box = el.querySelector(`[data-id="${CSS.escape(id)}"]`);
          if (box) box.focus({ preventScroll: true });
        }
      });
      draw();
      return el;
    }

    // ---------------------------------------------------------------- "+ Add to collection" menu on a card
    let openMenu = null;
    function closeMenu(returnFocus) {
      if (!openMenu) return;
      const { el, anchor, cleanup } = openMenu;
      openMenu = null;
      cleanup();
      el.remove();
      anchor.setAttribute('aria-expanded', 'false');
      anchor.classList.remove('open');
      if (returnFocus && anchor.isConnected) anchor.focus({ preventScroll: true });
    }
    function menuFor(anchor, book) {
      if (openMenu && openMenu.anchor === anchor) { closeMenu(true); return; }
      closeMenu(false);
      const el = doc.createElement('div');
      el.className = 'menu coll-menu';
      el.setAttribute('role', 'dialog');
      el.setAttribute('aria-label', `Collections: ${book.title}`);
      el.innerHTML = `<div class="menu-heading">Add to collection</div>`;
      el.appendChild(checklist(book, { compact: true }));
      doc.body.appendChild(el);
      // Under the button, kept on screen (above it when there is no room below).
      const place = () => {
        if (!anchor.isConnected) { closeMenu(false); return; }
        const r = anchor.getBoundingClientRect();
        const w = el.offsetWidth;
        const h = el.offsetHeight;
        const vw = doc.documentElement.clientWidth;
        const vh = win.innerHeight;
        let left = Math.min(Math.max(8, r.right - w), vw - w - 8);
        let top = r.bottom + 8;
        if (top + h > vh - 8 && r.top - h - 8 > 8) top = r.top - h - 8;
        el.style.left = Math.max(8, left) + 'px';
        el.style.top = Math.max(8, Math.min(top, vh - h - 8)) + 'px';
      };
      place();
      const onDown = (e) => { if (!el.contains(e.target) && !anchor.contains(e.target)) closeMenu(false); };
      const onKey = (e) => {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMenu(true); }
      };
      const onFocusOut = (e) => {
        // The keyboard moved on (Tab past the last box): close, the way a menu does.
        if (e.relatedTarget && !el.contains(e.relatedTarget) && !anchor.contains(e.relatedTarget)) closeMenu(false);
      };
      doc.addEventListener('pointerdown', onDown, true);
      win.addEventListener('resize', place);
      win.addEventListener('scroll', place, true);
      el.addEventListener('keydown', onKey);
      el.addEventListener('focusout', onFocusOut);
      // The page's own menu (or "/" for search) hides every .menu: then this one is closed properly.
      const mo = new MutationObserver(() => { if (el.classList.contains('hidden')) closeMenu(false); });
      mo.observe(el, { attributes: true, attributeFilter: ['class'] });
      openMenu = {
        el, anchor,
        cleanup() {
          doc.removeEventListener('pointerdown', onDown, true);
          win.removeEventListener('resize', place);
          win.removeEventListener('scroll', place, true);
          mo.disconnect();
        },
      };
      anchor.setAttribute('aria-expanded', 'true');
      anchor.classList.add('open');
      const first = el.querySelector('input[type=checkbox]') || el.querySelector('.coll-new-name');
      if (first) first.focus({ preventScroll: true });
    }

    // ---------------------------------------------------------------- The drawer section
    function detailSection(book) {
      const sec = doc.createElement('section');
      sec.className = 'detail-section coll-section';
      sec.innerHTML = `<h4 class="detail-h">${ic('collection')}<span>Collections</span></h4>`;
      sec.appendChild(checklist(book));
      return sec;
    }

    // ---------------------------------------------------------------- Manage: new, rename, delete, back up
    function download(name, text) {
      const blob = new Blob([text], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = doc.createElement('a');
      a.href = url;
      a.download = name;
      doc.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    function exportFile() {
      try {
        const data = exportData(all(), read(QKEY));
        const day = new Date().toISOString().slice(0, 10);
        download(`bookshelf-collections-${day}.json`, JSON.stringify(data, null, 2));
        notify(`Saved ${data.collections.length === 1 ? '1 collection' : data.collections.length + ' collections'} to a file`);
      } catch (e) {
        notify('Could not make the backup file.');
      }
    }
    async function importFile(file) {
      if (!file) return;
      let parsed;
      try {
        if (file.size > IMPORT_MAX) throw new Error('That file is too big to be a collections backup.');
        parsed = parseImport(await file.text());
      } catch (e) {
        notify(e && e.message ? e.message : 'That file could not be read.');
        return;
      }
      const before = { c: all(), q: read(QKEY) };
      const m = merge(before.c, parsed.collections);
      const mq = mergeQuestions(before.q, parsed.questions);
      write(KEY, m.state);
      write(QKEY, mq.state);
      const parts = [];
      if (m.added) parts.push(m.added === 1 ? '1 new collection' : `${m.added} new collections`);
      if (m.updated) parts.push(m.updated === 1 ? '1 collection updated' : `${m.updated} collections updated`);
      if (mq.added) parts.push(mq.added === 1 ? '1 saved question' : `${mq.added} saved questions`);
      notify(parts.length ? `Imported: ${parts.join(', ')}` : 'Everything in that file is already here', {
        undo: parts.length ? () => { write(KEY, before.c); write(QKEY, before.q); } : undefined,
      });
    }

    // countIn(collection) gives how many of its books are on the shelf now.
    function openManager({ countIn = (c) => c.books.length, onPick } = {}) {
      const body = doc.createElement('div');
      body.className = 'coll-manager';
      const s = win.UI.sheet({ title: 'Collections', body });
      s.el.classList.add('coll-sheet');
      const draw = () => {
        const had = body.contains(doc.activeElement) ? doc.activeElement : null;
        const hadKey = had && (had.dataset.rename || had.dataset.del || had.dataset.pick || had.dataset.act || (had.matches('.coll-new-name') ? 'new' : ''));
        const hadKind = had && (had.dataset.rename ? 'rename' : had.dataset.del ? 'del' : had.dataset.pick ? 'pick' : had.dataset.act ? 'act' : 'new');
        const cs = list();
        body.innerHTML = `
          <p class="coll-help">Group books for a unit, a class or a season. Collections show as pills above the shelf and stay on this computer${typeof teacherProfile !== 'undefined' && teacherProfile ? ' and in your teacher profile' : ''}.</p>
          <form class="coll-new big" autocomplete="off">
            <input class="coll-new-name" type="text" maxlength="${NAME_MAX}" placeholder="New collection, e.g. This Week’s Unit" aria-label="New collection name">
            <button class="btn" type="submit">${ic('plus')}<span>Create</span></button>
          </form>
          ${cs.length ? `<ul class="coll-rows">${cs.map((c) => `
            <li class="coll-row">
              <button class="coll-row-pick" type="button" data-pick="${esc(c.id)}" title="Show this collection">${ic('collection')}<span class="no-translate">${esc(c.name)}</span><small>${countIn(c)}</small></button>
              <button class="btn ghost small" type="button" data-rename="${esc(c.id)}" aria-label="Rename: ${esc(c.name)}">${ic('pen')}<span>Rename</span></button>
              <button class="btn ghost small danger" type="button" data-del="${esc(c.id)}" aria-label="Delete: ${esc(c.name)}">${ic('trash')}<span>Delete</span></button>
            </li>`).join('')}</ul>` : '<p class="coll-none">No collections yet.</p>'}
          <section class="coll-backup">
            <h3>Back up or move to another computer</h3>
            <p>The file holds your collections and your saved warm-up questions. Importing adds to what is here and never deletes anything.</p>
            <div class="coll-backup-btns">
              <button class="btn secondary" type="button" data-act="export" ${cs.length || Object.keys(read(QKEY).books).length ? '' : 'disabled'}>${ic('download')}<span>Export JSON</span></button>
              <button class="btn secondary" type="button" data-act="import">${ic('upload')}<span>Import JSON</span></button>
              <input type="file" accept=".json,application/json" hidden>
            </div>
          </section>`;
        if (hadKey) {
          const sel = { rename: 'data-rename', del: 'data-del', pick: 'data-pick', act: 'data-act' }[hadKind];
          const back = hadKind === 'new' ? body.querySelector('.coll-new-name') : body.querySelector(`[${sel}="${CSS.escape(hadKey)}"]`);
          (back || body.querySelector('.coll-new-name')).focus({ preventScroll: true });
        }
      };
      const onChange = () => { if (!s.el.isConnected) { doc.removeEventListener('collections-change', onChange); return; } if (!body.querySelector('.coll-rename')) draw(); };
      doc.addEventListener('collections-change', onChange);
      body.addEventListener('submit', (e) => {
        e.preventDefault();
        const form = e.target;
        if (form.matches('.coll-rename')) { finishRename(form, true); return; }
        const input = form.querySelector('.coll-new-name');
        if (!input.value.trim()) { input.focus(); return; }
        const id = createCollection(input.value);
        if (id) { const n = body.querySelector('.coll-new-name'); if (n) { n.value = ''; n.focus(); } }
      });
      function finishRename(form, save) {
        const id = form.dataset.id;
        const input = form.querySelector('input');
        if (save && !renameCollection(id, input.value)) { input.focus(); input.select(); return; }
        draw();
        const back = body.querySelector(`[data-rename="${CSS.escape(id)}"]`);
        if (back) back.focus({ preventScroll: true });
      }
      body.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        if (b.dataset.pick) { s.close(); if (onPick) onPick(b.dataset.pick); return; }
        if (b.dataset.del) { deleteCollection(b.dataset.del); return; }
        if (b.dataset.rename) {
          const c = byId(b.dataset.rename);
          if (!c) return;
          const row = b.closest('.coll-row');
          row.innerHTML = `<form class="coll-rename" data-id="${esc(c.id)}" autocomplete="off">
            <input type="text" maxlength="${NAME_MAX}" value="${esc(c.name)}" aria-label="New name for ${esc(c.name)}">
            <button class="btn small" type="submit">Save</button>
            <button class="btn ghost small" type="button" data-cancel>Cancel</button></form>`;
          const input = row.querySelector('input');
          input.focus();
          input.select();
          return;
        }
        if (b.hasAttribute('data-cancel')) { finishRename(b.closest('form'), false); return; }
        if (b.dataset.act === 'export') exportFile();
        if (b.dataset.act === 'import') body.querySelector('input[type=file]').click();
      });
      body.addEventListener('change', (e) => {
        if (e.target.matches('input[type=file]')) { importFile(e.target.files && e.target.files[0]); e.target.value = ''; }
      });
      // Escape while renaming cancels the rename only (the drawer stays open). UI.sheet takes Escape at the
      // document (capture), so it is caught a step earlier, on the window.
      const onEsc = (e) => {
        if (!s.el.isConnected) { win.removeEventListener('keydown', onEsc, true); return; }
        if (e.key === 'Escape' && e.target.closest && e.target.closest('.coll-rename')) {
          e.stopPropagation();
          e.preventDefault();
          finishRename(e.target.closest('form'), false);
        }
      };
      win.addEventListener('keydown', onEsc, true);
      draw();
      setTimeout(() => { const n = body.querySelector('.coll-new-name'); if (n) n.focus({ preventScroll: true }); }, 80);
      return s;
    }

    return Object.assign(core, {
      all, list, byId, isIn, create: createCollection, toggle, rename: renameCollection, remove: deleteCollection,
      questions, checklist, openMenu: menuFor, closeMenu, menuOpen: () => Boolean(openMenu), detailSection, openManager, exportFile, importFile,
    });
  };

  return core;
});
