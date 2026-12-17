// Spine view (public/js/spines.js): how each spine looks.
const test = require('node:test');
const assert = require('node:assert');

const load = () => import('../public/js/spines.js');

test('A book always gets the same spine, within the allowed sizes', async () => {
  const { spineLook } = await load();
  const b = { id: 'od1-sb', title: 'Oxford Discover 1 Student Book', shelf: 'Oxford Discover', level: 'Level 1' };
  assert.deepStrictEqual(spineLook(b), spineLook({ ...b }));
  for (const title of ['', 'Pip', 'A very long title that goes on and on across the whole spine of the book']) {
    const s = spineLook({ id: title || 'x', title, shelf: 'S' });
    assert.ok(s.height >= 0.86 && s.height <= 1, `height ${s.height}`);
    assert.ok(s.width >= 38 && s.width <= 62, `width ${s.width}`);
    assert.ok(s.hue >= 0 && s.hue < 360);
  }
  assert.ok(spineLook({ id: 'a', title: 'A much longer title for this book' }).width > spineLook({ id: 'a', title: 'Pip' }).width);
});

test('Books in one series share a colour family', async () => {
  const { spineLook } = await load();
  const hues = ['a', 'b', 'c', 'd'].map((id) => spineLook({ id, title: id, shelf: 'Readers' }).hue);
  const spread = Math.max(...hues) - Math.min(...hues);
  assert.ok(spread <= 12 || spread >= 348, `hues ${hues}`);
});

test('The level label at the foot of the spine is short', async () => {
  const { spineTag } = await load();
  assert.strictEqual(spineTag('Level 2'), 'L2');
  assert.strictEqual(spineTag('lv. 10'), 'L10');
  assert.strictEqual(spineTag('BC1'), 'BC1');
  assert.strictEqual(spineTag('Starter'), 'Start');
  assert.strictEqual(spineTag('초급 과정'), '초급 과정'.slice(0, 5));
  assert.strictEqual(spineTag(''), '');
  assert.strictEqual(spineTag(undefined), '');
});

test('Spine HTML escapes the title and colour', async () => {
  const { spineHTML } = await load();
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const html = spineHTML({ id: 'x', title: '<b>Hi</b>', color: 'red"', shelf: 'S', level: 'Level 3' }, esc);
  assert.ok(!html.includes('<b>Hi'));
  assert.ok(html.includes('&#60;b&#62;Hi'));
  assert.ok(html.includes('own-colour'));
  assert.ok(html.includes('>L3<'));
});
