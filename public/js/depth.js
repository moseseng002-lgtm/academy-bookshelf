// Depth for book covers: an ambient glow behind the cover, and a gentle tilt that follows the mouse.
// Styles live in /css/depth.css. Everything here is extra polish: if any of it is unavailable the
// covers simply look and work as before.

const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
// Tilt only with a real mouse or pen. Smartboards and tablets (touch, no hover) never tilt.
const finePointer = matchMedia('(hover: hover) and (pointer: fine)');

// The glow layer. Put it just before a .book-cover, inside a positioned parent.
export const GLOW_HTML = '<span class="cover-glow" aria-hidden="true"></span>';

// A url() for CSS that is safe for any path or data: URL.
export const cssUrl = (src) => `url("${String(src).replace(/["\\\n\r]/g, (c) => '\\' + c.charCodeAt(0).toString(16) + ' ')}")`;

// Keeps the glow behind a cover in step with the cover's picture.
// - The glow only uses the picture once the <img> has loaded, so a missing or blocked picture never
//   adds a second failed request; until then (or for good) the glow is the book's colour.
// - The glow is a blurred CSS background, not a canvas read of the pixels, so cross-origin
//   pictures never cause "tainted canvas" errors.
// - If the picture fails, the broken image is swapped for the title placeholder, and onFail runs
//   (the shelf uses it to draw page 1 of the PDF instead).
// Pictures added later (a drawn page 1) are picked up too, since load/error are listened for on the cover.
export function wireCoverGlow(cover, { title = '', onFail } = {}) {
  if (!cover) return;
  const glow = cover.parentElement && cover.parentElement.querySelector(':scope > .cover-glow');
  const use = (img) => {
    const src = img.currentSrc || img.src;
    if (glow && src) glow.style.setProperty('--glow-img', cssUrl(src));
  };
  let failedOnce = false;
  const fail = (img) => {
    if (!img.isConnected) return;
    if (glow) glow.style.removeProperty('--glow-img');
    const ph = document.createElement('div');
    ph.className = 'placeholder';
    ph.textContent = title;
    img.replaceWith(ph);
    // Only one fallback attempt, so a drawn page 1 that also fails can't loop.
    if (onFail && !failedOnce) { failedOnce = true; onFail(); }
  };
  cover.addEventListener('load', (e) => { if (e.target.tagName === 'IMG') use(e.target); }, true);
  cover.addEventListener('error', (e) => { if (e.target.tagName === 'IMG') fail(e.target); }, true);
  // A picture that was already in the browser's cache may have finished before we started listening.
  const img = cover.querySelector('img');
  if (img && img.complete) {
    if (img.naturalWidth) use(img);
    else if (img.getAttribute('src')) fail(img);
  }
}

// Pointer tilt for the cards inside root (one listener for the whole shelf).
// Sets --tilt-x / --tilt-y (degrees) and --sheen-x / --sheen-y (where the light falls) on the card
// under the mouse and adds the .tilting class; depth.css turns those into the 3D transform.
// Skipped for touch, for "Reduce motion", and in the list view.
export function enableTilt(root, { selector = '.book-card', max = 6, skip = () => false } = {}) {
  let card = null;
  let frame = 0;
  let px = 0;
  let py = 0;

  const reset = () => {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    if (!card) return;
    card.classList.remove('tilting');
    for (const p of ['--tilt-x', '--tilt-y', '--sheen-x', '--sheen-y']) card.style.removeProperty(p);
    card = null;
  };

  const paint = () => {
    frame = 0;
    if (!card || !card.isConnected) { card = null; return; }
    const link = card.querySelector('.book-link');
    const cover = card.querySelector('.book-cover');
    if (!link || !cover) return;
    // Measure the untransformed link and the cover's layout size, so the tilt itself never
    // changes the numbers (no jitter).
    const r = link.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (px - r.left) / (cover.offsetWidth || 1)));
    const y = Math.min(1, Math.max(0, (py - r.top) / (cover.offsetHeight || 1)));
    card.style.setProperty('--tilt-x', ((0.5 - y) * 2 * max).toFixed(2) + 'deg');
    card.style.setProperty('--tilt-y', ((x - 0.5) * 2 * max).toFixed(2) + 'deg');
    card.style.setProperty('--sheen-x', (x * 100).toFixed(1) + '%');
    card.style.setProperty('--sheen-y', (y * 100).toFixed(1) + '%');
    card.classList.add('tilting');
  };

  root.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch' || !finePointer.matches || reduceMotion.matches || skip(e)) { reset(); return; }
    const next = e.target.closest(selector);
    if (next !== card) reset();
    card = next;
    if (!card) return;
    px = e.clientX;
    py = e.clientY;
    if (!frame) frame = requestAnimationFrame(paint);
  }, { passive: true });
  root.addEventListener('pointerleave', reset);
  root.addEventListener('pointerdown', reset);
  // Turning on "Reduce motion" while the page is open stops the tilt straight away.
  reduceMotion.addEventListener?.('change', reset);
  return reset;
}
