// Warm-up prompts (public/js/warmup.js): made from the book's own details, no internet.
const test = require('node:test');
const assert = require('node:assert');
const W = require('../public/js/warmup.js');

const odbc = { id: 'odbc1-u1', title: 'Families and Friends', shelf: 'Oxford Discover Bridging Course', level: 'Level 1', tags: ['unit 1'] };
const reader = { id: 'r7', title: 'The Lost Kite', shelf: 'Graded Readers', level: 'Level 6', tags: ['story'] };

test('three prompts: cover, opening, tie-in', () => {
  const p = W.generate(odbc);
  assert.deepStrictEqual(p.map((x) => x.kind), ['cover', 'opening', 'tie-in']);
  for (const x of p) assert.ok(typeof x.text === 'string' && x.text.length > 10 && !/\{\w+\}/.test(x.text), x.text);
});

test('the level chooses how simply to ask', () => {
  assert.strictEqual(W.band(odbc), 'young');
  assert.strictEqual(W.band(reader), 'older');
  assert.strictEqual(W.band({ title: 'Phonics Fun' }), 'young');
  assert.strictEqual(W.band({ title: 'Grammar', level: '3' }), 'middle');
  assert.strictEqual(W.band({}), 'middle');
});

test('the topic and kind of book shape the questions', () => {
  assert.strictEqual(W.analyse(odbc).topic.name, 'family and friends');
  assert.match(W.generate(odbc)[1].label, /family and friends/);
  assert.strictEqual(W.analyse(reader).kind, 'story');
  assert.strictEqual(W.generate(reader)[2].label, 'Character tie-in');
});

test('same book, same prompts; New ideas (another seed) changes them', () => {
  assert.deepStrictEqual(W.generate(reader, 0), W.generate(reader, 0));
  const seen = new Set();
  for (let s = 0; s < 4; s++) seen.add(W.generate(reader, s).map((x) => x.text).join('|'));
  assert.ok(seen.size > 1);
});

test('odd books never break it', () => {
  for (const b of [null, undefined, {}, { title: '' }, { title: 'x'.repeat(500), tags: 'nope' }]) {
    const p = W.generate(b, 'abc');
    assert.strictEqual(p.length, 3);
    for (const x of p) assert.ok(x.text.length < 300);
  }
});
