// Shared look-and-feel for the bookshelf pages (not the reader):
// - Display settings: Light, Dark or High contrast, kept on this smartboard.
// - The top bar: a search box with a magnifier ("/" jumps to it) and a Display button next to Menu.
// - UI.sheet(): slide-over drawers and centred dialogs, used instead of browser pop-ups.
// - UI.notify(): a short message at the bottom of the screen, with an Undo button when the change can be taken back.
// - Escape always closes only the top thing: the newest drawer, else an open menu, else the search box.
// Load after common.js. The theme itself is put on the page by a one-line script in each page's <head>,
// so the page never flashes white before going dark.
(function () {
  'use strict';

  Object.assign(ICONS, {
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
    contrast: '<circle cx="12" cy="12" r="9"/><path d="M12 3v18" /><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
    display: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8M12 17v4"/>',
    shelves: '<path d="M4 4v16M20 4v16M4 9h16M4 15h16"/>',
    pin: '<path d="M9 4h6l-1 6 3 3v2H7v-2l3-3z"/><path d="M12 15v6"/>',
    soundOn: '<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11"/>',
    soundOff: '<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M17 10l4 4M21 10l-4 4"/>',
    keyboard: '<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>',
  });

  // ---------------------------------------------------------------- Preferences (this smartboard only)
  const PREFS = { theme: ['light', 'dark', 'contrast'], 'book-size': ['normal', 'large'], 'shelf-view': ['grid', 'list', 'spine'] };
  // Season and background effect (seasons.js, loaded in <head>)
  if (window.Seasons) { PREFS.season = Seasons.MODES; PREFS['season-effects'] = Seasons.EFFECT_MODES; }
  function getPref(name) {
    let v = null;
    try { v = localStorage.getItem(name); } catch (e) { /* private mode */ }
    return PREFS[name].includes(v) ? v : PREFS[name][0];
  }
  function setPref(name, value) {
    try { localStorage.setItem(name, value); } catch (e) { /* private mode */ }
    apply();
    document.dispatchEvent(new CustomEvent('ui-pref', { detail: { name, value } }));
  }
  function apply() {
    const root = document.documentElement;
    root.dataset.theme = getPref('theme');
    root.dataset.size = getPref('book-size');
  }
  apply();

  // ---------------------------------------------------------------- Drawers and dialogs
  // UI.sheet({ title, body, foot, side: true }) shows a slide-over drawer (side) or a centred dialog.
  // body and foot are HTML strings or elements. Returns { el, body, close }.
  let openSheets = 0;
  // Open drawers, oldest first. Escape and Tab belong to the newest one only.
  const sheetStack = [];
  function sheet({ title, body, foot, side = true, label, onClose } = {}) {
    const opener = document.activeElement;
    const backdrop = document.createElement('div');
    backdrop.className = 'sheet-backdrop';
    const el = document.createElement('div');
    el.className = 'sheet ' + (side ? 'side' : 'center');
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-label', label || title || '');
    el.tabIndex = -1;
    el.innerHTML = `
      <div class="sheet-head"><h2>${escapeHtml(title || '')}</h2>
        <button class="sheet-close" type="button" title="Close" aria-label="Close">${icon('close')}</button></div>
      <div class="sheet-body"></div>
      ${foot ? '<div class="sheet-foot"></div>' : ''}`;
    const put = (slot, content) => { if (typeof content === 'string') slot.innerHTML = content; else if (content) slot.appendChild(content); };
    put(el.querySelector('.sheet-body'), body);
    if (foot) put(el.querySelector('.sheet-foot'), foot);
    document.body.append(backdrop, el);
    openSheets++;
    sheetStack.push(el);
    document.documentElement.style.overflow = 'hidden';
    requestAnimationFrame(() => requestAnimationFrame(() => { backdrop.classList.add('open'); el.classList.add('open'); }));
    if (window.Sounds) Sounds.play('open'); // only when sounds are turned on (sounds.js)
    const first = el.querySelector('.sheet-foot .btn, .sheet-body input:checked, .sheet-body button, .sheet-body a, .sheet-close');
    setTimeout(() => (first || el).focus({ preventScroll: true }), 60);

    let closed = false;
    function close() {
      if (closed) return;
      closed = true;
      backdrop.classList.remove('open');
      el.classList.remove('open');
      document.removeEventListener('keydown', onKey, true);
      const at = sheetStack.indexOf(el);
      if (at >= 0) sheetStack.splice(at, 1);
      const done = () => { backdrop.remove(); el.remove(); };
      el.addEventListener('transitionend', done, { once: true });
      setTimeout(done, 500);
      if (--openSheets <= 0) { openSheets = 0; document.documentElement.style.overflow = ''; }
      if (opener && opener.focus && document.contains(opener)) opener.focus({ preventScroll: true });
      if (onClose) onClose();
    }
    function onKey(e) {
      // A drawer opened on top of this one handles the key; menus and the search box never see it.
      if (sheetStack[sheetStack.length - 1] !== el) return;
      if (e.key === 'Escape') { e.stopPropagation(); close(); return; }
      if (e.key !== 'Tab') return;
      // Keep the keyboard inside the dialog
      const items = [...el.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])')].filter((x) => x.offsetParent !== null);
      if (!items.length) return;
      const [a, z] = [items[0], items[items.length - 1]];
      if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
      else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
    }
    document.addEventListener('keydown', onKey, true);
    backdrop.addEventListener('click', close);
    el.querySelector('.sheet-close').addEventListener('click', close);
    return { el, body: el.querySelector('.sheet-body'), close };
  }

  // ---------------------------------------------------------------- Messages with Undo
  // UI.notify(text, { undo, ms }) shows a short message at the bottom of the screen. It never takes the
  // focus and never blocks the page. With undo, an Undo button calls it once and the message goes away.
  // A newer message replaces the older one (whose Undo is then gone). The timer waits while the mouse
  // or the keyboard is on the message.
  let toastEl = null;
  let toastTimer = null;
  function notify(text, { undo, ms = undo ? 8000 : 4000 } = {}) {
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.className = 'ui-toast';
      toastEl.setAttribute('role', 'status');
      toastEl.setAttribute('aria-live', 'polite');
      document.body.appendChild(toastEl);
      const hold = () => clearTimeout(toastTimer);
      const resume = () => { if (toastEl.classList.contains('show')) toastTimer = setTimeout(hideToast, 2500); };
      toastEl.addEventListener('pointerenter', hold);
      toastEl.addEventListener('pointerleave', resume);
      toastEl.addEventListener('focusin', hold);
      toastEl.addEventListener('focusout', resume);
      toastEl.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); hideToast(); } });
    }
    clearTimeout(toastTimer);
    toastEl.innerHTML = `<span class="ui-toast-text"></span>${undo ? `<button class="ui-toast-undo" type="button">${icon('undo')}<span>Undo</span></button>` : ''}
      <button class="ui-toast-close" type="button" title="Close" aria-label="Close">${icon('close')}</button>`;
    toastEl.querySelector('.ui-toast-text').textContent = text;
    if (undo) {
      toastEl.querySelector('.ui-toast-undo').addEventListener('click', () => { hideToast(); undo(); }, { once: true });
    }
    toastEl.querySelector('.ui-toast-close').addEventListener('click', hideToast);
    toastEl.classList.add('show');
    toastTimer = setTimeout(hideToast, ms);
  }
  function hideToast() {
    clearTimeout(toastTimer);
    if (!toastEl) return;
    const hadFocus = toastEl.contains(document.activeElement);
    toastEl.classList.remove('show');
    if (hadFocus) document.activeElement.blur();
  }

  // ---------------------------------------------------------------- Display settings
  // Pages can add their own settings (the bookshelf adds book size and list view).
  // { first: true } puts a setting straight under Theme (seasons.js uses it for Season and Background effect).
  const extraSettings = [];
  let firstSettings = 0;
  function choiceGroup(name, options, cls = '') {
    const current = getPref(name);
    return `<div class="choice-grid ${cls}" role="radiogroup">${options.map(([value, label, art]) => `
      <label class="choice"><input type="radio" name="${name}" value="${value}" ${value === current ? 'checked' : ''}>${art}<span>${escapeHtml(label)}</span></label>`).join('')}</div>`;
  }
  function openDisplay() {
    const body = `
      <section class="setting">
        <h3>Theme</h3>
        <p>High contrast is easiest to read on a projector or in a bright room.</p>
        ${choiceGroup('theme', [
          ['light', 'Light', '<span class="swatch-preview light"><i></i><b><span></span><span></span></b></span>'],
          ['dark', 'Dark', '<span class="swatch-preview dark"><i></i><b><span></span><span></span></b></span>'],
          ['contrast', 'High contrast', '<span class="swatch-preview contrast"><i></i><b><span></span><span></span></b></span>'],
        ])}
      </section>
      ${extraSettings.map((s) => `<section class="setting"><h3>${escapeHtml(s.title)}</h3>${s.help ? `<p>${escapeHtml(s.help)}</p>` : ''}${choiceGroup(s.name, s.options, s.cls || 'two')}</section>`).join('')}
      <button class="btn secondary shortcuts-btn" type="button">${icon('keyboard')}<span>Keyboard shortcuts</span></button>`;
    const s = sheet({ title: 'Display', body });
    s.body.querySelector('.shortcuts-btn').addEventListener('click', openShortcuts);
    s.body.addEventListener('change', (e) => {
      if (e.target.matches('input[type=radio]')) setPref(e.target.name, e.target.value);
    });
    return s;
  }

  // ---------------------------------------------------------------- Keyboard shortcuts
  // "?" (or the button under Display) lists them. Pages add their own with UI.addShortcuts(title, rows),
  // rows being [[keys...], 'what it does'].
  const shortcutGroups = [];
  const mac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
  function addShortcuts(title, rows) { shortcutGroups.push({ title, rows }); }
  function openShortcuts() {
    const keys = (list) => list.map((k) => (k === '…' || k === '+' ? `<span class="kbd-sep">${k}</span>` : `<kbd>${escapeHtml(k)}</kbd>`)).join('');
    const groups = [{ title: 'Everywhere', rows: [
      [['/'], 'Search'],
      [[mac ? '⌘' : 'Ctrl', '+', 'K'], 'Search, even while typing in another box'],
      [['Esc'], 'Close the top drawer or menu'],
      [['?'], 'Show these shortcuts'],
    ] }, ...shortcutGroups];
    const body = groups.map((g) => `<section class="setting"><h3>${escapeHtml(g.title)}</h3><dl class="shortcut-list">${g.rows.map(([k, text]) => `<dt>${keys(k)}</dt><dd>${escapeHtml(text)}</dd>`).join('')}</dl></section>`).join('')
      + '<p class="shortcut-note">Shortcuts never fire while you type in a box.</p>';
    return sheet({ title: 'Keyboard shortcuts', body });
  }
  document.addEventListener('keydown', (e) => {
    if (e.key !== '?' || e.ctrlKey || e.metaKey || e.altKey || sheetStack.length) return;
    const t = e.target;
    if (t.closest && t.closest('input, textarea, select, [contenteditable]')) return;
    if (!document.querySelector('.topbar')) return;
    e.preventDefault();
    openShortcuts();
  });

  // ---------------------------------------------------------------- Top bar
  function setupTopbar() {
    const bar = document.querySelector('.topbar');
    if (!bar) return;
    // Search box: magnifier icon, and a "/" hint for keyboards
    const search = bar.querySelector('input.search');
    if (search && !search.closest('.search-box')) {
      const box = document.createElement('div');
      box.className = 'search-box';
      search.before(box);
      box.innerHTML = icon('search');
      box.appendChild(search);
      box.insertAdjacentHTML('beforeend', '<kbd aria-hidden="true">/</kbd>');
      search.setAttribute('aria-label', search.getAttribute('placeholder') || 'Search');
      const mark = () => box.classList.toggle('has-text', Boolean(search.value));
      search.addEventListener('input', mark);
      const jump = () => {
        // An open menu would sit over the search box: close it first.
        document.querySelectorAll('.menu:not(.hidden)').forEach((m) => m.classList.add('hidden'));
        search.focus();
        search.select();
      };
      document.addEventListener('keydown', (e) => {
        const t = e.target;
        // Ctrl+K (Cmd+K on a Mac) works from anywhere, even inside another box, since it types nothing.
        // Not while a drawer is open: the drawer keeps the keyboard until it is closed.
        if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (e.key === 'k' || e.key === 'K')) {
          if (sheetStack.length) return;
          e.preventDefault();
          jump();
          return;
        }
        if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
        if (t.closest && t.closest('input, textarea, select, [contenteditable], .sheet')) return;
        e.preventDefault();
        jump();
      });
      // Escape in the search box: an open menu closes first; then the words are cleared (with Undo);
      // pressed again on an empty box, the cursor leaves the box. Nothing else on the page changes.
      search.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape' || document.querySelector('.menu:not(.hidden)')) return;
        e.preventDefault();
        if (!search.value) { search.blur(); return; }
        const was = search.value;
        search.value = '';
        search.dispatchEvent(new Event('input', { bubbles: true }));
        notify('Search cleared', { undo: () => {
          search.value = was;
          search.dispatchEvent(new Event('input', { bubbles: true }));
          search.focus();
        } });
      });
    }
    // Display button beside Menu
    const menuBtn = bar.querySelector('#menuBtn');
    if (menuBtn && !menuBtn.closest('.topbar-actions')) {
      const actions = document.createElement('div');
      actions.className = 'topbar-actions';
      menuBtn.before(actions);
      const display = document.createElement('button');
      display.type = 'button';
      display.id = 'displayBtn';
      display.className = 'btn secondary icon-only';
      display.title = 'Display';
      display.setAttribute('aria-label', 'Display');
      const paint = () => { display.innerHTML = icon({ light: 'sun', dark: 'moon', contrast: 'contrast' }[getPref('theme')]); };
      paint();
      document.addEventListener('ui-pref', paint);
      display.addEventListener('click', openDisplay);
      actions.append(display, menuBtn);
      // Sounds on / off (sounds.js). Off until turned on; kept on this smartboard.
      if (window.Sounds) {
        const sound = document.createElement('button');
        sound.type = 'button';
        sound.id = 'soundBtn';
        sound.className = 'btn secondary icon-only sound-btn';
        const paintSound = () => {
          const on = Sounds.enabled();
          sound.innerHTML = icon(on ? 'soundOn' : 'soundOff');
          sound.setAttribute('aria-pressed', String(on));
          sound.title = on ? 'Sounds on' : 'Sounds off';
          sound.setAttribute('aria-label', 'Sounds');
        };
        paintSound();
        sound.addEventListener('click', () => {
          const on = Sounds.setEnabled(!Sounds.enabled());
          notify(on ? 'Soft sounds on' : 'Sounds off');
        });
        document.addEventListener('ui-sounds', paintSound);
        // Changed in another tab on this smartboard
        window.addEventListener('storage', (e) => { if (e.key === Sounds.KEY || e.key === null) paintSound(); });
        actions.prepend(sound);
      }
    }
    // Keep the shelf toolbar just under the top bar, however tall the top bar is
    const measure = () => document.documentElement.style.setProperty('--topbar-h', bar.offsetHeight + 'px');
    measure();
    if ('ResizeObserver' in window) new ResizeObserver(measure).observe(bar);
  }
  setupTopbar();

  window.UI = {
    sheet,
    getPref,
    setPref,
    openDisplay,
    addSetting: (s) => { if (s.first) extraSettings.splice(firstSettings++, 0, s); else extraSettings.push(s); },
    addShortcuts,
    openShortcuts,
    // True while a drawer or dialog is open (including one still sliding in or out).
    sheetOpen: () => sheetStack.length > 0,
    notify,
  };
})();
