import type React from 'react';
import { usingKeys } from './dispatch';
import { isRepeating } from './glide';

/** Long enough for a held arrow to pass a tab without picking it. */
const REST_MS = 250;

let resting = 0;
let passing: (() => void) | null = null;

/** A row of tabs, entered at the one picked. */
export const tabList = {
  role: 'tablist',
  'data-nav-enter': '[role=tab][aria-selected=true]',
} as const;

/** A press moving onto it picks; a held key passes it, picking where it stops or leaves a list's tabs. */
export function pickOnFocus(pick: (() => void) | undefined, restMs = REST_MS) {
  return {
    onFocus: () => {
      window.clearTimeout(resting);
      passing = null;
      if (!pick || !usingKeys()) return;
      if (!restMs || !isRepeating()) return pick();
      passing = pick;
      resting = window.setTimeout(() => {
        passing = null;
        pick();
      }, restMs);
    },
    onBlur: (e: React.FocusEvent) => {
      window.clearTimeout(resting);
      const list = e.currentTarget.closest('[role=tablist]');
      const to = e.relatedTarget;
      const onward =
        to instanceof Element && to.matches('[role=tab]') && list?.contains(to);
      if (passing && list && !onward) passing();
      passing = null;
    },
  };
}

export function tab(selected: boolean, pick: () => void, restMs = REST_MS) {
  return {
    role: 'tab',
    'aria-selected': selected,
    tabIndex: selected ? 0 : -1,
    ...pickOnFocus(selected ? undefined : pick, restMs),
  } as const;
}
