// The bookshelf page: shows every book, grouped by shelf.
import { GLOW_HTML, wireCoverGlow, enableTilt } from '/js/depth.js';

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
    </div>
  </div>`;
const tabsEl = toolbarEl.querySelector('.shelf-tabs');
const countEl = toolbarEl.querySelector('.result-count');
const resetBtn = toolbarEl.querySelector('.reset-all');
if (!toolbarEl.isConnected) shelvesEl.parentNode.insertBefore(toolbarEl, shelvesEl);
// The greeting and recent books. index.html draws a placeholder in it while the books load.
const recentEl = document.getElementById('recent-wrap') || document.createElement('div');
recentEl.className = 'recent-wrap';
if (!recentEl.isConnected) shelvesEl.parentNode.insertBefore(recentEl, toolbarEl);

// Covers or list, and the book size, are kept on this smartboard (Display settings).
function paintView() {
  const view = UI.getPref('shelf-view');
  shelvesEl.classList.toggle('view-list', view === 'list');
  toolbarEl.querySelectorAll('[data-view]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === view)));
}
toolbarEl.querySelector('.seg-toggle').addEventListener('click', (e) => {
  const b = e.target.closest('[data-view]');
  if (b && b.dataset.view !== UI.getPref('shelf-view')) UI.setPref('shelf-view', b.dataset.view);
});
document.addEventListener('ui-pref', (e) => {
  if (e.detail.name === 'shelf-view') { paintView(); render(searchEl.value, true); }
});
UI.addSetting({ name: 'shelf-view', title: 'Books on the shelf', options: [['grid', 'Covers', icon('grid')], ['list', 'List', icon('list')]] });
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
let manyShelves = false;
const tabKey = (b) => (manyShelves ? b.shelf : b.level || 'Other');
function renderTabs() {
  const counts = new Map();
  for (const b of books) counts.set(tabKey(b), (counts.get(tabKey(b)) || 0) + 1);
  const names = [...counts.keys()];
  if (!names.includes(shelfTab)) shelfTab = 'All';
  tabsEl.classList.toggle('hidden', names.length < 2);
  toolbarEl.classList.toggle('hidden', !books.length);
  const count = (n) => (n === 'All' ? books.length : counts.get(n) || 0);
  tabsEl.innerHTML = ['All', ...names].map((n) => `<button class="shelf-tab ${n === shelfTab ? 'active' : ''}" data-shelf="${escapeHtml(n)}" aria-pressed="${n === shelfTab}">${n === 'All' ? 'All books' : escapeHtml(n)} <small>${count(n)}</small></button>`).join('');
}
function setTab(name) {
  shelfTab = name;
  Store.set('shelf-tab', shelfTab);
  renderTabs();
}
tabsEl.addEventListener('click', (e) => {
  const b = e.target.closest('.shelf-tab');
  if (!b) return;
  setTab(b.dataset.shelf);
  render(searchEl.value, true);
});

// What narrows the shelf: the search words and the chosen shelf pill. (Covers / list and book size are
// Display settings for this smartboard, so "Reset all" leaves them alone.)
const filters = () => ({ q: searchEl.value, tab: shelfTab });
const isNarrowed = () => Boolean(searchEl.value.trim()) || (shelfTab !== 'All' && !tabsEl.classList.contains('hidden'));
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
  const shown = books.filter((b) => (q ? BookData.matchesQuery(b, q) : shelfTab === 'All' || tabKey(b) === shelfTab));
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
    return;
  }
  const groups = new Map();
  for (const b of shown) {
    if (!groups.has(b.shelf)) groups.set(b.shelf, []);
    groups.get(b.shelf).push(b);
  }
  shelvesEl.innerHTML = '';
  recentEl.classList.toggle('hidden', Boolean(q));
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
// The top of the page: a short greeting, then the books opened last on this smartboard.
function renderRecent() {
  recentEl.innerHTML = '';
  const recent = recentBooks();
  const teacher = typeof teacherProfile !== 'undefined' && teacherProfile ? teacherProfile : null;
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
  card.className = 'book-card';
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
    </a>
    <span class="btn secondary small list-open" aria-hidden="true">${page ? 'Continue' : 'Open'}</span>
    <button class="book-info" type="button" title="Details" aria-label="Details: ${escapeHtml(b.title)}">${icon('info')}</button>`;
  card.querySelector('.book-info').addEventListener('click', (e) => { e.preventDefault(); showDetails(b); });
  card.querySelector('.list-open').addEventListener('click', () => card.querySelector('.book-link').click());
  card.querySelector('.book-link').addEventListener('click', (e) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.button) return;
    card.classList.add('opening');
  });
  const cover = card.querySelector('.book-cover');
  wireCoverGlow(cover, { title: b.title, onFail: () => makeCover(cover, b) });
  if (!b.coverUrl) watchForCover(cover, b);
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
  const foot = visit
    ? `<a class="btn" href="${readerUrl(b, visit.page)}"><span class="ic-fill">${icon('play')}</span><span>${escapeHtml('Continue on page ' + visit.page)}</span></a>
       <a class="btn secondary" href="${readerUrl(b, 1)}">Start from the beginning</a>`
    : `<a class="btn" href="${readerUrl(b)}">${icon('book')}<span>Open book</span></a>`;
  const s = UI.sheet({ title: 'Book details', body, foot });
  const cover = s.body.querySelector('.book-cover');
  wireCoverGlow(cover, { title: b.title, onFail: () => makeCover(cover, b) });
  if (!b.coverUrl) makeCover(cover, b);
}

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
// Covers lean gently toward the mouse (not on touch screens, in the list, or with Reduce motion)
enableTilt(shelvesEl, { skip: () => shelvesEl.classList.contains('view-list') });

try {
  const data = await api('/api/books');
  setSiteName(data.siteName);
  document.title = data.siteName;
  setBooks(data.books);
  canManage = Boolean(data.canManage);
  buildShelfMenu(canManage);
  sectionNav('books', data.role);
  renderTabs();
  renderRecent();
  render('', true);
} catch (err) {
  recentEl.innerHTML = '';
  buildShelfMenu(false);
  toolbarEl.classList.add('hidden');
  showLoadError(shelvesEl, err);
}
