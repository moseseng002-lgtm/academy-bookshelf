// The Videos and Teacher resources pages.
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const area = document.body.dataset.area; // 'videos' or 'teacher'
  const isVideos = area === 'videos';
  $('logo').innerHTML = icon('book');
  $('menuBtn').innerHTML = icon('menu') + '<span>Menu</span>';
  $('videoClose').innerHTML = icon('close');
  let data = null;

  const buildMenu = () => pageMenu(data);

  // ---------------------------------------------------------------- Showing the files
  const EXT_LABEL = { pdf: 'PDF', doc: 'Word', docx: 'Word', ppt: 'PowerPoint', pptx: 'PowerPoint', xls: 'Excel', xlsx: 'Excel', hwp: 'Hangul', hwpx: 'Hangul', mp3: 'Sound', m4a: 'Sound', wav: 'Sound', mp4: 'Video', zip: 'Zip', txt: 'Text', jpg: 'Picture', jpeg: 'Picture', png: 'Picture', webp: 'Picture' };
  const OPENS_IN_BROWSER = ['pdf', 'jpg', 'jpeg', 'png', 'webp', 'mp3', 'm4a', 'wav', 'ogg', 'aac', 'mp4', 'm4v', 'webm', 'mov', 'txt'];

  function render() {
    const q = $('search').value.trim().toLowerCase();
    const groups = (isVideos ? data.videos : data.teacher)
      .map((g) => ({ ...g, items: g.items.filter((it) => !q || `${g.group} ${it.title}`.toLowerCase().includes(q)) }))
      .filter((g) => g.items.length);
    const el = $('groups');
    if (!groups.length) {
      el.innerHTML = `<div class="empty">${q ? 'Nothing matches your search.'
        : isVideos ? 'No videos yet.' + (data.canManage ? ' Add some above, or put them in a book\'s video folder.' : '')
          : 'No teacher resources yet.' + (data.canManage ? ' Add worksheets, tests and other files above.' : '')}</div>`;
      return;
    }
    el.innerHTML = '';
    for (const g of groups) {
      const section = document.createElement('section');
      section.className = 'shelf';
      section.innerHTML = `<h2><span class="fold-title">${escapeHtml(g.group)}</span>${g.book ? ` <a class="group-link" href="/reader?book=${encodeURIComponent(g.book)}">Open the book</a>` : ''}</h2>`;
      const row = document.createElement('div');
      row.className = isVideos ? 'video-grid' : 'file-list';
      for (const it of g.items) row.appendChild(isVideos ? videoCard(g, it) : fileRow(g, it));
      section.appendChild(row);
      makeFold(section.querySelector('h2'), row, { page: area, key: g.group, count: g.items.length, remember: !q });
      el.appendChild(section);
    }
    foldBar(el);
  }

  function videoCard(g, it) {
    const card = document.createElement('div');
    card.className = 'video-card';
    card.innerHTML = `
      <button class="video-thumb" title="Play">
        <video preload="metadata" muted playsinline src="${escapeHtml(it.url)}#t=2"></video>
        <span class="video-play">${icon('play')}</span>
      </button>
      <div class="video-meta"><span>${escapeHtml(it.title)}</span>${removeButton(g, it)}</div>`;
    card.querySelector('.video-thumb').addEventListener('click', () => playVideo(it));
    wireRemove(card, g, it);
    return card;
  }

  function fileRow(g, it) {
    const row = document.createElement('div');
    row.className = 'file-row';
    const opens = OPENS_IN_BROWSER.includes(it.ext);
    row.innerHTML = `
      <span class="file-icon">${icon('file')}<b>${escapeHtml(EXT_LABEL[it.ext] || it.ext.toUpperCase())}</b></span>
      <span class="file-name">${escapeHtml(it.title)}<small>${fileSize(it.size)}</small></span>
      ${opens ? `<a class="btn secondary small" href="${escapeHtml(it.url)}" target="_blank" rel="noopener">Open</a>` : ''}
      <a class="btn secondary small" href="${escapeHtml(it.url)}" download>${icon('download')}<span>Download</span></a>
      ${removeButton(g, it)}`;
    wireRemove(row, g, it);
    return row;
  }

  // Only files added on this page can be removed here (a book's own videos are managed with the book).
  function removeButton(g, it) {
    return data.canManage && !g.book ? `<button class="btn secondary small danger" data-remove="1">Remove</button>` : '';
  }
  function wireRemove(el, g, it) {
    const b = el.querySelector('[data-remove]');
    if (!b) return;
    b.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (!b.classList.contains('confirm')) {
        b.classList.add('confirm');
        b.textContent = 'Tap again to remove';
        setTimeout(() => { b.classList.remove('confirm'); b.textContent = 'Remove'; }, 4000);
        return;
      }
      try {
        await api(`/api/resources?area=${area}&file=${encodeURIComponent(it.file)}`, { method: 'DELETE' });
        await load();
      } catch (err) {
        b.textContent = err.message;
      }
    });
  }

  function playVideo(it) {
    $('videoTitle').textContent = it.title;
    $('video').src = it.url;
    $('videoModal').classList.remove('hidden');
    $('video').play().catch(() => {});
  }
  function closeVideo() {
    $('video').pause();
    $('video').removeAttribute('src');
    $('video').load();
    $('videoModal').classList.add('hidden');
  }
  $('videoClose').addEventListener('click', closeVideo);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeVideo(); });

  // ---------------------------------------------------------------- Adding files (teachers)
  function setupToggle(label) {
    if (data.canManage) setupUploadToggle(label);
  }

  function setupUpload() {
    setupToggle(isVideos ? 'Add videos' : 'Add teacher resources');
    $('uploadTitle').textContent = isVideos ? 'Add videos' : 'Add teacher resources';
    $('files').accept = isVideos ? '.mp4,.m4v,.webm,.mov,video/*' : '';
    const groups = (isVideos ? data.videos.filter((g) => !g.book) : data.teacher).map((g) => g.group);
    $('groupList').innerHTML = groups.map((n) => `<option value="${escapeHtml(n)}">`).join('');
  }

  $('uploadBtn').addEventListener('click', async () => {
    const files = [...$('files').files];
    if (!files.length) { $('files').click(); return; }
    const group = $('group').value.trim() || 'Other';
    $('uploadBtn').disabled = true;
    await uploadAll(files, $('progress'), (file) => `/api/resources/upload?area=${area}&group=${encodeURIComponent(group)}&name=${encodeURIComponent(file.name)}`);
    $('uploadBtn').disabled = false;
    $('files').value = '';
    await load();
  });

  $('search').addEventListener('input', render);

  async function load() {
    data = await api('/api/resources');
    if (!isVideos && data.role !== 'teacher') { location.href = '/videos'; return; }
    render();
  }

  // Show the section buttons straight away, so they are there even if loading fails.
  sectionNav(isVideos ? 'videos' : 'teacher');
  load().then(() => {
    setSiteName(data.siteName);
    document.title = `${isVideos ? 'Videos' : 'Teacher resources'} - ${data.siteName}`;
    sectionNav(isVideos ? 'videos' : 'teacher', data.role);
    setupUpload();
    buildMenu();
  }).catch((err) => {
    buildMenu();
    if (err.message !== 'Not logged in') $('groups').innerHTML = `<div class="empty">${escapeHtml(err.message)}</div>`;
  });
})();
