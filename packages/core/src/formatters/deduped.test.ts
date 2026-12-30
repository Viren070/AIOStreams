import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { ParsedStream, UserData } from '../db/schemas.js';
import { CustomFormatter } from './custom.js';

function stream(deduped?: { addons?: string[]; services?: string[] }) {
  return {
    id: 's',
    type: 'debrid',
    addon: { name: 'Addon A', preset: { id: 'a', type: 'torrentio' } },
    service: { id: 'realdebrid', cached: true },
    dedupedAddons: deduped?.addons,
    dedupedServices: deduped?.services,
  } as unknown as ParsedStream;
}

async function render(template: string, s: ParsedStream) {
  const formatter = new CustomFormatter(template, '', {
    userData: {} as UserData,
  });
  return (await formatter.format(s)).name;
}

describe('deduped formatter fields', () => {
  it('lists the full and short service names', async () => {
    const s = stream({ services: ['torbox', 'alldebrid'] });
    assert.equal(
      await render("{service.deduped::join(', ')}", s),
      'TorBox, AllDebrid'
    );
    assert.equal(
      await render("{service.shortDeduped::join(', ')}", s),
      'TB, AD'
    );
  });

  it('falls back to the id for an unknown service', async () => {
    const s = stream({ services: ['torbox', 'unknownsvc'] });
    assert.equal(
      await render("{service.shortDeduped::join(' | ')}", s),
      'TB | unknownsvc'
    );
  });

  it('renders empty lists as empty', async () => {
    const s = stream();
    assert.equal(await render('{service.shortDeduped::join(", ")}', s), '');
    assert.equal(await render('{addon.deduped::join(", ")}', s), '');
  });

  it('lists the deduped addons', async () => {
    const s = stream({ addons: ['Addon B', 'Addon C'] });
    assert.equal(
      await render("{addon.deduped::join(', ')}", s),
      'Addon B, Addon C'
    );
  });
});
