// The bookshelf page: shows every book, grouped by shelf.
import * as pdfjsLib from '/vendor/pdfjs/pdf.min.mjs';

pdfjsLib.GlobalWorkerOptions.workerSrc = '/vendor/pdfjs/pdf.worker.min.mjs';

const shelvesEl = document.getElementById('shelves');
const searchEl = document.getElementById('search');
document.getElementById('logo').innerHTML = icon('book');
const menuBtn = document.getElementById('menuBtn');
menuBtn.innerHTML = icon('menu') + '<span>Menu</span>';
function buildShelfMenu(canManage) {
  makeMenu(menuBtn, [
    canManage && { label: 'Add a book', icon: 'plus', href: '/manage#add' },
    canManage && { label: 'Manage books', icon: 'gear', href: '/manage' },
    canManage && 'sep',
    ...classToolItems(),
    'sep',
    { label: 'Log out', icon: 'logout', onClick: logout },
  ]);
}
let canManage = false;

let books = [];

function render(filter) {
  const q = (filter || '').trim().toLowerCase();
  const shown = books.filter((b) => !q || `${b.title} ${b.subtitle} ${b.level} ${b.shelf}`.toLowerCase().includes(q));
  if (!books.length) {
    shelvesEl.innerHTML = canManage
      ? '<div class="empty">No books yet. <a href="/manage#add">Add your first book</a>.</div>'
      : '<div class="empty">No books yet. Put a folder with a PDF inside the library folder, then refresh this page.</div>';
    return;
  }
  if (!shown.length) {
    shelvesEl.innerHTML = '<div class="empty">No books match your search.</div>';
    return;
  }
  const groups = new Map();
  for (const b of shown) {
    if (!groups.has(b.shelf)) groups.set(b.shelf, []);
    groups.get(b.shelf).push(b);
  }
  shelvesEl.innerHTML = '';
  for (const [name, list] of groups) {
    const section = document.createElement('section');
    section.className = 'shelf';
    section.innerHTML = `<h2>${escapeHtml(name)}</h2><div class="shelf-row"></div>`;
    const row = section.querySelector('.shelf-row');
    for (const b of list) row.appendChild(bookCard(b));
    shelvesEl.appendChild(section);
  }
  if (canManage && !q) shelvesEl.appendChild(addCard());
}

// Teachers see an "Add a book" card at the end of the shelves.
function addCard() {
  const a = document.createElement('a');
  a.className = 'add-book';
  a.href = '/manage#add';
  a.innerHTML = `${icon('plus')}<span>Add a book</span>`;
  return a;
}

function bookCard(b) {
  const a = document.createElement('a');
  a.className = 'book-card';
  a.href = '/reader?book=' + encodeURIComponent(b.id);
  a.innerHTML = `
    <div class="book-cover" style="${b.color ? `--c:${escapeHtml(b.color)}` : ''}">
      ${b.coverUrl ? `<img src="${escapeHtml(b.coverUrl)}" alt="" loading="lazy">` : `<div class="placeholder">${escapeHtml(b.title)}</div>`}
    </div>
    <div class="book-meta">
      <div class="book-title">${escapeHtml(b.title)}</div>
      ${b.subtitle ? `<div class="book-sub">${escapeHtml(b.subtitle)}</div>` : ''}
      ${b.level ? `<span class="badge">${escapeHtml(b.level)}</span>` : ''}
      ${b.problem ? `<span class="badge warn" title="${escapeHtml(b.problem)}">Check book.json</span>` : ''}
    </div>`;
  if (!b.coverUrl) watchForCover(a.querySelector('.book-cover'), b);
  return a;
}

// No cover picture? Draw page 1 of the PDF instead, when the card scrolls into view.
// The picture is remembered by the browser so it is only drawn once.
const observer = 'IntersectionObserver' in window
  ? new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          observer.unobserve(entry.target);
          entry.target._load();
        }
      }
    }, { rootMargin: '200px' })
  : null;

function watchForCover(el, b) {
  el._load = () => makeCover(el, b);
  if (observer) observer.observe(el);
  else el._load();
}

async function makeCover(el, b) {
  const key = 'cover:' + b.pdfUrl;
  let dataUrl = null;
  try { dataUrl = localStorage.getItem(key); } catch {}
  if (!dataUrl) {
    try {
      const task = pdfjsLib.getDocument({ url: b.pdfUrl, disableAutoFetch: true });
      const pdf = await task.promise;
      const page = await pdf.getPage(1);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: 360 / base.width });
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      await page.render({ canvas, canvasContext: canvas.getContext('2d'), viewport }).promise;
      dataUrl = canvas.toDataURL('image/jpeg', 0.8);
      task.destroy();
      try { localStorage.setItem(key, dataUrl); } catch {}
    } catch (err) {
      console.warn('Could not draw cover for', b.title, err);
      return;
    }
  }
  el.innerHTML = `<img src="${dataUrl}" alt="">`;
}

searchEl.addEventListener('input', () => render(searchEl.value));

try {
  const data = await api('/api/books');
  document.getElementById('site').textContent = data.siteName;
  document.title = data.siteName;
  books = data.books;
  canManage = Boolean(data.canManage);
  buildShelfMenu(canManage);
  render('');
} catch (err) {
  buildShelfMenu(false);
  if (err.message !== 'Not logged in') shelvesEl.innerHTML = `<div class="empty">${escapeHtml(err.message)}</div>`;
}
