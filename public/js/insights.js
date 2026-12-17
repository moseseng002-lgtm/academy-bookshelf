// Library insights (Menu > Library insights on the bookshelf page): a small window with the books on
// this side by shelf and level, the books opened most in the last 7 days on this smartboard, how many
// books are pinned to Today's lesson, and a button to reset the usage history.
// Plain HTML and CSS bars (css/insights.css), no chart library. Load after common.js, ui.js and usage.js.
(function () {
  'use strict';

  ICONS.insights = '<path d="M4 20h16"/><path d="M7 16v-5M12 16V6M17 16v-8"/>';

  const MAX_ROWS = 6; // shelves shown as bars; the rest are added up under "Other shelves"
  const MAX_LEVELS = 12;
  const MAX_PINS = 9; // as in shelf.js

  const countBy = (list, key) => {
    const m = new Map();
    for (const b of list) { const k = key(b); m.set(k, (m.get(k) || 0) + 1); }
    return [...m].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  };

  function readPins() {
    const v = Store.getJSON('pinned-books', [], Store.isList);
    return v.filter((x) => typeof x === 'string');
  }

  // Horizontal bars: label, bar (width = share of the largest), value. The longest bar fills the track.
  function bars(rows, { label = (r) => r.name, href } = {}) {
    const max = Math.max(1, ...rows.map((r) => r.count));
    return `<ul class="ins-bars">${rows.map((r) => {
      const name = escapeHtml(label(r));
      const pct = Math.max(2, Math.round((r.count / max) * 100));
      const text = href ? `<a href="${escapeHtml(href(r))}">${name}</a>` : name;
      return `<li title="${name}: ${r.count}">
        <span class="ins-label">${text}</span>
        <span class="ins-track" aria-hidden="true"><span class="ins-bar" style="--w:${pct}%"></span></span>
        <span class="ins-value">${r.count}</span>
      </li>`;
    }).join('')}</ul>`;
  }

  function tile(value, label, extra = '') {
    return `<div class="ins-tile"><b>${escapeHtml(String(value))}</b><span>${escapeHtml(label)}</span>${extra}</div>`;
  }

  function draw(s, books) {
    const byId = new Map(books.map((b) => [b.id, b]));
    const pins = readPins().filter((id) => byId.has(id));
    const top = Usage.topOpened(Store, 7, 5).filter((x) => byId.has(x.id));
    const weekOpens = top.length ? Usage.topOpened(Store, 7, Infinity).filter((x) => byId.has(x.id)).reduce((n, x) => n + x.count, 0) : 0;

    let shelves = countBy(books, (b) => b.shelf || 'Books');
    if (shelves.length > MAX_ROWS) {
      const rest = shelves.slice(MAX_ROWS - 1);
      shelves = [...shelves.slice(0, MAX_ROWS - 1), { name: `Other shelves (${rest.length})`, count: rest.reduce((n, r) => n + r.count, 0) }];
    }
    const levels = countBy(books.filter((b) => b.level), (b) => b.level);
    const noLevel = books.filter((b) => !b.level).length;

    s.body.innerHTML = `
      <div class="ins-tiles">
        ${tile(books.length, books.length === 1 ? 'book' : 'books')}
        ${tile(countBy(books, (b) => b.shelf || 'Books').length, 'shelves')}
        ${tile(`${pins.length}/${MAX_PINS}`, 'pinned today', `<span class="ins-meter" aria-hidden="true"><span style="--w:${Math.round((pins.length / MAX_PINS) * 100)}%"></span></span>`)}
        ${tile(weekOpens, 'opens this week')}
      </div>

      <section class="ins-section">
        <h3>Books by shelf</h3>
        ${books.length ? bars(shelves) : '<p class="ins-empty">No books on this side yet.</p>'}
      </section>

      ${levels.length ? `<section class="ins-section">
        <h3>Books by level</h3>
        <ul class="ins-pills">
          ${levels.slice(0, MAX_LEVELS).map((l) => `<li><span>${escapeHtml(l.name)}</span><b>${l.count}</b></li>`).join('')}
          ${levels.length > MAX_LEVELS ? `<li class="ins-muted"><span>${levels.length - MAX_LEVELS} more levels</span></li>` : ''}
          ${noLevel ? `<li class="ins-muted"><span>No level</span><b>${noLevel}</b></li>` : ''}
        </ul>
      </section>` : ''}

      <section class="ins-section">
        <h3>Most opened <small>last 7 days, on this smartboard</small></h3>
        ${top.length
          ? bars(top, { label: (r) => byId.get(r.id).title, href: (r) => '/reader?book=' + encodeURIComponent(r.id) })
          : '<p class="ins-empty">No books opened in the last 7 days. Books you open will be counted here.</p>'}
      </section>

      <section class="ins-section ins-reset">
        <div class="ins-reset-row">
          <div>
            <h3>Usage history</h3>
            <p class="hint">Clears what this page counts. Your books stay as they are.</p>
          </div>
          <button class="btn secondary danger" type="button" data-reset>${icon('undo')}<span>Reset usage history</span></button>
        </div>
        <div class="ins-confirm hidden" role="group" aria-labelledby="insConfirmTitle">
          <p id="insConfirmTitle"><b>Reset usage history on this smartboard?</b></p>
          <ul>
            <li><b>Cleared:</b> the opening counts above, “Continue where you left off”, and the page each book was left on.</li>
            <li><b>Kept:</b> every book and its details, Today's lesson pins, drawings, notes, bookmarks and settings.</li>
          </ul>
          <div class="form-actions">
            <button class="btn danger confirm" type="button" data-yes>Yes, reset history</button>
            <button class="btn secondary" type="button" data-no>Cancel</button>
          </div>
        </div>
      </section>`;

    const resetBtn = s.body.querySelector('[data-reset]');
    const confirmBox = s.body.querySelector('.ins-confirm');
    const toggle = (open) => {
      confirmBox.classList.toggle('hidden', !open);
      resetBtn.classList.toggle('hidden', open);
      (open ? confirmBox.querySelector('[data-no]') : resetBtn).focus({ preventScroll: true });
      if (open) confirmBox.scrollIntoView({ block: 'nearest' });
    };
    resetBtn.addEventListener('click', () => toggle(true));
    confirmBox.querySelector('[data-no]').addEventListener('click', () => toggle(false));
    confirmBox.querySelector('[data-yes]').addEventListener('click', () => {
      const snapshot = Usage.resetHistory(Store);
      changed();
      draw(s, books);
      s.body.querySelector('[data-reset]').focus({ preventScroll: true });
      UI.notify('Usage history reset', {
        undo: () => {
          Usage.restore(Store, snapshot);
          changed();
          if (s.el.isConnected) draw(s, books);
        },
      });
    });
  }

  // The shelf redraws "Continue where you left off" and the page badges.
  const changed = () => document.dispatchEvent(new CustomEvent('usage-changed'));

  async function open() {
    const s = UI.sheet({ title: 'Library insights', side: false, body: '<div class="empty loading-state" role="status">Loading...</div>' });
    s.el.classList.add('insights');
    try {
      const data = await api('/api/books');
      draw(s, BookData.normalizeBooks(data.books));
    } catch (err) {
      s.body.innerHTML = `<p class="error">${escapeHtml(err.message)}</p>`;
    }
  }

  window.Insights = { open };
})();
