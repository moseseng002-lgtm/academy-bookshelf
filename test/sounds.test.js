// Soft interface sounds (public/js/sounds.js): off by default, saved choice, and never over a playing book.
const test = require('node:test');
const assert = require('node:assert');
const makeSounds = require('../public/js/sounds.js');

function fakeStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), _map: m };
}
// A pretend browser: an AudioContext that records the notes it is asked to play, and some <audio>/<video>.
function fakeWindow(media = []) {
  const played = [];
  const node = () => ({ connect() {}, disconnect() {}, gain: { value: 1, setValueAtTime() {}, exponentialRampToValueAtTime() {} }, frequency: { value: 0 } });
  class AudioContext {
    constructor() { this.state = 'running'; this.currentTime = 0; this.destination = {}; }
    createGain() { return node(); }
    createBiquadFilter() { return node(); }
    createOscillator() { const o = node(); o.start = () => played.push(o.frequency.value); o.stop = () => {}; return o; }
    resume() { this.state = 'running'; return Promise.resolve(); }
    suspend() { this.state = 'suspended'; return Promise.resolve(); }
  }
  const events = [];
  const document = { hidden: false, querySelectorAll: () => media, dispatchEvent: (e) => events.push(e) };
  return { AudioContext, document, CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init && init.detail; } }, played, events };
}

test('off on first load: nothing plays and nothing is set up', () => {
  const win = fakeWindow();
  const S = makeSounds({ storage: () => fakeStorage(), window: win });
  assert.strictEqual(S.enabled(), false);
  assert.strictEqual(S.play('open'), false);
  assert.deepStrictEqual(win.played, []);
});

test('turning on is saved and plays soft tones; turning off is saved too', () => {
  const store = fakeStorage();
  const win = fakeWindow();
  const S = makeSounds({ storage: () => store, window: win });
  assert.strictEqual(S.setEnabled(true), true);
  assert.strictEqual(store.getItem(S.KEY), 'on');
  assert.strictEqual(win.events.at(-1).detail.on, true);
  win.played.length = 0;
  assert.strictEqual(S.play('pick'), true);
  assert.strictEqual(win.played.length, S.SOUNDS.pick.length);
  assert.strictEqual(S.play('no-such-sound'), false);
  assert.strictEqual(S.setEnabled(false), false);
  assert.strictEqual(store.getItem(S.KEY), 'off');
  assert.strictEqual(S.play('tap'), false);
  // A second page on the same smartboard reads the same choice
  assert.strictEqual(makeSounds({ storage: () => store, window: win }).enabled(), false);
});

test('never plays while a book audio or video is playing', () => {
  const store = fakeStorage();
  store.setItem('ui-sounds', 'on');
  const media = [{ paused: true, ended: false, readyState: 4 }, { paused: false, ended: false, readyState: 4 }];
  const win = fakeWindow(media);
  const S = makeSounds({ storage: () => store, window: win });
  assert.strictEqual(S.mediaPlaying(), true);
  assert.strictEqual(S.play('open'), false);
  media[1].paused = true;
  assert.strictEqual(S.play('open'), true);
});

test('blocked storage or no Web Audio: stays quiet and never throws', () => {
  const blocked = makeSounds({ storage: () => { throw new Error('denied'); }, window: fakeWindow() });
  assert.strictEqual(blocked.enabled(), false);
  assert.doesNotThrow(() => blocked.setEnabled(true));
  const store = fakeStorage();
  store.setItem('ui-sounds', 'on');
  const noAudio = makeSounds({ storage: () => store, window: { document: { hidden: false, querySelectorAll: () => [] } } });
  assert.strictEqual(noAudio.play('open'), false);
});
