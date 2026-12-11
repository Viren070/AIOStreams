import assert from 'node:assert/strict';
import test from 'node:test';
import { navigationBackEntry } from '../src/lib/input/navigation-back.ts';

interface Entry {
  id: string;
  current?: boolean;
  shown?: boolean;
  inert?: boolean;
}

function fixture(entries: Entry[], hiddenCurrent: boolean) {
  const elements = entries.map((entry) => ({
    ...entry,
    dataset: { name: entry.id },
    getClientRects: () => (entry.shown === false ? [] : [{}]),
  }));
  const nav = {
    querySelectorAll: (selector: string) =>
      selector === '[aria-current=page]'
        ? elements.filter((entry) => entry.current)
        : elements,
    closest: () => (hiddenCurrent ? {} : null),
  } as unknown as HTMLElement;
  const reachable = (element: HTMLElement) => {
    const entry = element as unknown as Entry;
    return entry.shown !== false && !entry.inert;
  };
  return navigationBackEntry(nav, reachable)?.dataset.name;
}

test('Back preserves the current visible navigation entry', () => {
  assert.equal(
    fixture([{ id: 'home' }, { id: 'live', current: true }], false),
    'live'
  );
});

test('Back moves to Home when an explicitly hidden page is opened directly', () => {
  assert.equal(fixture([{ id: 'discover' }, { id: 'home' }], true), 'home');
});

test('Back avoids overflow and inert corner-menu entries', () => {
  assert.equal(
    fixture([{ id: 'home', shown: false }, { id: 'discover' }], true),
    'discover'
  );
  assert.equal(
    fixture([{ id: 'home', inert: true }, { id: 'live' }], true),
    'live'
  );
});

test('Back still follows page history for unrelated detail pages', () => {
  assert.equal(fixture([{ id: 'home' }], false), undefined);
  assert.equal(fixture([{ id: 'home', shown: false }], true), undefined);
});
