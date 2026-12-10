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
  bar: localStorage.getItem('bar-side') || 'bottom',
  pageViews: [], // what is on screen now
  baseSizes: {}, // page number -> {width, height} at scale 1
  renderId: 0,
};
const undoStack = [];

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------
async function start() {
  if (!bookId) { location.href = '/'; return; }
  let data;
  try {
    data = await api('/api/books/' + encodeURIComponent(bookId));
  } catch (err) {
    $('loading').textContent = err.message;
    return;
  }
  state.book = data.book;
  state.role = data.role;
  document.title = `${data.book.title} - ${data.siteName}`;
  $('title').textContent = data.book.title;
  if (data.book.problem) showToast(escapeHtml(data.book.problem), 8000);

  const savedSpread = localStorage.getItem('spread:' + bookId);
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
    $('loading').textContent = 'Could not open the PDF: ' + err.message;
    return;
  }
  state.numPages = state.pdf.numPages;
  $('pageCount').textContent = '/ ' + labelFor(state.numPages);
  const last = Number(localStorage.getItem('last:' + bookId));
  state.page = clampPage(last || data.book.startPage || 1);
  buildToolbar();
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
  localStorage.setItem('last:' + bookId, state.page);
  const nums = pagesFor(state.page);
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
    const type = h.type === 'video' || h.type === 'link' ? h.type : 'audio';
    const btn = document.createElement('button');
    btn.className = 'hotspot ' + type;
    btn.style.left = Number(h.x) + '%';
    btn.style.top = Number(h.y) + '%';
    btn.title = h.title || h.label || type;
    btn.innerHTML = icon(type) + (h.label ? `<span class="label">${escapeHtml(h.label)}</span>` : '');
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (type === 'audio') playAudio(h, btn);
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
function loadInk(n) {
  try { return JSON.parse(localStorage.getItem(inkKey(n))) || []; } catch { return []; }
}
function saveInk(view) {
  try {
    if (view.strokes.length) localStorage.setItem(inkKey(view.n), JSON.stringify(view.strokes));
    else localStorage.removeItem(inkKey(view.n));
  } catch { showToast('This browser is out of space for saving drawings.'); }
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
    if (!['pen', 'marker', 'eraser'].includes(state.tool)) return;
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
    localStorage.setItem(inkKey(last.n), JSON.stringify(last.strokes));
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
  if (state.tool === 'pin') return;
  if (state.tool !== 'hand' || e.target.closest('.hotspot, .answer')) return;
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

// Pin tool: tap the page to get the numbers for a new play button in book.json.
stage.addEventListener('click', (e) => {
  if (state.tool !== 'pin') return;
  const pageEl = e.target.closest('.page');
  if (!pageEl) return;
  const r = pageEl.getBoundingClientRect();
  const x = (((e.clientX - r.left) / r.width) * 100).toFixed(1);
  const y = (((e.clientY - r.top) / r.height) * 100).toFixed(1);
  const snippet = `{ "page": ${pageEl.dataset.page}, "x": ${x}, "y": ${y}, "type": "audio", "file": "audio/track.mp3", "label": "1" }`;
  showToast(`<code id="pinCode">${escapeHtml(snippet)}</code><button class="btn" id="pinCopy">${icon('copy')} Copy</button>`, 15000);
  $('pinCopy').addEventListener('click', () => copyText(snippet));
});

function copyText(text) {
  const done = () => showToast('Copied. Paste it into the "hotspots" list in book.json.');
  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard.writeText(text).then(done, () => fallbackCopy(text, done));
  } else fallbackCopy(text, done);
}
function fallbackCopy(text, done) {
  const t = document.createElement('textarea');
  t.value = text;
  document.body.appendChild(t);
  t.select();
  try { document.execCommand('copy'); done(); } catch { /* the text is still visible to copy by hand */ }
  t.remove();
}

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

function buildToolbar() {
  const teacher = state.role === 'teacher';
  const hasAnswers = state.book.answers.length > 0;
  $('toolbar').innerHTML = [
    toolButton('hand', 'hand', 'Move', 'Move and turn pages'),
    toolButton('pen', 'pen', 'Pen'),
    toolButton('marker', 'marker', 'Highlight'),
    toolButton('eraser', 'eraser', 'Eraser', 'Eraser: touch a line to remove it'),
    '<div class="swatches" id="swatches"></div>',
    toolButton('undo', 'undo', 'Undo'),
    toolButton('clear', 'trash', 'Clear', 'Clear the drawings on this page'),
    '<div class="tool-sep"></div>',
    toolButton('spot', 'spot', 'Spotlight'),
    toolButton('cover', 'cover', 'Cover', 'Screen cover: hide part of the page'),
    teacher && hasAnswers ? toolButton('answers', 'answers', 'Answers', 'Show or hide the answers') : '',
    '<div class="tool-sep"></div>',
    toolButton('zoomOut', 'zoomOut', 'Smaller'),
    toolButton('fit', 'fit', 'Fit', 'Fit the page to the screen'),
    toolButton('zoomIn', 'zoomIn', 'Bigger'),
    '<div class="tool-sep"></div>',
    toolButton('spread', 'spread', 'Pages', 'One page or two pages'),
    toolButton('full', 'full', 'Full', 'Full screen'),
    toolButton('side', 'side', 'Toolbar', 'Move the toolbar (bottom, left, right)'),
    teacher ? toolButton('pin', 'pin', 'Pin', 'Pin tool: tap the page to get the position for a new play button') : '',
  ].join('');

  $('toolbar').addEventListener('click', (e) => {
    const sw = e.target.closest('.swatch');
    if (sw) { state.color[state.tool] = sw.dataset.color; renderSwatches(); return; }
    const sz = e.target.closest('.size-btn');
    if (sz) { state.size[state.tool] = Number(sz.dataset.size); renderSwatches(); return; }
    const b = e.target.closest('.tool');
    if (!b) return;
    const t = b.dataset.tool;
    switch (t) {
      case 'hand': case 'pen': case 'marker': case 'eraser': case 'pin':
        setTool(state.tool === t && t === 'pin' ? 'hand' : t); break;
      case 'undo': undo(); break;
      case 'clear': clearPages(); break;
      case 'spot': spot.classList.contains('hidden') ? openSpotlight() : closeOverlays(); break;
      case 'cover': shade.classList.contains('hidden') ? openShade() : closeOverlays(); break;
      case 'answers': setAnswers(!state.showAnswers); break;
      case 'zoomIn': setZoom(state.zoom * 1.25); break;
      case 'zoomOut': setZoom(state.zoom / 1.25); break;
      case 'fit': setZoom(1); break;
      case 'spread': toggleSpread(); break;
      case 'full': toggleFullscreen(); break;
      case 'side': setBarSide({ bottom: 'left', left: 'right', right: 'bottom' }[state.bar]); break;
    }
  });
  setTool('hand');
}

function setTool(t) {
  state.tool = t;
  reader.classList.toggle('drawing', ['pen', 'marker', 'eraser'].includes(t));
  reader.classList.toggle('pinning', t === 'pin');
  if (t === 'pin') showToast('Pin tool: tap anywhere on the page to get its position.', 4000);
  renderSwatches();
  setToolActive();
}

function setToolActive() {
  document.querySelectorAll('#toolbar .tool').forEach((b) => {
    const t = b.dataset.tool;
    const on = t === state.tool
      || (t === 'spot' && !spot.classList.contains('hidden'))
      || (t === 'cover' && !shade.classList.contains('hidden'))
      || (t === 'answers' && state.showAnswers)
      || (t === 'spread' && state.spread);
    b.classList.toggle('active', on);
  });
}

function renderSwatches() {
  const el = $('swatches');
  if (!el) return;
  const t = state.tool;
  if (t !== 'pen' && t !== 'marker') { el.innerHTML = ''; return; }
  const colors = t === 'pen' ? PEN_COLORS : MARKER_COLORS;
  el.innerHTML = colors.map((c) => `<button class="swatch ${c === state.color[t] ? 'active' : ''}" style="--c:${c}" data-color="${c}" title="Colour"></button>`).join('')
    + SIZES[t].map((_, i) => `<button class="size-btn ${i === state.size[t] ? 'active' : ''}" data-size="${i}" title="Line size"><i style="width:${6 + i * 6}px;height:${6 + i * 6}px"></i></button>`).join('');
}

function setAnswers(on) {
  state.showAnswers = on;
  reader.classList.toggle('show-answers', on);
  if (on) document.querySelectorAll('.answer.off').forEach((a) => a.classList.remove('off'));
  setToolActive();
}

function setZoom(z) {
  state.zoom = Math.max(1, Math.min(5, z));
  show(state.page, true);
}

function toggleSpread() {
  state.spread = !state.spread;
  localStorage.setItem('spread:' + bookId, state.spread ? '1' : '0');
  state.zoom = 1;
  show(state.page);
  setToolActive();
}

function setBarSide(side) {
  state.bar = side;
  localStorage.setItem('bar-side', side);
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
  if (e.target.tagName === 'INPUT') return;
  if (e.key === 'ArrowRight' || e.key === 'PageDown') go(1);
  else if (e.key === 'ArrowLeft' || e.key === 'PageUp') go(-1);
  else if (e.key === '+' || e.key === '=') setZoom(state.zoom * 1.25);
  else if (e.key === '-') setZoom(state.zoom / 1.25);
  else if (e.key === '0') setZoom(1);
  else if (e.key === 'f') toggleFullscreen();
  else if ((e.ctrlKey || e.metaKey) && e.key === 'z') undo();
  else if (e.key === 'Escape') { closeOverlays(); closeVideo(); }
});

let resizeTimer = null;
const relayout = () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => state.pdf && show(state.page, true), 150);
};
window.addEventListener('resize', relayout);
document.addEventListener('fullscreenchange', relayout);

start();
