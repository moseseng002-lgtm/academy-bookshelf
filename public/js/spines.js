// Spine view: every book stands on the shelf as a narrow spine, like a real bookcase.
// - Each spine gets a slightly different height and width (from its title length and id, so a book
//   always looks the same), its title running down the spine, and a colour from its series.
// - With a mouse or the keyboard, the spine slides out a little and a card floats above it with the
//   cover and the full title. A tap or click opens the book's details drawer (shelf.js does that).
// Styles live in /css/spines.css. The spine is drawn inside every book card, so search, pins, the
// keyboard and the card cache all keep working; CSS only shows it in this view.

// The toolbar and Display icon: three spines of different heights, one leaning.
export const SPINE_ICON = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="4" height="15" rx="1"/><rect x="9" y="3" width="4" height="17" rx="1"/><path d="M15.2 7.6l3.8-1 3.2 12.6-3.8 1z"/><path d="M2 21h20"/></svg>';

// A small, stable number for a piece of text (FNV-1a), so the same book always gets the same look.
function hash(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// How a spine looks. Exported for the tests of the numbers, kept free of the page.
//  - height: 86% to 100% of the shelf's spine height (a small, controlled variation)
//  - width: thicker for longer titles, so the title fits, between 38 and 62 pixels
//  - colour: one cloth colour per series (shelf), so a course reads as a run of matching books; each
//    book shifts the hue a little, and the level makes it a little lighter or darker.
// Cloth colours that look like real hardbacks and keep white titles readable: [hue, saturation %].
const CLOTH = [[218, 48], [352, 50], [152, 34], [184, 46], [36, 58], [276, 30], [14, 56], [204, 24], [96, 30], [328, 36], [242, 34], [168, 28]];
export function spineLook(b) {
  const id = String(b.id || b.title || '');
  const title = String(b.title || '');
  const h = hash(id);
  const [hue, sat] = CLOTH[hash(String(b.shelf || '')) % CLOTH.length];
  const levelShift = (hash(String(b.level || '')) % 5) - 2; // -2..2
  return {
    height: 0.86 + ((h % 1000) / 1000) * 0.14,
    width: Math.round(Math.min(62, Math.max(38, 34 + title.length * 0.75 + (h >>> 10) % 5))),
    hue: (hue + ((h >>> 4) % 13) - 6 + 360) % 360,
    sat,
    light: 31 + levelShift * 2.5,
    band: (h >>> 7) % 3, // which of three gentle band styles at the top and bottom
  };
}

// A short label for the foot of the spine: "Level 2" -> "L2", "Starter" -> "Start", "BC1" -> "BC1".
export function spineTag(level) {
  const text = String(level || '').trim();
  if (!text) return '';
  const m = text.match(/^(?:level|lv\.?|lvl\.?)\s*(\w+)$/i);
  if (m) return ('L' + m[1]).slice(0, 5);
  return [...text].slice(0, 5).join('');
}

// The spine's HTML, put inside the card's link (hidden by CSS outside the spine view).
export function spineHTML(b, esc) {
  const s = spineLook(b);
  const style = [
    `--spine-h:${s.height.toFixed(3)}`,
    `--spine-w:${s.width}px`,
    `--spine-hue:${s.hue}`,
    `--spine-s:${s.sat}%`,
    `--spine-l:${s.light}%`,
    b.color ? `--spine-c:${esc(b.color)}` : '',
  ].filter(Boolean).join(';');
  const tag = spineTag(b.level);
  return `<span class="book-spine band-${s.band}${b.color ? ' own-colour' : ''}" style="${style}" aria-hidden="true">
      <span class="spine-title">${esc(b.title)}</span>
      ${tag ? `<span class="spine-tag">${esc(tag)}</span>` : ''}
    </span>`;
}

// The floating card above a spine (one for the whole page, moved from spine to spine).
// Shown for a mouse hover and for keyboard focus; never for touch, where a tap opens the drawer.
// opts.isOn(): whether the spine view is showing. opts.bookOf(card): the book for a card.
// opts.coverOf(book): a picture address for the cover ('' when there is none yet).
// opts.extra(book): a short line under the title (the page you stopped on, for example).
export function enableSpinePreview(root, { isOn, bookOf, coverOf, extra, esc }) {
  const tip = document.createElement('div');
  tip.className = 'spine-preview';
  tip.setAttribute('role', 'tooltip');
  tip.id = 'spine-preview';
  tip.hidden = true;
  document.body.appendChild(tip);
  let card = null;
  let hideTimer = 0;
  const hover = matchMedia('(hover: hover)');

  function show(next) {
    clearTimeout(hideTimer);
    if (!isOn() || !next || !next.isConnected) return hide(true);
    const b = bookOf(next);
    if (!b) return hide(true);
    if (card && card !== next) card.classList.remove('pulled');
    card = next;
    card.classList.add('pulled');
    const link = card.querySelector('.book-link');
    if (link) link.setAttribute('aria-describedby', tip.id);
    const src = coverOf(b);
    const more = extra(b);
    // The placeholder cover takes the spine's own colour
    const spine = card.querySelector('.book-spine');
    if (spine) tip.style.setProperty('--sp-bg', getComputedStyle(spine).getPropertyValue('--spine-bg'));
    tip.innerHTML = `
      <span class="sp-cover">${src ? `<img src="${esc(src)}" alt="" decoding="async">` : `<span class="sp-placeholder">${esc(b.title)}</span>`}</span>
      <span class="sp-text">
        <b>${esc(b.title)}</b>
        ${b.subtitle ? `<span class="sp-sub">${esc(b.subtitle)}</span>` : ''}
        <span class="sp-meta">${esc([b.level, b.shelf].filter(Boolean).join(' · '))}</span>
        ${more ? `<span class="sp-extra">${esc(more)}</span>` : ''}
        <span class="sp-hint">Click or press Enter for details</span>
      </span>`;
    const img = tip.querySelector('img');
    if (img) img.addEventListener('error', () => { img.replaceWith(Object.assign(document.createElement('span'), { className: 'sp-placeholder', textContent: b.title })); }, { once: true });
    tip.hidden = false;
    place();
    requestAnimationFrame(() => tip.classList.add('on'));
  }

  // Above the spine, centred on it, kept inside the window (below it when there is no room above).
  function place() {
    if (!card || tip.hidden) return;
    const spine = card.querySelector('.book-spine') || card;
    const r = spine.getBoundingClientRect();
    const w = tip.offsetWidth;
    const h = tip.offsetHeight;
    const gap = 14;
    // Keep clear of the top bar and the sticky shelf toolbar when they cover the top of the window.
    let ceiling = 8;
    for (const el of document.querySelectorAll('.topbar, .shelf-toolbar')) {
      const box = el.getBoundingClientRect();
      if (box.height && box.bottom <= r.top) ceiling = Math.max(ceiling, box.bottom + 8);
    }
    const above = r.top - h - gap - 12;
    const top = above >= ceiling ? above : Math.min(innerHeight - h - 8, r.bottom + gap);
    const left = Math.min(innerWidth - w - 8, Math.max(8, r.left + r.width / 2 - w / 2));
    tip.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
    tip.classList.toggle('below', top > r.top);
  }

  function hide(now) {
    clearTimeout(hideTimer);
    const done = () => {
      tip.classList.remove('on');
      tip.hidden = true;
      if (card) {
        card.classList.remove('pulled');
        const link = card.querySelector('.book-link');
        if (link) link.removeAttribute('aria-describedby');
      }
      card = null;
    };
    if (now) done(); else hideTimer = setTimeout(done, 60);
  }

  root.addEventListener('pointerover', (e) => {
    if (e.pointerType === 'touch' || !hover.matches || !isOn()) return;
    const next = e.target.closest('.book-card');
    if (next && root.contains(next) && next !== card) show(next);
  });
  root.addEventListener('pointerout', (e) => {
    if (e.pointerType === 'touch' || !card) return;
    const to = e.relatedTarget && e.relatedTarget.closest && e.relatedTarget.closest('.book-card');
    if (to !== card) hide();
  });
  // Keyboard: arrows, Tab and "/" move focus; the card follows the focused spine.
  root.addEventListener('focusin', (e) => {
    if (!isOn()) return;
    const link = e.target.closest('.book-link');
    if (link && link.matches(':focus-visible')) show(link.closest('.book-card'));
  });
  root.addEventListener('focusout', (e) => {
    if (!card || (e.relatedTarget && card.contains(e.relatedTarget))) return;
    hide(true);
  });
  // A tap, a click, or a drawer opening: the card gets out of the way.
  root.addEventListener('pointerdown', () => hide(true));
  // Scrolling (also the smooth scroll after an arrow key) carries the card along with its spine.
  let frame = 0;
  addEventListener('scroll', () => { if (card && !frame) frame = requestAnimationFrame(() => { frame = 0; place(); }); }, { passive: true, capture: true });
  addEventListener('resize', () => hide(true));
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && card) hide(true); }, true);
  return () => hide(true);
}
