// The Spotlight banner at the top of the bookshelf: one book at a time, big, on a softly blurred and
// darkened copy of its own cover, with its title, series and level, a two-line teaser and one clear
// "Continue" / "Open book" button. Arrows and dots move between the books, Pause / Play stops the
// slideshow (it never moves on while it is paused), and Collapse shrinks it to a thin bar.
// Styles live in /css/spotlight.css. shelf.js decides which books are shown (see spotlightSlides there).
//
// Kept steady for smartboards:
// - Every slide sits in the same fixed-size box and only fades (opacity / transform), so changing
//   slides never moves the shelf below (no layout shift).
// - The blurred backdrop uses the cover only after the picture has loaded, so a missing or blocked
//   picture never adds a second failed request; until then (or for good) it is a gradient of the book's colour.
// - Only the backdrop of the slide that shows is painted (the others are visibility: hidden).
import { GLOW_HTML, wireCoverGlow, cssUrl } from '/js/depth.js';

const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const COLLAPSE_KEY = 'spotlight-collapsed'; // '1' when shrunk to the thin bar (read by index.html too)
const PAUSE_KEY = 'spotlight-paused'; // '1' paused, '0' playing; none yet: playing, unless Reduce motion is on
const SHOWN_KEY = 'spotlight-shown'; // '1' / '0': whether the banner showed last time, so index.html can keep room for it
const ADVANCE_MS = 9000;

const store = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch {} },
};

const ICON = {
  collapse: '<path d="M6 15l6-6 6 6"/>',
  expand: '<path d="M6 9l6 6 6-6"/>',
};
const svg = (paths) => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${paths}</svg>`;

/**
 * Make the banner inside host (the #recent-wrap element).
 * @param {HTMLElement} host
 * @param {Object} opts
 * @param {(cover: HTMLElement, book: Object) => void} opts.decorateCover  draws a missing cover (page 1 of the PDF)
 * @param {(book: Object) => void} opts.onDetails  opens the book's details drawer
 * @returns {{ render(slides: Array, extra?: { greeting?: string }): void, destroy(): void }}
 *   A slide is { book, href, kicker, action, kind }.
 */
export function createSpotlight(host, { decorateCover, onDetails } = {}) {
  let slides = [];
  let index = 0;
  let timer = 0;
  let section = null;
  // Reasons to hold still besides the Pause button: the mouse is over it, the keyboard is in it, the tab is hidden.
  let hovering = false;
  let focused = false;

  const userPaused = () => {
    const v = store.get(PAUSE_KEY);
    return v == null ? reduceMotion.matches : v === '1';
  };
  const collapsed = () => store.get(COLLAPSE_KEY) === '1';

  function stop() {
    clearTimeout(timer);
    timer = 0;
  }
  function schedule() {
    stop();
    if (!section || slides.length < 2 || userPaused() || collapsed() || hovering || focused || document.hidden) return;
    timer = setTimeout(() => go(index + 1, { auto: true }), ADVANCE_MS);
  }

  function go(i, { auto = false, focusDot = false } = {}) {
    if (!section || !slides.length) return;
    const n = slides.length;
    const next = ((i % n) + n) % n;
    const prev = index;
    index = next;
    paintActive(prev !== next ? (next > prev || (prev === n - 1 && next === 0 && n > 2) ? 1 : -1) : 0);
    if (focusDot) section.querySelectorAll('.spot-dot')[index]?.focus({ preventScroll: true });
    // Read the new book aloud for screen readers only when someone moved it, never on the timer.
    section.querySelector('.spot-stage').setAttribute('aria-live', auto ? 'off' : 'polite');
    host.dispatchEvent(new CustomEvent('spotlight-change', { bubbles: true, detail: { id: slides[index].book.id, index, auto } }));
    schedule();
  }

  function paintActive(dir) {
    section.style.setProperty('--dir', dir || 1);
    section.querySelectorAll('.spot-slide').forEach((el, i) => {
      const on = i === index;
      el.classList.toggle('active', on);
      el.toggleAttribute('inert', !on);
      el.setAttribute('aria-hidden', String(!on));
    });
    section.querySelectorAll('.spot-bg').forEach((el, i) => el.classList.toggle('active', i === index));
    section.querySelectorAll('.spot-dot').forEach((el, i) => {
      el.setAttribute('aria-current', i === index ? 'true' : 'false');
      el.tabIndex = i === index ? 0 : -1;
    });
    paintMini();
  }

  // The thin bar shows the book that is on the big banner.
  function paintMini() {
    const s = slides[index];
    const mini = section.querySelector('.spot-mini');
    if (!s || !mini) return;
    mini.querySelector('.spot-mini-title').textContent = s.book.title;
    mini.querySelector('.spot-mini-kicker').textContent = s.kicker;
    const go = mini.querySelector('.spot-mini-launch');
    go.href = s.href;
    go.querySelector('span:last-child').textContent = s.action;
  }

  function paintPause() {
    const btn = section.querySelector('.spot-play');
    if (!btn) return;
    const paused = userPaused();
    btn.setAttribute('aria-pressed', String(paused));
    btn.setAttribute('aria-label', paused ? 'Play the slideshow' : 'Pause the slideshow');
    btn.title = paused ? 'Play: move on every few seconds' : 'Pause: stay on this book';
    btn.innerHTML = icon(paused ? 'play' : 'pause');
  }

  function paintCollapsed() {
    const on = collapsed();
    section.classList.toggle('collapsed', on);
    const btn = section.querySelector('.spot-collapse');
    btn.setAttribute('aria-expanded', String(!on));
    btn.setAttribute('aria-label', on ? 'Show the spotlight' : 'Make the spotlight smaller');
    btn.title = on ? 'Show the spotlight' : 'Make the spotlight smaller';
    btn.innerHTML = svg(on ? ICON.expand : ICON.collapse);
    // The big banner's buttons are out of reach while it is shrunk, and the other way round.
    section.querySelector('.spot-body').toggleAttribute('inert', on);
    section.querySelector('.spot-mini').toggleAttribute('inert', !on);
  }

  let greetingText = '';
  function slideHTML(s, i) {
    const b = s.book;
    const color = b.color ? `--c:${escapeHtml(b.color)}` : '';
    const teaser = b.description || b.subtitle || [b.shelf, b.level].filter(Boolean).join(' · ');
    return `
      <article class="spot-slide" role="group" aria-roledescription="slide" aria-label="${escapeHtml(`${i + 1} of ${slides.length}: ${b.title}`)}" data-book="${escapeHtml(b.id)}">
        <a class="spot-cover-link" href="${escapeHtml(s.href)}" tabindex="-1" aria-hidden="true">
          <span class="cover-stage glow" style="${color}">
            ${GLOW_HTML}
            <span class="spot-cover book-cover">
              ${b.coverUrl ? `<img src="${escapeHtml(b.coverUrl)}" alt="" decoding="async"${i === 0 ? ' fetchpriority="high"' : ''}>` : `<span class="placeholder">${escapeHtml(b.title)}</span>`}
            </span>
          </span>
        </a>
        <div class="spot-text">
          ${greetingText ? `<p class="spot-greeting">${escapeHtml(greetingText)}</p>` : ''}
          <p class="spot-kicker">${escapeHtml(s.kicker)}</p>
          <h2 class="spot-title">${escapeHtml(b.title)}</h2>
          <div class="spot-badges">
            ${b.shelf ? `<span class="spot-pill">${escapeHtml(b.shelf)}</span>` : ''}
            ${b.level ? `<span class="spot-pill level">${escapeHtml(b.level)}</span>` : ''}
          </div>
          ${teaser ? `<p class="spot-teaser">${escapeHtml(teaser)}</p>` : ''}
          <div class="spot-actions">
            <a class="btn spot-launch" href="${escapeHtml(s.href)}"><span class="ic-fill">${icon('play')}</span><span>${escapeHtml(s.action)}</span></a>
            <button class="btn spot-details" type="button" aria-label="${escapeHtml(`Details: ${b.title}`)}">${icon('info')}<span>Details</span></button>
          </div>
        </div>
      </article>`;
  }

  function render(list, { greeting = '' } = {}) {
    const keep = slides[index] && slides[index].book.id;
    greetingText = greeting;
    slides = Array.isArray(list) ? list.filter((s) => s && s.book) : [];
    stop();
    store.set(SHOWN_KEY, slides.length ? '1' : '0');
    if (!slides.length) { section = null; return false; }
    const found = slides.findIndex((s) => s.book.id === keep);
    index = found >= 0 ? found : 0;
    const many = slides.length > 1;

    section = document.createElement('section');
    section.className = 'spotlight' + (many ? '' : ' single');
    section.setAttribute('aria-roledescription', 'carousel');
    section.setAttribute('aria-label', 'Spotlight');
    section.innerHTML = `
      <div class="spot-backdrops" aria-hidden="true">
        ${slides.map((s) => `<div class="spot-bg" style="${s.book.color ? `--c:${escapeHtml(s.book.color)}` : ''}"></div>`).join('')}
        <div class="spot-tint"></div>
      </div>
      <div class="spot-body">
        <div class="spot-stage" aria-live="off">${slides.map(slideHTML).join('')}</div>
      </div>
      <div class="spot-mini">
        <span class="spot-mini-text"><small class="spot-mini-kicker"></small><b class="spot-mini-title"></b></span>
        <a class="btn small spot-mini-launch" href="#"><span class="ic-fill">${icon('play')}</span><span></span></a>
      </div>
      <div class="spot-controls">
        ${many ? `
          <button class="spot-btn spot-prev" type="button" aria-label="Previous book" title="Previous book">${icon('back')}</button>
          <div class="spot-dots" role="group" aria-label="Choose a book">
            ${slides.map((s, i) => `<button class="spot-dot" type="button" aria-label="${escapeHtml(`Book ${i + 1}: ${s.book.title}`)}"></button>`).join('')}
          </div>
          <button class="spot-btn spot-next" type="button" aria-label="Next book" title="Next book">${icon('next')}</button>
          <button class="spot-btn spot-play" type="button"></button>` : ''}
        <button class="spot-btn spot-collapse" type="button" aria-controls="spotlight-body"></button>
      </div>`;
    section.querySelector('.spot-body').id = 'spotlight-body';

    // Covers: the glow behind the cover, page 1 of the PDF when there is no picture, and the backdrop
    // once the picture has loaded (also a drawn page 1, which arrives later).
    section.querySelectorAll('.spot-slide').forEach((el, i) => {
      const b = slides[i].book;
      const cover = el.querySelector('.spot-cover');
      const bg = section.querySelectorAll('.spot-bg')[i];
      const useImg = (img) => {
        const src = img.currentSrc || img.src;
        if (src) bg.style.setProperty('--spot-img', cssUrl(src));
      };
      cover.addEventListener('load', (e) => { if (e.target.tagName === 'IMG') useImg(e.target); }, true);
      cover.addEventListener('error', (e) => { if (e.target.tagName === 'IMG') bg.style.removeProperty('--spot-img'); }, true);
      wireCoverGlow(cover, { title: b.title, onFail: () => decorateCover && decorateCover(cover, b, true) });
      const img = cover.querySelector('img');
      if (img && img.complete && img.naturalWidth) useImg(img);
      if (!b.coverUrl && decorateCover) decorateCover(cover, b, false);
      el.querySelector('.spot-details').addEventListener('click', () => onDetails && onDetails(b));
      el.querySelectorAll('a').forEach((a) => a.addEventListener('click', (e) => {
        if (e.ctrlKey || e.metaKey || e.shiftKey || e.button) return;
        section.classList.add('launching');
      }));
    });

    const on = (sel, fn) => { const el = section.querySelector(sel); if (el) el.addEventListener('click', fn); };
    on('.spot-prev', () => go(index - 1));
    on('.spot-next', () => go(index + 1));
    on('.spot-play', () => {
      store.set(PAUSE_KEY, userPaused() ? '0' : '1');
      paintPause();
      // Pressing Play moves on straight away, so it is clear that it worked.
      if (!userPaused()) go(index + 1, { auto: true }); else stop();
    });
    on('.spot-collapse', () => {
      store.set(COLLAPSE_KEY, collapsed() ? null : '1');
      paintCollapsed();
      schedule();
    });
    section.querySelectorAll('.spot-dot').forEach((d, i) => d.addEventListener('click', () => go(i)));
    // Arrow keys on the dots and arrows (a "roving" group: one Tab stop for all the dots).
    section.querySelector('.spot-controls').addEventListener('keydown', (e) => {
      if (!many || e.ctrlKey || e.metaKey || e.altKey) return;
      if (!e.target.closest('.spot-dot, .spot-prev, .spot-next')) return;
      const onDot = Boolean(e.target.closest('.spot-dot'));
      if (e.key === 'ArrowLeft') go(index - 1, { focusDot: onDot });
      else if (e.key === 'ArrowRight') go(index + 1, { focusDot: onDot });
      else if (e.key === 'Home') go(0, { focusDot: onDot });
      else if (e.key === 'End') go(slides.length - 1, { focusDot: onDot });
      else return;
      e.preventDefault();
      e.stopPropagation();
    });
    // Hold still while someone is pointing at it or using it with the keyboard.
    section.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') { hovering = true; stop(); } });
    section.addEventListener('pointerleave', () => { hovering = false; schedule(); });
    section.addEventListener('focusin', () => { focused = true; stop(); });
    section.addEventListener('focusout', (e) => { if (!section.contains(e.relatedTarget)) { focused = false; schedule(); } });

    host.innerHTML = '';
    host.appendChild(section);
    paintActive(0);
    paintPause();
    paintCollapsed();
    schedule();
    return true;
  }

  document.addEventListener('visibilitychange', () => (document.hidden ? stop() : schedule()));
  // Turning on Reduce motion while the page is open stops the slideshow (unless Play was chosen on purpose).
  reduceMotion.addEventListener?.('change', () => { if (section) { paintPause(); schedule(); } });
  // Another tab collapsed / paused it.
  addEventListener('storage', (e) => {
    if (!section) return;
    if (e.key === COLLAPSE_KEY) { paintCollapsed(); schedule(); }
    if (e.key === PAUSE_KEY) { paintPause(); schedule(); }
  });

  return {
    render,
    current: () => (slides[index] ? slides[index].book : null),
    destroy() { stop(); section = null; },
  };
}
