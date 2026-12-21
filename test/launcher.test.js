// The Windows app's launcher (desktop/launcher.js): how it decides on and applies updates.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { needsUpdate, applyUpdate, EXE_NAME } = require('../desktop/launcher.js');

test('updates only when GitHub has a different version', () => {
  assert.strictEqual(needsUpdate({ commit: 'a' }, { commit: 'b' }), true);
  assert.strictEqual(needsUpdate({ commit: 'a' }, { commit: 'a' }), false);
  assert.strictEqual(needsUpdate(null, { commit: 'b' }), false);
  assert.strictEqual(needsUpdate({ commit: 'a' }, null), false);
});

test('an update replaces the app but keeps settings, data and books', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bookshelf-update-'));
  const app = path.join(tmp, 'app');
  const next = path.join(tmp, 'new');
  const write = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };
  write(path.join(app, 'server.js'), 'old');
  write(path.join(app, EXE_NAME), 'old exe');
  write(path.join(app, 'settings.json'), 'mine');
  write(path.join(app, 'data', 'teachers.json'), 'mine');
  write(path.join(app, 'public', 'old-only.js'), 'old');
  write(path.join(next, 'server.js'), 'new');
  write(path.join(next, EXE_NAME), 'new exe');
  write(path.join(next, 'settings.json'), 'theirs');
  write(path.join(next, 'data', 'teachers.json'), 'theirs');
  write(path.join(next, 'public', 'index.html'), 'new');

  applyUpdate(next, app);
  const read = (...p) => fs.readFileSync(path.join(app, ...p), 'utf8');
  assert.strictEqual(read('server.js'), 'new');
  assert.strictEqual(read(EXE_NAME), 'new exe');
  assert.strictEqual(read(EXE_NAME + '.old'), 'old exe');
  assert.strictEqual(read('public', 'index.html'), 'new');
  assert.strictEqual(read('public', 'old-only.js'), 'old');
  assert.strictEqual(read('settings.json'), 'mine');
  assert.strictEqual(read('data', 'teachers.json'), 'mine');
  fs.rmSync(tmp, { recursive: true, force: true });
});
