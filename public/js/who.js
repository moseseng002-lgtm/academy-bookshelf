// "Who's teaching?": pick your name and type your PIN, add a teacher, or change one.
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  $('logo').innerHTML = icon('book');
  const params = new URLSearchParams(location.search);
  const nextUrl = (() => {
    const n = params.get('next');
    return n && n.startsWith('/') && !n.startsWith('//') && !n.startsWith('/who') ? n : '/';
  })();
  let teachers = [];
  let chosen = null; // the teacher whose PIN is being typed
  let mode = 'add'; // the form: 'add', 'edit' or 'forgot'

  const show = (view) => ['pickView', 'pinView', 'formView'].forEach((v) => $(v).classList.toggle('hidden', v !== view));
  const initials = (name) => name.split(/\s+/).filter((w) => /\w/.test(w)).slice(-2).map((w) => w.replace(/^[^\p{L}\p{N}]+/u, '')[0] || '').join('').toUpperCase() || '?';
  const avatar = (t) => `<span class="who-avatar" style="--c:${escapeHtml(t.color || '#e8613c')}">${escapeHtml(initials(t.name))}</span>`;

  function go() {
    // Start this teacher's things afresh in this browser (the next page fetches them).
    try { localStorage.removeItem('profile-unsaved'); } catch (e) { /* private mode */ }
    location.href = nextUrl;
  }

  // ---------------------------------------------------------------- 1. Names
  async function load() {
    const r = await api('/api/teachers');
    teachers = r.teachers;
    document.title = `Who's teaching? - ${r.siteName}`;
    $('grid').innerHTML = teachers.map((t) => `<button class="who-tile" data-id="${escapeHtml(t.id)}">${avatar(t)}<span>${escapeHtml(t.name)}</span></button>`).join('')
      + `<button class="who-tile add" id="addTile">${'<span class="who-avatar add">' + icon('plus') + '</span>'}<span>Add a teacher</span></button>`;
    if (!teachers.length) openForm('add');
    else show('pickView');
  }
  $('grid').addEventListener('click', (e) => {
    const tile = e.target.closest('.who-tile');
    if (!tile) return;
    if (tile.classList.contains('add')) return openForm('add');
    openPin(teachers.find((t) => t.id === tile.dataset.id));
  });
  $('logoutBtn').addEventListener('click', logout);

  // ---------------------------------------------------------------- 2. PIN
  let typed = '';
  $('pinPad').innerHTML = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'back']
    .map((k) => (k === '' ? '<span></span>' : `<button type="button" data-k="${k}">${k === 'back' ? icon('back') : k}</button>`)).join('');
  function drawDots() {
    [...$('pinDots').children].forEach((d, i) => d.classList.toggle('on', i < typed.length));
  }
  function openPin(t) {
    chosen = t;
    typed = '';
    drawDots();
    $('pinError').textContent = '';
    $('pinAvatar').outerHTML = `<div class="who-avatar big" id="pinAvatar" style="--c:${escapeHtml(t.color)}">${escapeHtml(initials(t.name))}</div>`;
    $('pinName').textContent = t.name;
    show('pinView');
  }
  async function pressKey(k) {
    if (k === 'back') typed = typed.slice(0, -1);
    else if (typed.length < 4) typed += k;
    drawDots();
    if (typed.length < 4) return;
    const pin = typed;
    try {
      await api(`/api/teachers/${encodeURIComponent(chosen.id)}/select`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin }),
      });
      go();
    } catch (err) {
      typed = '';
      drawDots();
      $('pinError').textContent = err.message;
      $('pinDots').classList.remove('shake');
      void $('pinDots').offsetWidth;
      $('pinDots').classList.add('shake');
    }
  }
  $('pinPad').addEventListener('click', (e) => { const b = e.target.closest('[data-k]'); if (b) pressKey(b.dataset.k); });
  document.addEventListener('keydown', (e) => {
    if ($('pinView').classList.contains('hidden')) return;
    if (/^\d$/.test(e.key)) pressKey(e.key);
    else if (e.key === 'Backspace') pressKey('back');
    else if (e.key === 'Escape') show('pickView');
  });
  $('pinBack').addEventListener('click', () => show('pickView'));
  $('pinEdit').addEventListener('click', () => openForm('edit'));
  $('pinForgot').addEventListener('click', () => openForm('forgot'));

  // ---------------------------------------------------------------- 3. Add or change
  function openForm(m) {
    mode = m;
    $('form').reset();
    $('formError').textContent = '';
    const editing = m !== 'add';
    $('formTitle').textContent = m === 'add' ? 'Add a teacher' : m === 'edit' ? `Change ${chosen.name}` : `New PIN for ${chosen.name}`;
    $('formHelp').textContent = m === 'add' ? 'Type your name and choose a 4-number PIN that only you know.'
      : m === 'edit' ? 'Type your PIN now, then change your name or choose a new PIN. Leave the new PIN empty to keep it.'
        : 'Type the teacher password (the one used to open the bookshelf), then choose a new PIN.';
    $('oldPinField').classList.toggle('hidden', m !== 'edit');
    $('passwordField').classList.toggle('hidden', m !== 'forgot');
    $('name').value = editing ? chosen.name : '';
    const side = editing ? chosen.side : 'english';
    document.querySelectorAll('input[name=side]').forEach((r) => { r.checked = r.value === side; });
    $('newPinLabel').textContent = m === 'edit' ? 'New PIN (optional)' : m === 'forgot' ? 'New PIN (4 numbers)' : 'PIN (4 numbers)';
    $('formRemove').classList.toggle('hidden', !editing);
    $('formBack').classList.toggle('hidden', m === 'add' && !teachers.length);
    show('formView');
    (m === 'edit' ? $('oldPin') : m === 'forgot' ? $('password') : $('name')).focus();
  }
  $('formBack').addEventListener('click', () => (mode === 'add' ? show('pickView') : openPin(chosen)));

  function proof() {
    return mode === 'forgot' ? { password: $('password').value } : { pin: $('oldPin').value };
  }

  $('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = $('formError');
    err.textContent = '';
    const name = $('name').value.trim();
    const side = (document.querySelector('input[name=side]:checked') || {}).value || 'english';
    const pin = $('newPin').value;
    if (!name) { err.textContent = 'Please type a name.'; return; }
    if ((mode !== 'edit' || pin) && !/^\d{4}$/.test(pin)) { err.textContent = 'The PIN must be 4 numbers.'; return; }
    if (pin !== $('newPin2').value) { err.textContent = 'The two PINs are not the same.'; return; }
    $('formSave').disabled = true;
    try {
      if (mode === 'add') {
        await api('/api/teachers', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, pin, side }) });
        go();
        return;
      }
      const body = { ...proof(), name, side };
      if (pin) body.newPin = pin;
      await api(`/api/teachers/${encodeURIComponent(chosen.id)}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      // Now open the bookshelf as this teacher.
      await api(`/api/teachers/${encodeURIComponent(chosen.id)}/select`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin: pin || $('oldPin').value }),
      });
      go();
    } catch (x) {
      err.textContent = x.message;
    } finally {
      $('formSave').disabled = false;
    }
  });

  let removeArmed = false;
  $('formRemove').addEventListener('click', async () => {
    const err = $('formError');
    if (!removeArmed) {
      removeArmed = true;
      $('formRemove').textContent = `Tap again to remove ${chosen.name} and their saved things`;
      setTimeout(() => { removeArmed = false; $('formRemove').textContent = 'Remove this teacher'; }, 5000);
      return;
    }
    try {
      await api(`/api/teachers/${encodeURIComponent(chosen.id)}`, { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(proof()) });
      await load();
    } catch (x) {
      err.textContent = mode === 'edit' && !$('oldPin').value ? 'Type your PIN now first.' : x.message;
    }
  });

  load().catch((err) => {
    if (err.message !== 'Not logged in') { $('grid').innerHTML = `<div class="error">${escapeHtml(err.message)}</div>`; show('pickView'); }
  });
})();
