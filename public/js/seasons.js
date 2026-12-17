// Seasons and holidays: a gentle seasonal look for the bookshelf pages (not the reader), and an
// optional, quiet effect in the background (soft snow, a few petals or leaves).
//
// How it fits together
//   - The look is only colour: seasons.css swaps a handful of colour tokens (accent, a faint page tint,
//     the line under each shelf) for the chosen season, in Light and Dark. High contrast is never
//     recoloured. Every seasonal colour pair is checked for WCAG AA (see the table in seasons.css).
//   - The effect is one <canvas> behind the page (z-index -1, pointer-events: none), so it can never
//     cover a book, a title or a button, and never takes a tap. It starts below the top bar.
//   - Both settings are under Display (the sun button), and kept on this smartboard (localStorage):
//       season          standard | auto | spring | summer | autumn | winter | holiday
//       season-effects  on | off
//   - "Auto" picks the theme from today's date: a holiday in HOLIDAYS first, else the season by month.
//   - The effect is off when the computer asks for less motion (prefers-reduced-motion), while the tab
//     is hidden, and while a drawer is open. It runs at most 30 frames a second.
//
// Change the dates: edit SEASON_MONTHS and HOLIDAYS below. Change the effect: edit EFFECTS.
// Load this file in <head> (before the page draws) so the colours never flash.
(function (root, factory) {
  const Seasons = factory();
  if (typeof module === 'object' && module.exports) module.exports = Seasons;
  else { root.Seasons = Seasons; Seasons.start(); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---------------------------------------------------------------- Dates (edit these)
  // Months 1-12. Seoul is in the northern hemisphere.
  const SEASON_MONTHS = {
    spring: [3, 4, 5],
    summer: [6, 7, 8],
    autumn: [9, 10, 11],
    winter: [12, 1, 2],
  };

  // Holidays win over the season in Auto. "from" and "to" are inclusive, and can be:
  //   'MM-DD'        every year (a range may cross New Year, e.g. '12-20' to '01-05')
  //   'YYYY-MM-DD'   that year only (for holidays that move, like Seollal or Chuseok)
  // theme is one of the looks: spring, summer, autumn, winter or holiday.
  const HOLIDAYS = [
    { name: 'Christmas', theme: 'holiday', from: '12-01', to: '12-31' },
    // Examples, switched off. Remove the // to use them.
    // { name: 'Seollal', theme: 'holiday', from: '2027-02-05', to: '2027-02-09' },
    // { name: 'Children\u2019s Day', theme: 'spring', from: '05-01', to: '05-05' },
  ];

  // ---------------------------------------------------------------- Effects (edit these)
  // count: flakes on a 1920x1080 screen (fewer on smaller screens, never more than MAX_PARTICLES)
  // size: radius in px; fall: px per second (negative rises); sway: how far it drifts side to side
  // alpha: how see-through each one is (0-1); spin: turns slowly as it falls
  const EFFECTS = {
    winter: { shape: 'dot', count: 48, size: [1.2, 3], fall: [12, 30], sway: [6, 18], alpha: [0.35, 0.85] },
    holiday: { shape: 'dot', count: 48, size: [1.2, 3], fall: [12, 30], sway: [6, 18], alpha: [0.35, 0.85] },
    spring: { shape: 'petal', count: 20, size: [3, 5], fall: [10, 22], sway: [14, 30], alpha: [0.4, 0.8], spin: true },
    summer: { shape: 'dot', count: 22, size: [1.2, 2.4], fall: [-9, -3], sway: [8, 20], alpha: [0.3, 0.7] },
    autumn: { shape: 'leaf', count: 16, size: [4, 6.5], fall: [12, 24], sway: [14, 32], alpha: [0.4, 0.8], spin: true },
  };
  const MAX_PARTICLES = 60;
  const FRAME_MS = 1000 / 30;  // at most 30 frames a second: smooth enough for slow snow, half the work of 60
  const MAX_DPR = 1.25;        // soft shapes don't need full sharpness on a 4K board

  // ---------------------------------------------------------------- Settings
  const LOOKS = ['spring', 'summer', 'autumn', 'winter', 'holiday'];
  const MODES = ['standard', 'auto', ...LOOKS];
  const EFFECT_MODES = ['on', 'off'];
  const LABELS = { standard: 'Standard', auto: 'Auto by date', spring: 'Spring', summer: 'Summer', autumn: 'Autumn', winter: 'Winter', holiday: 'Holiday' };

  function read(key, allowed) {
    let v = null;
    try { v = localStorage.getItem(key); } catch (e) { /* blocked */ }
    return allowed.includes(v) ? v : allowed[0];
  }

  // ---------------------------------------------------------------- Auto by date
  function parseDay(text) {
    const m = /^(?:(\d{4})-)?(\d{1,2})-(\d{1,2})$/.exec(String(text || '').trim());
    if (!m) return null;
    return { year: m[1] ? Number(m[1]) : null, md: Number(m[2]) * 100 + Number(m[3]) };
  }
  function holidayOn(date, list = HOLIDAYS) {
    const y = date.getFullYear();
    const md = (date.getMonth() + 1) * 100 + date.getDate();
    for (const h of list) {
      const a = parseDay(h.from);
      const b = parseDay(h.to || h.from);
      if (!a || !b || !LOOKS.includes(h.theme)) continue;
      if (a.year != null || b.year != null) {
        // One year only: compare full dates
        const n = y * 10000 + md;
        const from = (a.year ?? y) * 10000 + a.md;
        const to = (b.year ?? a.year ?? y) * 10000 + b.md;
        if (n >= from && n <= to) return h;
      } else if (a.md <= b.md ? md >= a.md && md <= b.md : md >= a.md || md <= b.md) {
        return h; // every year; a range like 12-20 to 01-05 wraps round New Year
      }
    }
    return null;
  }
  function seasonOf(date) {
    const month = date.getMonth() + 1;
    return LOOKS.find((s) => (SEASON_MONTHS[s] || []).includes(month)) || 'winter';
  }
  /** The look to show for a mode on a date: null for Standard. */
  function resolve(mode, date = new Date(), holidays = HOLIDAYS) {
    if (LOOKS.includes(mode)) return mode;
    if (mode !== 'auto') return null;
    const h = holidayOn(date, holidays);
    return h ? h.theme : seasonOf(date);
  }

  // ---------------------------------------------------------------- Browser only from here
  let current = null;   // the look shown now, or null
  let fx = null;        // the running effect

  function apply() {
    const mode = read('season', MODES);
    current = resolve(mode);
    const d = document.documentElement;
    if (current) d.dataset.season = current; else delete d.dataset.season;
    d.dataset.seasonMode = mode;
    updateMark();
    updateEffect();
  }

  const reduceMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  // The effect belongs on the shelf pages, not on forms (log in, manage books, who is teaching)
  const pageAllowsFx = () => document.body && !document.body.matches('.login-page, .manage-page');

  function updateEffect() {
    const want = current && EFFECTS[current] && read('season-effects', EFFECT_MODES) === 'on' && !reduceMotion() && pageAllowsFx();
    if (!want) { if (fx) { fx.stop(); fx = null; } return; }
    if (fx && fx.look === current) { fx.recolor(); return; }
    if (fx) fx.stop();
    fx = makeEffect(current);
  }

  // ---------------------------------------------------------------- The effect layer
  function makeEffect(look) {
    const conf = EFFECTS[look];
    const canvas = document.createElement('canvas');
    canvas.className = 'season-fx';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.prepend(canvas);
    document.documentElement.dataset.fx = 'on';
    const ctx = canvas.getContext('2d');
    let w = 0, h = 0, dpr = 1, parts = [], colors = [], raf = 0, last = 0, stopped = false;

    const rand = (a, b) => a + Math.random() * (b - a);
    function recolor() {
      const cs = getComputedStyle(document.documentElement);
      colors = ['--fx-1', '--fx-2', '--fx-3'].map((v) => cs.getPropertyValue(v).trim()).filter(Boolean);
      if (!colors.length) colors = ['#9db1c9'];
      parts.forEach((p) => { p.color = colors[Math.floor(Math.random() * colors.length)]; });
    }
    function make(anywhere) {
      const [fa, fb] = conf.fall;
      const vy = rand(fa, fb);
      return {
        x: rand(0, w), y: anywhere ? rand(0, h) : (vy > 0 ? -10 : h + 10),
        r: rand(conf.size[0], conf.size[1]), vy, sway: rand(conf.sway[0], conf.sway[1]),
        phase: rand(0, Math.PI * 2), speed: rand(0.2, 0.5), a: rand(conf.alpha[0], conf.alpha[1]),
        rot: rand(0, Math.PI * 2), vr: conf.spin ? rand(-0.6, 0.6) : 0,
        color: colors[Math.floor(Math.random() * colors.length)],
      };
    }
    function size() {
      w = canvas.clientWidth; h = canvas.clientHeight;
      dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const want = Math.min(MAX_PARTICLES, Math.round(conf.count * Math.min(1.2, Math.max(0.4, (w * h) / (1920 * 1080)))));
      while (parts.length < want) parts.push(make(true));
      parts.length = want;
    }
    function draw(p) {
      ctx.globalAlpha = p.a;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      if (conf.shape === 'dot') ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      else if (conf.shape === 'petal') ctx.ellipse(p.x, p.y, p.r, p.r * 0.6, p.rot, 0, Math.PI * 2);
      else ctx.ellipse(p.x, p.y, p.r * 1.3, p.r * 0.55, p.rot, 0, Math.PI * 2); // leaf
      ctx.fill();
    }
    function frame(t) {
      if (stopped) return;
      raf = requestAnimationFrame(frame);
      if (t - last < FRAME_MS) return;
      const dt = Math.min(0.1, (t - last) / 1000 || 0);
      last = t;
      // Nothing moves behind an open drawer: it covers the page anyway, and its blur would redo every frame.
      if (window.UI && UI.sheetOpen && UI.sheetOpen()) return;
      ctx.clearRect(0, 0, w, h);
      for (let i = 0; i < parts.length; i++) {
        const p = parts[i];
        p.phase += p.speed * dt;
        p.y += p.vy * dt;
        p.x += Math.cos(p.phase) * p.sway * dt;
        p.rot += p.vr * dt;
        if (p.y > h + 12 || p.y < -12 || p.x < -20 || p.x > w + 20) { parts[i] = make(false); continue; }
        draw(p);
      }
      ctx.globalAlpha = 1;
    }
    const onVisible = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden && !stopped) { last = 0; raf = requestAnimationFrame(frame); }
    };
    let resizeTimer = 0;
    const onResize = () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(size, 150); };

    recolor();
    size();
    window.addEventListener('resize', onResize);
    document.addEventListener('visibilitychange', onVisible);
    onVisible();
    return {
      look,
      recolor,
      stop() {
        stopped = true;
        cancelAnimationFrame(raf);
        window.removeEventListener('resize', onResize);
        document.removeEventListener('visibilitychange', onVisible);
        canvas.remove();
        delete document.documentElement.dataset.fx;
      },
    };
  }

  // ---------------------------------------------------------------- Small badge by the logo
  const MARK_ICONS = {
    spring: '<path d="M12 8.5a3 3 0 1 1 0 .01M12 3a3 3 0 0 1 0 5.5A3 3 0 0 1 12 3zM12 15.5a3 3 0 0 1 0 5.5 3 3 0 0 1 0-5.5zM3 12a3 3 0 0 1 5.5 0A3 3 0 0 1 3 12zM15.5 12a3 3 0 0 1 5.5 0 3 3 0 0 1-5.5 0z"/>',
    summer: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    autumn: '<path d="M5 19c0-8 5-14 15-15-1 10-7 15-15 15z"/><path d="M5 19l8-8"/>',
    winter: '<path d="M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7"/><path d="M9.5 3.5L12 5l2.5-1.5M9.5 20.5L12 19l2.5 1.5"/>',
    holiday: '<path d="M12 3l1.8 4.2 4.5.4-3.4 3 1 4.4L12 12.8 8.1 15l1-4.4-3.4-3 4.5-.4z"/><path d="M12 15v6"/>',
    standard: '<circle cx="12" cy="12" r="7"/>',
    auto: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  };
  const svg = (name) => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${MARK_ICONS[name] || ''}</svg>`;

  function updateMark() {
    const brand = document.querySelector('.topbar .brand');
    if (!brand) return;
    let mark = brand.querySelector('.season-mark');
    if (!current) { if (mark) mark.remove(); return; }
    if (!mark) {
      mark = document.createElement('span');
      mark.className = 'season-mark';
      brand.appendChild(mark);
    }
    mark.innerHTML = svg(current);
    const auto = read('season', MODES) === 'auto';
    mark.title = LABELS[current] + (auto ? ' (Auto by date)' : '');
    mark.setAttribute('aria-hidden', 'true');
  }

  // ---------------------------------------------------------------- Display settings
  function addSettings() {
    if (!window.UI || !UI.addSetting) return;
    UI.addSetting({
      name: 'season', title: 'Season', first: true, cls: 'seasons',
      help: 'A gentle seasonal colour. Auto by date changes it for you.',
      options: MODES.map((m) => [m, LABELS[m], `<span class="season-swatch" data-look="${m}">${svg(m)}</span>`]),
    });
    UI.addSetting({
      name: 'season-effects', title: 'Background effect', first: true,
      help: reduceMotion() ? 'Off on this computer, because it is set to show less motion.' : 'Soft snow, petals or leaves behind the books. Only with a season chosen.',
      options: [['on', 'On', svg('winter')], ['off', 'Off', '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M6.5 6.5l11 11"/></svg>']],
    });
  }

  function start() {
    if (typeof document === 'undefined') return;
    const d = document.documentElement;
    current = resolve(read('season', MODES));
    if (current) d.dataset.season = current;
    const ready = () => {
      addSettings();
      apply();
      document.addEventListener('ui-pref', (e) => {
        if (e.detail && (e.detail.name === 'season' || e.detail.name === 'season-effects' || e.detail.name === 'theme')) {
          apply();
        }
      });
      if (typeof matchMedia === 'function') {
        const mq = matchMedia('(prefers-reduced-motion: reduce)');
        if (mq.addEventListener) mq.addEventListener('change', updateEffect);
      }
      // Auto by date: a board left on overnight moves to the new look on the next day.
      setInterval(() => { if (read('season', MODES) === 'auto' && resolve('auto') !== current) apply(); }, 30 * 60 * 1000);
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready, { once: true });
    else ready();
  }

  return { MODES, LOOKS, EFFECT_MODES, LABELS, SEASON_MONTHS, HOLIDAYS, EFFECTS, resolve, holidayOn, seasonOf, parseDay, start, current: () => current };
});
