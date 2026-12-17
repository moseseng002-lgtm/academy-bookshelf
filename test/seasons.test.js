// Seasons and holidays (public/js/seasons.js): which look "Auto by date" picks.
const test = require('node:test');
const assert = require('node:assert');
const Seasons = require('../public/js/seasons.js');

const day = (y, m, d) => new Date(y, m - 1, d, 12);

test('Standard shows no seasonal look; a chosen season always wins over the date', () => {
  assert.strictEqual(Seasons.resolve('standard', day(2026, 12, 25)), null);
  assert.strictEqual(Seasons.resolve('nonsense', day(2026, 12, 25)), null);
  assert.strictEqual(Seasons.resolve('spring', day(2026, 12, 25)), 'spring');
});

test('Auto by date: seasons by month (northern hemisphere)', () => {
  assert.strictEqual(Seasons.resolve('auto', day(2027, 1, 15)), 'winter');
  assert.strictEqual(Seasons.resolve('auto', day(2027, 3, 1)), 'spring');
  assert.strictEqual(Seasons.resolve('auto', day(2027, 7, 20)), 'summer');
  assert.strictEqual(Seasons.resolve('auto', day(2027, 10, 9)), 'autumn');
  assert.strictEqual(Seasons.resolve('auto', day(2026, 11, 30)), 'autumn');
});

test('Auto by date: Christmas season (Dec 1-31) shows Holiday', () => {
  assert.strictEqual(Seasons.resolve('auto', day(2026, 12, 1)), 'holiday');
  assert.strictEqual(Seasons.resolve('auto', day(2026, 12, 17)), 'holiday');
  assert.strictEqual(Seasons.resolve('auto', day(2026, 12, 31)), 'holiday');
});

test('holidays: yearly ranges across New Year, one-year dates, and bad entries are skipped', () => {
  const list = [
    { name: 'bad', theme: 'nope', from: '01-01', to: '12-31' },
    { name: 'bad date', theme: 'spring', from: 'soon' },
    { name: 'Winter break', theme: 'winter', from: '12-28', to: '01-03' },
    { name: 'Seollal', theme: 'holiday', from: '2027-02-06', to: '2027-02-08' },
    { name: 'One day', theme: 'summer', from: '07-07' },
  ];
  assert.strictEqual(Seasons.resolve('auto', day(2026, 12, 30), list), 'winter');
  assert.strictEqual(Seasons.resolve('auto', day(2027, 1, 2), list), 'winter');
  assert.strictEqual(Seasons.resolve('auto', day(2027, 1, 4), list), 'winter'); // by month, no holiday
  assert.strictEqual(Seasons.holidayOn(day(2027, 1, 4), list), null);
  assert.strictEqual(Seasons.holidayOn(day(2027, 2, 7), list).name, 'Seollal');
  assert.strictEqual(Seasons.holidayOn(day(2028, 2, 7), list), null); // that year only
  assert.strictEqual(Seasons.holidayOn(day(2027, 7, 7), list).name, 'One day');
  assert.strictEqual(Seasons.holidayOn(day(2027, 7, 8), list), null);
});

test('every look has an effect, and the effects stay small', () => {
  for (const look of Seasons.LOOKS) {
    const fx = Seasons.EFFECTS[look];
    assert.ok(fx, look);
    assert.ok(fx.count <= 60, look);
    assert.ok(fx.alpha[1] <= 0.9, look);
  }
});
