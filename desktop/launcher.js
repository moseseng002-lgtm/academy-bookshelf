// The Academy Bookshelf Windows app ("Academy Bookshelf.exe").
//
// The .exe is Node.js with this file built in (a Node "single executable application"),
// so the PC needs no Node.js install. It sits in the academy-bookshelf folder next to
// server.js, public/ and node_modules/, and when you double-click it, it:
//   1. checks GitHub for a newer academy-bookshelf.zip and offers to update itself,
//   2. makes settings.json the first time (and opens it in Notepad),
//   3. starts the bookshelf (server.js) and opens it in the browser.
// The window stays open while the bookshelf runs. Closing it stops the bookshelf.
//
// Built by tools/build-desktop.js. Works with plain Node too: node desktop/launcher.js
'use strict';

const path = require('path');
const fs = require('fs');
const os = require('os');
const { spawn, spawnSync } = require('child_process');
const { createRequire } = require('module');

let isSea = false;
try { isSea = require('node:sea').isSea(); } catch { /* older Node: not a built app */ }

const EXE_NAME = 'Academy Bookshelf.exe';
const ZIP_FOLDER = 'academy-bookshelf'; // the top folder inside academy-bookshelf.zip
// Never overwritten by an update: the school's own settings, data and books.
const KEEP = new Set(['settings.json', 'data', 'library', 'bookshelf.log', 'bookshelf-app.log']);

function appFolder() {
  // As the .exe: the folder the .exe is in. As node desktop/launcher.js: the repository.
  return isSea ? path.dirname(process.execPath) : path.join(__dirname, '..');
}

function say(line = '') { console.log(line); }

// Waits for Enter (or a few seconds when nobody is there to read it), so a problem
// stays on screen instead of the window vanishing.
function waitForEnter(message = 'Press Enter to close this window.') {
  return new Promise((resolve) => {
    say(message);
    if (!process.stdin.isTTY) return resolve();
    process.stdin.resume();
    process.stdin.once('data', () => { process.stdin.pause(); resolve(); });
  });
}

async function stopWithError(lines) {
  say();
  for (const line of [].concat(lines)) console.error(line);
  say();
  await waitForEnter();
  process.exit(1);
}

// Asks a yes/no question. Says yes by itself after `seconds`, so an unattended PC
// (for example one that starts the app every morning) still updates.
function askYes(question, seconds) {
  return new Promise((resolve) => {
    if (!process.stdin.isTTY) return resolve(true);
    process.stdout.write(`${question} [Y/n] (yes by itself in ${seconds} seconds): `);
    const timer = setTimeout(() => { process.stdin.pause(); say('yes'); resolve(true); }, seconds * 1000);
    process.stdin.resume();
    process.stdin.once('data', (data) => {
      clearTimeout(timer);
      process.stdin.pause();
      resolve(!/^\s*n/i.test(String(data)));
    });
  });
}

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
}

// ---------------------------------------------------------------------------
// Updates
// ---------------------------------------------------------------------------

// What the GitHub "latest" release offers, or null when it can't be reached.
async function latestRelease(repo, { timeoutMs = 8000 } = {}) {
  const api = process.env.BOOKSHELF_UPDATE_API || `https://api.github.com/repos/${repo}/releases/tags/latest`;
  const res = await fetch(api, {
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'academy-bookshelf-app' },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
  const release = await res.json();
  const asset = (release.assets || []).find((a) => a.name === 'academy-bookshelf.zip');
  if (!asset) return null;
  return { commit: release.target_commitish, url: asset.browser_download_url, size: asset.size };
}

function needsUpdate(current, latest) {
  return Boolean(current && current.commit && latest && latest.commit && latest.commit !== current.commit);
}

async function download(url, file) {
  const res = await fetch(url, { headers: { 'User-Agent': 'academy-bookshelf-app' }, signal: AbortSignal.timeout(10 * 60 * 1000) });
  if (!res.ok) throw new Error(`the download answered ${res.status}`);
  fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
}

// Unzips with yauzl (already one of the bookshelf's own packages).
function unzip(zipFile, toDir, req) {
  const yauzl = req('yauzl');
  return new Promise((resolve, reject) => {
    yauzl.open(zipFile, { lazyEntries: true }, (err, zip) => {
      if (err) return reject(err);
      zip.on('error', reject);
      zip.on('end', resolve);
      zip.on('entry', (entry) => {
        const target = path.resolve(toDir, entry.fileName);
        if (!target.startsWith(path.resolve(toDir) + path.sep)) return reject(new Error(`bad path in zip: ${entry.fileName}`));
        if (/\/$/.test(entry.fileName)) {
          fs.mkdirSync(target, { recursive: true });
          return zip.readEntry();
        }
        fs.mkdirSync(path.dirname(target), { recursive: true });
        zip.openReadStream(entry, (err2, stream) => {
          if (err2) return reject(err2);
          const out = fs.createWriteStream(target);
          out.on('error', reject);
          out.on('close', () => {
            const mode = (entry.externalFileAttributes >>> 16) & 0o777; // keeps Linux and Mac files runnable
            if (mode && process.platform !== 'win32') fs.chmodSync(target, mode);
            zip.readEntry();
          });
          stream.pipe(out);
        });
      });
      zip.readEntry();
    });
  });
}

// Copies the new version over the app folder. Files only get added or replaced, never
// deleted, and settings.json, data/ and library/ are left alone. The running .exe can't
// be overwritten on Windows, but it can be renamed, so it moves aside to "<name>.old".
function applyUpdate(newDir, appDir, exeName = EXE_NAME) {
  for (const entry of fs.readdirSync(newDir, { withFileTypes: true })) {
    if (KEEP.has(entry.name)) continue;
    const from = path.join(newDir, entry.name);
    const to = path.join(appDir, entry.name);
    if (entry.isDirectory()) {
      fs.cpSync(from, to, { recursive: true, force: true });
    } else {
      if (entry.name === exeName && fs.existsSync(to)) {
        fs.rmSync(to + '.old', { force: true });
        fs.renameSync(to, to + '.old');
      }
      fs.copyFileSync(from, to);
    }
  }
}

// Tidies up after an update. Just after one, the old .exe may still be closing (Windows can't
// delete a running .exe), so this tries for a few seconds and otherwise leaves it for next time.
async function removeLeftovers(appDir) {
  for (let i = 0; i < 10; i++) {
    try {
      fs.rmSync(path.join(appDir, EXE_NAME + '.old'), { force: true });
      fs.rmSync(path.join(appDir, '#update'), { recursive: true, force: true });
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
}

// As the .exe, everything it says also goes in bookshelf-app.log, so a problem can be looked at
// after the window is closed.
function keepLog(appDir) {
  const file = path.join(appDir, 'bookshelf-app.log');
  try { if (fs.statSync(file).size > 5e6) fs.renameSync(file, file + '.1'); } catch { /* no log yet */ }
  for (const name of ['log', 'warn', 'error']) {
    const original = console[name].bind(console);
    console[name] = (...args) => {
      original(...args);
      // Written at once (not buffered), so nothing is lost when the app stops.
      try { fs.appendFileSync(file, `${new Date().toISOString()} ${args.map(String).join(' ')}\n`); } catch { /* the log is only a help */ }
    };
  }
}

// Returns true when the app was updated and a new window was started, so this one should stop.
async function checkForUpdate(appDir, settings, req) {
  if (settings.AUTO_UPDATE === false || process.argv.includes('--no-update')) return false;
  const current = readJson(path.join(appDir, 'version.json'));
  if (!current || !current.repo) return false; // not a released copy (for example a developer's)
  say('Checking for a new version...');
  let latest;
  try {
    latest = await latestRelease(current.repo);
  } catch (err) {
    say(`Could not check for a new version (${err.message}). Starting the version you have.`);
    return false;
  }
  if (!needsUpdate(current, latest)) {
    say('You have the newest version.');
    return false;
  }
  if (!(await askYes('A new version of the bookshelf is ready. Update now?', 15))) return false;

  const work = path.join(appDir, '#update');
  try {
    fs.rmSync(work, { recursive: true, force: true });
    fs.mkdirSync(work, { recursive: true });
    const zipFile = path.join(work, 'academy-bookshelf.zip');
    say(`Downloading the new version (${Math.round((latest.size || 0) / 1e6)} MB)...`);
    await download(latest.url, zipFile);
    say('Unpacking...');
    await unzip(zipFile, path.join(work, 'new'), req);
    const newDir = path.join(work, 'new', ZIP_FOLDER);
    const next = readJson(path.join(newDir, 'version.json'));
    if (!next || !fs.existsSync(path.join(newDir, 'server.js'))) throw new Error('the download is not a complete bookshelf');
    applyUpdate(newDir, appDir);
    fs.rmSync(work, { recursive: true, force: true });
  } catch (err) {
    say(`The update did not work (${err.message}). Starting the version you have; it will try again next time.`);
    try { fs.rmSync(work, { recursive: true, force: true }); } catch { /* try again next time */ }
    return false;
  }
  say('Updated. Starting the new version in a new window...');
  relaunch(appDir);
  return true;
}

function relaunch(appDir) {
  const args = process.argv.slice(isSea ? 2 : 1).filter((a) => a !== '--no-update').concat('--no-update');
  if (process.platform === 'win32' && isSea) {
    const quoted = [`"${path.join(appDir, EXE_NAME)}"`, ...args.map((a) => `"${a}"`)].join(' ');
    spawn('cmd.exe', ['/c', `start "Academy Bookshelf" ${quoted}`], { cwd: appDir, detached: true, stdio: 'ignore', windowsVerbatimArguments: true }).unref();
  } else {
    spawn(process.execPath, args, { cwd: appDir, detached: true, stdio: 'inherit' }).unref();
  }
}

// ---------------------------------------------------------------------------
// Settings and starting
// ---------------------------------------------------------------------------

async function prepareSettings(appDir) {
  const file = path.join(appDir, 'settings.json');
  if (!fs.existsSync(file)) {
    fs.copyFileSync(path.join(appDir, 'settings.example.json'), file);
    say('A settings file was made for you. It opens in Notepad now.');
    say('Change the passwords and the LIBRARY_DIR line, then save and close Notepad. The bookshelf starts after that.');
    if (process.platform === 'win32') spawnSync('notepad.exe', [file], { stdio: 'ignore' });
  }
  let settings;
  try {
    settings = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    await stopWithError([
      `settings.json has a mistake in it: ${err.message}`,
      `Open ${file} in Notepad and check the commas and "quote marks", then start the app again.`,
    ]);
  }
  if (/NAS-NAME/.test(String(settings.LIBRARY_DIR || ''))) {
    say('Note: LIBRARY_DIR in settings.json still says NAS-NAME. Put your library folder there (see the README).');
  }
  return settings;
}

function openBrowser(url) {
  if (process.platform === 'win32') {
    spawn('cmd.exe', ['/c', `start "" "${url}"`], { detached: true, stdio: 'ignore', windowsVerbatimArguments: true }).unref();
  } else {
    spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [url], { detached: true, stdio: 'ignore' }).on('error', () => {}).unref();
  }
}

async function main() {
  process.title = 'Academy Bookshelf';
  const appDir = appFolder();
  process.chdir(appDir);
  if (isSea) keepLog(appDir);
  process.on('uncaughtException', (err) => stopWithError([`Something went wrong: ${err.stack || err.message}`]));

  const version = readJson(path.join(appDir, 'version.json'));
  say('Academy Bookshelf' + (version && version.built ? ` (version of ${version.built})` : ''));
  say('Keep this window open while classes use the bookshelf. Close it to stop the bookshelf.');
  say();
  await removeLeftovers(appDir);

  if (!fs.existsSync(path.join(appDir, 'server.js')) || !fs.existsSync(path.join(appDir, 'node_modules'))) {
    await stopWithError([
      `The bookshelf files are missing next to ${EXE_NAME}.`,
      'Extract the whole academy-bookshelf.zip (right-click it, Extract All) and start the app from inside that folder.',
    ]);
  }
  const req = createRequire(path.join(appDir, 'server.js'));
  const settings = await prepareSettings(appDir);
  if (await checkForUpdate(appDir, settings, req)) return setTimeout(() => process.exit(0), 1500);

  say();
  const { startBookshelf } = req('./server.js');
  startBookshelf({
    onListening: ({ port }) => {
      if (settings.OPEN_BROWSER !== false && !process.argv.includes('--no-browser')) openBrowser(`http://localhost:${port}/`);
    },
    onFatal: () => stopWithError([]),
  });
}

module.exports = { needsUpdate, applyUpdate, unzip, latestRelease, KEEP, EXE_NAME };

if (require.main === module || isSea) main().catch((err) => stopWithError([`Something went wrong: ${err.stack || err.message}`]));
