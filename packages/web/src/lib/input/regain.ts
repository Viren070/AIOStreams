import { usingKeys } from './dispatch';
import { canFocus, focusOn, nearestTo, placeOf, topDialog } from './focus';
import { headedTo } from './glide';

interface Place {
  el: HTMLElement;
  at: DOMRect;
  scrolled: number;
}

// A list in a page is the page's; one popped up from it is a layer of its own.
const layerOf = (el: Element) =>
  el.closest('[role=dialog], [role=alertdialog], [role=menu]') ??
  el.closest('[data-page]') ??
  el.closest('[role=listbox]');

const shown = (el: Element) => el.isConnected && !el.closest('[inert]');

const pageScroll = () => headedTo(document.documentElement)[1];

/**
 * Focus left on nothing as what had it goes comes back: to what is now nearest
 * where it was in its dialog or page, or from a dialog or menu that closed, to
 * where it was last in what lies under it.
 */
export function regainFocus(): () => void {
  const last = new WeakMap<Element, Place>();
  let held: { place: Place; layer: Element; dropped: boolean } | null = null;
  let page: Element | null = null;
  let timer = 0;
  let frame = 0;
  const hold = (el: HTMLElement, layer: Element) => {
    const place = { el, at: placeOf(el), scrolled: pageScroll() };
    last.set(layer, place);
    held = { place, layer, dropped: false };
  };
  const track = (e: FocusEvent) => {
    const el = e.target;
    const layer = el instanceof HTMLElement ? layerOf(el) : null;
    // A dialog holds focus itself once what had it is gone.
    if (layer === el && held?.layer === el) return;
    held = null;
    if (!layer) return;
    if (layer.hasAttribute('data-page')) page = layer;
    // Once the move that focused it has started scrolling it into view.
    queueMicrotask(() => {
      if (document.activeElement === el) hold(el as HTMLElement, layer);
    });
  };
  const remeasure = () => {
    if (held && document.activeElement === held.place.el)
      hold(held.place.el, held.layer);
  };
  const drop = (e: FocusEvent) => {
    const was = held;
    if (!was || e.relatedTarget || was.place.el !== e.target) return;
    // Removing what has focus can blur it too, as it goes.
    queueMicrotask(() => {
      if (was.place.el.isConnected) was.dropped = true;
    });
  };
  const regain = () => {
    const was = held;
    if (!was || was.place.el.isConnected) return;
    held = null;
    const active = document.activeElement;
    if (active && active !== document.body && active !== was.layer) return;
    const keys = usingKeys();
    const closed = !shown(was.layer);
    if (!closed && (was.dropped || !keys)) return;
    const under = closed ? (topDialog() ?? page) : was.layer;
    if (!under || !shown(under)) return;
    const spot = last.get(under);
    if (!spot) return;
    const dy = pageScroll() - spot.scrolled;
    const { x, y, width, height } = spot.at;
    const to =
      spot.el.isConnected && canFocus(spot.el)
        ? spot.el
        : keys
          ? nearestTo(new DOMRect(x, y - dy, width, height), under)
          : null;
    if (!to) return;
    if (keys) focusOn(to);
    else to.focus({ preventScroll: true });
  };
  const watcher = new MutationObserver(() => {
    if (!held || held.place.el.isConnected || timer) return;
    // After React and the dialogs have put focus where they put it.
    timer = window.setTimeout(() => {
      timer = 0;
      frame = requestAnimationFrame(regain);
    });
  });
  watcher.observe(document.body, { childList: true, subtree: true });
  document.addEventListener('focusin', track);
  document.addEventListener('focusout', drop);
  document.addEventListener('keydown', remeasure, true);
  return () => {
    watcher.disconnect();
    document.removeEventListener('focusin', track);
    document.removeEventListener('focusout', drop);
    document.removeEventListener('keydown', remeasure, true);
    clearTimeout(timer);
    cancelAnimationFrame(frame);
  };
}
