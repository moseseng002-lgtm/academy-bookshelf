// "Flip to inspect": a small Flip badge in the corner of each cover turns the book over in 3D to show
// its back cover: a short summary (the book.json "description", used as teacher notes), the series and
// level, the page you stopped on, a quick "Open book" button and "Flip back".
// Styles live in /css/flipcard.css.
//
// - The back cover is the exact size of the front cover and sits on top of it, so flipping never moves
//   anything (no layout shift). Only transform and opacity change.
// - The Flip badge and the back cover are next to the cover's link, not inside it: tapping the cover
//   still opens the book as before, and tapping the badge only turns the book over.
// - With "Reduce motion" the two sides cross-fade instead of spinning (flipcard.css).
// - The back cover is inert while it faces away, so the keyboard and screen readers skip it.

const FLIP_ICON = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12a8 8 0 0 1 13.7-5.6L20 8.5"/><path d="M20 4v4.5h-4.5"/><path d="M20 12a8 8 0 0 1-13.7 5.6L4 15.5"/><path d="M4 20v-4.5h4.5"/></svg>';
// How long the turn takes in flipcard.css (--flip-ms), plus a little, before the side facing away is hidden.
const FLIP_MS = 650;

/**
 * Add the Flip badge and the back cover to a shelf card.
 * @param {HTMLElement} card  the .book-card
 * @param {Object} b          the book
 * @param {Object} opts
 * @param {string} opts.href         where "Open book" goes (the same place as the cover)
 * @param {string} opts.action       "Open book" or "Continue"
 * @param {string} opts.badgesHtml   the level / series / page badges, already escaped
 */
export function addFlip(card, b, { href, action = 'Open book', badgesHtml = '' } = {}) {
  const title = escapeHtml(b.title);
  const notes = b.description
    || (b.tags && b.tags.length ? `Topics: ${b.tags.join(', ')}.` : '')
    || b.subtitle
    || 'No summary yet. Add a "description" to this book\'s book.json to show teacher notes here.';
  const layer = document.createElement('div');
  layer.className = 'flip-layer';
  layer.innerHTML = `
    <section class="flip-back" aria-label="Back cover: ${title}" style="${b.color ? `--c:${escapeHtml(b.color)}` : ''}" inert aria-hidden="true">
      <div class="flip-head">
        <h3 class="flip-title">${title}</h3>
        ${badgesHtml ? `<div class="book-badges">${badgesHtml}</div>` : ''}
      </div>
      <p class="flip-notes${b.description ? '' : ' no-notes'}">${escapeHtml(notes)}</p>
      <div class="flip-actions">
        <a class="btn small flip-open" href="${escapeHtml(href)}"><span class="ic-fill">${icon('play')}</span><span>${escapeHtml(action)}</span></a>
        <button class="btn ghost small flip-return" type="button">${FLIP_ICON}<span>Flip back</span></button>
      </div>
    </section>
    <button class="flip-toggle" type="button" aria-pressed="false" title="Flip: see the back cover" aria-label="Flip to see the back cover: ${title}">${FLIP_ICON}<span>Flip</span></button>`;
  const link = card.querySelector('.book-link');
  (link || card.firstElementChild).after(layer);

  const toggle = layer.querySelector('.flip-toggle');
  const back = layer.querySelector('.flip-back');
  toggle.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    flip(card, true, { focus: true });
  });
  layer.querySelector('.flip-return').addEventListener('click', (e) => {
    e.stopPropagation();
    flip(card, false, { focus: true });
  });
  layer.querySelector('.flip-open').addEventListener('click', (e) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.button) return;
    card.classList.add('opening');
  });
  // Escape on the back cover turns the book back over (and stops there, so it doesn't also clear the search).
  back.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    flip(card, false, { focus: true });
  });
  return layer;
}

/** Is this card showing its back cover? */
export const isFlipped = (card) => Boolean(card && card.classList.contains('flipped'));

/**
 * Turn a card over (on = true shows the back cover). With focus, the keyboard follows:
 * to "Open book" on the back, or to the Flip badge on the front.
 */
export function flip(card, on = !isFlipped(card), { focus = false } = {}) {
  const layer = card && card.querySelector(':scope > .flip-layer');
  if (!layer || isFlipped(card) === on) return;
  const back = layer.querySelector('.flip-back');
  const toggle = layer.querySelector('.flip-toggle');
  card.classList.toggle('flipped', on);
  // "flipping" keeps the slower turn (and stops the mouse tilt) until the turn is over.
  card.classList.add('flipping');
  clearTimeout(card._flipTimer);
  card._flipTimer = setTimeout(() => card.classList.remove('flipping'), FLIP_MS);
  back.toggleAttribute('inert', !on);
  back.setAttribute('aria-hidden', String(!on));
  toggle.setAttribute('aria-pressed', String(on));
  // The front's link and buttons are out of reach while the back faces up.
  card.querySelectorAll(':scope > .book-link, :scope > .book-info, :scope > .book-pin').forEach((el) => {
    if (on) { el.setAttribute('tabindex', '-1'); el.setAttribute('aria-hidden', 'true'); }
    else { el.removeAttribute('tabindex'); el.removeAttribute('aria-hidden'); }
  });
  if (focus) (on ? back.querySelector('.flip-open') : toggle).focus({ preventScroll: true });
  card.dispatchEvent(new CustomEvent('book-flip', { bubbles: true, detail: { id: card.dataset.book, flipped: on } }));
}

/** Turn every card under root back to its front (for example when switching to the list). */
export function flipAllBack(root) {
  root.querySelectorAll('.book-card.flipped').forEach((c) => flip(c, false));
}
