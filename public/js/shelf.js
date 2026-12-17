// The bookshelf page: shows every book, grouped by shelf.
import { GLOW_HTML, wireCoverGlow, enableTilt } from '/js/depth.js';
import { createSpotlight } from '/js/spotlight.js';
import { addFlip, flip, flipAllBack } from '/js/flipcard.js';
import { SPINE_ICON, spineHTML, enableSpinePreview } from '/js/spines.js';

// PDF.js (about 540 KB) is only needed to draw page 1 for a book with no cover picture that isn't
// remembered yet, so it is fetched the first time that happens instead of before the shelf can show.
let pdfjsReady = null;
function loadPdfjs() {
  pdfjsReady ||= import('/vendor/pdfjs/pdf.min.mjs').then((lib) => {
    lib.GlobalWorkerOptions.workerSrc = '/vendor/pdfjs/pdf.worker.min.mjs';
    return lib;
  });
  return pdfjsReady;
}

const shelvesEl = document.getElementById('shelves');
const searchEl = document.getElementById('search');
document.getElementById('logo').innerHTML = icon('book');
const menuBtn = document.getElementById('menuBtn');
menuBtn.innerHTML = icon('menu') + '<span>Menu</span>';
const buildShelfMenu = (manage) => pageMenu({ canManage: manage });
let canManage = false;
// Teachers (not students) get custom collections and warm-up prompts (collections.js, warmup.js).
let teacherMode = false;
const hasCollections = () => teacherMode && typeof Collections !== 'undefined';
let shelfTab = Store.get('shelf-tab', 'All'); // an unknown shelf name falls back to 'All' in renderTabs()
// Under the top bar: the shelf filter pills, how many books are shown (with "Reset all" when the
// search or a shelf pill hides some of them), and covers / list.
// index.html already holds a placeholder of the same size (so the shelf doesn't jump down when the
// books arrive); it is filled in here.
const toolbarEl = document.getElementById('shelf-toolbar') || document.createElement('div');
toolbarEl.className = 'shelf-toolbar';
toolbarEl.innerHTML = `
  <div class="shelf-tabs" role="toolbar" aria-label="Shelves"></div>
  <div class="toolbar-right">
    <span class="result-count" aria-live="polite" tabindex="-1"></span>
    <button class="btn secondary small reset-all hidden" type="button">${icon('undo')}<span>Reset all</span></button>
    <div class="seg-toggle" role="group" aria-label="Shelf view">
      <button type="button" data-view="grid" title="Show covers" aria-label="Show covers">${icon('grid')}</button>
      <button type="button" data-view="list" title="Show as a list" aria-label="Show as a list">${icon('list')}</button>
      <button type="button" data-view="spine" title="Show as spines" aria-label="Show as spines">${SPINE_ICON}</button>
    </div>
  </div>`;
const tabsEl = toolbarEl.querySelector('.shelf-tabs');
const countEl = toolbarEl.querySelector('.result-count');
const resetBtn = toolbarEl.querySelector('.reset-all');
if (!toolbarEl.isConnected) shelvesEl.parentNode.insertBefore(toolbarEl, shelvesEl);
// The greeting and recent books. index.html draws a placeholder in it while the books load.
const recentEl = document.getElementById('recent-wrap') || document.createElement('div');
recentEl.classList.add('recent-wrap');
if (!recentEl.isConnected) shelvesEl.parentNode.insertBefore(recentEl, toolbarEl);
// "Today's lesson": the books the teacher pinned, at the very top, with number keys 1-9 to open them.
// index.html draws a placeholder of the same size when books are pinned, so nothing jumps.
const todayEl = document.getElementById('today-wrap') || Object.assign(document.createElement('div'), { className: 'today-wrap hidden' });
if (!todayEl.isConnected) shelvesEl.parentNode.insertBefore(todayEl, recentEl);

// Covers, list or spines, and the book size, are kept on this smartboard (Display settings).
const spineView = () => shelvesEl.classList.contains('view-spine');
function paintView() {
  const view = UI.getPref('shelf-view');
  shelvesEl.classList.toggle('view-list', view === 'list');
  shelvesEl.classList.toggle('view-spine', view === 'spine');
  toolbarEl.querySelectorAll('[data-view]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === view)));
}
toolbarEl.querySelector('.seg-toggle').addEventListener('click', (e) => {
  const b = e.target.closest('[data-view]');
  if (b && b.dataset.view !== UI.getPref('shelf-view')) UI.setPref('shelf-view', b.dataset.view);
});
document.addEventListener('ui-pref', (e) => {
  if (e.detail.name === 'shelf-view') { flipAllBack(shelvesEl); paintView(); render(searchEl.value, true); }
});
UI.addSetting({ name: 'shelf-view', title: 'Books on the shelf', options: [['grid', 'Covers', icon('grid')], ['list', 'List', icon('list')], ['spine', 'Spines', SPINE_ICON]] });
UI.addSetting({ name: 'book-size', title: 'Book size', help: 'Large covers and titles are easier to see from the back of the room.', options: [['normal', 'Normal', icon('book')], ['large', 'Large', icon('zoomIn')]] });
paintView();

// A thin line under the toolbar once the page scrolls under it
if ('IntersectionObserver' in window) {
  const sentinel = document.createElement('div');
  sentinel.setAttribute('aria-hidden', 'true');
  toolbarEl.before(sentinel);
  new IntersectionObserver(([e]) => toolbarEl.classList.toggle('stuck', !e.isIntersecting), { rootMargin: `-${parseInt(getComputedStyle(document.documentElement).getPropertyValue('--topbar-h'), 10) || 72}px 0px 0px 0px` }).observe(sentinel);
}

// One tab for each shelf, plus "All books". With only one shelf, the tabs are the levels instead.
// (Whether there is more than one shelf is worked out once in setBooks, not for every book.)
// Then the teacher's own collections, and a button to make and manage them.
let manyShelves = false;
let shelfPills = false; // more than one shelf (or level) pill is shown
const tabKey = (b) => (manyShelves ? b.shelf : b.level || 'Other');
const COLL_TAB = 'collection:';
const collTab = (c) => COLL_TAB + c.id;
const collections = () => (hasCollections() ? Collections.list() : []);
// The collection the shelf is showing (null for a shelf pill or All).
const activeCollection = () => (shelfTab.startsWith(COLL_TAB) ? collections().find((c) => collTab(c) === shelfTab) || null : null);
const collCount = (c) => { const ids = new Set(c.books); return books.reduce((n, b) => n + (ids.has(b.id) ? 1 : 0), 0); };
function renderTabs() {
  const counts = new Map();
  for (const b of books) counts.set(tabKey(b), (counts.get(tabKey(b)) || 0) + 1);
  const names = [...counts.keys()];
  const colls = collections();
  if (shelfTab !== 'All' && !names.includes(shelfTab) && !activeCollection()) shelfTab = 'All';
  shelfPills = names.length >= 2;
  tabsEl.classList.toggle('hidden', !shelfPills && !hasCollections());
  toolbarEl.classList.toggle('hidden', !books.length);
  const count = (n) => (n === 'All' ? books.length : counts.get(n) || 0);
  const hadFocus = tabsEl.contains(document.activeElement) ? document.activeElement.dataset.shelf || 'manage' : null;
  tabsEl.innerHTML = (shelfPills || colls.length ? ['All', ...(shelfPills ? names : [])] : []).map((n) => `<button class="shelf-tab ${n === shelfTab ? 'active' : ''}" data-shelf="${escapeHtml(n)}" aria-pressed="${n === shelfTab}">${n === 'All' ? 'All books' : escapeHtml(n)} <small>${count(n)}</small></button>`).join('')
    + (colls.length ? '<span class="tab-sep" aria-hidden="true"></span>' : '')
    + colls.map((c) => `<button class="shelf-tab coll-tab ${collTab(c) === shelfTab ? 'active' : ''}" data-shelf="${escapeHtml(collTab(c))}" aria-pressed="${collTab(c) === shelfTab}" title="Collection: ${escapeHtml(c.name)}">${icon('collection')}<span class="no-translate">${escapeHtml(c.name)}</span> <small>${collCount(c)}</small></button>`).join('')
    + (hasCollections() ? `<button class="shelf-tab coll-manage" type="button" data-coll-manage title="Make, rename, delete, export or import collections">${icon(colls.length ? 'gear' : 'plus')}<span>${colls.length ? 'Collections' : 'New collection'}</span></button>` : '');
  if (hadFocus) {
    const back = hadFocus === 'manage' ? tabsEl.querySelector('[data-coll-manage]') : [...tabsEl.querySelectorAll('[data-shelf]')].find((x) => x.dataset.shelf === hadFocus);
    if (back) back.focus({ preventScroll: true });
  }
}
function openCollections() {
  Collections.openManager({
    countIn: collCount,
    onPick: (id) => { setTab(COLL_TAB + id); render(searchEl.value, true); },
  });
}
function setTab(name) {
  shelfTab = name;
  Store.set('shelf-tab', shelfTab);
  renderTabs();
}
tabsEl.addEventListener('click', (e) => {
  if (e.target.closest('[data-coll-manage]')) { openCollections(); return; }
  const b = e.target.closest('.shelf-tab[data-shelf]');
  if (!b) return;
  if (b.dataset.shelf !== shelfTab && window.Sounds) Sounds.play('tap');
  setTab(b.dataset.shelf);
  render(searchEl.value, true);
});

// What narrows the shelf: the search words and the chosen shelf pill. (Covers / list and book size are
// Display settings for this smartboard, so "Reset all" leaves them alone.)
const filters = () => ({ q: searchEl.value, tab: shelfTab });
const isNarrowed = () => Boolean(searchEl.value.trim()) || Boolean(activeCollection()) || (shelfTab !== 'All' && shelfPills);
function applyFilters({ q, tab }) {
  setTab(tab);
  searchEl.value = q;
  // The input event also updates the search box's look and draws the shelf.
  searchEl.dispatchEvent(new Event('input', { bubbles: true }));
}
// One step back to every book, with Undo to go back to exactly what was showing.
function resetAll(message = 'Showing all books again') {
  const before = filters();
  applyFilters({ q: '', tab: 'All' });
  UI.notify(message, { undo: () => applyFilters(before) });
}
resetBtn.addEventListener('click', () => {
  resetAll();
  // The button goes away, so keep the keyboard nearby instead of losing it.
  countEl.focus({ preventScroll: true });
});

let books = [];
// Kept between draws, so typing in the search box only re-arranges cards that already exist: no new
// HTML, no new cover requests, no re-decoding pictures.
const cardCache = new Map();
// What the shelf showed last time, so a key press that doesn't change the result skips the redraw.
let drawn = '';
function setBooks(list) {
  // Every book is cleaned first (missing title, level, tags, cover... get safe defaults; not a list gives
  // no books), so one odd book.json can never break the shelf. The search text is made once per book.
  books = BookData.normalizeBooks(list).map((b) => ({ ...b, _search: BookData.searchText(b) }));
  Store.covers.prune(books.map((b) => b.pdfUrl)); // forget covers of replaced PDFs
  manyShelves = new Set(books.map((b) => b.shelf)).size > 1;
  cardCache.clear();
  drawn = '';
}

function render(filter, animate) {
  const q = (filter || '').trim().toLowerCase();
  // A search looks through every shelf; otherwise only the chosen tab is shown.
  // Search: any case, extra spaces and full-width letters are ignored, and every word must be found
  // in the title, subtitle, level, shelf, description or tags (BookData.matchesQuery, on text made once in setBooks).
  const coll = q ? null : activeCollection();
  const inColl = coll ? new Set(coll.books) : null;
  const shown = books.filter((b) => (q ? BookData.matchesQuery(b, q) : inColl ? inColl.has(b.id) : shelfTab === 'All' || tabKey(b) === shelfTab));
  const narrowed = books.length > 0 && isNarrowed();
  countEl.textContent = narrowed
    ? `Showing ${shown.length} of ${books.length} books`
    : shown.length === 1 ? '1 book' : `${shown.length} books`;
  resetBtn.classList.toggle('hidden', !narrowed);
  toolbarEl.classList.toggle('narrowed', narrowed);
  // Same books, in the same order, as already on the screen: nothing to redraw.
  const key = `${q ? 'q' : ''}|${canManage}|${shown.map((b) => b.id).join('\n')}`;
  if (!animate && shown.length && key === drawn) return;
  drawn = shown.length ? key : '';
  shelvesEl.classList.toggle('animate-in', Boolean(animate));
  shelvesEl.setAttribute('aria-busy', 'false');
  if (!books.length && currentSide() === 'korean') {
    shelvesEl.innerHTML = emptyState('book', 'No books on the Korean side yet',
      canManage ? 'Books you add on Manage books go on the Korean side.' : '',
      canManage ? '<a class="btn" href="/manage">Add books here</a>' : '');
    return;
  }
  if (!books.length) {
    shelvesEl.innerHTML = canManage
      ? emptyState('book', 'No books yet', 'Add your first book and it will show up here.', '<a class="btn" href="/manage#add">Add your first book</a>')
      : emptyState('book', 'No books yet', 'Put a folder with a PDF inside the library folder, then refresh this page.');
    return;
  }
  if (!shown.length && coll) {
    shelvesEl.innerHTML = emptyState('collection', `No books in “${coll.name}” yet`,
      'Use the collection button on a book (or press C on a book) to add it here.',
      '<button class="btn secondary" type="button" data-all>Show all books</button>');
    shelvesEl.querySelector('[data-all]').addEventListener('click', () => { setTab('All'); render(searchEl.value, true); });
    return;
  }
  if (!shown.length) {
    shelvesEl.innerHTML = emptyState('search', 'No books match your search.', 'Try a different word, or clear the search to see every book.', '<button class="btn secondary" type="button" data-clear>Clear search</button>');
    shelvesEl.querySelector('[data-clear]').addEventListener('click', () => {
      const was = searchEl.value;
      searchEl.value = '';
      searchEl.dispatchEvent(new Event('input', { bubbles: true }));
      searchEl.focus();
      UI.notify('Search cleared', { undo: () => applyFilters({ q: was, tab: shelfTab }) });
    });
    recentEl.classList.add('hidden');
    todayEl.classList.add('searching');
    return;
  }
  const groups = new Map();
  for (const b of shown) {
    if (!groups.has(b.shelf)) groups.set(b.shelf, []);
    groups.get(b.shelf).push(b);
  }
  shelvesEl.innerHTML = '';
  recentEl.classList.toggle('hidden', Boolean(q));
  todayEl.classList.toggle('searching', Boolean(q));
  let i = 0;
  for (const [name, list] of groups) {
    const section = document.createElement('section');
    section.className = 'shelf';
    section.innerHTML = `<h2 class="shelf-head" style="--i:${i}">${escapeHtml(name)} <span class="count">${list.length}</span></h2><div class="shelf-row"></div>`;
    const row = section.querySelector('.shelf-row');
    for (const b of list) row.appendChild(cardFor(b, i++));
    shelvesEl.appendChild(section);
  }
  if (canManage && !q) shelvesEl.appendChild(addCard());
}

// A friendly message with an icon, for an empty shelf or a search with no results.
function emptyState(ic, title, text, action) {
  return `<div class="empty-state" role="status">
    <span class="empty-icon">${icon(ic)}</span>
    <h3>${escapeHtml(title)}</h3>
    ${text ? `<p>${escapeHtml(text)}</p>` : ''}
    ${action || ''}
  </div>`;
}

// The books opened last on this smartboard. Read once and only parsed again when it changes,
// since every card asks for it.
let recentRaw;
let recentParsed = [];
// The list is cleaned: broken entries, repeats and bad times are dropped, newest first.
function recentList() {
  const raw = Store.get('recent-books');
  if (raw !== recentRaw) {
    recentRaw = raw;
    recentParsed = BookData.normalizeRecent(Store.getJSON('recent-books', [], Store.isList));
  }
  return recentParsed;
}

// "Continue where you left off": the books opened last on this smartboard.
function recentBooks() {
  return recentList().map((r) => ({ ...r, book: books.find((b) => b.id === r.id) })).filter((r) => r.book).slice(0, 4);
}
// The Spotlight banner (spotlight.js): the books opened last on this smartboard ("Continue"), then
// Today's lesson, then books marked "featured": true in their book.json. At most 8, each book once.
const spotlight = createSpotlight(recentEl, {
  decorateCover: (cover, b, failed) => (failed ? makeCover(cover, b) : watchForCover(cover, b)),
  onDetails: (b) => showDetails(b),
});
function spotlightSlides() {
  const seen = new Set();
  const out = [];
  const add = (book, s) => {
    if (!book || seen.has(book.id) || out.length >= 8) return;
    seen.add(book.id);
    out.push({ book, ...s });
  };
  for (const r of recentBooks()) {
    add(r.book, { kind: 'recent', href: readerUrl(r.book), kicker: `Continue · Page ${r.page} · ${timeAgo(r.t)}`, action: `Continue on page ${r.page}` });
  }
  pinnedBooks().forEach((b, i) => add(b, { kind: 'pinned', href: readerUrl(b), kicker: `Today's lesson · key ${i + 1}`, action: 'Open book' }));
  for (const b of books) if (b.featured) add(b, { kind: 'featured', href: readerUrl(b), kicker: 'Featured', action: 'Open book' });
  return out;
}

// The top of the page: the Spotlight banner, or (before any book is opened) a short greeting.
function renderRecent() {
  const teacher = typeof teacherProfile !== 'undefined' && teacherProfile ? teacherProfile : null;
  if (spotlight.render(spotlightSlides(), { greeting: teacher && teacher.name ? 'Hello, ' + teacher.name : '' })) return;
  recentEl.innerHTML = '';
  const recent = recentBooks();
  const section = document.createElement('section');
  section.className = 'recent hero' + (recent.length ? '' : ' hero-empty');
  section.innerHTML = `
    <div class="hero-text">
      ${teacher && teacher.name ? `<p class="hero-eyebrow">${escapeHtml('Hello, ' + teacher.name)}</p>` : ''}
      <h2 class="hero-title">${recent.length ? 'Continue where you left off' : 'Pick a book to start'}</h2>
      ${recent.length ? '' : '<p class="hero-sub">The books you open will show up here.</p>'}
    </div>
    ${recent.length ? '<div class="recent-row"></div>' : ''}`;
  const row = section.querySelector('.recent-row');
  if (row) row.style.setProperty('--others', Math.max(1, recent.length - 1));
  recent.forEach((r, i) => {
    const a = document.createElement('a');
    a.className = 'recent-card' + (i === 0 ? ' featured' : '');
    a.dataset.book = r.id;
    a.href = '/reader?book=' + encodeURIComponent(r.id);
    a.innerHTML = `
      <div class="cover-stage${i === 0 ? ' glow' : ''}" style="${r.book.color ? `--c:${escapeHtml(r.book.color)}` : ''}">
        ${i === 0 ? GLOW_HTML : ''}
        <div class="recent-cover book-cover">
          ${r.book.coverUrl ? `<img src="${escapeHtml(r.book.coverUrl)}" alt="" decoding="async"${i === 0 ? ' fetchpriority="high"' : ''}>` : ''}
        </div>
      </div>
      <div class="recent-meta">
        <b>${escapeHtml(r.book.title)}</b>
        <small>Page ${escapeHtml(r.page)} · ${escapeHtml(timeAgo(r.t))}</small>
        <span class="btn small">${icon('play')}<span>Continue</span></span>
      </div>`;
    const rc = a.querySelector('.recent-cover');
    // A missing picture: draw page 1 instead (and the glow follows it)
    wireCoverGlow(rc, { onFail: () => makeCover(rc, r.book) });
    if (!r.book.coverUrl) watchForCover(rc, r.book);
    row.appendChild(a);
  });
  recentEl.appendChild(section);
}
function timeAgo(t) {
  const min = Math.round((Date.now() - t) / 60000);
  if (min < 2) return 'just now';
  if (min < 60) return `${min} minutes ago`;
  const h = Math.round(min / 60);
  if (h < 24) return h === 1 ? '1 hour ago' : `${h} hours ago`;
  const d = Math.round(h / 24);
  return d === 1 ? 'yesterday' : `${d} days ago`;
}

// Teachers see an "Add a book" card at the end of the shelves.
function addCard() {
  const a = document.createElement('a');
  a.className = 'add-book';
  a.href = '/manage#add';
  a.innerHTML = `${icon('plus')}<span>Add a book</span>`;
  return a;
}

function lastVisit(id) {
  return recentList().find((x) => x.id === id) || null;
}
function lastPage(id) {
  const r = lastVisit(id);
  return r ? r.page : '';
}
const readerUrl = (b, page) => '/reader?book=' + encodeURIComponent(b.id) + (page ? '&page=' + encodeURIComponent(page) : '');

// The card for a book, made once and reused on later draws (only its place in the
// ease-in order changes).
function cardFor(b, i) {
  let card = cardCache.get(b.id);
  if (!card) {
    card = bookCard(b, i);
    cardCache.set(b.id, card);
  } else {
    card.style.setProperty('--i', i);
  }
  return card;
}

// Covers in the first row or so load straight away; the rest wait until they are scrolled near.
const EAGER_COVERS = 6;

// A book on the shelf: the cover (with a spine and an "Open" button on hover), title and badges,
// and an (i) button for the book's details.
function bookCard(b, i = 0) {
  const card = document.createElement('article');
  card.className = 'book-card' + (isPinned(b.id) ? ' pinned' : '');
  card.dataset.book = b.id;
  card.style.setProperty('--i', i);
  const page = lastPage(b.id);
  card.innerHTML = `
    <a class="book-link" href="${readerUrl(b)}" style="${b.color ? `--c:${escapeHtml(b.color)}` : ''}">
      ${GLOW_HTML}
      <div class="book-cover">
        ${b.coverUrl ? `<img src="${escapeHtml(b.coverUrl)}" alt="" loading="${i < EAGER_COVERS ? 'eager' : 'lazy'}" decoding="async">` : `<div class="placeholder">${escapeHtml(b.title)}</div>`}
        <span class="cover-overlay" aria-hidden="true"><span class="cover-open">${icon('play')}<span>${page ? 'Continue' : 'Open'}</span></span></span>
      </div>
      <div class="book-meta">
        <div class="book-text">
          <div class="book-title">${escapeHtml(b.title)}</div>
          ${b.subtitle ? `<div class="book-sub">${escapeHtml(b.subtitle)}</div>` : ''}
        </div>
        <div class="book-badges">${badges(b)}</div>
      </div>
      ${spineHTML(b, escapeHtml)}
    </a>
    <span class="btn secondary small list-open" aria-hidden="true">${page ? 'Continue' : 'Open'}</span>
    <button class="book-info" type="button" title="Details" aria-label="Details: ${escapeHtml(b.title)}">${icon('info')}</button>
    <button class="book-pin" type="button" title="Pin to Today's lesson" aria-label="Pin to Today's lesson: ${escapeHtml(b.title)}" aria-pressed="false">${icon('pin')}</button>
    ${hasCollections() ? `<button class="book-coll" type="button" title="Add to collection" aria-label="Add to collection: ${escapeHtml(b.title)}" aria-haspopup="dialog" aria-expanded="false">${icon('collection')}</button>` : ''}`;
  card.querySelector('.book-info').addEventListener('click', (e) => { e.preventDefault(); showDetails(b); });
  const collBtn = card.querySelector('.book-coll');
  if (collBtn) {
    collBtn.addEventListener('click', (e) => { e.preventDefault(); Collections.openMenu(collBtn, b); });
    card.classList.toggle('in-coll', Collections.isIn(b.id));
  }
  card.querySelector('.book-pin').addEventListener('click', (e) => { e.preventDefault(); togglePin(b); });
  paintPinButton(card, isPinned(b.id));
  card.querySelector('.list-open').addEventListener('click', () => card.querySelector('.book-link').click());
  card.querySelector('.book-link').addEventListener('click', (e) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.button) return;
    // Spines: a tap, click or Enter pulls the book out and opens its details drawer, which shows
    // the cover and opens the book (its main button has the keyboard, so Enter twice opens it).
    if (spineView()) { e.preventDefault(); showDetails(b); return; }
    card.classList.add('opening');
  });
  const cover = card.querySelector('.book-cover');
  wireCoverGlow(cover, { title: b.title, onFail: () => makeCover(cover, b) });
  if (!b.coverUrl) watchForCover(cover, b);
  // The Flip badge and the back cover (flipcard.js)
  addFlip(card, b, { href: readerUrl(b), action: page ? 'Continue' : 'Open book', badgesHtml: badges(b, true) });
  return card;
}

// Level, the page you stopped on, and problems with book.json
function badges(b, withShelf) {
  const page = lastPage(b.id);
  return [
    b.level ? `<span class="badge level">${escapeHtml(b.level)}</span>` : '',
    withShelf && b.shelf ? `<span class="badge series">${escapeHtml(b.shelf)}</span>` : '',
    page ? `<span class="badge plain status" title="Last page you were on">p. ${escapeHtml(page)}</span>` : '',
    b.problem ? `<span class="badge warn status" title="${escapeHtml(b.problem)}">Check book.json</span>` : '',
  ].join('');
}

// The (i) button: a drawer with the book's details and ways to open it.
function showDetails(b) {
  const visit = lastVisit(b.id);
  const body = `
    <div class="detail-top">
      <div class="cover-stage glow" style="${b.color ? `--c:${escapeHtml(b.color)}` : ''}">
        ${GLOW_HTML}
        <div class="book-cover">
          ${b.coverUrl ? `<img src="${escapeHtml(b.coverUrl)}" alt="" decoding="async">` : `<div class="placeholder">${escapeHtml(b.title)}</div>`}
        </div>
      </div>
      <div>
        <h3>${escapeHtml(b.title)}</h3>
        ${b.subtitle ? `<p>${escapeHtml(b.subtitle)}</p>` : ''}
        <div class="book-badges">${badges(b, true)}</div>
      </div>
    </div>
    <dl class="detail-list">
      <dt>Shelf</dt><dd>${escapeHtml(b.shelf || '')}</dd>
      ${b.level ? `<dt>Level</dt><dd>${escapeHtml(b.level)}</dd>` : ''}
      ${b.tags.length ? `<dt>Tags</dt><dd>${b.tags.map(escapeHtml).join(', ')}</dd>` : ''}
      <dt>Last opened</dt><dd>${visit ? `${escapeHtml('Page ' + visit.page)} · ${escapeHtml(timeAgo(visit.t))}` : 'Not opened yet'}</dd>
    </dl>
    ${b.description ? `<p class="detail-desc">${escapeHtml(b.description)}</p>` : ''}
    ${b.problem ? `<div class="callout">${escapeHtml(b.problem)}</div>` : ''}`;
  const foot = (visit
    ? `<a class="btn big" href="${readerUrl(b, visit.page)}"><span class="ic-fill">${icon('play')}</span><span>${escapeHtml('Continue on page ' + visit.page)}</span></a>
       <a class="btn secondary" href="${readerUrl(b, 1)}">Start from the beginning</a>`
    : `<a class="btn big" href="${readerUrl(b)}">${icon('book')}<span>Open book</span></a>`)
    + `<button class="btn secondary detail-pin" type="button" aria-pressed="false"></button>`;
  const s = UI.sheet({ title: 'Book details', body, foot });
  s.el.classList.add('book-detail');
  // The keyboard starts on the main button, so Enter opens the book straight away.
  setTimeout(() => { const go = s.el.querySelector('.btn.big'); if (go && s.el.contains(document.activeElement)) go.focus({ preventScroll: true }); }, 80);
  const pinBtn = s.el.querySelector('.detail-pin');
  const paintDetailPin = () => {
    const on = isPinned(b.id);
    pinBtn.setAttribute('aria-pressed', String(on));
    pinBtn.innerHTML = `${icon('pin')}<span>${on ? 'Unpin from Today\'s lesson' : 'Pin to Today\'s lesson'}</span>`;
  };
  paintDetailPin();
  pinBtn.addEventListener('click', () => { togglePin(b); paintDetailPin(); });
  // Quick launch: the details drawer opens with the keyboard on its first button, so Enter opens the book.
  s.el.querySelectorAll('.sheet-foot a.btn').forEach((a) => a.addEventListener('click', () => s.el.classList.add('launching')));
  const cover = s.body.querySelector('.book-cover');
  wireCoverGlow(cover, { title: b.title, onFail: () => makeCover(cover, b) });
  if (!b.coverUrl) makeCover(cover, b);
  // Teachers: which collections the book is in, and warm-up questions to start the class with.
  if (hasCollections()) s.body.appendChild(Collections.detailSection(b));
  if (teacherMode && typeof WarmUp !== 'undefined') s.body.appendChild(WarmUp.detailSection(b));
}

// ---------------------------------------------------------------- Collections changed
// (here, in the drawer, or in another tab): the pills, the marks on the covers, and the shelf if it
// is showing a collection.
document.addEventListener('collections-change', () => {
  if (!books.length || !hasCollections()) return;
  const cards = new Set([...cardCache.values(), ...shelvesEl.querySelectorAll('.book-card[data-book]')]);
  cards.forEach((c) => c.classList.toggle('in-coll', Collections.isIn(c.dataset.book)));
  renderTabs();
  render(searchEl.value);
});

// ---------------------------------------------------------------- Today's lesson (pinned books)
// The teacher pins the books for today's class, and they stay at the top of the page, numbered 1-9,
// so nobody hunts through the whole catalog mid-class. Kept in "pinned-books" (a list of book ids),
// which follows a teacher with a profile to any smartboard. Books that are gone are simply skipped.
const PIN_KEY = 'pinned-books';
const MAX_PINS = 9;
function readPins() {
  try {
    const v = JSON.parse(localStorage.getItem(PIN_KEY));
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(0, 50) : [];
  } catch { return []; }
}
function writePins(list) {
  try {
    if (list.length) localStorage.setItem(PIN_KEY, JSON.stringify(list));
    else localStorage.removeItem(PIN_KEY);
  } catch {}
  paintPins();
}
const isPinned = (id) => readPins().includes(id);
const pinnedBooks = () => readPins().map((id) => books.find((b) => b.id === id)).filter(Boolean);
function togglePin(b) {
  const before = readPins();
  if (before.includes(b.id)) {
    writePins(before.filter((id) => id !== b.id));
    UI.notify(`Unpinned ${b.title}`, { undo: () => writePins(before) });
    return;
  }
  // Only books that still exist count toward the limit.
  if (pinnedBooks().length >= MAX_PINS) {
    UI.notify(`Today's lesson holds ${MAX_PINS} books. Unpin one first.`);
    return;
  }
  writePins([...before.filter((id) => books.some((x) => x.id === id)), b.id]);
  UI.notify(`Pinned to Today's lesson (key ${pinnedBooks().length})`, { undo: () => writePins(before) });
}
function paintPinButton(card, on) {
  card.classList.toggle('pinned', on);
  const btn = card.querySelector('.book-pin');
  if (!btn) return;
  const title = (books.find((b) => b.id === card.dataset.book) || {}).title || '';
  const label = on ? 'Unpin from Today\'s lesson' : 'Pin to Today\'s lesson';
  btn.setAttribute('aria-pressed', String(on));
  btn.title = label;
  btn.setAttribute('aria-label', `${label}: ${title}`);
}
// Pins changed: redraw the row and mark the cards on the shelf (cards may be kept between searches,
// so they are updated in place rather than drawn again).
function paintPins() {
  const pins = readPins();
  // Every card made so far, including ones kept aside by a search, so they are right when shown again.
  const cards = new Set([...cardCache.values(), ...shelvesEl.querySelectorAll('.book-card[data-book]')]);
  cards.forEach((c) => paintPinButton(c, pins.includes(c.dataset.book)));
  renderToday();
  renderRecent();
}
// Another tab or smartboard window changed the pins.
addEventListener('storage', (e) => { if (e.key === PIN_KEY && books.length) paintPins(); });

function renderToday() {
  const list = pinnedBooks();
  const hadFocus = todayEl.contains(document.activeElement) ? document.activeElement : null;
  const focusIndex = hadFocus ? [...todayEl.querySelectorAll('.today-card, .today-unpin, [data-clear-pins]')].indexOf(hadFocus) : -1;
  todayEl.classList.toggle('hidden', !list.length);
  recentEl.classList.toggle('after-today', list.length > 0);
  if (!list.length) {
    todayEl.innerHTML = '';
    if (hadFocus) countEl.focus({ preventScroll: true });
    return;
  }
  todayEl.innerHTML = `
    <section class="today" aria-labelledby="today-title">
      <div class="today-head">
        <h2 id="today-title">${icon('pin')}<span>Today's lesson</span> <span class="count">${list.length}</span></h2>
        <span class="today-hint" aria-hidden="true"><kbd>1</kbd>${list.length > 1 ? `–<kbd>${list.length}</kbd>` : ''} <span>to open</span></span>
        <button class="btn ghost small" type="button" data-clear-pins>${icon('close')}<span>Clear</span></button>
      </div>
      <ol class="today-row"></ol>
    </section>`;
  const row = todayEl.querySelector('.today-row');
  list.forEach((b, i) => {
    const li = document.createElement('li');
    li.className = 'today-item';
    li.dataset.book = b.id;
    const page = lastPage(b.id);
    li.innerHTML = `
      <a class="today-card" href="${readerUrl(b)}" aria-keyshortcuts="${i + 1}">
        <span class="today-key" aria-hidden="true">${i + 1}</span>
        <span class="cover-stage" style="${b.color ? `--c:${escapeHtml(b.color)}` : ''}">
          <span class="today-cover book-cover">
            ${b.coverUrl ? `<img src="${escapeHtml(b.coverUrl)}" alt="">` : `<span class="placeholder">${escapeHtml(b.title)}</span>`}
          </span>
        </span>
        <span class="today-meta">
          <b>${escapeHtml(b.title)}</b>
          <small>${page ? escapeHtml('Page ' + page) : escapeHtml(b.subtitle || b.level || b.shelf || '')}</small>
        </span>
      </a>
      <button class="today-unpin" type="button" title="Unpin" aria-label="Unpin: ${escapeHtml(b.title)}">${icon('close')}</button>`;
    const cover = li.querySelector('.today-cover');
    wireCoverGlow(cover, { title: b.title, onFail: () => makeCover(cover, b) });
    if (!b.coverUrl) watchForCover(cover, b);
    li.querySelector('.today-card').addEventListener('click', (e) => {
      if (e.ctrlKey || e.metaKey || e.shiftKey || e.button) return;
      li.classList.add('opening');
    });
    li.querySelector('.today-unpin').addEventListener('click', () => togglePin(b));
    row.appendChild(li);
  });
  todayEl.querySelector('[data-clear-pins]').addEventListener('click', () => {
    const before = readPins();
    writePins([]);
    UI.notify('Today\'s lesson cleared', { undo: () => writePins(before) });
  });
  // Keep the keyboard where it was (the next pin, after one is unpinned).
  if (hadFocus && !document.contains(hadFocus)) {
    const items = [...todayEl.querySelectorAll('.today-card, .today-unpin, [data-clear-pins]')];
    (items[Math.min(Math.max(focusIndex, 0), items.length - 1)] || countEl).focus({ preventScroll: true });
  }
}

// Open a book the same way a click would (with the "opening" look), so the reader starts loading at once.
function launch(link) {
  if (!link) return;
  const item = link.closest('.book-card, .today-item');
  if (item) item.classList.add('opening');
  location.href = link.href;
}

// ---------------------------------------------------------------- Keyboard
// Never while typing in a box, inside a drawer, or with Ctrl / Cmd / Alt held (those belong to the browser).
const typing = (t) => Boolean(t && t.closest && t.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]'));
const layerOpen = () => UI.sheetOpen() || Boolean(document.querySelector('.menu:not(.hidden)'));
// Everything the arrow keys move between, top to bottom, left to right.
const navItems = () => [...document.querySelectorAll('.today-card, .recent-card, #shelves .book-link')].filter((x) => x.offsetParent !== null);
function moveFocus(from, key) {
  const items = navItems();
  const at = items.indexOf(from);
  if (at < 0) return false;
  let next = null;
  if (key === 'ArrowRight') next = items[at + 1];
  else if (key === 'ArrowLeft') next = items[at - 1];
  else if (key === 'Home') next = items[0];
  else if (key === 'End') next = items[items.length - 1];
  else {
    // Up / Down: the nearest item in the row above or below, closest to the same column.
    const r = from.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const down = key === 'ArrowDown';
    let best = null;
    for (const el of items) {
      if (el === from) continue;
      const q = el.getBoundingClientRect();
      const dy = down ? q.top - r.top : r.top - q.top;
      if (dy < 8) continue;
      const score = dy * 4 + Math.abs(q.left + q.width / 2 - cx);
      if (!best || score < best.score) best = { el, score, dy };
    }
    next = best && best.el;
  }
  if (!next) return false;
  next.focus({ preventScroll: true });
  next.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  return true;
}
const bookOf = (el) => {
  const holder = el && el.closest && el.closest('[data-book]');
  return holder ? books.find((b) => b.id === holder.dataset.book) : null;
};

document.addEventListener('keydown', (e) => {
  if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || !books.length) return;
  const t = e.target;
  if (typing(t) || layerOpen() || (t.closest && t.closest('.ui-toast, .ct-panel'))) return;
  // 1-9: open that book from Today's lesson
  if (/^[1-9]$/.test(e.key) && !e.shiftKey) {
    const link = todayEl.querySelectorAll('.today-card')[Number(e.key) - 1];
    if (link) { e.preventDefault(); launch(link); }
    return;
  }
  const onBook = t.closest && t.closest('.today-card, .recent-card, .book-link');
  if (!onBook) return;
  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) {
    if (moveFocus(onBook, e.key)) e.preventDefault();
    return;
  }
  const b = bookOf(onBook);
  if (!b) return;
  const k = e.key.toLowerCase();
  if (k === 'p') { e.preventDefault(); togglePin(b); }
  else if (k === 'i') { e.preventDefault(); showDetails(b); }
  else if (k === 'c' && hasCollections()) {
    e.preventDefault();
    const card = onBook.closest('.book-card');
    const btn = card && card.querySelector('.book-coll');
    Collections.openMenu(btn && btn.offsetParent !== null ? btn : onBook, b); // spine view hides the button
  } else if (k === 'f') {
    const card = onBook.closest('.book-card');
    if (card && !shelvesEl.classList.contains('view-list') && !spineView()) { e.preventDefault(); flip(card, true, { focus: true }); }
  }
});

// Escape with nothing else open, and the keyboard not in a box: show every book again (with Undo).
// Runs before the page's other Escape handlers, so it steps aside whenever a drawer or menu is open:
// those close first, one layer per press, as before.
addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || e.defaultPrevented || layerOpen() || typing(e.target)) return;
  if (e.target.closest && e.target.closest('.ui-toast, .ct-panel, .flip-back')) return;
  if (!isNarrowed()) return;
  e.preventDefault();
  resetAll();
  countEl.focus({ preventScroll: true });
}, true);

// In the search box: Enter opens the first book found, and Down arrow moves to the results.
searchEl.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
  if (e.key === 'Enter' && searchEl.value.trim()) {
    const first = shelvesEl.querySelector('.book-link');
    if (first) { e.preventDefault(); launch(first); }
  } else if (e.key === 'ArrowDown') {
    const first = (searchEl.value.trim() ? shelvesEl : document).querySelector(searchEl.value.trim() ? '.book-link' : '.today-card, .recent-card, #shelves .book-link');
    if (first) { e.preventDefault(); first.focus(); first.scrollIntoView({ block: 'nearest' }); }
  }
});

UI.addShortcuts('Bookshelf', [
  [['1', '…', '9'], 'Open a book from Today\'s lesson'],
  [['Enter'], 'In the search box: open the first book found'],
  [['↓'], 'In the search box: move to the books'],
  [['←', '↑', '→', '↓'], 'Move between books'],
  [['P'], 'Pin or unpin the selected book'],
  [['I'], 'Details of the selected book'],
  [['C'], 'Add the selected book to a collection (teachers)'],
  [['F'], 'Flip the selected book to see its back cover'],
  [['Esc'], 'Close the top drawer or menu, then clear the search, then show all books'],
]);

// No cover picture? Draw page 1 of the PDF instead, when the card scrolls into view.
// The picture is remembered by the browser so it is only drawn once.
const observer = 'IntersectionObserver' in window
  ? new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          observer.unobserve(entry.target);
          entry.target._load();
        }
      }
    }, { rootMargin: '200px' })
  : null;

function watchForCover(el, b) {
  el._load = () => makeCover(el, b);
  if (observer) observer.observe(el);
  else el._load();
}

async function makeCover(el, b) {
  // Kept under the PDF's address, which has ?v=<file version>, so a replaced PDF never shows its old cover.
  let dataUrl = Store.covers.get(b.pdfUrl);
  if (!dataUrl) {
    if (!b.pdfUrl) return;
    el.classList.add('rendering');
    try {
      const pdfjsLib = await loadPdfjs();
      const task = pdfjsLib.getDocument({ url: b.pdfUrl, disableAutoFetch: true });
      const pdf = await task.promise;
      const page = await pdf.getPage(1);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: 360 / base.width });
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      await page.render({ canvas, canvasContext: canvas.getContext('2d'), viewport }).promise;
      dataUrl = canvas.toDataURL('image/jpeg', 0.8);
      task.destroy();
      Store.covers.put(b.pdfUrl, dataUrl); // storage full: the picture is simply drawn again next time
    } catch (err) {
      console.warn('Could not draw cover for', b.title, err);
      el.classList.remove('rendering');
      return;
    }
  }
  el.classList.remove('rendering');
  const ph = el.querySelector('.placeholder');
  const img = document.createElement('img');
  img.decoding = 'async';
  img.src = dataUrl;
  img.alt = '';
  if (ph) ph.replaceWith(img); else el.prepend(img);
}

searchEl.addEventListener('input', () => render(searchEl.value));
// Covers lean gently toward the mouse (not on touch screens, in the list or spines, or with Reduce motion)
enableTilt(shelvesEl, { skip: (e) => shelvesEl.classList.contains('view-list') || spineView() || Boolean(e && e.target.closest && e.target.closest('.book-card.flipped, .book-card.flipping')) });
// Spines slide out with a card showing the cover and the full title (mouse and keyboard)
enableSpinePreview(shelvesEl, {
  isOn: spineView,
  bookOf,
  coverOf: (b) => b.coverUrl || Store.covers.get(b.pdfUrl) || '',
  extra: (b) => { const p = lastPage(b.id); return p ? 'Continue on page ' + p : ''; },
  esc: escapeHtml,
});

try {
  const data = await api('/api/books');
  setSiteName(data.siteName);
  document.title = data.siteName;
  setBooks(data.books);
  canManage = Boolean(data.canManage);
  teacherMode = data.role === 'teacher';
  buildShelfMenu(canManage);
  sectionNav('books', data.role);
  renderTabs();
  renderToday();
  renderRecent();
  render('', true);
} catch (err) {
  recentEl.innerHTML = '';
  todayEl.innerHTML = '';
  todayEl.classList.add('hidden');
  buildShelfMenu(false);
  toolbarEl.classList.add('hidden');
  showLoadError(shelvesEl, err);
}

// Library insights reset (or brought back) the usage history: redraw "Continue where you left off"
// and the page badges on the cards.
document.addEventListener('usage-changed', () => {
  if (!books.length) return;
  cardCache.clear();
  drawn = '';
  renderToday();
  renderRecent();
  render(searchEl.value, false);
});
