// The book reader with smartboard tools.
//
// How it works, in short:
//  - PDF.js draws each PDF page onto a <canvas>.
//  - On top of each page there is a layer with the play buttons (hotspots) and answers
//    from book.json, placed using percentages so they stay in place at any zoom.
//  - On top of that is a see-through "ink" canvas for the pen and highlighter.
//    Drawings are saved in this browser, per book and page.
import * as pdfjsLib from '/vendor/pdfjs/pdf.min.mjs';

pdfjsLib.GlobalWorkerOptions.workerSrc = '/vendor/pdfjs/pdf.worker.min.mjs';

const $ = (id) => document.getElementById(id);
const reader = $('reader');
const stage = $('stage');
const spreadEl = $('spread');

const PEN_COLORS = ['#e53935', '#1e66f5', '#2e9e4f', '#111111', '#ffffff'];
const MARKER_COLORS = ['#ffe14d', '#7cf08f', '#ff8fc8', '#7fd0ff'];
const SIZES = { pen: [0.002, 0.004, 0.008], marker: [0.012, 0.022, 0.035] };

const params = new URLSearchParams(location.search);
const bookId = params.get('book');

const state = {
  book: null,
  role: 'student',
  pdf: null,
  numPages: 0,
  page: 1,
  spread: true,
  zoom: 1,
  tool: 'hand',
  color: { pen: PEN_COLORS[0], marker: MARKER_COLORS[0] },
  size: { pen: 1, marker: 1 },
  showAnswers: false,
  bar: Store.getChoice('bar-side', ['bottom', 'left', 'right']), // an unknown value gives 'bottom'
  pageViews: [], // what is on screen now
  baseSizes: {}, // page number -> {width, height} at scale 1
  renderId: 0,
};
const undoStack = [];
if (Store.get('typing-boxes') === '0') reader.classList.add('no-boxes');

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------
async function start() {
  if (!bookId) { location.href = '/'; return; }
  let data;
  try {
    data = await api('/api/books/' + encodeURIComponent(bookId));
  } catch (err) {
    $('loading').classList.remove('loading-state');
    showLoadError($('loading'), err);
    return;
  }
  state.book = data.book;
  state.role = data.role;
  countOpen();
  document.title = `${data.book.title} - ${data.siteName}`;
  $('title').textContent = data.book.title;
  if (data.book.problem) showToast(escapeHtml(data.book.problem), 8000);

  const savedSpread = Store.getChoice('spread:' + bookId, ['1', '0'], null);
  state.spread = savedSpread != null ? savedSpread === '1' : (data.book.spread && window.innerWidth > window.innerHeight);

  try {
    state.pdf = await pdfjsLib.getDocument({
      url: data.book.pdfUrl,
      cMapUrl: '/vendor/pdfjs/cmaps/',
      cMapPacked: true,
      standardFontDataUrl: '/vendor/pdfjs/standard_fonts/',
      wasmUrl: '/vendor/pdfjs/wasm/',
    }).promise;
  } catch (err) {
    $('loading').classList.remove('loading-state');
    showLoadError($('loading'), connection.isDown() ? Object.assign(new Error(connection.OFFLINE_MSG), { offline: true }) : new Error('Could not open the PDF: ' + err.message));
    return;
  }
  state.numPages = state.pdf.numPages;
  $('pageCount').textContent = '/ ' + labelFor(state.numPages);
  const last = Number(Store.get('last:' + bookId)); // broken text gives NaN, then the start page; clampPage keeps it in the book
  state.page = clampPage(Number(params.get('page')) || last || data.book.startPage || 1);
  buildToolbar();
  setupSwitch();
  api('/api/books').then((d) => buildReaderMenu(Boolean(d.canManage))).catch(() => buildReaderMenu(false));
  setBarSide(state.bar);
  $('loading').classList.add('hidden');
  await show(state.page);
}

// ---------------------------------------------------------------------------
// Pages
// ---------------------------------------------------------------------------
const offset = () => Number(state.book.pageOffset) || 0;
const labelFor = (pdfPage) => String(pdfPage - offset());
const clampPage = (p) => Math.min(Math.max(1, Math.round(p) || 1), state.numPages);

// Which pages are on screen for a given page. With two pages, page 1 (the cover) is alone.
function pagesFor(p) {
  if (!state.spread || p === 1) return [p];
  const left = p % 2 === 0 ? p : p - 1;
  return left + 1 <= state.numPages ? [left, left + 1] : [left];
}

async function baseSize(n) {
  if (!state.baseSizes[n]) {
    const page = await state.pdf.getPage(n);
    const vp = page.getViewport({ scale: 1 });
    state.baseSizes[n] = { width: vp.width, height: vp.height };
  }
  return state.baseSizes[n];
}

async function show(p, keepScroll) {
  state.page = clampPage(p);
  Store.set('last:' + bookId, state.page);
  rememberRecent();
  const nums = pagesFor(state.page);
  updateBookmarkBtn();
  $('pageInput').value = nums.map(labelFor).join('-');
  const id = ++state.renderId;
  closeVideo();

  const sizes = await Promise.all(nums.map(baseSize));
  if (id !== state.renderId) return;

  // Fit the page(s) inside the screen, then apply zoom.
  const narrow = window.innerWidth <= 900;
  const availW = stage.clientWidth - (narrow ? 16 : 144);
  const availH = stage.clientHeight - 32;
  const totalW = sizes.reduce((s, z) => s + z.width, 0);
  const maxH = Math.max(...sizes.map((z) => z.height));
  const fit = Math.min(availW / totalW, availH / maxH);
  const scale = fit * state.zoom;

  // Remember where we were looking, so zooming keeps the same spot in the middle.
  const cx = stage.scrollLeft + stage.clientWidth / 2;
  const cy = stage.scrollTop + stage.clientHeight / 2;
  const oldW = spreadEl.scrollWidth || 1;
  const oldH = spreadEl.scrollHeight || 1;

  for (const v of state.pageViews) if (v.task) v.task.cancel();
  spreadEl.innerHTML = '';
  state.pageViews = nums.map((n, i) => makePageView(n, sizes[i], scale));
  for (const v of state.pageViews) spreadEl.appendChild(v.el);

  if (keepScroll) {
    stage.scrollLeft = (cx / oldW) * spreadEl.scrollWidth - stage.clientWidth / 2;
    stage.scrollTop = (cy / oldH) * spreadEl.scrollHeight - stage.clientHeight / 2;
  } else {
    stage.scrollLeft = (spreadEl.scrollWidth - stage.clientWidth) / 2;
    stage.scrollTop = 0;
  }
  stage.classList.toggle('can-pan', state.zoom > 1);
  $('prev').classList.toggle('hidden', nums[0] <= 1);
  $('next').classList.toggle('hidden', nums[nums.length - 1] >= state.numPages);

  for (const v of state.pageViews) renderPdf(v, id);
  // Get the next pages ready so turning the page feels quick.
  const after = nums[nums.length - 1] + 1;
  if (after <= state.numPages) state.pdf.getPage(after).catch(() => {});
}

function makePageView(n, size, scale) {
  const w = Math.floor(size.width * scale);
  const h = Math.floor(size.height * scale);
  const el = document.createElement('div');
  el.className = 'page';
  el.style.width = w + 'px';
  el.style.height = h + 'px';
  el.dataset.page = n;

  const pdfCanvas = document.createElement('canvas');
  const ink = document.createElement('canvas');
  ink.className = 'ink';
  const layer = document.createElement('div');
  layer.className = 'layer';
  el.append(pdfCanvas, layer, ink);

  const view = { n, el, pdfCanvas, ink, layer, w, h, scale, strokes: loadInk(n), task: null };
  setupInkCanvas(view);
  fillLayer(view);
  return view;
}

// Keep the canvas sharp but not so big that older smartboards slow down.
function pixelRatio(w, h) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const maxPixels = 16e6;
  return Math.min(dpr, Math.sqrt(maxPixels / (w * h)));
}

async function renderPdf(view, id) {
  const page = await state.pdf.getPage(view.n);
  if (id !== state.renderId) return;
  const ratio = pixelRatio(view.w, view.h);
  const base = state.baseSizes[view.n];
  const viewport = page.getViewport({ scale: (view.w / base.width) * ratio });
  view.pdfCanvas.width = Math.floor(viewport.width);
  view.pdfCanvas.height = Math.floor(viewport.height);
  view.task = page.render({ canvas: view.pdfCanvas, canvasContext: view.pdfCanvas.getContext('2d'), viewport });
  try { await view.task.promise; } catch (err) { if (err && err.name !== 'RenderingCancelledException') console.warn(err); }
  drawLens();
}

function go(delta) {
  const nums = pagesFor(state.page);
  const target = delta > 0 ? nums[nums.length - 1] + 1 : nums[0] - 1;
  if (target < 1 || target > state.numPages) return;
  state.zoom = 1;
  show(target);
}

// ---------------------------------------------------------------------------
// Hotspots (audio, video, links) and answers
// ---------------------------------------------------------------------------
function fillLayer(view) {
  const { book } = state;
  for (const h of book.hotspots.filter((x) => Number(x.page) === view.n)) {
    const type = ['video', 'link', 'answer'].includes(h.type) ? h.type : 'audio';
    if (type === 'answer' && Array.isArray(h.fields)) h.fields.forEach((f, i) => view.layer.appendChild(makeField(view, h, f, i)));
    if (type === 'answer' && Array.isArray(h.lines) && h._linesShown) view.layer.appendChild(makeLines(h));
    if (h.locked) continue; // students: answer boxes only, no answer button
    const btn = document.createElement('button');
    // Write-in boxes with no answer to show (e.g. "Write about you"): the button only shows while editing buttons.
    const writeOnly = type === 'answer' && !h.text && Array.isArray(h.fields) && h.fields.every((f) => !f.text);
    btn.className = 'hotspot ' + (type === 'answer' ? 'key' : type) + (h.missing ? ' missing' : '') + (writeOnly ? ' writeonly' : '');
    btn.style.left = Number(h.x) + '%';
    btn.style.top = Number(h.y) + '%';
    btn.title = h.missing ? `Missing file: ${h.file}` : h.title || h.label || type;
    // Answer buttons are a small eye next to the activity, like the printed book's answer key icon.
    // Their label (B, Key...) only shows while editing buttons.
    btn.innerHTML = icon(type === 'answer' ? 'eye' : type) + (h.label ? `<span class="label">${escapeHtml(h.label)}</span>` : '');
    if (type === 'answer') btn.setAttribute('aria-label', 'Show answers' + (h.label ? ` for ${h.label}` : ''));
    btn.addEventListener('pointerdown', (e) => { if (state.tool === 'edit' && !fieldEdit) startButtonDrag(e, h, btn, view); });
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (state.tool === 'edit') return;
      if (h.missing) { showToast(`This button's file is missing: ${escapeHtml(h.file)}. Tap Buttons in the toolbar, then tap this button to upload or choose the file.`, 7000); return; }
      if (type === 'answer') {
        const hasLines = Array.isArray(h.lines) && h.lines.length;
        if ((h.fields && h.fields.length) || hasLines) {
          const show = h.fields && h.fields.length ? !h.fields.every((f) => f._shown) : !h._linesShown;
          (h.fields || []).forEach((f) => { f._shown = show; });
          if (hasLines) h._linesShown = show;
          refreshLayers();
        } else showAnswer(h);
      } else if (type === 'audio') playAudio(h, btn);
      else if (type === 'video') playVideo(h);
      else if (h.url) window.open(h.url, '_blank', 'noopener');
    });
    view.layer.appendChild(btn);
  }
  for (const a of book.answers.filter((x) => Number(x.page) === view.n)) {
    const el = document.createElement('button');
    el.className = 'answer';
    el.style.left = Number(a.x) + '%';
    el.style.top = Number(a.y) + '%';
    if (a.width) el.style.width = Number(a.width) + '%';
    el.style.fontSize = ((Number(a.size) || 2.2) / 100) * view.w + 'px';
    el.textContent = a.text || '';
    el.title = 'Tap to hide or show this answer';
    el.addEventListener('click', (e) => { e.stopPropagation(); el.classList.toggle('off'); });
    view.layer.appendChild(el);
  }
  addNotes(view);
}

// Answer boxes on the page. Empty boxes can be typed in; the eye (teachers) shows one answer;
// the activity's answer button fills them all.
function makeField(view, h, f, i) {
  const box = document.createElement('div');
  box.className = 'afield' + (f._shown && f.text ? ' shown' : '') + (fieldEdit && fieldEdit.h === h ? ' editing' : '')
    + (fieldEdit && fieldEdit.h === h && fieldEdit.selected === f ? ' selected' : '');
  box.style.left = f.x + '%';
  box.style.top = f.y + '%';
  box.style.width = f.w + '%';
  box.style.height = f.h + '%';
  // Text size from the box's height, but never bigger than a line of the book's own text, so a tall
  // box (several lines to write in) gets normal-sized writing that wraps instead of giant letters.
  const fieldPx = (f.h / 100) * view.h;
  const fontPx = Math.max(10, Math.min(fieldPx * 0.62, view.w * 0.022));
  box.style.fontSize = fontPx + 'px';
  const multi = fieldPx > fontPx * 2.4 && f.kind !== 'tick' && f.kind !== 'circle';
  if (multi) box.classList.add('multi');
  if (fieldEdit && fieldEdit.h === h) {
    box.innerHTML = `<span class="ftext">${escapeHtml(f.text || '')}</span><button class="fdel" title="Delete this box">${icon('close')}</button><i class="fresize"></i>`;
    box.querySelector('.fdel').addEventListener('pointerdown', (e) => { e.stopPropagation(); });
    box.querySelector('.fdel').addEventListener('click', (e) => {
      e.stopPropagation();
      h.fields.splice(h.fields.indexOf(f), 1);
      if (fieldEdit.selected === f) fieldEdit.selected = null;
      refreshLayers();
      updateFieldBar();
    });
    box.addEventListener('pointerdown', (e) => startFieldDrag(e, view, h, f, e.target.classList.contains('fresize')));
    return box;
  }
  if (f.kind === 'tick' || f.kind === 'circle') {
    box._siblings = () => h.fields || [];
    // The ring goes a little outside the word, so the circle goes around it instead of over it.
    // A long, thin choice (a whole sentence to pick) gets a rounded ring instead of an oval.
    const pxW = (f.w / 100) * view.w;
    if (f.kind === 'circle') {
      const pad = Math.max(3, Math.min(fieldPx * 0.45, 10));
      if (pxW > fieldPx * 4) box.classList.add('wide');
      box.style.borderWidth = Math.max(1.5, Math.min(3, (fieldPx + pad * 2) * 0.12)) + 'px';
      box.style.top = `calc(${f.y}% - ${pad}px)`;
      box.style.height = `calc(${f.h}% + ${pad * 2}px)`;
      box.style.left = `calc(${f.x}% - ${pad}px)`;
      box.style.width = `calc(${f.w}% + ${pad * 2}px)`;
    }
    return markField(box, f);
  }
  if (f._shown && f.text) {
    box.innerHTML = `<span class="ftext">${escapeHtml(f.text || '')}</span>`;
    box.title = 'Tap to hide the answer';
    box.addEventListener('click', (e) => { e.stopPropagation(); f._shown = false; refreshLayers(); });
    if (!multi) fitText(box);
    return box;
  }
  const input = document.createElement(multi ? 'textarea' : 'input');
  input.value = f._typed || '';
  input.setAttribute('aria-label', `Answer ${i + 1}`);
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.inputMode = 'text';
  input.enterKeyHint = 'done';
  input.addEventListener('input', () => { f._typed = input.value; if (f._result != null) { f._result = null; box.classList.remove('right', 'wrong'); } });
  markResult(box, f);
  input.addEventListener('pointerdown', (e) => e.stopPropagation());
  // Some smartboards only bring up the on-screen keyboard after a real focus from a tap.
  input.addEventListener('pointerup', () => { if (document.activeElement !== input) input.focus({ preventScroll: true }); });
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !(multi && e.shiftKey)) { e.preventDefault(); input.blur(); } });
  box.appendChild(input);
  if (!h.locked && f.text) {
    const eye = document.createElement('button');
    eye.className = 'feye';
    eye.title = 'Show this answer';
    eye.innerHTML = icon('eye');
    eye.addEventListener('pointerdown', (e) => e.stopPropagation());
    eye.addEventListener('click', (e) => { e.stopPropagation(); f._shown = true; refreshLayers(); });
    box.appendChild(eye);
  }
  return box;
}

// A shown answer longer than its one-line box: smaller letters (down to about half size), then a
// second line that may spill over the page a little, rather than cutting the answer off with "...".
function fitText(box) {
  requestAnimationFrame(() => {
    const t = box.querySelector('.ftext');
    if (!t || !box.isConnected || t.scrollWidth <= t.clientWidth + 1) return;
    const base = parseFloat(box.style.fontSize) || 14;
    const scale = Math.max(0.55, t.clientWidth / t.scrollWidth);
    box.style.fontSize = Math.max(9, base * scale) + 'px';
    if (t.scrollWidth > t.clientWidth + 1) box.classList.add('spill');
  });
}

// Matching activities: red lines joining each pair of dots, drawn when the answers are shown.
function makeLines(h) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'match-lines');
  svg.setAttribute('viewBox', '0 0 100 100');
  svg.setAttribute('preserveAspectRatio', 'none');
  for (const l of h.lines) {
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    line.setAttribute('x1', l.x1); line.setAttribute('y1', l.y1);
    line.setAttribute('x2', l.x2); line.setAttribute('y2', l.y2);
    svg.appendChild(line);
  }
  return svg;
}

// Tick boxes (tap: ✓, ✗, empty) and circle choices (tap to circle a word, like Yes / No).
// Showing the answers puts the right mark in red, or circles the right word in red.
function markField(box, f) {
  const showing = f._shown && f.text;
  box.classList.add(f.kind);
  if (f.kind === 'tick') {
    box.innerHTML = `<span class="ftext${showing ? '' : ' mine'}">${escapeHtml(showing ? f.text : f._typed || '')}</span>`;
    box.title = showing ? 'Tap to hide the answer' : 'Tap for ✓ or ✗';
  } else {
    box.classList.toggle('circled', !!(showing || (!f._shown && f._typed)));
    box.classList.toggle('answer-mark', !!showing);
    box.title = showing ? 'Tap to hide the answer' : 'Tap to circle';
  }
  box.addEventListener('pointerdown', (e) => e.stopPropagation());
  box.addEventListener('click', (e) => {
    e.stopPropagation();
    if (showing) { f._shown = false; refreshLayers(); return; }
    if (f.kind === 'tick') f._typed = { '': '✓', '✓': '✗' }[f._typed || ''] || '';
    else {
      f._typed = f._typed ? '' : '1';
      // Choices in the same group (like True / False): circling one takes the circle off the others.
      if (f._typed && f.group && box._siblings) box._siblings().forEach((o) => { if (o !== f && o.group === f.group) o._typed = ''; });
    }
    f._shown = false;
    f._result = null;
    if (f.group && box._siblings) box._siblings().forEach((o) => { if (o.group === f.group) o._result = null; });
    refreshLayers();
  });
  if (!showing) markResult(box, f);
  return box;
}

// Check answers -------------------------------------------------------------
// After Check, each answered box shows a green ✓ or a red ✗. Changing the answer takes the mark off.
function markResult(box, f) {
  if (f._result === true || f._result === false) {
    box.classList.add(f._result ? 'right' : 'wrong');
    const m = document.createElement('i');
    m.className = 'fmark';
    m.setAttribute('aria-label', f._result ? 'Right' : 'Wrong');
    m.textContent = f._result ? '✓' : '✗';
    box.appendChild(m);
  }
}

/** Answer buttons with boxes on the pages on screen now. */
function answerSetsOnScreen() {
  const pages = state.pageViews.map((v) => v.n);
  return state.book.hotspots.filter((h) => h.type === 'answer' && Array.isArray(h.fields) && pages.includes(Number(h.page)));
}

async function checkAnswers() {
  // Typing that has not left its box yet still counts.
  if (document.activeElement && document.activeElement.closest && document.activeElement.closest('.afield')) document.activeElement.blur();
  const sets = answerSetsOnScreen();
  const ask = []; // students: the server checks, because their pages have no answers in them
  for (const h of sets) {
    h.fields.forEach((f, i) => {
      f._result = null;
      if (!f._typed) return;
      if (h.locked) ask.push({ f, item: { ref: h.ref, i, mine: f._typed } });
      else f._result = AnswerCheck.checkField(f, f._typed, h.fields);
    });
  }
  if (ask.length) {
    try {
      const res = await fetch(`/api/books/${encodeURIComponent(bookId)}/check`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ items: ask.map((a) => a.item) }),
      });
      if (!res.ok) throw new Error(res.status);
      const { results } = await res.json();
      ask.forEach((a, i) => { a.f._result = results[i] === true || results[i] === false ? results[i] : null; });
    } catch (e) {
      showToast('The answers could not be checked. Check the connection and try again.');
      return;
    }
  }
  const marked = sets.flatMap((h) => h.fields).filter((f) => f._result === true || f._result === false);
  const right = marked.filter((f) => f._result).length;
  const typedOpen = sets.flatMap((h) => h.fields).filter((f) => f._typed && f._result == null).length;
  refreshLayers();
  if (!marked.length) {
    showToast(typedOpen ? 'These answers are for the teacher to check.' : 'Type, tick or circle some answers first, then press Check.');
    return;
  }
  showToast(`${right} of ${marked.length} right${right === marked.length ? '. Well done!' : ''}${typedOpen ? ` (${typedOpen} for the teacher to check)` : ''}`, 5000);
}

function showAllAnswers(show) {
  const sets = answerSetsOnScreen();
  let n = 0;
  for (const h of state.book.hotspots.filter((x) => x.type === 'answer' && state.pageViews.some((v) => v.n === Number(x.page)))) {
    if (h.locked) continue;
    for (const f of h.fields || []) { if (f.text) { f._shown = show; n++; } if (!show) f._result = null; }
    if (Array.isArray(h.lines) && h.lines.length) { h._linesShown = show; n++; }
  }
  if (!show) sets.forEach((h) => h.fields.forEach((f) => { f._result = null; }));
  if (!show) $('answerBox').classList.add('hidden');
  refreshLayers();
  if (show && !n) showToast('There are no answers to show on these pages.');
}

function clearMyAnswers() {
  answerSetsOnScreen().forEach((h) => h.fields.forEach((f) => { f._typed = ''; f._result = null; }));
  refreshLayers();
}

// Audio player ---------------------------------------------------------------
const audio = $('audio');
let playingBtn = null;

function playAudio(h, btn) {
  if (audio.dataset.src === h.url && !audio.paused) { audio.pause(); return; }
  if (audio.dataset.src !== h.url) {
    audio.src = h.url;
    audio.dataset.src = h.url;
  }
  $('playerTitle').textContent = h.title || (h.label ? 'Track ' + h.label : 'Listen');
  // Read-along video for this track, if there is one.
  $('readAlongBtn').classList.toggle('hidden', !h.videoUrl);
  $('readAlongBtn').onclick = h.videoUrl ? () => playVideo({ url: h.videoUrl }) : null;
  $('player').classList.remove('hidden');
  if (playingBtn) playingBtn.classList.remove('playing');
  playingBtn = btn;
  audio.play().catch((err) => showToast('Could not play the audio: ' + escapeHtml(err.message)));
}

function fmt(t) {
  if (!isFinite(t)) return '0:00';
  const m = Math.floor(t / 60);
  const s = Math.floor(t % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function updatePlayButton() {
  $('playBtn').innerHTML = icon(audio.paused ? 'play' : 'pause');
  if (playingBtn) playingBtn.classList.toggle('playing', !audio.paused);
}

audio.addEventListener('play', updatePlayButton);
audio.addEventListener('pause', updatePlayButton);
audio.addEventListener('ended', updatePlayButton);
audio.addEventListener('timeupdate', () => {
  $('time').textContent = `${fmt(audio.currentTime)} / ${fmt(audio.duration)}`;
  if (!seeking && audio.duration) $('seek').value = Math.round((audio.currentTime / audio.duration) * 1000);
});
let seeking = false;
$('seek').addEventListener('input', () => {
  seeking = true;
  if (audio.duration) audio.currentTime = ($('seek').value / 1000) * audio.duration;
});
$('seek').addEventListener('change', () => { seeking = false; });
$('playBtn').addEventListener('click', () => (audio.paused ? audio.play() : audio.pause()));
$('back5').addEventListener('click', () => { audio.currentTime = Math.max(0, audio.currentTime - 5); });
$('loopBtn').addEventListener('click', () => {
  audio.loop = !audio.loop;
  $('loopBtn').classList.toggle('active', audio.loop);
});
document.querySelectorAll('[data-rate]').forEach((b) => b.addEventListener('click', () => {
  audio.playbackRate = Number(b.dataset.rate);
  document.querySelectorAll('[data-rate]').forEach((x) => x.classList.toggle('active', x === b));
}));
$('playerClose').addEventListener('click', () => {
  audio.pause();
  $('player').classList.add('hidden');
});

// Answer popup -----------------------------------------------------------------
function showAnswer(h) {
  $('answerTitle').textContent = h.title || (h.label ? `Answers ${h.label}` : 'Answers');
  $('answerText').textContent = h.text || '';
  $('answerBox').classList.remove('hidden');
}
$('answerClose').addEventListener('click', () => $('answerBox').classList.add('hidden'));

// Video ----------------------------------------------------------------------
function playVideo(h) {
  audio.pause();
  const video = $('video');
  video.src = h.url;
  $('videoModal').classList.remove('hidden');
  video.play().catch(() => {});
}
function closeVideo() {
  const video = $('video');
  video.pause();
  video.removeAttribute('src');
  video.load();
  $('videoModal').classList.add('hidden');
}
$('videoClose').addEventListener('click', closeVideo);

// ---------------------------------------------------------------------------
// Pen, highlighter and eraser
// ---------------------------------------------------------------------------
const inkKey = (n) => `ink:${bookId}:${n}`;
// Only strokes that can be drawn: { points: [[x, y], ...] (at least one), size, color, tool }.
// A damaged saved drawing loses the broken strokes instead of stopping the page.
const isPoint = (p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]);
const isStroke = (s) => Boolean(s) && Array.isArray(s.points) && s.points.length > 0 && s.points.every(isPoint) && Number.isFinite(s.size);
function loadInk(n) {
  return Store.getJSON(inkKey(n), [], Store.isList).filter(isStroke);
}
function saveInk(view) {
  if (!view.strokes.length) { Store.remove(inkKey(view.n)); return; }
  if (!Store.setJSON(inkKey(view.n), view.strokes)) showToast('This browser is out of space for saving drawings.');
}

function setupInkCanvas(view) {
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  view.ink.width = Math.floor(view.w * ratio);
  view.ink.height = Math.floor(view.h * ratio);
  view.inkRatio = ratio;
  drawInk(view);

  const active = new Map(); // one stroke per finger or pen
  const point = (e) => {
    const r = view.ink.getBoundingClientRect();
    return [+(((e.clientX - r.left) / r.width).toFixed(4)), +(((e.clientY - r.top) / r.height).toFixed(4))];
  };

  view.ink.addEventListener('pointerdown', (e) => {
    if (!['pen', 'marker', 'eraser'].includes(state.tool) || pinch) return;
    e.preventDefault();
    view.ink.setPointerCapture(e.pointerId);
    pushUndo(view);
    if (state.tool === 'eraser') {
      active.set(e.pointerId, { eraser: true });
      eraseAt(view, point(e));
      return;
    }
    const kind = state.tool;
    const stroke = { tool: kind, color: state.color[kind], size: SIZES[kind][state.size[kind]], points: [point(e)] };
    view.strokes.push(stroke);
    active.set(e.pointerId, stroke);
    drawInk(view);
  });
  view.ink.addEventListener('pointermove', (e) => {
    const stroke = active.get(e.pointerId);
    if (!stroke) return;
    e.preventDefault();
    const events = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    for (const ev of events.length ? events : [e]) {
      if (stroke.eraser) eraseAt(view, point(ev));
      else stroke.points.push(point(ev));
    }
    requestDraw(view);
  });
  const end = (e) => {
    if (!active.has(e.pointerId)) return;
    active.delete(e.pointerId);
    drawInk(view);
    saveInk(view);
  };
  view.ink.addEventListener('pointerup', end);
  view.ink.addEventListener('pointercancel', end);
  // A second finger means a pinch, not drawing: take back what the fingers just drew.
  view.cancelStrokes = () => {
    if (!active.size) return;
    for (const stroke of active.values()) {
      const i = view.strokes.indexOf(stroke);
      if (i >= 0) view.strokes.splice(i, 1);
    }
    active.clear();
    drawInk(view);
    saveInk(view);
  };
}

function requestDraw(view) {
  if (view.drawQueued) return;
  view.drawQueued = true;
  requestAnimationFrame(() => { view.drawQueued = false; drawInk(view); });
}

function drawInk(view) {
  const ctx = view.ink.getContext('2d');
  const W = view.ink.width;
  const H = view.ink.height;
  ctx.clearRect(0, 0, W, H);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const s of view.strokes) {
    ctx.globalAlpha = s.tool === 'marker' ? 0.4 : 1;
    ctx.globalCompositeOperation = s.tool === 'marker' ? 'multiply' : 'source-over';
    ctx.strokeStyle = s.color;
    ctx.fillStyle = s.color;
    ctx.lineWidth = s.size * W;
    const pts = s.points;
    if (pts.length === 1) {
      ctx.beginPath();
      ctx.arc(pts[0][0] * W, pts[0][1] * H, (s.size * W) / 2, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }
    ctx.beginPath();
    ctx.moveTo(pts[0][0] * W, pts[0][1] * H);
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = ((pts[i][0] + pts[i + 1][0]) / 2) * W;
      const my = ((pts[i][1] + pts[i + 1][1]) / 2) * H;
      ctx.quadraticCurveTo(pts[i][0] * W, pts[i][1] * H, mx, my);
    }
    const lastPt = pts[pts.length - 1];
    ctx.lineTo(lastPt[0] * W, lastPt[1] * H);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

// The eraser removes any line it touches.
function eraseAt(view, [x, y]) {
  const radius = 0.015;
  const aspect = view.h / view.w;
  const before = view.strokes.length;
  view.strokes = view.strokes.filter((s) => !s.points.some(([px, py]) => {
    const dx = px - x;
    const dy = (py - y) * aspect;
    return dx * dx + dy * dy < (radius + s.size / 2) ** 2;
  }));
  if (view.strokes.length !== before) requestDraw(view);
}

function pushUndo(view) {
  undoStack.push({ n: view.n, strokes: JSON.parse(JSON.stringify(view.strokes)) });
  if (undoStack.length > 100) undoStack.shift();
}

function undo() {
  const last = undoStack.pop();
  if (!last) return;
  const view = state.pageViews.find((v) => v.n === last.n);
  if (view) {
    view.strokes = last.strokes;
    drawInk(view);
    saveInk(view);
  } else {
    Store.setJSON(inkKey(last.n), last.strokes);
    show(last.n);
  }
}

function clearPages() {
  for (const v of state.pageViews) {
    if (!v.strokes.length) continue;
    pushUndo(v);
    v.strokes = [];
    drawInk(v);
    saveInk(v);
  }
}

// ---------------------------------------------------------------------------
// Moving around: drag to move a zoomed page, swipe to turn pages
// ---------------------------------------------------------------------------
let drag = null;
stage.addEventListener('pointerdown', (e) => {
  if (state.tool !== 'hand' || pinch || e.target.closest('.hotspot, .answer')) return;
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY, sl: stage.scrollLeft, st: stage.scrollTop };
  stage.setPointerCapture(e.pointerId);
  if (state.zoom > 1) stage.classList.add('panning');
});
stage.addEventListener('pointermove', (e) => {
  if (!drag || drag.id !== e.pointerId) return;
  if (state.zoom > 1) {
    stage.scrollLeft = drag.sl - (e.clientX - drag.x);
    stage.scrollTop = drag.st - (e.clientY - drag.y);
  }
});
stage.addEventListener('pointerup', (e) => {
  if (!drag || drag.id !== e.pointerId) return;
  const dx = e.clientX - drag.x;
  const dy = e.clientY - drag.y;
  if (state.zoom <= 1 && Math.abs(dx) > 80 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1);
  drag = null;
  stage.classList.remove('panning');
});
stage.addEventListener('pointercancel', () => { drag = null; stage.classList.remove('panning'); });

// ---------------------------------------------------------------------------
// Pinch with two fingers to zoom (in any tool). The page is stretched while the fingers move,
// then drawn sharp at the new size when they let go.
// ---------------------------------------------------------------------------
const touches = new Map();
let pinch = null;
const mid = () => { const [a, b] = [...touches.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) || 1 }; };
stage.addEventListener('pointerdown', (e) => {
  if (e.pointerType !== 'touch') return;
  touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (touches.size !== 2 || pinch) return;
  for (const v of state.pageViews) if (v.cancelStrokes) v.cancelStrokes();
  if (drag) { drag = null; stage.classList.remove('panning'); }
  const m = mid();
  const r = spreadEl.getBoundingClientRect();
  pinch = { m0: m, fx: (m.x - r.left) / r.width, fy: (m.y - r.top) / r.height, zoom: state.zoom, ratio: 1, m };
  spreadEl.style.transformOrigin = `${pinch.fx * spreadEl.offsetWidth}px ${pinch.fy * spreadEl.offsetHeight}px`;
  reader.classList.add('pinching');
}, true);
window.addEventListener('pointermove', (e) => {
  if (!touches.has(e.pointerId)) return;
  touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (!pinch || touches.size < 2) return;
  const m = mid();
  const z = Math.max(1, Math.min(5, pinch.zoom * (m.d / pinch.m0.d)));
  pinch.ratio = z / pinch.zoom;
  pinch.m = m;
  spreadEl.style.transform = `translate(${m.x - pinch.m0.x}px, ${m.y - pinch.m0.y}px) scale(${pinch.ratio})`;
}, true);
const touchEnd = async (e) => {
  if (!touches.delete(e.pointerId) || !pinch || touches.size >= 2) return;
  const p = pinch;
  pinch = null;
  reader.classList.remove('pinching');
  state.zoom = Math.max(1, Math.min(5, p.zoom * p.ratio));
  await show(state.page, true);
  spreadEl.style.transform = '';
  // Keep the spot that was between the fingers under the fingers.
  const r = spreadEl.getBoundingClientRect();
  stage.scrollLeft += r.left + p.fx * r.width - p.m.x;
  stage.scrollTop += r.top + p.fy * r.height - p.m.y;
};
window.addEventListener('pointerup', touchEnd, true);
window.addEventListener('pointercancel', touchEnd, true);
// A laptop trackpad pinch (and Ctrl + mouse wheel) zooms too.
stage.addEventListener('wheel', (e) => {
  if (!e.ctrlKey) return;
  e.preventDefault();
  clearTimeout(stage.wheelTimer);
  stage.wheelZoom = (stage.wheelZoom || state.zoom) * Math.exp(-e.deltaY / 200);
  stage.wheelTimer = setTimeout(() => { setZoom(stage.wheelZoom); stage.wheelZoom = 0; }, 120);
}, { passive: false });

// ---------------------------------------------------------------------------
// Spotlight and screen cover
// ---------------------------------------------------------------------------
const spot = $('spotlight');
const shade = $('shade');
let spotR = 160;

function openSpotlight() {
  closeOverlays();
  spot.classList.remove('hidden');
  $('overlayTools').classList.remove('hidden');
  $('spotSmaller').classList.remove('hidden');
  $('spotBigger').classList.remove('hidden');
  spot.style.setProperty('--r', spotR + 'px');
  setToolActive();
}
function moveSpot(e) {
  const r = spot.getBoundingClientRect();
  spot.style.setProperty('--x', e.clientX - r.left + 'px');
  spot.style.setProperty('--y', e.clientY - r.top + 'px');
}
let spotDrag = false;
spot.addEventListener('pointerdown', (e) => { spotDrag = true; spot.setPointerCapture(e.pointerId); moveSpot(e); });
spot.addEventListener('pointermove', (e) => { if (spotDrag || e.pointerType === 'mouse') moveSpot(e); });
spot.addEventListener('pointerup', () => { spotDrag = false; });
spot.addEventListener('wheel', (e) => { e.preventDefault(); resizeSpot(e.deltaY < 0 ? 1.1 : 0.9); }, { passive: false });
function resizeSpot(f) {
  spotR = Math.max(50, Math.min(600, spotR * f));
  spot.style.setProperty('--r', spotR + 'px');
}
$('spotSmaller').addEventListener('click', () => resizeSpot(0.8));
$('spotBigger').addEventListener('click', () => resizeSpot(1.25));

function openShade() {
  closeOverlays();
  shade.style.setProperty('--h', '60%');
  shade.classList.remove('hidden');
  $('overlayTools').classList.remove('hidden');
  $('spotSmaller').classList.add('hidden');
  $('spotBigger').classList.add('hidden');
  setToolActive();
}
let shadeDrag = false;
$('shadeHandle').addEventListener('pointerdown', (e) => { shadeDrag = true; $('shadeHandle').setPointerCapture(e.pointerId); });
$('shadeHandle').addEventListener('pointermove', (e) => {
  if (!shadeDrag) return;
  const r = $('stageWrap').getBoundingClientRect();
  const h = Math.max(0, Math.min(r.height, e.clientY - r.top));
  shade.style.setProperty('--h', h + 'px');
});
$('shadeHandle').addEventListener('pointerup', () => { shadeDrag = false; });

function closeOverlays() {
  spot.classList.add('hidden');
  shade.classList.add('hidden');
  $('overlayTools').classList.add('hidden');
  setToolActive();
}
$('overlayClose').addEventListener('click', closeOverlays);

// ---------------------------------------------------------------------------
// Toolbar
// ---------------------------------------------------------------------------
function toolButton(id, iconName, label, title) {
  return `<button class="tool" data-tool="${id}" title="${escapeHtml(title || label)}">${icon(iconName)}<span>${escapeHtml(label)}</span></button>`;
}

// Tools that live in the "Show" and "More" pop-up groups, so the bar stays short.
const TOOL_GROUPS = {
  answers: [
    ['check', 'answers', 'Check answers', 'Mark the typed, ticked and circled answers on these pages right or wrong'],
    ['showAll', 'board', 'Show all answers', 'Fill in every answer on these pages', 'teacher'],
    ['hideAll', 'close', 'Hide all answers', 'Take the answers and the right / wrong marks off these pages'],
    ['clearMine', 'eraser', 'Delete my answers', 'Empty the boxes typed, ticked or circled on these pages'],
    ['answers', 'eye', 'Answer buttons', 'Show or hide the small answer buttons next to each activity', 'teacher'],
  ],
  show: [
    ['spot', 'spot', 'Spotlight', 'Shine a light on one part of the page'],
    ['cover', 'cover', 'Cover', 'Hide part of the page and reveal it slowly'],
    ['focus', 'focus', 'Focus', 'Drag a box around an activity to show it big'],
    ['magnify', 'magnify', 'Magnifier', 'A magnifying lens you can move around'],
  ],
  more: [
    ['clear', 'trash', 'Clear page', 'Clear the drawings on this page'],
    ['zoomIn', 'zoomIn', 'Bigger', 'Zoom in (or pinch with two fingers)'],
    ['zoomOut', 'zoomOut', 'Smaller', 'Zoom out (or pinch with two fingers)'],
    ['boxes', 'answers', 'Typing boxes', 'Show or hide the boxes for typing answers'],
    ['side', 'side', 'Move toolbar', 'Put the toolbar at the bottom, left or right'],
    ['edit', 'pin', 'Edit buttons', 'Add, move or change the play buttons on the pages', 'teacher'],
  ],
};

function groupButton(id, iconName, label, title) {
  return `<button class="tool tool-group" data-group="${id}" title="${escapeHtml(title)}" aria-haspopup="true">${icon(iconName)}<span>${escapeHtml(label)} &#9662;</span></button>`;
}

function buildToolbar() {
  const teacher = state.role === 'teacher';
  const hasAnswers = state.book.answers.length > 0 || state.book.hotspots.some((h) => h.fields && h.fields.length);
  $('toolbar').innerHTML = [
    '<div class="tool-row" data-label="Draw">',
    toolButton('hand', 'hand', 'Move', 'Move and turn pages'),
    toolButton('pen', 'pen', 'Pen'),
    toolButton('marker', 'marker', 'Highlight'),
    toolButton('eraser', 'eraser', 'Eraser', 'Eraser: touch a line to remove it'),
    toolButton('undo', 'undo', 'Undo'),
    '</div><div class="tool-sep"></div><div class="tool-row" data-label="Teach">',
    groupButton('show', 'eye', 'Show', 'Spotlight, cover, focus and magnifier'),
    hasAnswers && (teacher || state.book.hotspots.some((h) => h.locked))
      ? groupButton('answers', 'answers', 'Answers', 'Check answers, show or hide them') : '',
    '</div><div class="tool-sep"></div><div class="tool-row" data-label="View">',
    toolButton('fit', 'fit', 'Fit', 'Fit the page to the screen'),
    toolButton('spread', 'spread', 'Pages', 'One page or two pages'),
    toolButton('full', 'full', 'Full', 'Full screen'),
    groupButton('more', 'dots', 'More', 'Toolbar position and more'),
    '</div>',
  ].join('');

  $('toolbar').addEventListener('click', (e) => {
    const g = e.target.closest('.tool-group');
    if (g) { toggleToolPop(g); return; }
    const b = e.target.closest('.tool');
    if (b) { closeToolPop(); runTool(b.dataset.tool); }
  });
  setTool('hand');
}

function runTool(t) {
  switch (t) {
    case 'hand': case 'pen': case 'marker': case 'eraser': case 'edit': case 'focus':
      setTool(state.tool === t && (t === 'edit' || t === 'focus') ? 'hand' : t); break;
    case 'magnify': toggleMagnifier(); break;
    case 'undo': undo(); break;
    case 'clear': clearPages(); break;
    case 'spot': spot.classList.contains('hidden') ? openSpotlight() : closeOverlays(); break;
    case 'cover': shade.classList.contains('hidden') ? openShade() : closeOverlays(); break;
    case 'answers': setAnswers(!state.showAnswers); break;
    case 'check': checkAnswers(); break;
    case 'showAll': showAllAnswers(true); break;
    case 'hideAll': showAllAnswers(false); break;
    case 'clearMine': clearMyAnswers(); break;
    case 'zoomIn': setZoom(state.zoom * 1.25); break;
    case 'zoomOut': setZoom(state.zoom / 1.25); break;
    case 'fit': setZoom(1); break;
    case 'spread': toggleSpread(); break;
    case 'full': toggleFullscreen(); break;
    case 'side': setBarSide({ bottom: 'left', left: 'right', right: 'bottom' }[state.bar]); break;
    case 'boxes': setBoxes(reader.classList.contains('no-boxes')); break;
  }
  setToolActive();
}

// A small pop-up panel of big buttons, next to the group button that opened it.
function toggleToolPop(btn) {
  const open = $('toolPop');
  const same = open && open.dataset.group === btn.dataset.group;
  closeToolPop();
  if (same) return;
  const teacher = state.role === 'teacher';
  const items = TOOL_GROUPS[btn.dataset.group].filter((i) => i[4] !== 'teacher' || teacher);
  const pop = document.createElement('div');
  pop.id = 'toolPop';
  pop.className = 'tool-pop';
  pop.dataset.group = btn.dataset.group;
  pop.setAttribute('role', 'menu');
  pop.innerHTML = items.map(([id, ic, label, title]) =>
    `<button class="pop-item" role="menuitem" data-tool="${id}">${icon(ic)}<span><b>${escapeHtml(label)}</b><small>${escapeHtml(title)}</small></span></button>`).join('');
  reader.appendChild(pop);
  btn.classList.add('open');
  const r = btn.getBoundingClientRect();
  const w = pop.offsetWidth, h = pop.offsetHeight;
  const clamp = (v, max) => Math.max(8, Math.min(v, max - 8));
  if (state.bar === 'left') { pop.style.left = (r.right + 10) + 'px'; pop.style.top = clamp(r.top, innerHeight - h) + 'px'; }
  else if (state.bar === 'right') { pop.style.left = (r.left - w - 10) + 'px'; pop.style.top = clamp(r.top, innerHeight - h) + 'px'; }
  else { pop.style.left = clamp(r.left + r.width / 2 - w / 2, innerWidth - w) + 'px'; pop.style.top = (r.top - h - 10) + 'px'; }
  markPopItems();
  pop.addEventListener('click', (e) => {
    const b = e.target.closest('.pop-item');
    if (!b) return;
    closeToolPop();
    runTool(b.dataset.tool);
  });
}

function closeToolPop() {
  const pop = $('toolPop');
  if (pop) pop.remove();
  document.querySelectorAll('#toolbar .tool-group.open').forEach((b) => b.classList.remove('open'));
}

document.addEventListener('pointerdown', (e) => {
  if ($('toolPop') && !e.target.closest('#toolPop, .tool-group')) closeToolPop();
});

function toolIsOn(t) {
  return t === state.tool
    || (t === 'spot' && !spot.classList.contains('hidden'))
    || (t === 'cover' && !shade.classList.contains('hidden'))
    || (t === 'answers' && state.showAnswers)
    || (t === 'spread' && state.spread)
    || (t === 'magnify' && !$('magnifier').classList.contains('hidden'))
    || (t === 'boxes' && !reader.classList.contains('no-boxes'));
}

function markPopItems() {
  document.querySelectorAll('#toolPop .pop-item').forEach((b) => b.classList.toggle('active', toolIsOn(b.dataset.tool)));
}

function setTool(t) {
  if (t !== 'edit' && fieldEdit) finishFieldEditing();
  state.tool = t;
  reader.classList.toggle('drawing', ['pen', 'marker', 'eraser'].includes(t));
  reader.classList.toggle('editing', t === 'edit');
  reader.classList.toggle('focusing', t === 'focus' || t === 'note');
  if (t === 'edit') {
    loadMedia();
    showToast('Tap the page where a new play button should go. Drag a button to move it. Tap a button to change it.', 6000);
  }
  renderSwatches();
  setToolActive();
}

function setToolActive() {
  document.querySelectorAll('#toolbar .tool').forEach((b) => {
    const g = b.dataset.group;
    const on = g ? TOOL_GROUPS[g].some((i) => toolIsOn(i[0])) : toolIsOn(b.dataset.tool);
    b.classList.toggle('active', on);
  });
  markPopItems();
}

// The colours and sizes float in a small panel next to the Pen or Highlight button, so the toolbar
// itself does not grow or shift when a pen is picked.
function renderSwatches() {
  let el = $('swatches');
  const t = state.tool;
  if (t !== 'pen' && t !== 'marker') { if (el) el.remove(); return; }
  if (!el) {
    el = document.createElement('div');
    el.id = 'swatches';
    el.className = 'swatches';
    el.addEventListener('click', (e) => {
      const sw = e.target.closest('.swatch');
      if (sw) { state.color[state.tool] = sw.dataset.color; renderSwatches(); return; }
      const sz = e.target.closest('.size-btn');
      if (sz) { state.size[state.tool] = Number(sz.dataset.size); renderSwatches(); }
    });
    reader.appendChild(el);
  }
  const colors = t === 'pen' ? PEN_COLORS : MARKER_COLORS;
  el.innerHTML = colors.map((c) => `<button class="swatch ${c === state.color[t] ? 'active' : ''}" style="--c:${c}" data-color="${c}" title="Colour"></button>`).join('')
    + SIZES[t].map((_, i) => `<button class="size-btn ${i === state.size[t] ? 'active' : ''}" data-size="${i}" title="Line size"><i style="width:${6 + i * 6}px;height:${6 + i * 6}px"></i></button>`).join('');
  placeSwatches();
}
function placeSwatches() {
  const el = $('swatches');
  const btn = el && document.querySelector(`#toolbar .tool[data-tool="${state.tool}"]`);
  if (!btn) return;
  const r = btn.getBoundingClientRect();
  const w = el.offsetWidth, h = el.offsetHeight;
  const clamp = (v, max) => Math.max(8, Math.min(v, max - 8));
  if (state.bar === 'left') { el.style.left = (r.right + 10) + 'px'; el.style.top = clamp(r.top + r.height / 2 - h / 2, innerHeight - h) + 'px'; }
  else if (state.bar === 'right') { el.style.left = (r.left - w - 10) + 'px'; el.style.top = clamp(r.top + r.height / 2 - h / 2, innerHeight - h) + 'px'; }
  else { el.style.left = clamp(r.left + r.width / 2 - w / 2, innerWidth - w) + 'px'; el.style.top = (r.top - h - 10) + 'px'; }
}

// Typing boxes on the pages can be hidden (More > Typing boxes). Remembered on this smartboard.
function setBoxes(on) {
  reader.classList.toggle('no-boxes', !on);
  Store.set('typing-boxes', on ? '1' : '0');
  setToolActive();
}

// The Answers tool shows the small eye buttons next to each activity; tapping an eye shows
// that activity's answers. Turning Answers off hides the eyes and every answer again.
function setAnswers(on) {
  state.showAnswers = on;
  reader.classList.toggle('show-answers', on);
  if (on) document.querySelectorAll('.answer.off').forEach((a) => a.classList.remove('off'));
  else {
    for (const h of state.book.hotspots) {
      if (h.fields) h.fields.forEach((f) => { f._shown = false; });
      if (h.lines) h._linesShown = false;
    }
    $('answerBox').classList.add('hidden');
  }
  refreshLayers();
  setToolActive();
}

function setZoom(z) {
  state.zoom = Math.max(1, Math.min(5, z));
  show(state.page, true);
}

function toggleSpread() {
  state.spread = !state.spread;
  Store.set('spread:' + bookId, state.spread ? '1' : '0');
  state.zoom = 1;
  show(state.page);
  setToolActive();
}

function setBarSide(side) {
  state.bar = side;
  setTimeout(placeSwatches, 0);
  Store.set('bar-side', side);
  reader.classList.remove('bar-left', 'bar-right');
  if (side !== 'bottom') reader.classList.add('bar-' + side);
  if (state.pdf) show(state.page, true);
}

function toggleFullscreen() {
  const d = document;
  if (d.fullscreenElement || d.webkitFullscreenElement) (d.exitFullscreen || d.webkitExitFullscreen).call(d);
  else {
    const el = d.documentElement;
    (el.requestFullscreen || el.webkitRequestFullscreen).call(el);
  }
}

// ---------------------------------------------------------------------------
// Button editor (teachers): add, move, change and delete play buttons
// ---------------------------------------------------------------------------
let media = [];
let editing = null; // the button being changed in the dialog
let isNewButton = false;

async function loadMedia() {
  try {
    media = (await api(`/api/books/${encodeURIComponent(bookId)}/media`)).files;
  } catch (err) {
    showToast(escapeHtml(err.message));
  }
}

function refreshLayers() {
  for (const v of state.pageViews) {
    v.layer.innerHTML = '';
    fillLayer(v);
  }
}

async function saveButtons() {
  const clean = state.book.hotspots.map(({ url, missing, videoUrl, ...rest }) => {
    const out = rest.type === 'link' ? { ...rest, url } : { ...rest };
    Object.keys(out).filter((k) => k.startsWith('_')).forEach((k) => delete out[k]);
    if (out.fields) out.fields = out.fields.map(({ x, y, w, h, text, kind, group }) => ({ x, y, w, h, text, ...(kind ? { kind } : {}), ...(group ? { group } : {}) }));
    return out;
  });
  try {
    const data = await api(`/api/books/${encodeURIComponent(bookId)}/hotspots`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ hotspots: clean }),
    });
    state.book.hotspots = data.hotspots;
    showToast('Saved.', 1500);
  } catch (err) {
    showToast(escapeHtml(err.message), 8000);
  }
  refreshLayers();
}

// Tap an empty spot on a page to add a button there.
stage.addEventListener('click', (e) => {
  if (state.tool !== 'edit' || fieldEdit || e.target.closest('.hotspot, .afield')) return;
  const pageEl = e.target.closest('.page');
  if (!pageEl) return;
  const r = pageEl.getBoundingClientRect();
  openEditor({
    page: Number(pageEl.dataset.page),
    x: Math.round(((e.clientX - r.left) / r.width) * 1000) / 10,
    y: Math.round(((e.clientY - r.top) / r.height) * 1000) / 10,
    type: 'audio',
  }, true);
});

// Drag a button to move it. A tap without moving opens it for changes.
function startButtonDrag(e, h, btn, view) {
  e.preventDefault();
  e.stopPropagation();
  btn.setPointerCapture(e.pointerId);
  const startX = e.clientX;
  const startY = e.clientY;
  let moved = false;
  const move = (ev) => {
    if (Math.abs(ev.clientX - startX) + Math.abs(ev.clientY - startY) > 6) moved = true;
    if (!moved) return;
    const r = view.el.getBoundingClientRect();
    const x = Math.min(100, Math.max(0, ((ev.clientX - r.left) / r.width) * 100));
    const y = Math.min(100, Math.max(0, ((ev.clientY - r.top) / r.height) * 100));
    btn.style.left = x + '%';
    btn.style.top = y + '%';
    h.x = Math.round(x * 10) / 10;
    h.y = Math.round(y * 10) / 10;
  };
  const up = () => {
    btn.removeEventListener('pointermove', move);
    btn.removeEventListener('pointerup', up);
    btn.removeEventListener('pointercancel', up);
    if (moved) saveButtons();
    else openEditor(h, false);
  };
  btn.addEventListener('pointermove', move);
  btn.addEventListener('pointerup', up);
  btn.addEventListener('pointercancel', up);
}

function editorType() {
  return document.querySelector('input[name=edType]:checked').value;
}

function fillFileList(selected) {
  const type = editorType();
  const list = media.filter((m) => m.type === type);
  $('edFile').innerHTML = `<option value="">${list.length ? 'Choose a file...' : 'No files yet. Upload one below.'}</option>`
    + list.map((m) => `<option value="${escapeHtml(m.file)}" ${m.file === selected ? 'selected' : ''}>${escapeHtml(m.file)}</option>`).join('');
}

function updateEditorFields() {
  const type = editorType();
  $('edFileRow').classList.toggle('hidden', type === 'link' || type === 'answer');
  $('edUrlRow').classList.toggle('hidden', type !== 'link');
  $('edTextRow').classList.toggle('hidden', type !== 'answer');
  $('edBoxesRow').classList.toggle('hidden', type !== 'answer');
  const n = editing && editing.fields ? editing.fields.length : 0;
  $('edBoxesInfo').textContent = n ? `${n} answer box${n === 1 ? '' : 'es'} on the page.` : 'No answer boxes yet: the answers show in a box at the bottom.';
  $('edTest').classList.toggle('hidden', type === 'answer');
  $('edFileInput').accept = type === 'video' ? 'video/*,.mp4,.m4v,.webm,.mov' : 'audio/*,.mp3,.m4a,.wav,.ogg';
  $('edUploadBtn').textContent = type === 'video' ? 'Upload a video from this computer' : 'Upload a sound file from this computer';
  fillFileList($('edFile').value || (editing && editing.file));
}

function openEditor(h, isNew) {
  editing = h;
  isNewButton = isNew;
  audio.pause();
  $('edHeading').textContent = isNew ? 'New button' : 'Change button';
  const type = ['video', 'link', 'answer'].includes(h.type) ? h.type : 'audio';
  document.querySelector(`input[name=edType][value=${type}]`).checked = true;
  $('edFile').value = '';
  $('edText').value = h.text || '';
  $('edPage').value = h.page;
  $('edPage').max = state.numPages;
  $('edUrl').value = type === 'link' ? h.url || '' : '';
  $('edLabel').value = h.label || '';
  $('edName').value = h.title || '';
  $('edDelete').classList.toggle('hidden', isNew);
  $('edStatus').textContent = '';
  updateEditorFields();
  fillFileList(h.file);
  $('editor').classList.remove('hidden');
}

function closeEditor() {
  $('editor').classList.add('hidden');
  editing = null;
}

// Suggest a label from the file name, e.g. "Track 1-05.mp3" -> "1.05".
function labelFromFile(file) {
  const stem = file.split('/').pop().replace(/\.[^.]+$/, '');
  const m = stem.match(/(\d+)\D+(\d+)\s*$/);
  if (m) return `${m[1]}.${m[2]}`;
  const one = stem.match(/(\d+)\s*$/);
  return one ? one[1] : stem.slice(0, 8);
}

document.querySelectorAll('input[name=edType]').forEach((r) => r.addEventListener('change', updateEditorFields));
$('edFile').addEventListener('change', () => {
  if ($('edFile').value && !$('edLabel').value) $('edLabel').value = labelFromFile($('edFile').value);
});
$('edUploadBtn').addEventListener('click', () => $('edFileInput').click());
$('edFileInput').addEventListener('change', () => {
  const file = $('edFileInput').files[0];
  $('edFileInput').value = '';
  if (!file) return;
  const xhr = new XMLHttpRequest();
  xhr.open('PUT', `/api/books/${encodeURIComponent(bookId)}/upload?name=${encodeURIComponent(file.name)}`);
  xhr.setRequestHeader('Content-Type', 'application/octet-stream');
  xhr.upload.onprogress = (e) => {
    if (e.lengthComputable) $('edStatus').textContent = `Uploading ${file.name}... ${Math.round((e.loaded / e.total) * 100)}%`;
  };
  xhr.onload = async () => {
    let data = {};
    try { data = JSON.parse(xhr.responseText); } catch {}
    if (xhr.status !== 200) {
      $('edStatus').textContent = data.error || 'The upload did not work.';
      return;
    }
    $('edStatus').textContent = `Uploaded ${data.file}.`;
    await loadMedia();
    document.querySelector(`input[name=edType][value=${data.type}]`).checked = true;
    updateEditorFields();
    fillFileList(data.file);
    if (!$('edLabel').value) $('edLabel').value = labelFromFile(data.file);
  };
  xhr.onerror = () => { $('edStatus').textContent = 'The upload did not work. Check the connection and try again.'; };
  $('edStatus').textContent = `Uploading ${file.name}...`;
  xhr.send(file);
});

$('edTest').addEventListener('click', () => {
  const type = editorType();
  const file = $('edFile').value;
  if (type === 'link') { if ($('edUrl').value) window.open($('edUrl').value, '_blank', 'noopener'); return; }
  if (!file) { $('edStatus').textContent = 'Choose a file first.'; return; }
  const url = '/library/' + encodeURIComponent(bookId) + '/' + file.split('/').map(encodeURIComponent).join('/');
  if (type === 'audio') {
    audio.src = url;
    audio.dataset.src = url;
    audio.play().catch(() => {});
    $('edStatus').textContent = 'Playing... (tap Test again after changing the file)';
  } else {
    window.open(url, '_blank', 'noopener');
  }
});

$('edForm').addEventListener('submit', (e) => {
  e.preventDefault();
  if (!editing) return;
  const type = editorType();
  const h = editing;
  delete h.text;
  delete h.missing;
  if (type === 'link') {
    const url = $('edUrl').value.trim();
    if (!/^https?:\/\//i.test(url)) { $('edStatus').textContent = 'Type a web address that starts with https://'; return; }
    h.url = url;
    delete h.file;
  } else if (type === 'answer') {
    const text = $('edText').value.trim();
    if (!text) { $('edStatus').textContent = 'Type the answers first.'; return; }
    h.text = text;
    delete h.file;
    delete h.url;
  } else {
    if (!$('edFile').value) { $('edStatus').textContent = 'Choose a file, or upload one.'; return; }
    h.file = $('edFile').value;
    delete h.url;
  }
  h.type = type;
  const newPage = parseInt($('edPage').value, 10);
  if (newPage >= 1 && newPage <= state.numPages) h.page = newPage;
  h.label = $('edLabel').value.trim();
  h.title = $('edName').value.trim();
  if (!h.label) delete h.label;
  if (!h.title) delete h.title;
  audio.pause();
  if (isNewButton) state.book.hotspots.push(h);
  closeEditor();
  saveButtons();
});

$('edDelete').addEventListener('click', () => {
  if (!editing) return;
  state.book.hotspots = state.book.hotspots.filter((x) => x !== editing);
  closeEditor();
  saveButtons();
});
$('edCancel').addEventListener('click', () => { audio.pause(); closeEditor(); });

// ---------------------------------------------------------------------------
// Drawing answer boxes (teachers, from the answer button's dialog)
// ---------------------------------------------------------------------------
let fieldEdit = null; // { h, queue: [answers still to place], selected }

// "1 family 2 friend" -> ["family", "friend"]
function splitAnswers(text) {
  const parts = String(text || '').split(/(?:^|\s+)\d+[.)]?\s+/).map((p) => p.trim().replace(/[.;,]$/, '')).filter(Boolean);
  return parts.length ? parts : [String(text || '').trim()];
}

function startFieldEditing(h) {
  if (!h.fields) h.fields = [];
  const used = h.fields.length;
  fieldEdit = { h, queue: splitAnswers(h.text).slice(used), selected: null };
  reader.classList.add('fielding');
  $('fieldBar').classList.remove('hidden');
  if (!state.pageViews.some((v) => v.n === Number(h.page))) show(Number(h.page));
  else refreshLayers();
  updateFieldBar();
}

function updateFieldBar() {
  if (!fieldEdit) return;
  const sel = fieldEdit.selected;
  $('fbText').value = sel ? sel.text || '' : fieldEdit.queue[0] || '';
  $('fbLabel').textContent = sel ? 'Answer in the selected box:' : 'Next box gets:';
  $('fbHint').textContent = sel
    ? 'Drag the box to move it, or its corner to resize it.'
    : `Drag on page ${fieldEdit.h.page} to draw a box over a blank (or just tap). Then fix the text if needed.`;
}

$('fbText').addEventListener('input', () => {
  if (!fieldEdit) return;
  if (fieldEdit.selected) {
    fieldEdit.selected.text = $('fbText').value;
    const el = document.querySelector('.afield.selected .ftext');
    if (el) el.textContent = $('fbText').value;
  } else {
    fieldEdit.queue[0] = $('fbText').value;
  }
});
$('fbText').addEventListener('pointerdown', (e) => e.stopPropagation());

async function finishFieldEditing() {
  if (!fieldEdit) return;
  fieldEdit = null;
  reader.classList.remove('fielding');
  $('fieldBar').classList.add('hidden');
  await saveButtons();
}
$('fbDone').addEventListener('click', finishFieldEditing);

function pagePercent(view, ev) {
  const r = view.el.getBoundingClientRect();
  return [
    Math.min(100, Math.max(0, ((ev.clientX - r.left) / r.width) * 100)),
    Math.min(100, Math.max(0, ((ev.clientY - r.top) / r.height) * 100)),
  ];
}
const round1 = (v) => Math.round(v * 10) / 10;

// Draw a new box by dragging on the page.
stage.addEventListener('pointerdown', (e) => {
  if (!fieldEdit || e.target.closest('.afield, .hotspot')) return;
  const pageEl = e.target.closest('.page');
  if (!pageEl) return;
  const view = state.pageViews.find((v) => v.el === pageEl);
  if (!view || view.n !== Number(fieldEdit.h.page)) {
    showToast(`This answer button is on page ${fieldEdit.h.page}. Draw its boxes there.`);
    return;
  }
  e.preventDefault();
  e.stopPropagation();
  const [x0, y0] = pagePercent(view, e);
  const ghost = document.createElement('div');
  ghost.className = 'afield editing ghost';
  view.layer.appendChild(ghost);
  let rect = { x: x0, y: y0, w: 0, h: 0 };
  const move = (ev) => {
    const [x1, y1] = pagePercent(view, ev);
    rect = { x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.abs(x1 - x0), h: Math.abs(y1 - y0) };
    Object.assign(ghost.style, { left: rect.x + '%', top: rect.y + '%', width: rect.w + '%', height: rect.h + '%' });
  };
  const up = () => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    ghost.remove();
    if (rect.w < 1.5 || rect.h < 1) rect = { x: x0 - 8, y: y0 - 1.6, w: 16, h: 3.2 }; // a tap makes a standard box
    const f = { x: round1(rect.x), y: round1(rect.y), w: round1(rect.w), h: round1(rect.h), text: (fieldEdit.queue.shift() || '').trim() };
    fieldEdit.h.fields.push(f);
    fieldEdit.selected = null;
    refreshLayers();
    updateFieldBar();
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
}, true);

// Move or resize a box; a tap selects it so its text can be changed.
function startFieldDrag(e, view, h, f, resizing) {
  e.preventDefault();
  e.stopPropagation();
  const [sx, sy] = pagePercent(view, e);
  const start = { ...f };
  let moved = false;
  const move = (ev) => {
    const [x, y] = pagePercent(view, ev);
    if (Math.abs(x - sx) + Math.abs(y - sy) > 0.4) moved = true;
    if (!moved) return;
    if (resizing) {
      f.w = round1(Math.max(1.5, start.w + x - sx));
      f.h = round1(Math.max(1, start.h + y - sy));
    } else {
      f.x = round1(start.x + x - sx);
      f.y = round1(start.y + y - sy);
    }
    const el = e.currentTarget || e.target.closest('.afield');
    if (el) Object.assign(el.style, { left: f.x + '%', top: f.y + '%', width: f.w + '%', height: f.h + '%' });
  };
  const target = e.target.closest('.afield');
  const up = () => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    fieldEdit.selected = f;
    refreshLayers();
    updateFieldBar();
    if (!moved) $('fbText').focus();
  };
  // e.currentTarget is gone after the handler returns, so keep the element.
  e = { currentTarget: target, target };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
}

$('edBoxes').addEventListener('click', () => {
  if (!editing) return;
  const text = $('edText').value.trim();
  if (!text) { $('edStatus').textContent = 'Type the answers first, then draw their boxes.'; return; }
  const h = editing;
  h.type = 'answer';
  h.text = text;
  h.label = $('edLabel').value.trim() || h.label;
  if (!h.label) delete h.label;
  delete h.file;
  delete h.url;
  if (isNewButton) state.book.hotspots.push(h);
  closeEditor();
  startFieldEditing(h);
});

// ---------------------------------------------------------------------------
// Messages, buttons, keyboard and screen size
// ---------------------------------------------------------------------------
let toastTimer = null;
function showToast(html, ms = 3000) {
  const t = $('toast');
  t.innerHTML = html;
  t.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add('hidden'), ms);
}

$('home').innerHTML = icon('back') + '<span>Books</span>';
$('prev').innerHTML = icon('back');
$('next').innerHTML = icon('next');
$('prevTop').innerHTML = icon('back');
$('nextTop').innerHTML = icon('next');
$('playerClose').innerHTML = icon('close');
$('answerClose').innerHTML = icon('close');
$('videoClose').innerHTML = icon('close');
$('playBtn').innerHTML = icon('play');
$('prev').addEventListener('click', () => go(-1));
$('next').addEventListener('click', () => go(1));
$('prevTop').addEventListener('click', () => go(-1));
$('nextTop').addEventListener('click', () => go(1));
$('pageInput').addEventListener('change', () => {
  const n = parseInt($('pageInput').value, 10);
  if (!isNaN(n)) { state.zoom = 1; show(n + offset()); }
  $('pageInput').blur();
});
$('pageInput').addEventListener('focus', () => $('pageInput').select());

document.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT' || e.target.isContentEditable) return;
  if (document.querySelector('.ct-board')) return; // the whiteboard is open
  if (e.key === 'ArrowRight' || e.key === 'PageDown') go(1);
  else if (e.key === 'ArrowLeft' || e.key === 'PageUp') go(-1);
  else if (e.key === '+' || e.key === '=') setZoom(state.zoom * 1.25);
  else if (e.key === '-') setZoom(state.zoom / 1.25);
  else if (e.key === '0') setZoom(1);
  else if (e.key === 'f') toggleFullscreen();
  else if ((e.ctrlKey || e.metaKey) && e.key === 'z') undo();
  else if (e.key === 'Escape') { if (state.tool === 'focus' || state.tool === 'note') setTool('hand'); $('drawer').classList.add('hidden'); toggleMagnifier(false); finishFieldEditing(); closeOverlays(); closeVideo(); closeEditor(); closeToolPop(); $('answerBox').classList.add('hidden'); }
});

// Redraw the pages when the window changes size. On a smartboard the on-screen keyboard
// shrinks the window as it opens; redrawing then would replace the answer box being typed in,
// which closes the keyboard again. So while someone is typing, wait until they finish.
let resizeTimer = null;
let layoutWaiting = false;
const typingNow = () => {
  const a = document.activeElement;
  return !!a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.isContentEditable);
};
const relayout = () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    if (!state.pdf) return;
    if (typingNow()) { layoutWaiting = true; return; }
    layoutWaiting = false;
    show(state.page, true);
  }, 150);
};
window.addEventListener('resize', relayout);
document.addEventListener('fullscreenchange', relayout);
document.addEventListener('focusout', () => { if (layoutWaiting) relayout(); });

// Library insights counts how often each book is opened on this smartboard (usage.js). A refresh of
// the same book in the same tab is not counted again.
function countOpen() {
  if (!window.Usage) return;
  try {
    if (sessionStorage.getItem('counted:' + bookId)) return;
    sessionStorage.setItem('counted:' + bookId, '1');
  } catch (e) { /* blocked: count it anyway */ }
  Usage.logOpen(Store, bookId);
}

// The home page shows the books opened last ("Continue where you left off").
function rememberRecent() {
  // The saved list is cleaned first (broken entries and repeats dropped, newest first, at most 8).
  const list = BookData.normalizeRecent(Store.getJSON('recent-books', [], Store.isList)).filter((r) => r.id !== bookId);
  list.unshift({ id: bookId, page: String(labelFor(pagesFor(state.page)[0])), t: Date.now() });
  Store.setJSON('recent-books', list.slice(0, 8));
}

// ---------------------------------------------------------------------------
// Focus: drag a box around an activity and it fills the screen
// ---------------------------------------------------------------------------
stage.addEventListener('pointerdown', (e) => {
  if (state.tool !== 'focus' || fieldEdit) return;
  const pageEl = e.target.closest('.page');
  if (!pageEl) return;
  const view = state.pageViews.find((v) => v.el === pageEl);
  if (!view) return;
  e.preventDefault();
  e.stopPropagation();
  const [x0, y0] = pagePercent(view, e);
  const box = $('focusBox');
  const pr = view.el.getBoundingClientRect();
  const wr = $('stageWrap').getBoundingClientRect();
  box.classList.remove('hidden');
  let rect = { x: x0, y: y0, w: 0, h: 0 };
  const place = () => Object.assign(box.style, {
    left: pr.left - wr.left + (rect.x / 100) * pr.width + 'px',
    top: pr.top - wr.top + (rect.y / 100) * pr.height + 'px',
    width: (rect.w / 100) * pr.width + 'px',
    height: (rect.h / 100) * pr.height + 'px',
  });
  place();
  const move = (ev) => {
    const [x1, y1] = pagePercent(view, ev);
    rect = { x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.abs(x1 - x0), h: Math.abs(y1 - y0) };
    place();
  };
  const up = () => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    box.classList.add('hidden');
    if (rect.w < 3 || rect.h < 2) { showToast('Drag a box around the activity you want to show big.'); return; }
    focusOn(view.n, rect);
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
}, true);

// Zoom so that rect (in percent of page n) fills the screen. Buttons, answer boxes and pens keep working.
async function focusOn(n, rect) {
  const view = state.pageViews.find((v) => v.n === n);
  if (!view) return;
  const pad = 1.06;
  const z = Math.min(stage.clientWidth / ((rect.w / 100) * view.w * pad), stage.clientHeight / ((rect.h / 100) * view.h * pad));
  state.zoom = Math.max(1, Math.min(6, state.zoom * z));
  await show(state.page, true);
  const v = state.pageViews.find((x) => x.n === n);
  if (!v) return;
  const sr = stage.getBoundingClientRect();
  const pr = v.el.getBoundingClientRect();
  const cx = stage.scrollLeft + pr.left - sr.left + ((rect.x + rect.w / 2) / 100) * pr.width;
  const cy = stage.scrollTop + pr.top - sr.top + ((rect.y + rect.h / 2) / 100) * pr.height;
  stage.scrollLeft = cx - stage.clientWidth / 2;
  stage.scrollTop = cy - stage.clientHeight / 2;
  setTool('hand');
  showToast('Tap <b>Fit</b> in the toolbar to see the whole page again.', 4000);
}

// ---------------------------------------------------------------------------
// Magnifier: a round lens that shows the page bigger
// ---------------------------------------------------------------------------
const lens = $('magnifier');
const lensCanvas = lens.querySelector('canvas');
const LENS = 280;
const LENS_ZOOM = 2.5;
let lensPos = null;
function toggleMagnifier(on) {
  const show = on == null ? lens.classList.contains('hidden') : on;
  lens.classList.toggle('hidden', !show);
  if (show) {
    const wr = $('stageWrap').getBoundingClientRect();
    if (!lensPos) lensPos = { x: wr.width * 0.35, y: wr.height * 0.4 };
    drawLens();
  }
  setToolActive();
}
function drawLens() {
  if (lens.classList.contains('hidden')) return;
  const ratio = window.devicePixelRatio || 1;
  lensCanvas.width = LENS * ratio;
  lensCanvas.height = LENS * ratio;
  lens.style.left = lensPos.x - LENS / 2 + 'px';
  lens.style.top = lensPos.y - LENS / 2 + 'px';
  const ctx = lensCanvas.getContext('2d');
  ctx.fillStyle = '#3a4256';
  ctx.fillRect(0, 0, lensCanvas.width, lensCanvas.height);
  const wr = $('stageWrap').getBoundingClientRect();
  const px = wr.left + lensPos.x;
  const py = wr.top + lensPos.y;
  for (const v of state.pageViews) {
    const r = v.el.getBoundingClientRect();
    // The part of the screen under the lens, shown LENS_ZOOM times bigger.
    const half = LENS / 2 / LENS_ZOOM;
    for (const c of [v.pdfCanvas, v.ink]) {
      if (!c.width) continue;
      const k = c.width / r.width;
      ctx.drawImage(c, (px - half - r.left) * k, (py - half - r.top) * k, half * 2 * k, half * 2 * k, 0, 0, lensCanvas.width, lensCanvas.height);
    }
  }
}
let lensDrag = null;
lens.addEventListener('pointerdown', (e) => {
  lensDrag = { x: e.clientX - lensPos.x, y: e.clientY - lensPos.y };
  lens.setPointerCapture(e.pointerId);
});
lens.addEventListener('pointermove', (e) => {
  if (!lensDrag) return;
  const wr = $('stageWrap').getBoundingClientRect();
  lensPos = { x: Math.max(0, Math.min(wr.width, e.clientX - lensDrag.x)), y: Math.max(0, Math.min(wr.height, e.clientY - lensDrag.y)) };
  drawLens();
});
lens.addEventListener('pointerup', () => { lensDrag = null; });
stage.addEventListener('scroll', () => drawLens());

// ---------------------------------------------------------------------------
// Sticky notes (teachers), saved in this browser
// ---------------------------------------------------------------------------
const NOTE_COLORS = ['#fff2a8', '#ffd6e0', '#d4f5dd', '#d6ecff'];
const notesKey = () => `notes:${bookId}`;
// Notes are { page, x, y, text, color, small }; anything else in the saved list is left out.
function loadNotes() { return Store.getJSON(notesKey(), [], Store.isList).filter((n) => Store.isObject(n) && Number.isFinite(n.page)); }
function saveNotes(list) { Store.setJSON(notesKey(), list); }
let notesHidden = Store.get('notes-hidden') === '1';

function addNotes(view) {
  if (state.role !== 'teacher' || notesHidden) return;
  const list = loadNotes();
  list.forEach((note, i) => {
    if (note.page !== view.n) return;
    const el = document.createElement('div');
    el.className = 'note' + (note.small ? ' small' : '');
    el.style.left = note.x + '%';
    el.style.top = note.y + '%';
    el.style.setProperty('--c', note.color || NOTE_COLORS[0]);
    el.innerHTML = `<div class="note-head"><button class="note-btn" data-act="small" title="Make smaller or bigger">${icon('note')}</button><span class="grow"></span><button class="note-btn" data-act="color" title="Colour">●</button><button class="note-btn" data-act="del" title="Delete note">${icon('close')}</button></div><textarea placeholder="Type a note">${escapeHtml(note.text || '')}</textarea>`;
    const update = (fn) => { const all = loadNotes(); if (all[i]) { fn(all[i]); saveNotes(all); } };
    el.querySelector('textarea').addEventListener('input', (e) => update((n) => { n.text = e.target.value.slice(0, 2000); }));
    el.querySelector('textarea').addEventListener('pointerdown', (e) => e.stopPropagation());
    el.addEventListener('click', (e) => {
      const b = e.target.closest('.note-btn');
      if (!b) return;
      e.stopPropagation();
      if (b.dataset.act === 'del') { const all = loadNotes(); all.splice(i, 1); saveNotes(all); refreshLayers(); }
      else if (b.dataset.act === 'color') update((n) => { n.color = NOTE_COLORS[(NOTE_COLORS.indexOf(n.color) + 1) % NOTE_COLORS.length]; el.style.setProperty('--c', n.color); });
      else if (b.dataset.act === 'small') update((n) => { n.small = !n.small; el.classList.toggle('small', n.small); });
    });
    // Drag the note by its top bar.
    el.querySelector('.note-head').addEventListener('pointerdown', (e) => {
      if (e.target.closest('.note-btn')) return;
      e.preventDefault();
      e.stopPropagation();
      const r = view.el.getBoundingClientRect();
      const start = { x: e.clientX, y: e.clientY, nx: note.x, ny: note.y };
      const move = (ev) => {
        note.x = Math.max(0, Math.min(95, start.nx + ((ev.clientX - start.x) / r.width) * 100));
        note.y = Math.max(0, Math.min(97, start.ny + ((ev.clientY - start.y) / r.height) * 100));
        el.style.left = note.x + '%';
        el.style.top = note.y + '%';
      };
      const up = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        update((n) => { n.x = round1(note.x); n.y = round1(note.y); });
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
    });
    view.layer.appendChild(el);
  });
}

stage.addEventListener('pointerdown', (e) => {
  if (state.tool !== 'note') return;
  const pageEl = e.target.closest('.page');
  if (!pageEl || e.target.closest('.note')) return;
  const view = state.pageViews.find((v) => v.el === pageEl);
  if (!view) return;
  e.preventDefault();
  e.stopPropagation();
  const [x, y] = pagePercent(view, e);
  const list = loadNotes();
  list.push({ page: view.n, x: round1(Math.min(x, 80)), y: round1(Math.min(y, 90)), text: '', color: NOTE_COLORS[0] });
  saveNotes(list);
  if (notesHidden) { notesHidden = false; Store.set('notes-hidden', '0'); }
  setTool('hand');
  refreshLayers();
  const notes = view.layer.querySelectorAll('.note textarea');
  if (notes.length) notes[notes.length - 1].focus();
}, true);

// ---------------------------------------------------------------------------
// Bookmarks, units and page pictures (the Contents drawer)
// ---------------------------------------------------------------------------
const marksKey = () => `marks:${bookId}`;
// Bookmarks are page numbers; anything else in the saved list is left out.
function loadMarks() { return Store.getJSON(marksKey(), [], Store.isList).filter((m) => Number.isInteger(m) && m > 0); }
function isMarked() { const nums = pagesFor(state.page); return loadMarks().some((m) => nums.includes(m)); }
function updateBookmarkBtn() {
  const on = state.book && isMarked();
  $('bookmarkBtn').classList.toggle('on', Boolean(on));
  $('bookmarkBtn').title = on ? 'Remove the bookmark' : 'Bookmark this page';
}
function toggleBookmark() {
  const nums = pagesFor(state.page);
  let marks = loadMarks();
  if (marks.some((m) => nums.includes(m))) marks = marks.filter((m) => !nums.includes(m));
  else marks.push(nums[0]);
  marks.sort((a, b) => a - b);
  Store.setJSON(marksKey(), marks);
  updateBookmarkBtn();
  showToast(isMarked() ? 'Bookmarked. Find it under Units, pages and bookmarks (top left).' : 'Bookmark removed.');
  if (!$('drawer').classList.contains('hidden')) renderDrawer();
}

function unitFor(book, page) {
  let found = -1;
  (book.units || []).forEach((u, i) => { if (u.page <= page) found = i; });
  return found;
}

function drawerTab() { return document.querySelector('input[name="dtab"]:checked').value; }
function openDrawer(tab) {
  if (tab) document.querySelector(`input[name="dtab"][value="${tab}"]`).checked = true;
  $('drawer').classList.remove('hidden');
  renderDrawer();
}
document.querySelectorAll('input[name="dtab"]').forEach((r) => r.addEventListener('change', renderDrawer));
$('drawerClose').addEventListener('click', () => $('drawer').classList.add('hidden'));

let thumbObserver = null;
function renderDrawer() {
  const body = $('drawerBody');
  const tab = drawerTab();
  if (thumbObserver) { thumbObserver.disconnect(); thumbObserver = null; }
  const jump = (p) => { state.zoom = 1; show(p); if (window.innerWidth < 900) $('drawer').classList.add('hidden'); };
  if (tab === 'units') {
    const units = state.book.units || [];
    const cur = unitFor(state.book, state.page);
    body.innerHTML = units.length
      ? units.map((u, i) => `<button class="drawer-item ${i === cur ? 'current' : ''}" data-p="${u.page}"><span>${escapeHtml(u.title)}</span><small>p. ${escapeHtml(labelFor(u.page))}</small></button>`).join('')
      : '<p class="drawer-empty">This book has no unit list yet. Use the Pages tab to find a page.</p>';
  } else if (tab === 'marks') {
    const marks = loadMarks();
    body.innerHTML = (marks.length
      ? marks.map((p) => {
        const u = unitFor(state.book, p);
        return `<button class="drawer-item" data-p="${p}"><span>Page ${escapeHtml(labelFor(p))}</span><small>${u >= 0 ? escapeHtml(state.book.units[u].title) : ''}</small></button>`;
      }).join('')
      : '<p class="drawer-empty">No bookmarks yet. Tap the bookmark at the top of the screen to keep a page here.</p>')
      + `<button class="btn secondary small drawer-mark" id="drawerMark">${isMarked() ? 'Remove the bookmark for this page' : 'Bookmark this page'}</button>`;
    $('drawerMark').addEventListener('click', toggleBookmark);
  } else {
    const items = [];
    for (let p = 1; p <= state.numPages; p++) items.push(`<button class="thumb ${pagesFor(state.page).includes(p) ? 'current' : ''}" data-p="${p}"><canvas></canvas><small>${escapeHtml(labelFor(p))}</small></button>`);
    body.innerHTML = `<div class="thumbs">${items.join('')}</div>`;
    thumbObserver = new IntersectionObserver((entries) => {
      for (const en of entries) {
        if (!en.isIntersecting) continue;
        thumbObserver.unobserve(en.target);
        drawThumb(en.target.querySelector('canvas'), Number(en.target.dataset.p));
      }
    }, { root: body, rootMargin: '300px' });
    body.querySelectorAll('.thumb').forEach((t) => thumbObserver.observe(t));
    const cur = body.querySelector('.thumb.current');
    if (cur) cur.scrollIntoView({ block: 'center' });
  }
  body.querySelectorAll('[data-p]').forEach((b) => b.addEventListener('click', () => jump(Number(b.dataset.p))));
}

async function drawThumb(canvas, n) {
  try {
    const page = await state.pdf.getPage(n);
    const base = page.getViewport({ scale: 1 });
    const vp = page.getViewport({ scale: 220 / base.width });
    canvas.width = Math.floor(vp.width);
    canvas.height = Math.floor(vp.height);
    await page.render({ canvas, canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
  } catch {}
}

// ---------------------------------------------------------------------------
// Switch book: from the Student Book to the same unit in the Workbook, and back
// ---------------------------------------------------------------------------
function setupSwitch() {
  const other = state.book.companion;
  if (!other) return;
  const btn = $('switchBtn');
  const short = /workbook/i.test(other.title) ? 'Workbook' : /student/i.test(other.title) ? 'Student Book' : other.title;
  btn.innerHTML = icon('swap') + `<span>${escapeHtml(short)}</span>`;
  btn.title = window.currentLang && currentLang() === 'ko' ? `${other.title} 열기` : `Open ${other.title}`;
  btn.classList.remove('hidden');
  btn.addEventListener('click', () => {
    const u = unitFor(state.book, state.page);
    let target = '';
    if (u >= 0 && other.units && other.units.length) {
      const title = state.book.units[u].title;
      const match = other.units.find((x) => x.title === title) || other.units[u];
      if (match) target = `&page=${match.page}`;
    }
    location.href = `/reader?book=${encodeURIComponent(other.id)}${target}`;
  });
}

// ---------------------------------------------------------------------------
// A-B repeat in the sound player
// ---------------------------------------------------------------------------
const ab = { a: null, b: null };
function resetAB() {
  ab.a = null; ab.b = null;
  $('abBtn').textContent = 'A-B';
  $('abBtn').classList.remove('active');
}
$('abBtn').addEventListener('click', () => {
  if (ab.a == null) { ab.a = audio.currentTime; $('abBtn').textContent = 'Set B'; $('abBtn').classList.add('active'); if (audio.paused) audio.play(); }
  else if (ab.b == null) {
    if (audio.currentTime <= ab.a + 0.3) return;
    ab.b = audio.currentTime;
    $('abBtn').textContent = `${fmt(ab.a)}-${fmt(ab.b)}`;
    audio.currentTime = ab.a;
  } else resetAB();
});
audio.addEventListener('timeupdate', () => {
  if (ab.a != null && ab.b != null && (audio.currentTime >= ab.b || audio.currentTime < ab.a - 0.5)) audio.currentTime = ab.a;
});
audio.addEventListener('emptied', resetAB);

// ---------------------------------------------------------------------------
// Top bar: contents, bookmark and the Menu
// ---------------------------------------------------------------------------
$('contentsBtn').innerHTML = icon('list');
$('bookmarkBtn').innerHTML = icon('bookmark');
$('drawerClose').innerHTML = icon('close');
$('menuBtn').innerHTML = icon('menu') + '<span>Menu</span>';
$('contentsBtn').addEventListener('click', () => ($('drawer').classList.contains('hidden') ? openDrawer() : $('drawer').classList.add('hidden')));
$('bookmarkBtn').addEventListener('click', toggleBookmark);

function buildReaderMenu(canManage) {
  const teacher = state.role === 'teacher';
  makeMenu($('menuBtn'), [
    { label: 'Units, pages and bookmarks', icon: 'list', onClick: () => openDrawer() },
    { label: 'Focus on an activity', icon: 'focus', onClick: () => { setTool('focus'); showToast('Drag a box around the activity to show it big.'); } },
    { label: 'Magnifier', icon: 'magnify', onClick: () => toggleMagnifier() },
    teacher && { label: 'Add a sticky note', icon: 'note', onClick: () => { setTool('note'); showToast('Tap the page where the note should go.'); } },
    teacher && {
      label: 'Show or hide my notes', icon: 'eye', onClick: () => {
        notesHidden = !notesHidden;
        Store.set('notes-hidden', notesHidden ? '1' : '0');
        refreshLayers();
        showToast(notesHidden ? 'Notes hidden.' : 'Notes shown.');
      },
    },
    ...classToolItems(),
    'sep',
    canManage && { label: 'Manage books', icon: 'gear', href: '/manage' },
    { label: 'Back to the bookshelf', icon: 'book', href: '/' },
    ...teacherMenuItems(),
    { label: 'Log out', icon: 'logout', onClick: logout },
  ]);
}

start();
