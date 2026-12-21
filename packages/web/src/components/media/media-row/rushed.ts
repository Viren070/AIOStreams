import React from 'react';
import { currentHost } from '@/lib/hosts';
import { isHurried, QUICK_MS } from '@/lib/input';
import { readSoon } from '@/lib/read-soon';
import { onScreen } from '@/hooks/use-in-view';

const waiting = new Map<Element, () => void>();
let timer: ReturnType<typeof setTimeout> | undefined;

function restSoon() {
  clearTimeout(timer);
  timer = setTimeout(rest, QUICK_MS);
}

function rest() {
  if (isHurried()) return restSoon();
  readSoon(() => {
    const [next, more] = [...waiting].filter(([el]) => onScreen(el));
    if (!next) return;
    return () => {
      const [el, run] = next;
      waiting.delete(el);
      run();
      // One a frame, as several at once stutter.
      if (more) rest();
    };
  });
}

function whenRested(el: Element, run: () => void): () => void {
  const scroll = { capture: true, passive: true };
  if (!waiting.size) {
    document.addEventListener('focusin', restSoon);
    document.addEventListener('scroll', restSoon, scroll);
  }
  waiting.set(el, run);
  restSoon();
  return () => {
    waiting.delete(el);
    if (waiting.size) return;
    document.removeEventListener('focusin', restSoon);
    document.removeEventListener('scroll', restSoon, scroll);
  };
}

/** Keys were passing the row as it became `ready`, and focus has yet to rest with it on screen. */
export function useRushed(
  row: React.RefObject<HTMLElement | null>,
  ready: boolean
): boolean {
  const [rushed, setRushed] = React.useState<boolean>();
  if (ready && rushed === undefined)
    setRushed(!!currentHost().tv && isHurried());
  React.useEffect(() => {
    const el = row.current;
    if (!rushed || !el) return;
    const end = () => setRushed(false);
    const onFocus = (e: FocusEvent) => {
      if (e.relatedTarget instanceof Node && el.contains(e.relatedTarget))
        end();
    };
    const stop = whenRested(el, end);
    el.addEventListener('focusin', onFocus);
    return () => {
      stop();
      el.removeEventListener('focusin', onFocus);
    };
  }, [rushed, row]);
  return !!rushed;
}
