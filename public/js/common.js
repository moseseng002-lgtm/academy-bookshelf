// Small helpers shared by every page.

// Simple line icons (drawn for this project). Use: icon('pen')
const ICONS = {
  book: '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 21V5"/><path d="M8 7h7"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  next: '<path d="M9 5l7 7-7 7"/>',
  hand: '<path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V12"/><path d="M11 11.5v-7a1.5 1.5 0 0 1 3 0V12"/><path d="M14 6.5a1.5 1.5 0 0 1 3 0V13"/><path d="M17 9.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-1.5a6 6 0 0 1-4.9-2.6L4.3 14a1.6 1.6 0 0 1 2.6-1.8L8 13.5"/>',
  pen: '<path d="M4 20l1-4L16 5l3 3L8 19z"/><path d="M14 7l3 3"/>',
  marker: '<path d="M9 15l-2 5h6l-1-3"/><path d="M8 14l8-10 4 3-8 10z"/><path d="M3 21h18" stroke-width="3" opacity=".5"/>',
  eraser: '<path d="M7 21h12"/><path d="M5.5 15.5l9-9a2 2 0 0 1 2.8 0l2.2 2.2a2 2 0 0 1 0 2.8L13 18H9z"/><path d="M10 11l5 5"/>',
  trash: '<path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6 7l1 13h10l1-13"/>',
  undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
  spot: '<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2"/>',
  cover: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 12h18"/><path d="M3 7.5h18" opacity=".5"/><path d="M10 15l2 2 2-2"/>',
  answers: '<path d="M4 12l5 5L20 6"/>',
  zoomIn: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-5-5M11 8v6M8 11h6"/>',
  zoomOut: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-5-5M8 11h6"/>',
  fit: '<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/>',
  full: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>',
  spread: '<rect x="3" y="5" width="8" height="14" rx="1"/><rect x="13" y="5" width="8" height="14" rx="1"/>',
  single: '<rect x="7" y="4" width="10" height="16" rx="1"/>',
  side: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M15 4v16"/>',
  pin: '<path d="M12 22s7-6.5 7-12a7 7 0 0 0-14 0c0 5.5 7 12 7 12z"/><circle cx="12" cy="10" r="2.5"/>',
  audio: '<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/>',
  video: '<rect x="3" y="6" width="13" height="12" rx="2"/><path d="M16 10l5-3v10l-5-3z"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  play: '<path d="M7 4l13 8-13 8z"/>',
  pause: '<path d="M7 4h3v16H7zM14 4h3v16h-3z"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  rewind: '<path d="M11 18l-7-6 7-6z"/><path d="M20 18l-7-6 7-6z"/>',
  logout: '<path d="M15 4h4v16h-4"/><path d="M10 8l-4 4 4 4M6 12h10"/>',
  eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  dots: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>',
  timer: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9 2h6M12 2v3"/>',
  test: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1"/><path d="M8.5 10l1.5 1.5 3-3M8.5 16h7"/>',
  print: '<path d="M7 9V3h10v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M7 14h10v7H7z"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  people: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><circle cx="17" cy="9" r="2.5"/><path d="M16 14a5 5 0 0 1 6 5"/>',
  trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H4a3 3 0 0 0 4 4M16 6h4a3 3 0 0 1-4 4"/><path d="M12 13v4M8 21h8M9 17h6v4H9z"/>',
  board: '<rect x="3" y="4" width="18" height="12" rx="1"/><path d="M8 20l2-4M16 20l-2-4M7 9c2-2 3 2 5 0s3-1 5 0"/>',
  magnify: '<circle cx="10" cy="10" r="6"/><path d="M21 21l-6.5-6.5"/><path d="M7.5 10h5M10 7.5v5"/>',
  focus: '<path d="M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4"/><rect x="8" y="8" width="8" height="8" rx="1"/>',
  swap: '<path d="M4 8h13l-3-3M20 16H7l3 3"/>',
  bookmark: '<path d="M6 3h12v18l-6-4-6 4z"/>',
  note: '<path d="M4 4h16v11l-5 5H4z"/><path d="M15 20v-5h5"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="18" r="1"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 16v4h16v-4"/>',
  prevTrack: '<path d="M6 5v14"/><path d="M19 5L9 12l10 7z"/>',
  nextTrack: '<path d="M18 5v14"/><path d="M5 5l10 7-10 7z"/>',
  folder: '<path d="M3 6a1 1 0 0 1 1-1h5l2 2h9a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/>',
  file: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/>',
  download: '<path d="M12 4v12M7 11l5 5 5-5"/><path d="M4 20h16"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V4H4v12h4"/>',
};

function icon(name) {
  return `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ''}</svg>`;
}

// ---------------------------------------------------------------- Teacher profiles
// Each teacher's own things (recent books, last pages, bookmarks, notes, class lists...) live on the
// bookshelf computer. On every page the chosen teacher's things are put into this browser first, and
// any change is sent back, so they follow the teacher to any smartboard. Students are not affected.
const PROFILE_KEY = /^(recent-books|pinned-books|shelf-collections|warmup-questions|bar-side|shelf-tab|audio-group|notes-hidden|side|lang|(last|spread|marks|notes|tools|folds):.+)$/;
let saveTeacherData = () => Promise.resolve(); // sends the teacher's unsaved changes now
const teacherProfile = (function () {
  const path = location.pathname;
  if (path === '/login' || path === '/who') return null;
  let info = null;
  try {
    // Asked before the page draws anything (on the school network this takes a moment), so the
    // page never shows another teacher's books first.
    const x = new XMLHttpRequest();
    x.open('GET', '/api/teachers/me/data', false);
    x.send();
    if (x.status === 200) info = JSON.parse(x.responseText);
  } catch (e) { /* offline: carry on with what this browser has */ }
  if (!info || typeof info !== 'object') return null;
  // Storage switched off or blocked by the browser: carry on without saved things (never stop the page).
  let store;
  try { store = window.localStorage; store.length; } catch (e) { return null; }
  if (!store) return null;
  const keys = () => { const out = []; for (let i = 0; i < store.length; i++) { const k = store.key(i); if (PROFILE_KEY.test(k)) out.push(k); } return out; };
  const wipe = () => keys().forEach((k) => store.removeItem(k));
  if (info.needTeacher) {
    location.replace('/who?next=' + encodeURIComponent(path + location.search + location.hash));
    throw new Error('Choosing a teacher');
  }
  if (!info.teacher) {
    // A student (or no profiles): if a teacher's things are still here from before, take them away.
    try {
      if (store.getItem('profile-in-use')) { wipe(); store.removeItem('profile-in-use'); store.removeItem('profile-unsaved'); }
    } catch (e) { /* blocked */ }
    return null;
  }
  const setItem = Storage.prototype.setItem;
  const removeItem = Storage.prototype.removeItem;
  // Save one value; when this browser's storage is full, drop the cover pictures (they are drawn again)
  // and try once more. Never throws, so a full storage cannot stop the page from starting.
  const put = (k, v) => {
    try { setItem.call(store, k, v); return true; } catch (e) { /* full? */ }
    try { if (window.Store) Store.covers.clear(); setItem.call(store, k, v); return true; } catch (e) { return false; }
  };
  // Changes not yet confirmed by the bookshelf computer are kept in this browser too ("journal"),
  // so a quick move to another page can never lose them or bring back an older copy.
  const JOURNAL = 'profile-unsaved';
  const readJournal = () => {
    try {
      const j = JSON.parse(store.getItem(JOURNAL));
      // Only a journal of the right shape: a damaged one is dropped instead of breaking every page.
      if (j && j.id === info.teacher.id && j.set && typeof j.set === 'object' && !Array.isArray(j.set) && Array.isArray(j.remove)) {
        return { id: j.id, set: j.set, remove: j.remove.filter((k) => typeof k === 'string') };
      }
    } catch (e) { /* start afresh */ }
    return { id: info.teacher.id, set: {}, remove: [] };
  };
  let journal = readJournal();
  const saveJournal = () => put(JOURNAL, JSON.stringify(journal));

  try { wipe(); } catch (e) { /* blocked */ }
  const data = { ...(info.data && typeof info.data === 'object' ? info.data : {}) };
  for (const [k, v] of Object.entries(journal.set)) data[k] = v;
  for (const k of journal.remove) delete data[k];
  if (!('side' in data) && info.teacher.side) data.side = info.teacher.side; // a new teacher starts on their own side
  if (!('lang' in data) && info.teacher.side === 'korean') data.lang = 'ko'; // Korean teachers start with Korean menus
  for (const [k, v] of Object.entries(data)) if (PROFILE_KEY.test(k) && v != null) put(k, String(v));
  // The words on this page were set up before this teacher's language was known: if it differs, load again.
  if (window.currentLang && (data.lang === 'ko' ? 'ko' : 'en') !== window.currentLang()) {
    put('profile-in-use', info.teacher.id);
    saveJournal();
    location.reload();
    throw new Error('Changing language');
  }
  put('profile-in-use', info.teacher.id);
  saveJournal();

  // Send changes back (a moment later, all together).
  let timer = null;
  const flush = (leaving) => {
    clearTimeout(timer);
    timer = null;
    if (!Object.keys(journal.set).length && !journal.remove.length) return Promise.resolve();
    const sent = JSON.parse(JSON.stringify(journal));
    const body = JSON.stringify({ set: sent.set, remove: sent.remove });
    return fetch('/api/teachers/me/data', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body, keepalive: leaving && body.length < 60000 })
      .then((r) => {
        if (!r.ok) return;
        journal = readJournal();
        for (const [k, v] of Object.entries(sent.set)) if (journal.set[k] === v) delete journal.set[k];
        journal.remove = journal.remove.filter((k) => !sent.remove.includes(k) || k in journal.set);
        saveJournal();
      })
      .catch(() => {});
  };
  const later = () => { if (!timer) timer = setTimeout(flush, 800); };
  Storage.prototype.setItem = function (k, v) {
    setItem.call(this, k, v);
    if (this === store && PROFILE_KEY.test(k)) {
      journal.set[k] = String(v);
      journal.remove = journal.remove.filter((x) => x !== k);
      saveJournal();
      later();
    }
  };
  Storage.prototype.removeItem = function (k) {
    removeItem.call(this, k);
    if (this === store && PROFILE_KEY.test(k)) {
      delete journal.set[k];
      if (!journal.remove.includes(k)) journal.remove.push(k);
      saveJournal();
      later();
    }
  };
  addEventListener('pagehide', () => flush(true));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(true); });
  if (journal.remove.length || Object.keys(journal.set).length) later();
  saveTeacherData = () => flush(false);
  return info.teacher;
})();

function escapeHtml(text) {
  return String(text == null ? '' : text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

// Fetch JSON from our server. If we are not logged in, go to the login page.
// ---------------------------------------------------------------- The two sides: English and Korean teachers
// Which side of the bookshelf this smartboard (or teacher) is on. Each side has its own books,
// videos, audio and teacher resources.
function currentSide() {
  try { return localStorage.getItem('side') === 'korean' ? 'korean' : 'english'; } catch (e) { return 'english'; }
}
function setSide(side) {
  try { localStorage.setItem('side', side === 'korean' ? 'korean' : 'english'); } catch (e) { /* private mode */ }
}
// Add the side to the addresses that list or add books and resources.
function withSide(url) {
  if (!/^\/api\/(books(\?|$)|manage|resources|library\/import)/.test(url) || /[?&]side=/.test(url)) return url;
  return url + (url.includes('?') ? '&' : '?') + 'side=' + currentSide();
}

// ---------------------------------------------------------------- Connection to the bookshelf computer
// The bookshelf runs on a computer on the school network. If that computer is slow, a thin bar
// shows at the top; if it stops answering, a banner says so and the page keeps trying in the
// background. When it answers again, anything that failed to load is loaded again by itself.
const connection = (function () {
  const SLOW_MS = 600;       // show the busy bar after this long
  const TIMEOUT_MS = 20000;  // give up on a single request after this long
  let pending = 0;
  let busyTimer = null;
  let down = false;
  let pingTimer = null;
  let pingDelay = 2000;
  const waiters = [];
  let banner = null;

  function el(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }

  function busy(delta) {
    pending = Math.max(0, pending + delta);
    if (pending && !busyTimer) {
      busyTimer = setTimeout(() => { busyTimer = null; if (pending) document.documentElement.classList.add('net-busy'); }, SLOW_MS);
    }
    if (!pending) {
      clearTimeout(busyTimer); busyTimer = null;
      document.documentElement.classList.remove('net-busy');
    }
  }

  function showBanner(state) {
    if (!document.body) { document.addEventListener('DOMContentLoaded', () => showBanner(state), { once: true }); return; }
    if (!banner) {
      banner = el('div', 'net-banner');
      banner.setAttribute('role', 'status');
      banner.setAttribute('aria-live', 'polite');
      document.body.appendChild(banner);
    }
    if (state === 'down') {
      banner.className = 'net-banner down';
      banner.innerHTML = '';
      banner.append(el('span', 'net-dot'), el('span', 'net-text', '<b>Can’t reach the bookshelf computer.</b> <span>Check that it is on and on the network. Trying again...</span>'));
      const b = el('button', 'net-retry', 'Try now');
      b.type = 'button';
      b.addEventListener('click', () => { pingDelay = 2000; ping(); });
      banner.appendChild(b);
    } else if (state === 'back') {
      banner.className = 'net-banner back';
      banner.innerHTML = '';
      banner.append(el('span', 'net-dot'), el('span', 'net-text', '<b>Connected again.</b>'));
      setTimeout(() => { if (!down && banner) banner.classList.add('gone'); }, 2500);
    }
  }

  function lost() {
    if (down) return;
    down = true;
    document.documentElement.classList.add('net-down');
    showBanner('down');
    pingDelay = 2000;
    schedulePing();
  }

  function restored() {
    if (!down) return;
    down = false;
    document.documentElement.classList.remove('net-down');
    clearTimeout(pingTimer);
    showBanner('back');
    waiters.splice(0).forEach((w) => w(true));
    // Anything that failed to load while the computer was away: load it again now.
    document.querySelectorAll('[data-reload-on-reconnect]').forEach((e) => e.dispatchEvent(new CustomEvent('reconnect')));
    window.dispatchEvent(new CustomEvent('bookshelf:reconnected'));
  }

  function schedulePing() {
    clearTimeout(pingTimer);
    pingTimer = setTimeout(ping, pingDelay);
    pingDelay = Math.min(pingDelay * 2, 15000);
  }

  async function ping() {
    clearTimeout(pingTimer);
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 5000);
    try {
      const res = await fetch('/healthz', { cache: 'no-store', signal: ctl.signal });
      if (res.ok) { restored(); return true; }
    } catch (e) { /* still away */ } finally { clearTimeout(t); }
    if (down) schedulePing();
    return false;
  }

  // Wait (up to ms) for the computer to answer again.
  function waitForServer(ms) {
    if (!down) return Promise.resolve(true);
    return new Promise((resolve) => {
      const done = (ok) => { clearTimeout(t); resolve(ok); };
      const t = setTimeout(() => { const i = waiters.indexOf(done); if (i >= 0) waiters.splice(i, 1); resolve(false); }, ms);
      waiters.push(done);
    });
  }

  const OFFLINE_MSG = 'Can’t reach the bookshelf computer. Check that it is on, then try again.';

  // fetch() with a time limit, the busy bar, and one automatic retry for reads once the computer is back.
  async function guardedFetch(url, options = {}) {
    const method = (options.method || 'GET').toUpperCase();
    for (let attempt = 0; ; attempt++) {
      const ctl = new AbortController();
      if (options.signal) options.signal.addEventListener('abort', () => ctl.abort(), { once: true });
      const timer = setTimeout(() => ctl.abort('timeout'), TIMEOUT_MS);
      busy(+1);
      try {
        const res = await fetch(url, Object.assign({}, options, { signal: ctl.signal }));
        if (down) restored();
        return res;
      } catch (err) {
        if (options.signal && options.signal.aborted) throw err; // the page cancelled it on purpose
        lost();
        if (method === 'GET' && attempt === 0 && (await waitForServer(60000))) continue;
        const e = new Error(OFFLINE_MSG);
        e.offline = true;
        throw e;
      } finally {
        clearTimeout(timer);
        busy(-1);
      }
    }
  }

  window.addEventListener('offline', lost);
  window.addEventListener('online', () => { if (down) ping(); });
  // Notice a dropped connection even when nobody is tapping: check every 30 seconds while the page is showing.
  setInterval(() => { if (!down && document.visibilityState === 'visible') ping().then((ok) => { if (!ok) lost(); }); }, 30000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && down) ping(); });

  return { fetch: guardedFetch, lost, restored, isDown: () => down, waitForServer, OFFLINE_MSG };
})();

// Show "could not load" in place of a list, with a Try again button. If the bookshelf computer
// was away, the list loads again by itself when it comes back.
function showLoadError(target, err, retry) {
  if (!target || (err && err.message === 'Not logged in')) return;
  target.innerHTML = '';
  const box = document.createElement('div');
  box.className = 'empty load-error';
  box.setAttribute('role', 'alert');
  const msg = document.createElement('p');
  msg.textContent = (err && err.message) || 'Something went wrong';
  box.appendChild(msg);
  const again = () => { if (retry) { target.innerHTML = '<div class="empty loading-state" role="status">Loading...</div>'; retry(); } else location.reload(); };
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'btn secondary';
  b.textContent = 'Try again';
  b.addEventListener('click', again);
  box.appendChild(b);
  if (err && err.offline) {
    // Load again by itself when the computer is back, but not over and over if it keeps failing.
    const auto = () => {
      let last = 0;
      try { last = Number(sessionStorage.getItem('auto-retry')) || 0; sessionStorage.setItem('auto-retry', String(Date.now())); } catch (e) { /* private mode */ }
      if (Date.now() - last > 60000) again();
    };
    box.dataset.reloadOnReconnect = '1';
    box.addEventListener('reconnect', auto, { once: true });
  }
  target.appendChild(box);
}

async function api(url, options) {
  url = withSide(url);
  const res = await connection.fetch(url, Object.assign({ credentials: 'same-origin' }, options));
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && !url.includes('/api/login')) {
    // A student who came in by the student link can only use Audio and Videos.
    location.href = data.listener ? '/audio' : '/login?next=' + encodeURIComponent(location.pathname + location.search);
    throw new Error('Not logged in');
  }
  if (!res.ok) throw new Error(data.error || 'Something went wrong');
  return data;
}

async function logout() {
  await saveTeacherData().catch(() => {});
  await fetch('/api/logout', { method: 'POST' });
  try {
    const store = window.localStorage;
    for (let i = store.length - 1; i >= 0; i--) { const k = store.key(i); if (PROFILE_KEY.test(k)) store.removeItem(k); }
    store.removeItem('profile-in-use');
    store.removeItem('profile-unsaved');
  } catch (e) { /* private mode */ }
  location.href = '/login';
}

// A dropdown menu under a button. items: [{ label, icon, href | onClick, teacherOnly }] or 'sep'.
function makeMenu(button, items) {
  const wrap = document.createElement('div');
  wrap.className = 'menu hidden';
  wrap.setAttribute('role', 'menu');
  wrap.innerHTML = items.filter(Boolean).map((it, i) => {
    if (it === 'sep') return '<div class="menu-sep"></div>';
    if (it.heading) return `<div class="menu-heading">${escapeHtml(it.heading)}</div>`;
    const inner = `${it.icon ? icon(it.icon) : ''}<span>${escapeHtml(it.label)}</span>`;
    return it.href
      ? `<a class="menu-item" role="menuitem" href="${escapeHtml(it.href)}">${inner}</a>`
      : `<button class="menu-item" role="menuitem" data-i="${i}">${inner}</button>`;
  }).join('');
  button.parentNode.insertBefore(wrap, button.nextSibling);
  button.parentNode.classList.add('menu-anchor');
  button.setAttribute('aria-haspopup', 'true');
  const list = items.filter(Boolean);
  const hide = () => { wrap.classList.add('hidden'); button.classList.remove('open'); };
  button.addEventListener('click', (e) => {
    e.stopPropagation();
    const show = wrap.classList.contains('hidden');
    document.querySelectorAll('.menu').forEach((m) => m.classList.add('hidden'));
    wrap.classList.toggle('hidden', !show);
    button.classList.toggle('open', show);
  });
  wrap.addEventListener('click', (e) => {
    const b = e.target.closest('button.menu-item');
    hide();
    if (b) list[Number(b.dataset.i)].onClick();
  });
  document.addEventListener('pointerdown', (e) => { if (!wrap.contains(e.target) && e.target !== button && !button.contains(e.target)) hide(); });
  // Escape closes an open menu and puts the keyboard back on its button; a closed menu ignores it.
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || wrap.classList.contains('hidden')) return;
    hide();
    if (wrap.contains(document.activeElement)) button.focus();
  });
  return wrap;
}

// The menu items for the class tools (see classtools.js).
function classToolItems() {
  return [
    { heading: 'Class tools' },
    { label: 'Timer', icon: 'timer', onClick: () => ClassTools.timer() },
    { label: 'Name picker', icon: 'people', onClick: () => ClassTools.names() },
    { label: 'Scoreboard', icon: 'trophy', onClick: () => ClassTools.score() },
    { label: 'Whiteboard', icon: 'board', onClick: () => ClassTools.whiteboard() },
  ];
}

// The sections (Books, Videos, Audio, Teacher resources) in the top bar.
function sectionNav(active, role) {
  let nav = document.getElementById('sections');
  if (!nav) {
    nav = document.createElement('nav');
    nav.className = 'section-tabs';
    const bar = document.querySelector('.topbar');
    const brand = bar.querySelector('.brand, h1');
    brand.after(nav);
  }
  if (role) { try { localStorage.setItem('nav-role', role); } catch (e) { /* private mode */ } }
  const items = [
    role === 'listener' ? null : ['books', '/', 'book', 'Books'],
    ['videos', '/videos', 'video', 'Videos'],
    ['audio', '/audio', 'audio', 'Audio'],
    role === 'teacher' ? ['teacher', '/resources', 'folder', 'Teacher<span class="tab-more"> resources</span>'] : null,
    role === 'teacher' ? ['tests', '/tests', 'test', 'Tests'] : null,
  ].filter(Boolean);
  const side = currentSide();
  // These pick which books to show, not the language, so in Korean they say "books" to keep that clear.
  const sideWords = window.currentLang && currentLang() === 'ko' ? ['영어 책', '한국어 책'] : ['English', 'Korean'];
  const html = `<div class="side-switch" role="group" aria-label="Which side of the bookshelf">`
    + `<button type="button" data-side="english" class="${side === 'english' ? 'active' : ''}" title="English books">${sideWords[0]}</button>`
    + `<button type="button" data-side="korean" class="${side === 'korean' ? 'active' : ''}" title="Korean teachers' books">${sideWords[1]}</button></div>`
    + items.map(([id, href, ic, label]) => `<a href="${href}" class="${id === active ? 'active' : ''}"${id === active ? ' aria-current="page"' : ''}>${icon(ic)}<span>${label}</span></a>`).join('');
  if (nav.innerHTML !== html) nav.innerHTML = html;
  fitTopbar();
  if (!sectionNav.watching) {
    sectionNav.watching = true;
    nav.addEventListener('click', (e) => {
      const b = e.target.closest('[data-side]');
      if (!b || b.dataset.side === currentSide()) return;
      setSide(b.dataset.side);
      // Give the teacher's profile a moment to save the choice, then show the other side.
      saveTeacherData().catch(() => {}).then(() => location.reload());
    });
    window.addEventListener('resize', fitTopbar);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitTopbar);
  }
  return nav;
}

// Show the academy name, and remember it so the next page can show it straight away.
function setSiteName(name) {
  const el = document.getElementById('site');
  if (!el || !name) return;
  if (el.textContent !== name) el.textContent = name;
  try { localStorage.setItem('site-name', name); } catch (e) { /* private mode */ }
  fitTopbar();
}

// Make the header fit without cutting anything off. Step by step, only as far as needed:
// 1. everything on one row; 2. a smaller academy name on two lines and a narrower search box;
// 3. only the logo instead of the name; 4. the section buttons on their own row.
const TOPBAR_STEPS = ['', 'compact', 'compact short', 'compact short logo-only', 'stacked'];
function fitTopbar() {
  const nav = document.getElementById('sections');
  const bar = nav && nav.closest('.topbar');
  if (!bar) return;
  const name = bar.querySelector('.brand h1');
  if (name) bar.querySelector('.brand').title = name.textContent;
  const tight = () => nav.scrollWidth > nav.clientWidth + 1;
  const set = (step) => {
    bar.classList.remove('compact', 'short', 'logo-only', 'stacked');
    if (step) bar.classList.add(...step.split(' '));
  };
  for (const step of TOPBAR_STEPS) {
    set(step);
    if (!tight()) return;
  }
}

// Draw the header straight away on page load (name and buttons from last time), so it does not jump
// once the page has loaded its data.
(function earlyTopbar() {
  const nav = document.getElementById('sections');
  if (!nav || !nav.closest('.topbar')) return;
  const active = { '/': 'books', '/videos': 'videos', '/audio': 'audio', '/resources': 'teacher', '/tests': 'tests' }[location.pathname];
  if (!active) return;
  let name = null, role = null;
  try { name = localStorage.getItem('site-name'); role = localStorage.getItem('nav-role'); } catch (e) { /* private mode */ }
  const el = document.getElementById('site');
  if (el && name) el.textContent = name;
  sectionNav(active, role);
})();

// The usual Menu: book tools for teachers, the class tools, and Log out.
function pageMenu(data) {
  const manage = data && data.canManage;
  if (data && data.role === 'listener') {
    // Students who came in by the student link: no class tools, and a way in for teachers.
    makeMenu(document.getElementById('menuBtn'), [
      languageMenuItem(),
      { label: 'Teacher log in', icon: 'logout', href: '/login' },
    ]);
    return;
  }
  const teacher = manage || (data && data.role === 'teacher') || isTeacherHere();
  makeMenu(document.getElementById('menuBtn'), [
    teacher && window.UI && { label: 'Student link', icon: 'link', onClick: studentLinkDialog },
    manage && { label: 'Add a book', icon: 'plus', href: '/manage#add' },
    manage && { label: 'Manage books', icon: 'gear', href: '/manage' },
    teacher && { label: 'Tests', icon: 'test', href: '/tests' },
    window.Insights && { label: 'Library insights', icon: 'insights', onClick: () => Insights.open() },
    teacher && 'sep',
    ...classToolItems(),
    'sep',
    ...teacherMenuItems(),
    { label: 'Get the app', icon: 'download', href: '/get-app' },
    { label: 'Log out', icon: 'logout', onClick: logout },
  ]);
}

// The student link: students open it once (or scan its QR code) and can play the audio and videos
// without a password. Teachers can make a new one (the old one stops working) or turn it off.
async function studentLinkDialog() {
  const s = UI.sheet({ title: 'Student link', side: false, body: '<div class="empty loading-state" role="status">Loading...</div>' });
  const draw = (code, lan) => {
    // Opened as "localhost" on the bookshelf computer itself: phones cannot open that, so use its network address.
    const local = /^(localhost|127\.\d+\.\d+\.\d+|\[::1\])$/i.test(location.hostname);
    const origin = local && lan && lan[0] ? `${location.protocol}//${lan[0]}${location.port ? ':' + location.port : ''}` : location.origin;
    const url = code ? `${origin}/listen/${code}` : '';
    s.body.innerHTML = code
      ? `<p>Students open this link, or scan the code with a phone, to play the books' audio and videos. No password, and no books or answers.</p>
         <div class="student-qr" id="studentQr"></div>
         <p class="student-url"><input readonly value="${escapeHtml(url)}" aria-label="Student link"></p>
         <div class="form-actions">
           <button class="btn" data-act="copy" type="button">${icon('copy')}<span>Copy link</span></button>
           <button class="btn secondary" data-act="new" type="button">Make a new link</button>
           <button class="btn secondary" data-act="off" type="button">Turn off</button>
         </div>
         <p class="hint">Make a new link if it was shared outside the academy. The old link and QR code then stop working.</p>
         ${local && !(lan && lan[0]) ? '<p class="error">This page was opened as “localhost”, which phones cannot open. Open the bookshelf at this computer’s network address instead.</p>' : ''}`
      : `<p>The student link is off. Turn it on to let students play the books' audio and videos with a link or QR code, without a password.</p>
         <div class="form-actions"><button class="btn" data-act="new" type="button">Turn on</button></div>`;
    if (code) showQr(s.body.querySelector('#studentQr'), url);
  };
  const act = async (method) => {
    try { const r = await api('/api/listen-link', { method }); draw(r.code, r.lan); } catch (err) { s.body.insertAdjacentHTML('beforeend', `<p class="error">${escapeHtml(err.message)}</p>`); }
  };
  s.body.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    if (b.dataset.act === 'copy') {
      const input = s.body.querySelector('.student-url input');
      try { await navigator.clipboard.writeText(input.value); } catch (err) { input.select(); document.execCommand('copy'); }
      b.querySelector('span').textContent = 'Copied';
    } else if (b.dataset.act === 'new') act('POST');
    else if (b.dataset.act === 'off') act('DELETE');
  });
  act('GET');
}
function showQr(el, text) {
  const draw = () => {
    const qr = window.qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    el.innerHTML = qr.createSvgTag({ cellSize: 6, margin: 2, scalable: true });
  };
  if (window.qrcode) return draw();
  const sc = document.createElement('script');
  sc.src = '/vendor/qrcode.js';
  sc.onload = draw;
  document.head.appendChild(sc);
}

function isTeacherHere() {
  try { return localStorage.getItem('nav-role') === 'teacher'; } catch (e) { return false; }
}

// "Switch teacher (Name)" for the Menu, when teacher profiles are in use.
// It also holds the language choice: 한국어 (Korean menus) or English.
function teacherMenuItems() {
  return [
    languageMenuItem(),
    teacherProfile && { label: `Switch teacher (${teacherProfile.name})`, icon: 'people', onClick: switchTeacher },
  ].filter(Boolean);
}
function languageMenuItem() {
  if (!window.currentLang) return null;
  const ko = window.currentLang() === 'ko';
  return {
    label: ko ? 'English (영어로 보기)' : '한국어로 보기 (Korean)', icon: 'globe',
    onClick: () => {
      try { localStorage.setItem('lang', ko ? 'en' : 'ko'); } catch (e) { /* private mode */ }
      saveTeacherData().catch(() => {}).then(() => location.reload());
    },
  };
}
async function switchTeacher() {
  await saveTeacherData().catch(() => {});
  await fetch('/api/teachers/leave', { method: 'POST' }).catch(() => {});
  location.href = '/who?next=' + encodeURIComponent(location.pathname + location.search);
}

// Upload files one after another, each with its own progress bar. urlFor(file) gives the address.
async function uploadAll(files, list, urlFor) {
  list.innerHTML = '';
  let ok = 0;
  for (const file of files) {
    const row = document.createElement('div');
    row.className = 'prog';
    row.innerHTML = `<span class="prog-name">${escapeHtml(file.name)}</span><span class="prog-bar"><i></i></span><span class="prog-state">Waiting</span>`;
    list.appendChild(row);
    const bar = row.querySelector('i');
    const state = row.querySelector('.prog-state');
    try {
      await new Promise((resolve, reject) => {
        const x = new XMLHttpRequest();
        x.open('PUT', withSide(urlFor(file)));
        x.upload.onprogress = (e) => {
          if (!e.lengthComputable) return;
          bar.style.transform = `scaleX(${e.loaded / e.total})`;
          state.textContent = Math.round((e.loaded / e.total) * 100) + '%';
        };
        x.onload = () => {
          let d = {};
          try { d = JSON.parse(x.responseText); } catch {}
          if (x.status >= 200 && x.status < 300) resolve(d);
          else reject(new Error(d.error || `Upload failed (${x.status})`));
        };
        x.onerror = () => reject(new Error('The connection was lost during the upload.'));
        x.send(file);
      });
      bar.style.transform = 'scaleX(1)';
      row.classList.add('ok');
      state.textContent = 'Added';
      ok += 1;
    } catch (err) {
      row.classList.add('bad');
      state.textContent = err.message;
    }
  }
  return ok;
}

function fileSize(bytes) {
  if (!bytes) return '';
  if (bytes < 1024 * 1024) return Math.max(1, Math.round(bytes / 1024)) + ' KB';
  return (bytes / 1024 / 1024).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0) + ' MB';
}

// Teachers: the "Add ..." form opens from a button, so the page starts with the content.
function setupUploadToggle(label) {
  const btn = document.getElementById('uploadToggle');
  const card = document.getElementById('uploadCard');
  btn.innerHTML = icon('plus') + `<span>${escapeHtml(label)}</span>`;
  btn.classList.remove('hidden');
  btn.addEventListener('click', () => {
    card.classList.toggle('hidden');
    btn.classList.toggle('open', !card.classList.contains('hidden'));
  });
}

// ---------------------------------------------------------------- Fold-away sections (Videos, Audio, Resources)
// Tap a heading to close or open the list under it. Which ones are closed is remembered on this device.
function readFolds(page) {
  return Store.getJSON('folds:' + page, {}, Store.isObject); // "null", a list or broken text gives {}
}
function makeFold(head, body, { page, key, open = true, count = null, remember = true }) {
  const saved = readFolds(page);
  const startOpen = remember && key in saved ? saved[key] : open;
  head.classList.add('fold-head');
  head.setAttribute('role', 'button');
  head.tabIndex = 0;
  head.insertAdjacentHTML('afterbegin', `<span class="fold-arrow">${icon('next')}</span>`);
  if (count !== null) {
    const title = head.querySelector('.fold-title');
    (title || head).insertAdjacentHTML(title ? 'afterend' : 'beforeend', `<span class="fold-count">${count}</span>`);
  }
  const set = (on, save) => {
    head.classList.toggle('closed', !on);
    head.setAttribute('aria-expanded', String(on));
    body.hidden = !on;
    if (save && remember) {
      const all = readFolds(page);
      all[key] = on;
      try { localStorage.setItem('folds:' + page, JSON.stringify(all)); } catch (e) { /* private mode */ }
    }
  };
  set(startOpen, false);
  head.addEventListener('click', (e) => { if (!e.target.closest('a, button')) set(body.hidden, true); });
  head.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); set(body.hidden, true); }
  });
  head.fold = set;
}

// "Open all" and "Close all" buttons, placed just above a list of fold-away sections.
function foldBar(list, which = '.fold-head') {
  let bar = list.previousElementSibling;
  if (!bar || !bar.classList.contains('fold-bar')) {
    bar = document.createElement('div');
    bar.className = 'fold-bar';
    bar.innerHTML = '<button class="chip" data-fold="open">Open all</button><button class="chip" data-fold="close">Close all</button>';
    list.before(bar);
    bar.addEventListener('click', (e) => {
      const b = e.target.closest('[data-fold]');
      if (!b) return;
      list.querySelectorAll(bar.dataset.which).forEach((h) => h.fold && h.fold(b.dataset.fold === 'open', true));
    });
  }
  bar.dataset.which = which;
  bar.hidden = list.querySelectorAll(which).length < 2;
}

// The log in and "Who's teaching?" pages have no Menu: the language button sits in the corner.
(function addCornerLanguageButton() {
  if (document.getElementById('menuBtn') || !document.body.classList.contains('login-page') || !window.currentLang) return;
  const ko = window.currentLang() === 'ko';
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'lang-btn corner no-translate';
  b.textContent = ko ? 'EN' : '한국어';
  b.addEventListener('click', () => {
    try { localStorage.setItem('lang', ko ? 'en' : 'ko'); } catch (e) { /* private mode */ }
    location.reload();
  });
  document.body.appendChild(b);
})();
