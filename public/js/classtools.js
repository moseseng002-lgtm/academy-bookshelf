// Class tools that work on every page: timer, name picker, scoreboard and whiteboard.
// Each tool opens in a small window that can be dragged around the smartboard.
(function () {
  'use strict';

  const store = {
    get(key, fallback) {
      try { const v = JSON.parse(localStorage.getItem('tools:' + key)); return v == null ? fallback : v; } catch { return fallback; }
    },
    set(key, value) {
      try { localStorage.setItem('tools:' + key, JSON.stringify(value)); } catch {}
    },
  };

  // A small window with a title bar (drag it to move) and a close button.
  const open = {};
  function panel(id, title, extraClass) {
    if (open[id]) { open[id].el.style.zIndex = String(++panel.z); return null; }
    const el = document.createElement('div');
    el.className = 'ct-panel ' + (extraClass || '');
    el.style.zIndex = String(++panel.z);
    el.innerHTML = `<div class="ct-head"><span>${escapeHtml(title)}</span><button class="ct-x" title="Close">${icon('close')}</button></div><div class="ct-body"></div>`;
    document.body.appendChild(el);
    // Each new window opens next to the others instead of on top of them.
    const n = Object.keys(open).length;
    const left = 30 + n * 450;
    el.style.left = Math.max(10, left + el.offsetWidth > window.innerWidth ? window.innerWidth - el.offsetWidth - 20 - (n % 2) * 40 : left) + 'px';
    el.style.top = Math.max(10, 90 + (left + el.offsetWidth > window.innerWidth ? 60 : 0)) + 'px';
    const head = el.querySelector('.ct-head');
    let drag = null;
    head.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button')) return;
      drag = { x: e.clientX - el.offsetLeft, y: e.clientY - el.offsetTop };
      head.setPointerCapture(e.pointerId);
      el.style.zIndex = String(++panel.z);
    });
    head.addEventListener('pointermove', (e) => {
      if (!drag) return;
      el.style.left = Math.max(0, Math.min(window.innerWidth - 80, e.clientX - drag.x)) + 'px';
      el.style.top = Math.max(0, Math.min(window.innerHeight - 50, e.clientY - drag.y)) + 'px';
    });
    head.addEventListener('pointerup', () => { drag = null; });
    const api = { el, body: el.querySelector('.ct-body'), onClose: null };
    el.querySelector('.ct-x').addEventListener('click', () => close(id));
    open[id] = api;
    return api;
  }
  panel.z = 1000;
  function close(id) {
    const p = open[id];
    if (!p) return;
    if (p.onClose) p.onClose();
    p.el.remove();
    delete open[id];
  }

  // A short "ding" when the timer ends (made in the browser, no sound file needed).
  function ding() {
    try {
      const ac = new (window.AudioContext || window.webkitAudioContext)();
      [0, 0.35, 0.7].forEach((t) => {
        const o = ac.createOscillator();
        const g = ac.createGain();
        o.frequency.value = 880;
        o.connect(g); g.connect(ac.destination);
        g.gain.setValueAtTime(0.0001, ac.currentTime + t);
        g.gain.exponentialRampToValueAtTime(0.4, ac.currentTime + t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + t + 0.3);
        o.start(ac.currentTime + t);
        o.stop(ac.currentTime + t + 0.32);
      });
      setTimeout(() => ac.close(), 1500);
    } catch {}
  }

  // ---------------------------------------------------------------- Timer
  function timer() {
    const p = panel('timer', 'Timer', 'ct-timer');
    if (!p) return;
    let total = store.get('timer', 180);
    let left = total;
    let running = false;
    let endAt = 0;
    let tick = null;
    p.body.innerHTML = `
      <div class="ct-time" id="ctTime"></div>
      <div class="ct-row ct-presets">${[1, 2, 3, 5, 10, 15].map((m) => `<button class="chip" data-min="${m}">${m} min</button>`).join('')}</div>
      <div class="ct-row">
        <button class="chip" data-add="-30">-30s</button>
        <button class="chip" data-add="30">+30s</button>
        <button class="chip" data-add="60">+1 min</button>
      </div>
      <div class="ct-row">
        <button class="btn" id="ctStart">Start</button>
        <button class="btn secondary" id="ctReset">Reset</button>
      </div>`;
    const timeEl = p.body.querySelector('#ctTime');
    const startBtn = p.body.querySelector('#ctStart');
    const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
    const show = () => {
      timeEl.textContent = fmt(Math.ceil(left));
      timeEl.classList.toggle('low', running && left <= 10 && left > 0);
      timeEl.classList.toggle('done', left <= 0);
      startBtn.textContent = running ? 'Pause' : left < total && left > 0 ? 'Go on' : 'Start';
    };
    const stop = () => { running = false; clearInterval(tick); tick = null; };
    const set = (s) => { stop(); total = Math.max(5, Math.min(99 * 60, s)); left = total; store.set('timer', total); show(); };
    p.body.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.min) set(Number(b.dataset.min) * 60);
      else if (b.dataset.add) {
        if (running) { endAt += Number(b.dataset.add) * 1000; left = Math.max(0, (endAt - Date.now()) / 1000); show(); }
        else set(left + Number(b.dataset.add));
      } else if (b.id === 'ctStart') {
        if (running) { stop(); show(); return; }
        if (left <= 0) left = total;
        running = true;
        endAt = Date.now() + left * 1000;
        tick = setInterval(() => {
          left = Math.max(0, (endAt - Date.now()) / 1000);
          if (left <= 0) { stop(); ding(); }
          show();
        }, 200);
        show();
      } else if (b.id === 'ctReset') { stop(); left = total; show(); }
    });
    p.onClose = stop;
    show();
  }

  // ---------------------------------------------------------------- Name picker
  function names() {
    const p = panel('names', 'Name picker', 'ct-names');
    if (!p) return;
    let classes = store.get('classes', { 'My class': [] });
    let current = store.get('class', Object.keys(classes)[0]);
    if (!classes[current]) current = Object.keys(classes)[0];
    let picked = [];
    p.body.innerHTML = `
      <div class="ct-row">
        <select id="ctClass"></select>
        <button class="chip" id="ctNewClass">New class</button>
        <button class="chip" id="ctEdit">Edit names</button>
      </div>
      <div class="ct-pick" id="ctPick">?</div>
      <div class="ct-row">
        <button class="btn" id="ctGo">Pick a name</button>
        <label class="ct-check"><input type="checkbox" id="ctNoRepeat" checked> No repeats</label>
      </div>
      <div class="ct-left" id="ctLeft"></div>
      <div class="ct-edit hidden" id="ctEditBox">
        <label>One name on each line<textarea id="ctList" rows="8"></textarea></label>
        <div class="ct-row"><button class="btn secondary" id="ctDelClass">Delete class</button><span class="grow"></span><button class="btn" id="ctSave">Save</button></div>
      </div>`;
    const $ = (s) => p.body.querySelector(s);
    const save = () => { store.set('classes', classes); store.set('class', current); };
    const renderClasses = () => {
      $('#ctClass').innerHTML = Object.keys(classes).map((c) => `<option ${c === current ? 'selected' : ''}>${escapeHtml(c)}</option>`).join('');
      const list = classes[current] || [];
      $('#ctLeft').textContent = list.length
        ? `${list.length - picked.length} of ${list.length} names left`
        : 'Add the names of your students with Edit names.';
    };
    const editMode = (on) => {
      $('#ctEditBox').classList.toggle('hidden', !on);
      if (on) $('#ctList').value = (classes[current] || []).join('\n');
    };
    $('#ctClass').addEventListener('change', (e) => { current = e.target.value; picked = []; save(); renderClasses(); editMode(false); });
    $('#ctNewClass').addEventListener('click', () => {
      let name = 'Class ' + (Object.keys(classes).length + 1);
      while (classes[name]) name += '+';
      classes[name] = [];
      current = name; picked = []; save(); renderClasses(); editMode(true);
      showRename(name);
    });
    function showRename(name) {
      const box = $('#ctEditBox');
      if (box.querySelector('.ct-name')) return;
      const lab = document.createElement('label');
      lab.className = 'ct-name';
      lab.innerHTML = `Class name<input value="${escapeHtml(name)}" maxlength="40">`;
      box.prepend(lab);
    }
    $('#ctEdit').addEventListener('click', () => { const hidden = $('#ctEditBox').classList.contains('hidden'); editMode(hidden); if (hidden) showRename(current); });
    $('#ctSave').addEventListener('click', () => {
      const list = $('#ctList').value.split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 200);
      const nameInput = $('#ctEditBox .ct-name input');
      const newName = nameInput ? nameInput.value.trim().slice(0, 40) : current;
      if (newName && newName !== current && !classes[newName]) { delete classes[current]; current = newName; }
      classes[current] = list;
      picked = []; save(); renderClasses(); editMode(false);
      const lab = $('#ctEditBox .ct-name'); if (lab) lab.remove();
    });
    $('#ctDelClass').addEventListener('click', () => {
      delete classes[current];
      if (!Object.keys(classes).length) classes = { 'My class': [] };
      current = Object.keys(classes)[0]; picked = []; save(); renderClasses(); editMode(false);
    });
    $('#ctGo').addEventListener('click', () => {
      const list = classes[current] || [];
      if (!list.length) { editMode(true); return; }
      const noRepeat = $('#ctNoRepeat').checked;
      let pool = noRepeat ? list.filter((n) => !picked.includes(n)) : list;
      if (!pool.length) { picked = []; pool = list; }
      const choice = pool[Math.floor(Math.random() * pool.length)];
      const pick = $('#ctPick');
      pick.classList.add('spinning');
      let i = 0;
      const spin = setInterval(() => {
        pick.textContent = list[Math.floor(Math.random() * list.length)];
        if (++i > 14) {
          clearInterval(spin);
          pick.textContent = choice;
          pick.classList.remove('spinning');
          if (noRepeat) picked.push(choice);
          if (window.Sounds) Sounds.play('pick'); // only when sounds are turned on (sounds.js)
          renderClasses();
        }
      }, 70);
    });
    renderClasses();
  }

  // ---------------------------------------------------------------- Scoreboard
  const TEAM_COLORS = ['#e74c3c', '#1e66f5', '#1fa39a', '#f39c12', '#8e44ad', '#2c3e50'];
  function score() {
    const p = panel('score', 'Scoreboard', 'ct-score');
    if (!p) return;
    let teams = store.get('teams', [{ name: 'Team A', score: 0 }, { name: 'Team B', score: 0 }]);
    const render = () => {
      p.body.innerHTML = `<div class="ct-teams">${teams.map((t, i) => `
        <div class="ct-team" style="--c:${TEAM_COLORS[i % TEAM_COLORS.length]}">
          <input class="ct-team-name" data-i="${i}" value="${escapeHtml(t.name)}" maxlength="20">
          <div class="ct-team-score">${t.score}</div>
          <div class="ct-row"><button class="chip" data-i="${i}" data-d="-1">-1</button><button class="btn" data-i="${i}" data-d="1">+1</button></div>
        </div>`).join('')}</div>
        <div class="ct-row">
          <button class="chip" id="ctAddTeam" ${teams.length >= 6 ? 'disabled' : ''}>Add team</button>
          <button class="chip" id="ctRemoveTeam" ${teams.length <= 2 ? 'disabled' : ''}>Remove team</button>
          <span class="grow"></span>
          <button class="chip" id="ctZero">Reset scores</button>
        </div>`;
    };
    const save = () => store.set('teams', teams);
    p.body.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.d) { const t = teams[Number(b.dataset.i)]; t.score = Math.max(-99, Math.min(999, t.score + Number(b.dataset.d))); }
      else if (b.id === 'ctAddTeam') teams.push({ name: 'Team ' + String.fromCharCode(65 + teams.length), score: 0 });
      else if (b.id === 'ctRemoveTeam') teams.pop();
      else if (b.id === 'ctZero') teams.forEach((t) => { t.score = 0; });
      else return;
      save(); render();
    });
    p.body.addEventListener('change', (e) => {
      if (e.target.classList.contains('ct-team-name')) { teams[Number(e.target.dataset.i)].name = e.target.value.trim() || 'Team'; save(); }
    });
    render();
  }

  // ---------------------------------------------------------------- Whiteboard
  const WB_COLORS = ['#1d2a44', '#e74c3c', '#1e66f5', '#1fa39a', '#f39c12'];
  function whiteboard() {
    if (document.querySelector('.ct-board')) return;
    const el = document.createElement('div');
    el.className = 'ct-board';
    el.innerHTML = `
      <canvas></canvas>
      <div class="ct-board-bar">
        ${WB_COLORS.map((c, i) => `<button class="swatch ${i === 0 ? 'active' : ''}" style="--c:${c}" data-color="${c}" title="Colour"></button>`).join('')}
        <button class="chip" data-size="3">Thin</button><button class="chip active" data-size="6">Medium</button><button class="chip" data-size="14">Thick</button>
        <button class="chip" data-tool="eraser">Eraser</button>
        <span class="ct-sep"></span>
        <button class="chip active" data-bg="blank">Blank</button><button class="chip" data-bg="lines">Lines</button><button class="chip" data-bg="grid">Grid</button><button class="chip" data-bg="writing">4 lines</button>
        <span class="grow"></span>
        <button class="chip" data-act="undo">Undo</button>
        <button class="chip" data-act="clear">Clear</button>
        <button class="btn" data-act="close">Close</button>
      </div>`;
    document.body.appendChild(el);
    const canvas = el.querySelector('canvas');
    const ctx = canvas.getContext('2d');
    const strokes = [];
    let color = WB_COLORS[0];
    let size = 6;
    let eraser = false;
    let current = null;
    const resize = () => {
      const r = window.devicePixelRatio || 1;
      canvas.width = Math.floor(canvas.clientWidth * r);
      canvas.height = Math.floor(canvas.clientHeight * r);
      ctx.setTransform(r, 0, 0, r, 0, 0);
      draw();
    };
    function draw() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (const s of strokes) {
        ctx.globalCompositeOperation = s.eraser ? 'destination-out' : 'source-over';
        ctx.strokeStyle = s.color;
        ctx.lineWidth = s.eraser ? s.size * 4 : s.size;
        ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        ctx.beginPath();
        s.points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        if (s.points.length === 1) ctx.lineTo(s.points[0][0] + 0.1, s.points[0][1]);
        ctx.stroke();
      }
      ctx.globalCompositeOperation = 'source-over';
    }
    canvas.addEventListener('pointerdown', (e) => {
      canvas.setPointerCapture(e.pointerId);
      current = { color, size, eraser, points: [[e.offsetX, e.offsetY]] };
      strokes.push(current);
      draw();
    });
    canvas.addEventListener('pointermove', (e) => { if (current) { current.points.push([e.offsetX, e.offsetY]); draw(); } });
    canvas.addEventListener('pointerup', () => { current = null; });
    canvas.addEventListener('pointercancel', () => { current = null; });
    const bar = el.querySelector('.ct-board-bar');
    const activate = (sel, b) => { bar.querySelectorAll(sel).forEach((x) => x.classList.remove('active')); b.classList.add('active'); };
    bar.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.color) { color = b.dataset.color; eraser = false; activate('[data-color]', b); bar.querySelector('[data-tool]').classList.remove('active'); }
      else if (b.dataset.size) { size = Number(b.dataset.size); activate('[data-size]', b); }
      else if (b.dataset.tool) { eraser = !eraser; b.classList.toggle('active', eraser); }
      else if (b.dataset.bg) { el.dataset.bg = b.dataset.bg; activate('[data-bg]', b); }
      else if (b.dataset.act === 'undo') { strokes.pop(); draw(); }
      else if (b.dataset.act === 'clear') { strokes.length = 0; draw(); }
      else if (b.dataset.act === 'close') { window.removeEventListener('resize', resize); el.remove(); }
    });
    el.dataset.bg = 'blank';
    window.addEventListener('resize', resize);
    resize();
  }

  window.ClassTools = { timer, names, score, whiteboard, close };
})();
