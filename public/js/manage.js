// The Manage books page (teachers only): add books, add files, change details, delete.
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  $('logo').innerHTML = icon('book');
  sectionNav('', 'teacher');
  $('menuBtn').innerHTML = icon('menu') + '<span>Menu</span>';
  makeMenu($('menuBtn'), [
    { label: 'Bookshelf', icon: 'book', href: '/' },
    'sep',
    ...classToolItems(),
    'sep',
    { label: 'Log out', icon: 'logout', onClick: logout },
  ]);

  const AUDIO = ['.mp3', '.m4a', '.aac', '.wav', '.ogg'];
  const VIDEO = ['.mp4', '.m4v', '.webm', '.mov'];
  const ext = (name) => (name.match(/\.[^.]+$/) || [''])[0].toLowerCase();
  const isMedia = (name) => AUDIO.includes(ext(name)) || VIDEO.includes(ext(name));
  const bookUrl = (id) => '/api/books/' + encodeURIComponent(id);
  let books = [];

  // Send one file with a progress bar. Returns the server's answer.
  function sendFile(url, file, onProgress) {
    return new Promise((resolve, reject) => {
      const x = new XMLHttpRequest();
      x.open('PUT', url);
      x.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(e.loaded / e.total); };
      x.onload = () => {
        let data = {};
        try { data = JSON.parse(x.responseText); } catch {}
        if (x.status === 401) { location.href = '/login?next=/manage'; return; }
        if (x.status >= 200 && x.status < 300) resolve(data);
        else reject(new Error(data.error || `Upload failed (${x.status})`));
      };
      x.onerror = () => reject(new Error('The connection was lost during the upload.'));
      x.send(file);
    });
  }

  // One line in a progress list: name, bar, and a result.
  function progressRow(list, label) {
    const row = document.createElement('div');
    row.className = 'prog';
    row.innerHTML = `<span class="prog-name">${escapeHtml(label)}</span><span class="prog-bar"><i></i></span><span class="prog-state">Waiting</span>`;
    list.appendChild(row);
    const bar = row.querySelector('i');
    const state = row.querySelector('.prog-state');
    return {
      progress(f) { bar.style.width = Math.round(f * 100) + '%'; state.textContent = Math.round(f * 100) + '%'; },
      done(text) { bar.style.width = '100%'; row.classList.add('ok'); state.textContent = text || 'Done'; },
      fail(text) { row.classList.add('bad'); state.textContent = text; },
    };
  }

  // Where a file from a folder upload should go inside the book.
  // "Book/audio/Unit_1/a.mp3" -> "audio/Unit_1/a.mp3"; "Unit_1/a.mp3" -> "Unit_1/a.mp3" (the server puts it in audio/).
  function folderPath(file) {
    const rel = file.webkitRelativePath || '';
    if (!rel) return '';
    const parts = rel.split('/');
    if (parts.length > 2 && ['audio', 'video'].includes(parts[1].toLowerCase())) return parts.slice(1).join('/');
    return rel;
  }

  async function uploadFiles(id, files, list) {
    let ok = 0;
    for (const file of files) {
      const path = folderPath(file);
      const row = progressRow(list, path || file.name);
      const q = `?name=${encodeURIComponent(file.name)}${path ? `&path=${encodeURIComponent(path)}` : ''}`;
      try {
        const r = await sendFile(bookUrl(id) + '/upload' + q, file, row.progress);
        row.done(r.type === 'pdf' ? 'Book PDF saved' : r.type === 'cover' ? 'Cover saved' : 'Saved');
        ok += 1;
      } catch (err) {
        row.fail(err.message);
      }
    }
    return ok;
  }

  // ---------------------------------------------------------------- Add a new book
  $('addForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const pdf = $('fPdf').files[0];
    if (!pdf) return;
    const list = $('addProgress');
    list.innerHTML = '';
    $('addBtn').disabled = true;
    try {
      const made = await api('/api/books', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: $('fTitle').value, shelf: $('fShelf').value, level: $('fLevel').value, subtitle: $('fSubtitle').value }),
      });
      const media = [...$('fMedia').files, ...[...$('fMediaFolder').files].filter((f) => isMedia(f.name))];
      const files = [pdf, ...($('fCover').files[0] ? [$('fCover').files[0]] : []), ...media];
      const ok = await uploadFiles(made.id, files, list);
      const msg = document.createElement('div');
      msg.className = 'prog-msg';
      msg.innerHTML = ok === files.length
        ? `The book is on the shelf. <a href="/reader?book=${encodeURIComponent(made.id)}">Open it</a> to add play buttons with the Buttons tool.`
        : 'Some files were not saved (see above). You can add them again from the list of books below.';
      list.appendChild(msg);
      if (ok === files.length) $('addForm').reset();
      await loadBooks();
    } catch (err) {
      progressRow(list, 'New book').fail(err.message);
    } finally {
      $('addBtn').disabled = false;
    }
  });

  // ---------------------------------------------------------------- Zip
  $('zipBtn').addEventListener('click', async () => {
    const file = $('zipFile').files[0];
    if (!file) { $('zipFile').click(); return; }
    const list = $('zipProgress');
    list.innerHTML = '';
    const row = progressRow(list, file.name);
    $('zipBtn').disabled = true;
    try {
      const r = await sendFile(`/api/library/import?name=${encodeURIComponent(file.name)}`, file, (f) => {
        row.progress(f);
        if (f >= 1) row.done('Unpacking...');
      });
      row.done('Done');
      for (const b of r.books) {
        const line = document.createElement('div');
        line.className = 'prog-msg' + (b.skipped ? ' bad' : '');
        line.innerHTML = b.skipped
          ? `<b>${escapeHtml(b.id)}</b>: not added. ${escapeHtml(b.skipped)}`
          : `<b>${escapeHtml(b.id)}</b>: ${b.updated ? 'updated' : 'added'} (${b.files} files). <a href="/reader?book=${encodeURIComponent(b.id)}">Open</a>`;
        list.appendChild(line);
      }
      $('zipFile').value = '';
      await loadBooks();
    } catch (err) {
      row.fail(err.message);
    } finally {
      $('zipBtn').disabled = false;
    }
  });

  // ---------------------------------------------------------------- The list of books
  function renderBooks() {
    const q = $('search').value.trim().toLowerCase();
    const shown = books.filter((b) => !q || `${b.title} ${b.shelf} ${b.level} ${b.id}`.toLowerCase().includes(q));
    const el = $('bookList');
    if (!books.length) { el.innerHTML = '<div class="empty">No books yet. Add one above.</div>'; return; }
    if (!shown.length) { el.innerHTML = '<div class="empty">No books match your search.</div>'; return; }
    el.innerHTML = '';
    for (const b of shown) el.appendChild(bookRow(b));
  }

  function bookRow(b) {
    const row = document.createElement('div');
    row.className = 'mrow';
    const counts = [
      `${b.audio} sound file${b.audio === 1 ? '' : 's'}`,
      `${b.video} video${b.video === 1 ? '' : 's'}`,
      `${b.buttons} button${b.buttons === 1 ? '' : 's'}`,
    ].join(' · ');
    row.innerHTML = `
      <div class="mrow-main">
        <div class="mrow-title">${escapeHtml(b.title)}</div>
        <div class="mrow-sub">${escapeHtml([b.shelf, b.level].filter(Boolean).join(' · '))}</div>
        <div class="mrow-sub">${counts}
          ${b.hasPdf ? '' : '<span class="badge warn">No PDF yet</span>'}
          ${b.problem ? '<span class="badge warn">Check book.json</span>' : ''}</div>
      </div>
      <div class="mrow-actions">
        ${b.hasPdf ? `<a class="btn secondary small" href="/reader?book=${encodeURIComponent(b.id)}">Open</a>` : ''}
        <button class="btn secondary small" data-act="edit">Details</button>
        <button class="btn secondary small" data-act="files">Add files</button>
        <button class="btn secondary small danger" data-act="delete">Delete</button>
      </div>
      <div class="mrow-panel hidden"></div>`;
    const panel = row.querySelector('.mrow-panel');
    const openPanel = (html) => {
      const same = !panel.classList.contains('hidden') && panel.dataset.kind === html.kind;
      panel.classList.toggle('hidden', same);
      if (same) return null;
      panel.dataset.kind = html.kind;
      panel.innerHTML = html.body;
      return panel;
    };
    row.querySelector('[data-act="edit"]').addEventListener('click', () => {
      const p = openPanel({ kind: 'edit', body: `
        <form class="form-grid">
          <label class="field">Title<input name="title" maxlength="120" value="${escapeHtml(b.title)}" required></label>
          <label class="field">Shelf<input name="shelf" list="shelfList" maxlength="60" value="${escapeHtml(b.shelf)}"></label>
          <label class="field">Level<input name="level" maxlength="40" value="${escapeHtml(b.level)}"></label>
          <label class="field">Subtitle<input name="subtitle" maxlength="120" value="${escapeHtml(b.subtitle)}"></label>
          <div class="form-actions"><span class="ed-status"></span><button class="btn" type="submit">Save</button></div>
        </form>` });
      if (!p) return;
      const form = p.querySelector('form');
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const body = Object.fromEntries(new FormData(form));
        try {
          await api(bookUrl(b.id), { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
          await loadBooks();
        } catch (err) {
          form.querySelector('.ed-status').textContent = err.message;
        }
      });
    });
    row.querySelector('[data-act="files"]').addEventListener('click', () => {
      const p = openPanel({ kind: 'files', body: `
        <p class="muted">Sound and video files go into the book's audio and video folders. When you choose a folder, its sub-folders are kept
          (for example <i>audio/Unit_1</i>) and files with the same name are replaced, so play buttons that were waiting for a file start working.
          A PDF replaces the book's PDF, and a picture becomes the cover.</p>
        <div class="form-grid">
          <label class="field file-field">Files<input type="file" multiple class="f-files" accept=".pdf,.jpg,.jpeg,.png,.webp,.mp3,.m4a,.aac,.wav,.ogg,.mp4,.m4v,.webm,.mov"></label>
          <label class="field file-field">Or a folder<input type="file" webkitdirectory multiple class="f-folder"></label>
          <div class="form-actions"><button class="btn" type="button">Upload</button></div>
        </div>
        <div class="progress-list"></div>` });
      if (!p) return;
      p.querySelector('.btn').addEventListener('click', async (e) => {
        const files = [...p.querySelector('.f-files').files, ...[...p.querySelector('.f-folder').files].filter((f) => isMedia(f.name))];
        if (!files.length) return;
        const list = p.querySelector('.progress-list');
        list.innerHTML = '';
        e.target.disabled = true;
        await uploadFiles(b.id, files, list);
        e.target.disabled = false;
        const keep = panel.innerHTML;
        await loadBooks(b.id, keep);
      });
    });
    const del = row.querySelector('[data-act="delete"]');
    del.addEventListener('click', async () => {
      if (!del.classList.contains('confirm')) {
        del.classList.add('confirm');
        del.textContent = 'Tap again to delete';
        setTimeout(() => { del.classList.remove('confirm'); del.textContent = 'Delete'; }, 4000);
        return;
      }
      try {
        await api(bookUrl(b.id), { method: 'DELETE' });
        await loadBooks();
        toast(`"${b.title}" was removed from the shelf. It is kept in the #deleted folder inside the library, in case you need it back.`);
      } catch (err) {
        toast(err.message);
      }
    });
    row.dataset.id = b.id;
    return row;
  }

  function toast(text) {
    let t = document.querySelector('.page-toast');
    if (!t) { t = document.createElement('div'); t.className = 'page-toast'; document.body.appendChild(t); }
    t.textContent = text;
    t.classList.remove('hidden');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => t.classList.add('hidden'), 7000);
  }

  // Reload the list. keepId/keepHtml keep an open upload panel (with its results) after the reload.
  async function loadBooks(keepId, keepHtml) {
    const data = await api('/api/manage');
    books = data.books;
    $('readOnly').classList.toggle('hidden', data.writable);
    $('shelfList').innerHTML = data.shelves.map((s) => `<option value="${escapeHtml(s)}">`).join('');
    renderBooks();
    if (keepId && keepHtml) {
      const row = [...document.querySelectorAll('.mrow')].find((r) => r.dataset.id === keepId);
      if (row) {
        const p = row.querySelector('.mrow-panel');
        p.innerHTML = keepHtml; p.dataset.kind = 'done'; p.classList.remove('hidden');
        p.querySelectorAll('input, button').forEach((x) => { x.disabled = true; });
      }
    }
  }

  $('search').addEventListener('input', renderBooks);
  loadBooks().catch((err) => {
    if (err.message === 'Not logged in') return;
    $('bookList').innerHTML = `<div class="empty">${escapeHtml(err.message === 'Only teachers can change books.' ? 'Only teachers can manage books. Log in with the teacher password.' : err.message)}</div>`;
  });
  if (location.hash === '#add') setTimeout(() => $('fTitle').focus(), 100);
})();
