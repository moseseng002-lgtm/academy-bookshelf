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
    ...teacherMenuItems(),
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
      x.open('PUT', withSide(url));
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
      progress(f) { bar.style.transform = `scaleX(${f})`; state.textContent = Math.round(f * 100) + '%'; },
      done(text) { bar.style.transform = 'scaleX(1)'; row.classList.add('ok'); state.textContent = text || 'Done'; },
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
  // Upload one zip and add every book in it. Reports each book under `list`.
  async function importZipFile(file, list, label) {
    const row = progressRow(list, label || file.name);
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
          : b.area ? `<b>${escapeHtml(b.id)}</b>: added (${b.files} files). <a href="${b.area === 'tests' ? '/tests' : '/resources'}">Open</a>`
            : `<b>${escapeHtml(b.id)}</b>: ${b.updated ? 'updated' : 'added'} (${b.files} files). <a href="/reader?book=${encodeURIComponent(b.id)}">Open</a>`;
        list.appendChild(line);
      }
      if (!r.books.length) {
        const line = document.createElement('div');
        line.className = 'prog-msg bad';
        line.textContent = 'No book was found. Each book needs its PDF.';
        list.appendChild(line);
      }
      return true;
    } catch (err) {
      row.fail(err.message);
      return false;
    }
  }

  $('zipBtn').addEventListener('click', async () => {
    const file = $('zipFile').files[0];
    if (!file) { $('zipFile').click(); return; }
    const list = $('zipProgress');
    list.innerHTML = '';
    $('zipBtn').disabled = true;
    try {
      if (await importZipFile(file, list)) {
        $('zipFile').value = '';
        await loadBooks();
      }
    } finally {
      $('zipBtn').disabled = false;
    }
  });

  // ---------------------------------------------------------------- Drop books here
  // Folders and files dropped on the page are packed into one zip right here in the browser
  // (nothing is compressed, so it is quick) and added like a zip, keeping book.json and the
  // audio and video folders. Dropped zip files are added as they are.
  $('dropIcon').innerHTML = icon('upload');
  const KEEP = ['.pdf', '.json', '.jpg', '.jpeg', '.png', '.webp', ...AUDIO, ...VIDEO];
  // A "Teacher resources" folder may also hold Word, PowerPoint, Excel, Hangul and text files.
  const RES_KEEP = ['.doc', '.docx', '.ppt', '.pptx', '.xls', '.xlsx', '.hwp', '.hwpx', '.txt'];
  const isResPath = (p) => p.split('/').some((x) => /^teacher[ _-]?resources$/i.test(x));
  const skipName = (name) => /^[.@#]/.test(name) || name === '__MACOSX' || /^thumbs\.db$/i.test(name) || name === 'desktop.ini';

  function readAllEntries(dir) {
    const reader = dir.createReader();
    const all = [];
    return new Promise((resolve, reject) => {
      const next = () => reader.readEntries((batch) => {
        if (!batch.length) return resolve(all);
        all.push(...batch);
        next();
      }, reject);
      next();
    });
  }

  // Everything dropped, as [{ file, path }] where path keeps the folders ("Book/audio/a.mp3").
  async function collectDropped(dataTransfer) {
    const out = [];
    const walk = async (entry) => {
      if (skipName(entry.name)) return;
      if (entry.isFile) {
        const file = await new Promise((res, rej) => entry.file(res, rej));
        out.push({ file, path: entry.fullPath.replace(/^\/+/, '') });
      } else if (entry.isDirectory) {
        for (const child of await readAllEntries(entry)) await walk(child);
      }
    };
    const entries = [...dataTransfer.items].map((it) => (it.webkitGetAsEntry ? it.webkitGetAsEntry() : null));
    if (entries.some(Boolean)) {
      for (const e of entries) if (e) await walk(e);
    } else {
      for (const f of dataTransfer.files) out.push({ file: f, path: f.name });
    }
    return out;
  }

  // ---- A small zip writer ("stored", no compression). Reads files in pieces to work out their checksums.
  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();
  async function crc32(file, onBytes) {
    let crc = 0xffffffff;
    const CHUNK = 8 * 1024 * 1024;
    for (let at = 0; at < file.size; at += CHUNK) {
      const buf = new Uint8Array(await file.slice(at, at + CHUNK).arrayBuffer());
      for (let i = 0; i < buf.length; i++) crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
      onBytes(buf.length);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }
  async function makeZip(items, onProgress) {
    const enc = new TextEncoder();
    const parts = [];
    const central = [];
    let offset = 0;
    const total = items.reduce((n, it) => n + it.file.size, 0) || 1;
    let done = 0;
    const d = new Date();
    const dosTime = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    const dosDate = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    for (const { file, path } of items) {
      const name = enc.encode(path);
      const crc = await crc32(file, (n) => { done += n; onProgress(done / total); });
      const head = new DataView(new ArrayBuffer(30));
      head.setUint32(0, 0x04034b50, true); head.setUint16(4, 20, true); head.setUint16(6, 0x0800, true);
      head.setUint16(8, 0, true); head.setUint16(10, dosTime, true); head.setUint16(12, dosDate, true);
      head.setUint32(14, crc, true); head.setUint32(18, file.size, true); head.setUint32(22, file.size, true);
      head.setUint16(26, name.length, true); head.setUint16(28, 0, true);
      const cen = new DataView(new ArrayBuffer(46));
      cen.setUint32(0, 0x02014b50, true); cen.setUint16(4, 20, true); cen.setUint16(6, 20, true); cen.setUint16(8, 0x0800, true);
      cen.setUint16(10, 0, true); cen.setUint16(12, dosTime, true); cen.setUint16(14, dosDate, true);
      cen.setUint32(16, crc, true); cen.setUint32(20, file.size, true); cen.setUint32(24, file.size, true);
      cen.setUint16(28, name.length, true); cen.setUint32(42, offset, true);
      parts.push(head.buffer, name, file);
      central.push(cen.buffer, name);
      offset += 30 + name.length + file.size;
    }
    const cenSize = central.reduce((n, p) => n + (p.byteLength !== undefined ? p.byteLength : p.length), 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, items.length, true); end.setUint16(10, items.length, true);
    end.setUint32(12, cenSize, true); end.setUint32(16, offset, true);
    return new Blob([...parts, ...central, end.buffer], { type: 'application/zip' });
  }

  async function addDropped(items) {
    const list = $('dropProgress');
    list.innerHTML = '';
    const note = (text, bad) => {
      const line = document.createElement('div');
      line.className = 'prog-msg' + (bad ? ' bad' : '');
      line.innerHTML = text;
      list.appendChild(line);
    };
    const zips = items.filter((it) => ext(it.file.name) === '.zip');
    const rest = items.filter((it) => KEEP.includes(ext(it.file.name)) || (isResPath(it.path) && RES_KEEP.includes(ext(it.file.name))));
    const ignored = items.length - zips.length - rest.length;
    if (!zips.length && !rest.some((it) => ext(it.file.name) === '.pdf' || isResPath(it.path))) {
      note('No book was found in what you dropped. Drop a folder that has the book\'s PDF in it, or a zip file.', true);
      return;
    }
    $('dropZone').classList.add('busy');
    let added = false;
    try {
      for (const z of zips) added = (await importZipFile(z.file, list)) || added;
      if (rest.length) {
        // Loose files (not in a folder) become one book named after its PDF.
        const loose = rest.filter((it) => !it.path.includes('/'));
        const pdfs = loose.filter((it) => ext(it.file.name) === '.pdf');
        if (pdfs.length > 1) {
          note('Several PDFs were dropped without folders. Put each book in its own folder and drop the folders instead.', true);
        } else {
          const tops = new Set(rest.map((it) => it.path.split('/')[0]));
          const name = (loose.length ? pdfs[0] && pdfs[0].file.name.replace(/\.pdf$/i, '') : tops.size === 1 ? [...tops][0] : 'Books') || 'Books';
          const total = rest.reduce((n, it) => n + it.file.size, 0);
          if (total > 3.9 * 1024 ** 3 || rest.length > 60000) {
            note('That is too much to add in one go. Drop fewer books at a time.', true);
          } else {
            const pack = progressRow(list, `Getting ${rest.length} file${rest.length === 1 ? '' : 's'} ready`);
            const blob = await makeZip(rest, pack.progress);
            pack.done('Ready');
            const file = new File([blob], `${name}.zip`, { type: 'application/zip' });
            added = (await importZipFile(file, list, loose.length ? `Uploading ${name}` : 'Uploading')) || added;
          }
        }
      }
      if (ignored) note(`${ignored} other file${ignored === 1 ? ' was' : 's were'} left out (only PDFs, pictures, sound, video and book.json are used).`);
      if (added) await loadBooks();
    } catch (err) {
      note(escapeHtml(err.message), true);
    } finally {
      $('dropZone').classList.remove('busy');
    }
  }

  // The whole page accepts a drop, so a near miss does not open the file in the browser instead.
  let dragDepth = 0;
  const hasFiles = (e) => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
  document.addEventListener('dragenter', (e) => { if (!hasFiles(e)) return; e.preventDefault(); dragDepth++; document.body.classList.add('dragging'); });
  document.addEventListener('dragleave', (e) => { if (!hasFiles(e)) return; dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth) document.body.classList.remove('dragging'); });
  document.addEventListener('dragover', (e) => { if (!hasFiles(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; });
  document.addEventListener('drop', async (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepth = 0;
    document.body.classList.remove('dragging');
    // Dropping on one of the form's own file boxes fills that box, as usual.
    const box = e.target.closest && e.target.closest('input[type=file]');
    if (box && box.id !== 'dropFolder') {
      box.files = e.dataTransfer.files;
      box.dispatchEvent(new Event('change', { bubbles: true }));
      return;
    }
    $('dropCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
    await addDropped(await collectDropped(e.dataTransfer));
  });
  $('dropPick').addEventListener('click', (e) => { e.stopPropagation(); $('dropFolder').click(); });
  $('dropZone').addEventListener('click', () => $('dropFolder').click());
  $('dropZone').addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('dropFolder').click(); } });
  $('dropFolder').addEventListener('change', async () => {
    const items = [...$('dropFolder').files]
      .filter((f) => !(f.webkitRelativePath || f.name).split('/').some(skipName))
      .map((f) => ({ file: f, path: f.webkitRelativePath || f.name }));
    $('dropFolder').value = '';
    if (items.length) await addDropped(items);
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
          <label class="field">Side<select name="side">
            <option value="english"${b.side !== 'korean' ? ' selected' : ''}>English books</option>
            <option value="korean"${b.side === 'korean' ? ' selected' : ''}>Korean teachers' books</option>
          </select></label>
          <div class="form-actions"><span class="ed-status"></span><button class="btn" type="submit">Save</button></div>
        </form>` });
      if (!p) return;
      const form = p.querySelector('form');
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const body = Object.fromEntries(new FormData(form));
        // What the book had before, so Undo can put it back (an empty field means "not set").
        const before = { title: b.title || '', shelf: b.shelf || '', level: b.level || '', subtitle: b.subtitle || '', side: b.side === 'korean' ? 'korean' : 'english' };
        const save = (details) => api(bookUrl(b.id), { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(details) });
        try {
          await save(body);
          await loadBooks();
          const changed = Object.keys(before).some((k) => String(body[k] ?? '').trim() !== before[k]);
          if (changed) {
            UI.notify(`Saved "${body.title || b.title}"`, { undo: async () => {
              try { await save(before); await loadBooks(); UI.notify('Change undone'); } catch (err) { UI.notify(err.message); }
            } });
          }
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

  // Messages use the shared bottom-of-screen notice (UI.notify), which never blocks the page.
  const toast = (text) => UI.notify(text, { ms: 7000 });

  // Reload the list. keepId/keepHtml keep an open upload panel (with its results) after the reload.
  async function loadBooks(keepId, keepHtml) {
    const data = await api('/api/manage');
    books = data.books;
    const korean = currentSide() === 'korean';
    $('sideNote').innerHTML = korean
      ? '<b>Korean side.</b> Books you add here go on the Korean teachers\' side. Tap English at the top to manage the English books.'
      : '<b>English side.</b> Books you add here go on the English side. Tap Korean at the top to manage the Korean teachers\' books.';
    $('sideNote').classList.toggle('korean', korean);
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
    if (err.message === 'Only teachers can change books.') err = new Error('Only teachers can manage books. Log in with the teacher password.');
    showLoadError($('bookList'), err);
  });
  if (location.hash === '#add') setTimeout(() => $('fTitle').focus(), 100);
})();
