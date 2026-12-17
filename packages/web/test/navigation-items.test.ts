import assert from 'node:assert/strict';
import test from 'node:test';
import {
  NAVIGATION_ITEMS,
  arrangeNavigation,
  fittingNavigationCount,
  formatNavigation,
  moveNavigation,
  parseNavigation,
  primaryNavigation,
  showNavigation,
} from '../src/lib/navigation-items.ts';

const defaults = () => parseNavigation('');
const items = NAVIGATION_ITEMS.map((id) => ({ id }));
const ids = <T extends { id?: string }>(list: T[]) =>
  list.map((item) => item.id);

test('the default navigation preserves the existing sidebar and top-tab order', () => {
  const value = defaults();
  assert.deepEqual(value.order, NAVIGATION_ITEMS);
  assert.deepEqual(value.hidden, []);
  assert.equal(formatNavigation(value), '');
  assert.deepEqual(arrangeNavigation(items, value), items);
  assert.deepEqual([...primaryNavigation(items)], NAVIGATION_ITEMS.slice(0, 4));
});

test('bad, incomplete, duplicate, and future preference data is normalised', () => {
  for (const raw of ['', 'bad', 'null', '[]', '1', 'true'])
    assert.deepEqual(parseNavigation(raw), defaults());
  const value = parseNavigation(
    JSON.stringify({
      order: ['party', 'unknown', 'party', 'home'],
      hidden: ['home', 'settings', 'account', 'search', 'search', 'other'],
    })
  );
  assert.equal(value.order.length, NAVIGATION_ITEMS.length);
  assert.deepEqual(value.order.slice(0, 2), ['party', 'home']);
  assert.deepEqual(value.hidden, ['search']);
  assert.deepEqual(parseNavigation(formatNavigation(value)), value);
});

test('all optional pages can be hidden, but Home cannot', () => {
  let value = defaults();
  for (const id of NAVIGATION_ITEMS) value = showNavigation(value, id, false);
  assert.deepEqual(ids(arrangeNavigation(items, value)), ['home']);
  assert.deepEqual(
    [...primaryNavigation(arrangeNavigation(items, value))],
    ['home']
  );
  assert.equal(showNavigation(value, 'home', false), value);
});

test('visibility keeps the saved position when a page is shown again', () => {
  let value = moveNavigation(defaults(), 4, -1);
  value = showNavigation(value, 'live', false);
  assert.ok(!ids(arrangeNavigation(items, value)).includes('live'));
  value = showNavigation(value, 'live', true);
  assert.equal(ids(arrangeNavigation(items, value))[3], 'live');
});

test('reordering moves pages across the visible and overflow boundary', () => {
  let value = defaults();
  for (let i = value.order.indexOf('party'); i > 1; i--)
    value = moveNavigation(value, i, -1);
  const ordered = arrangeNavigation(items, value);
  assert.deepEqual(ids(ordered).slice(0, 4), [
    'home',
    'party',
    'discover',
    'search',
  ]);
  assert.deepEqual(
    [...primaryNavigation(ordered)],
    ['home', 'party', 'discover', 'search']
  );
  assert.deepEqual(ids(ordered).slice(4), value.order.slice(4));
  assert.deepEqual(parseNavigation(formatNavigation(value)), value);
});

test('unavailable items and a future item do not discard saved choices', () => {
  const value = showNavigation(defaults(), 'downloads', false);
  const available: { id: string }[] = items.filter(
    (item) => item.id !== 'live'
  );
  available.push({ id: 'future' });
  assert.deepEqual(ids(arrangeNavigation(available, value)), [
    ...NAVIGATION_ITEMS.filter((id) => id !== 'live' && id !== 'downloads'),
    'future',
  ]);
  assert.equal(ids(arrangeNavigation(items, value))[4], 'live');
  assert.ok(!ids(arrangeNavigation(items, value)).includes('downloads'));
});

test('orders cannot wrap at the ends, and reset restores defaults', () => {
  const value = defaults();
  assert.equal(moveNavigation(value, 0, -1), value);
  assert.equal(moveNavigation(value, value.order.length - 1, 1), value);
  assert.equal(moveNavigation(value, -1, 1), value);
  const custom = showNavigation(moveNavigation(value, 1, 1), 'party', false);
  assert.notEqual(formatNavigation(custom), '');
  assert.deepEqual(parseNavigation(''), value);
});

test('Home can be reordered without losing access through the navigation', () => {
  let value = defaults();
  for (let i = 0; i < value.order.length - 1; i++)
    value = moveNavigation(value, i, 1);
  assert.equal(ids(arrangeNavigation(items, value)).at(-1), 'home');
  assert.ok(!value.hidden.includes('home'));
});

test('long, reordered top tabs overflow to the account menu before clipping', () => {
  const widths = [180, 160, 145, 130, 100];
  assert.equal(fittingNavigationCount(widths, 420, 4), 2);
  assert.equal(fittingNavigationCount(widths, 493, 4), 3);
  assert.equal(fittingNavigationCount(widths, 731, 4), 5);
  assert.equal(fittingNavigationCount(widths, 100, 4), 0);
});

test('top tabs use gaps only between visible entries, including CSS-hidden tabs', () => {
  assert.equal(fittingNavigationCount([100, 0, 100], 204, 4), 3);
  assert.equal(fittingNavigationCount([100, 0, 100], 203, 4), 2);
  assert.equal(fittingNavigationCount([100], 100, 4), 1);
  assert.equal(fittingNavigationCount([], 0, 4), 0);
});
