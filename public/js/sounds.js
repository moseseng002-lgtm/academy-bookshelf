// Soft interface sounds for the bookshelf pages (not the reader). Off until a teacher turns them on.
//
// - Every sound is made in the browser with the Web Audio API (a few quiet sine tones), so there are
//   no sound files to download and nothing can be slow or missing on the academy network.
// - Off by default. The speaker button in the top bar turns them on or off; the choice is kept on this
//   smartboard (localStorage "ui-sounds": on | off).
// - Never in the way of a book: no UI sound plays while any audio or video on the page is playing, and
//   the reader page never loads this file. The sounds use their own quiet channel and never pause,
//   duck or change the volume of the book players.
// - Nothing is set up until the first sound is wanted (always after a tap, so browsers allow it). The
//   audio channel is put to sleep again a moment after each sound.
//
// Sounds.play(name)    'open' (a drawer slides in), 'tap' (a filter pill), 'pick' (the name picker
//                      lands on a name), 'on' (sounds were just turned on)
// Sounds.enabled()     true when turned on
// Sounds.setEnabled(b) turn on or off (saved)
// Sounds.KEY           the localStorage key
//
// Change a sound: edit SOUNDS below. Each note is [start s, frequency Hz, length s, loudness 0-1].
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory;
  else root.Sounds = factory({ storage: () => root.localStorage, window: root });
})(typeof self !== 'undefined' ? self : this, function makeSounds(env) {
  'use strict';

  const { storage, window: win } = env || {};

  const KEY = 'ui-sounds';
  const VOLUME = 0.12; // the loudest any UI sound gets (0-1). Kept low: a classroom, not a game.

  // ---------------------------------------------------------------- The sounds (edit these)
  // Notes of a pentatonic scale, so any two sounds sound fine together.
  const SOUNDS = {
    open: [[0, 523.25, 0.16, 0.7], [0.06, 783.99, 0.2, 0.5]],                           // C5 G5: soft "whoosh up"
    tap: [[0, 659.25, 0.07, 0.55]],                                                     // E5: a tiny tick
    pick: [[0, 523.25, 0.22, 0.6], [0.09, 659.25, 0.22, 0.6], [0.18, 783.99, 0.45, 0.7]], // C E G: "ta-da", gently
    on: [[0, 659.25, 0.12, 0.6], [0.08, 880, 0.2, 0.6]],                                // E5 A5: "sounds on"
  };
  const SLEEP_AFTER_MS = 1500; // the audio channel sleeps this long after the last sound

  // ---------------------------------------------------------------- Setting
  function store() {
    try { return storage ? storage() : null; } catch (e) { return null; }
  }
  function enabled() {
    const s = store();
    try { return Boolean(s) && s.getItem(KEY) === 'on'; } catch (e) { return false; }
  }
  function setEnabled(on) {
    const s = store();
    try { if (s) s.setItem(KEY, on ? 'on' : 'off'); } catch (e) { /* full or blocked: stays as it was */ }
    if (!on) sleepNow();
    else play('on');
    if (win && win.document && typeof win.CustomEvent === 'function') {
      win.document.dispatchEvent(new win.CustomEvent('ui-sounds', { detail: { on: enabled() } }));
    }
    return enabled();
  }

  // ---------------------------------------------------------------- Never over a book
  // True when any audio or video on the page is playing (book audio, a read-along video...).
  function mediaPlaying() {
    const doc = win && win.document;
    if (!doc || !doc.querySelectorAll) return false;
    for (const m of doc.querySelectorAll('audio, video')) {
      if (!m.paused && !m.ended && m.readyState > 2) return true;
    }
    return false;
  }

  // ---------------------------------------------------------------- Playing
  let ctx = null;
  let out = null;
  let sleepTimer = null;
  function context() {
    if (ctx) return ctx;
    const AC = win && (win.AudioContext || win.webkitAudioContext);
    if (!AC) return null;
    try {
      ctx = new AC({ latencyHint: 'interactive' });
      // Master volume, then a gentle low-pass so nothing sounds sharp on big classroom speakers.
      const gain = ctx.createGain();
      gain.gain.value = VOLUME;
      const soft = ctx.createBiquadFilter();
      soft.type = 'lowpass';
      soft.frequency.value = 2400;
      gain.connect(soft);
      soft.connect(ctx.destination);
      out = gain;
    } catch (e) {
      ctx = null;
    }
    return ctx;
  }
  function sleepSoon() {
    clearTimeout(sleepTimer);
    sleepTimer = setTimeout(sleepNow, SLEEP_AFTER_MS);
  }
  function sleepNow() {
    clearTimeout(sleepTimer);
    if (ctx && ctx.state === 'running') ctx.suspend().catch(() => {});
  }

  /** Plays one of SOUNDS when sounds are on. Returns true when it played. Never throws. */
  function play(name) {
    const notes = SOUNDS[name];
    if (!notes || !enabled()) return false;
    if (win && win.document && win.document.hidden) return false;
    if (mediaPlaying()) return false;
    try {
      const ac = context();
      if (!ac) return false;
      if (ac.state === 'suspended') ac.resume().catch(() => {});
      const t0 = ac.currentTime + 0.01;
      for (const [at, freq, len, level] of notes) {
        const osc = ac.createOscillator();
        const env = ac.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        // Soft start and a long, smooth fade: no clicks.
        const t = t0 + at;
        env.gain.setValueAtTime(0.0001, t);
        env.gain.exponentialRampToValueAtTime(Math.max(0.0002, level), t + 0.015);
        env.gain.exponentialRampToValueAtTime(0.0001, t + len);
        osc.connect(env);
        env.connect(out);
        osc.start(t);
        osc.stop(t + len + 0.02);
        osc.onended = () => { try { osc.disconnect(); env.disconnect(); } catch (e) { /* gone */ } };
      }
      sleepSoon();
      return true;
    } catch (e) {
      return false;
    }
  }

  return { KEY, SOUNDS, enabled, setEnabled, play, mediaPlaying };
});
