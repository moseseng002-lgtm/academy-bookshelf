// The Audio page: every book's tracks by unit, plus added audio, with one big player at the bottom.
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const audio = $('audio');
  $('logo').innerHTML = icon('book');
  $('menuBtn').innerHTML = icon('menu') + '<span>Menu</span>';
  $('abPrev').innerHTML = icon('prevTrack');
  $('abNext').innerHTML = icon('nextTrack');
  $('abPlay').innerHTML = icon('play');
  $('videoClose').innerHTML = icon('close');

  let data = null;
  let groups = [];
  let current = Store.get('audio-group', ''); // an unknown group falls back to the first in renderTabs()
  let queue = []; // the tracks shown, in order (for Previous / Next)
  let playing = null;
  const listener = () => Boolean(data && data.role === 'listener'); // came in by the student link: no books

  const fmt = (t) => (isFinite(t) ? `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}` : '0:00');

  // ---------------------------------------------------------------- Book tabs and the track list
  function renderTabs() {
    if (!groups.some((g) => g.group === current)) current = groups.length ? groups[0].group : '';
    $('bookTabs').innerHTML = groups.map((g) => `<button class="shelf-tab ${g.group === current ? 'active' : ''}" data-g="${escapeHtml(g.group)}">${escapeHtml(g.group)} <small>${g.items.length}</small></button>`).join('');
    $('bookTabs').classList.toggle('hidden', groups.length < 2);
  }
  $('bookTabs').addEventListener('click', (e) => {
    const b = e.target.closest('[data-g]');
    if (!b) return;
    current = b.dataset.g;
    Store.set('audio-group', current);
    renderTabs();
    renderTracks();
  });

  function renderTracks() {
    const el = $('tracks');
    const q = $('search').value.trim().toLowerCase();
    // A search looks through every book; otherwise only the chosen book is shown.
    const shown = q ? groups : groups.filter((g) => g.group === current);
    queue = [];
    el.innerHTML = '';
    for (const g of shown) {
      const items = g.items.filter((it) => !q || `${g.group} ${it.section || ''} ${it.number || ''} ${it.title}`.toLowerCase().includes(q));
      if (!items.length) continue;
      const box = document.createElement('section');
      box.className = 'track-book';
      const head = document.createElement('h2');
      head.innerHTML = `<span class="fold-title">${escapeHtml(g.group)}</span>${g.book && !listener() ? ` <a class="group-link" href="/reader?book=${encodeURIComponent(g.book)}">Open the book</a>` : ''}`;
      const body = document.createElement('div');
      box.append(head, body);
      // While searching, everything found is shown open and nothing is remembered.
      makeFold(head, body, { page: 'audio', key: g.group, count: items.length, remember: !q });
      let section = null;
      let list = null;
      let unitIndex = 0;
      for (const it of items) {
        const sec = it.section || '';
        if (!list || sec !== section) {
          section = sec;
          list = document.createElement('div');
          list.className = 'track-list';
          if (sec) {
            const h = document.createElement('h3');
            h.className = 'track-unit';
            h.innerHTML = `<span class="fold-title">${escapeHtml(sec)}</span>`;
            body.append(h, list);
            const n = items.filter((x) => (x.section || '') === sec).length;
            makeFold(h, list, { page: 'audio', key: `${g.group}|${sec}`, open: unitIndex === 0, count: n, remember: !q });
            if (q) h.fold(true, false);
            unitIndex++;
          } else {
            body.appendChild(list);
          }
        }
        const track = { ...it, group: g.group, book: g.book };
        queue.push(track);
        list.appendChild(trackRow(track, g));
      }
      el.appendChild(box);
    }
    // Open all / Close all work on the units, so the book stays open.
    foldBar(el, el.querySelector('.track-unit') ? '.track-unit' : '.fold-head');
    if (!queue.length) {
      el.innerHTML = `<div class="empty">${q ? 'No tracks match your search.' : 'No audio yet.' + (data.canManage ? ' Add a book with sound files, or add audio above.' : '')}</div>`;
    }
    markPlaying();
  }

  function trackRow(t, g) {
    const row = document.createElement('div');
    row.className = 'track';
    row.dataset.url = t.url;
    row.innerHTML = `
      <button class="track-play" title="Play">${icon('play')}</button>
      <button class="track-main">
        ${t.number ? `<span class="track-num">${escapeHtml(t.number)}</span>` : ''}
        <span class="track-title">${escapeHtml(t.title)}</span>
      </button>
      ${t.videoUrl ? `<span class="track-tag" title="This track has a read-along video">${icon('video')}</span>` : ''}
      ${t.page && !listener() ? `<a class="track-page" href="/reader?book=${encodeURIComponent(t.book)}&page=${t.page}" title="Open this page in the book">p. ${t.page}</a>` : ''}
      ${data.canManage && !g.book ? '<button class="btn secondary small danger" data-remove="1">Remove</button>' : ''}`;
    const play = () => (playing && playing.url === t.url ? togglePlay() : start(t));
    row.querySelector('.track-play').addEventListener('click', play);
    row.querySelector('.track-main').addEventListener('click', play);
    const rm = row.querySelector('[data-remove]');
    if (rm) rm.addEventListener('click', async () => {
      if (!rm.classList.contains('confirm')) { rm.classList.add('confirm'); rm.textContent = 'Tap again to remove'; return; }
      await api(`/api/resources?area=audio&file=${encodeURIComponent(t.file)}`, { method: 'DELETE' }).catch((err) => { rm.textContent = err.message; });
      await load();
    });
    return row;
  }

  function markPlaying() {
    document.querySelectorAll('.track').forEach((r) => {
      const on = playing && r.dataset.url === playing.url;
      r.classList.toggle('current', Boolean(on));
      r.querySelector('.track-play').innerHTML = icon(on && !audio.paused ? 'pause' : 'play');
      // Play all moves into the next unit: open it so the playing track can be seen.
      if (on) {
        for (let box = r.closest('[hidden]'); box; box = box.parentElement && box.parentElement.closest('[hidden]')) {
          const head = box.previousElementSibling;
          if (head && head.fold) head.fold(true, false); else break;
        }
      }
    });
  }

  // ---------------------------------------------------------------- The player
  function start(t) {
    playing = t;
    audio.src = t.url;
    audio.play().catch(() => {});
    $('bar').classList.remove('hidden');
    document.body.classList.add('has-player');
    $('abNum').textContent = t.number || '';
    $('abNum').classList.toggle('hidden', !t.number);
    $('abTitle').textContent = t.title;
    $('abBook').textContent = [t.group, t.section].filter(Boolean).join(' · ');
    $('abPage').classList.toggle('hidden', !t.page || listener());
    if (t.page) $('abPage').href = `/reader?book=${encodeURIComponent(t.book)}&page=${t.page}`;
    $('abVideo').classList.toggle('hidden', !t.videoUrl);
    markPlaying();
  }
  function togglePlay() { if (audio.paused) audio.play(); else audio.pause(); }
  function step(d) {
    const i = queue.findIndex((t) => playing && t.url === playing.url);
    const next = queue[i + d];
    if (next) start(next);
  }
  $('abPlay').addEventListener('click', togglePlay);
  $('abPrev').addEventListener('click', () => (audio.currentTime > 3 ? (audio.currentTime = 0) : step(-1)));
  $('abNext').addEventListener('click', () => step(1));
  const update = () => {
    $('abPlay').innerHTML = icon(audio.paused ? 'play' : 'pause');
    markPlaying();
  };
  audio.addEventListener('play', update);
  audio.addEventListener('pause', update);
  audio.addEventListener('ended', () => { update(); if ($('abAuto').classList.contains('active') && !audio.loop) step(1); });
  let seeking = false;
  audio.addEventListener('timeupdate', () => {
    $('abTime').textContent = fmt(audio.currentTime);
    $('abDur').textContent = fmt(audio.duration);
    if (!seeking && audio.duration) $('abSeek').value = Math.round((audio.currentTime / audio.duration) * 1000);
  });
  $('abSeek').addEventListener('input', () => { seeking = true; if (audio.duration) audio.currentTime = ($('abSeek').value / 1000) * audio.duration; });
  $('abSeek').addEventListener('change', () => { seeking = false; });
  document.querySelectorAll('[data-rate]').forEach((b) => b.addEventListener('click', () => {
    audio.playbackRate = Number(b.dataset.rate);
    document.querySelectorAll('[data-rate]').forEach((x) => x.classList.toggle('active', x === b));
  }));
  $('abRepeat').addEventListener('click', () => { audio.loop = !audio.loop; $('abRepeat').classList.toggle('active', audio.loop); });
  $('abAuto').addEventListener('click', () => $('abAuto').classList.toggle('active'));
  $('abVideo').addEventListener('click', () => {
    if (!playing || !playing.videoUrl) return;
    audio.pause();
    $('videoTitle').textContent = playing.title;
    $('video').src = playing.videoUrl;
    $('videoModal').classList.remove('hidden');
    $('video').play().catch(() => {});
  });
  const closeVideo = () => { $('video').pause(); $('video').removeAttribute('src'); $('video').load(); $('videoModal').classList.add('hidden'); };
  $('videoClose').addEventListener('click', closeVideo);
  document.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' && e.target.type !== 'range') return;
    if (e.key === 'Escape') closeVideo();
    else if (e.key === ' ' && playing) { e.preventDefault(); togglePlay(); }
  });

  // ---------------------------------------------------------------- Adding audio (teachers)
  $('uploadBtn').addEventListener('click', async () => {
    const files = [...$('files').files];
    if (!files.length) { $('files').click(); return; }
    const group = $('group').value.trim() || 'Other';
    $('uploadBtn').disabled = true;
    await uploadAll(files, $('progress'), (f) => `/api/resources/upload?area=audio&group=${encodeURIComponent(group)}&name=${encodeURIComponent(f.name)}`);
    $('uploadBtn').disabled = false;
    $('files').value = '';
    current = group;
    await load();
  });

  $('search').addEventListener('input', renderTracks);

  async function load() {
    data = await api('/api/resources');
    if (!Array.isArray(data.audio)) {
      // The pages were updated but the bookshelf program itself is still the old one.
      const e = new Error('The bookshelf was updated, but the program is still running the old version. Close the bookshelf window on the PC and start it again, then reload this page.');
      e.data = data;
      throw e;
    }
    groups = data.audio;
    renderTabs();
    renderTracks();
  }

  // Show the section buttons straight away, so they are there even if loading fails.
  sectionNav('audio');
  load().then(() => {
    setSiteName(data.siteName);
    document.title = `Audio - ${data.siteName}`;
    sectionNav('audio', data.role);
    if (data.canManage) setupUploadToggle('Add audio');
    $('groupList').innerHTML = groups.filter((g) => !g.book).map((g) => `<option value="${escapeHtml(g.group)}">`).join('');
    pageMenu(data);
  }).catch((err) => {
    if (err.data) { setSiteName(err.data.siteName); sectionNav('audio', err.data.role); }
    pageMenu(err.data || null);
    showLoadError($('tracks'), err);
  });
})();
