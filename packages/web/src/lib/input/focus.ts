import { drift, glideBy, glideTo, headedTo } from './glide';
import { openedFromPage } from './origin';
import { noteMove } from './pace';
import { tvLayout } from '@/lib/device';
import { pageRtl } from '@/lib/direction';

export type Direction = 'up' | 'down' | 'left' | 'right';

const FOCUSABLE =
  'a[href], button, input, select, textarea, [tabindex], [contenteditable]';

// Chained, since older TV browsers take no list inside one :not().
const NOT_TYPED = [
  'button',
  'checkbox',
  'color',
  'file',
  'image',
  'radio',
  'range',
  'reset',
  'submit',
]
  .map((type) => `:not([type=${type}])`)
  .join('');

const TEXT_FIELD = `input${NOT_TYPED}, textarea, [contenteditable=""], [contenteditable=true]`;

/** Popup lists whose own keys move through them and close them. */
const KEYED_LIST =
  '[role=menu], [role=menubar], [role=listbox], [role=tree], [role=grid]';

const OPEN_DIALOG =
  '[role=dialog][data-state=open], [role=alertdialog][data-state=open]';

const OPEN_OVERLAY = `${OPEN_DIALOG}, [role=menu][data-state=open], [role=listbox][data-state=open]`;

export function isTextField(el: Element | null): el is HTMLElement {
  return !!el?.matches(TEXT_FIELD);
}

export const inKeyedList = (el: Element | null) => !!el?.closest(KEYED_LIST);

/** Open dialogs, topmost last. Radix portals them beside the app's root, whose large tree is skipped. */
function openDialogs(): Element[] {
  const found: Element[] = [];
  for (const child of document.body.children) {
    if (child.id === 'root') continue;
    if (child.matches(OPEN_DIALOG)) found.push(child);
    found.push(...child.querySelectorAll(OPEN_DIALOG));
  }
  return found;
}

export const dialogOpen = () => openDialogs().length > 0;

const POINTER_FOCUS = 'data-pointer-focus';

/**
 * Marks focus that came from a pointer, so it shows no ring. Chromium rings it
 * once any key is pressed, and rings what a clicked menu focuses if a key came
 * before.
 */
export const markPointerFocus = (pointer: boolean) =>
  document.documentElement.toggleAttribute(POINTER_FOCUS, pointer);

/** What the keyboard, a remote or a gamepad is on, rather than a pointer. */
export function keyboardFocus(): HTMLElement | null {
  const el = document.activeElement;
  return el instanceof HTMLElement &&
    el !== document.body &&
    el.matches(':focus-visible') &&
    !document.documentElement.hasAttribute(POINTER_FOCUS)
    ? el
    : null;
}

export const overlayOpen = () => !!document.querySelector(OPEN_OVERLAY);

/** A list that pops up from a page sits outside it, unlike the page's own lists. */
export const inOverlay = (el: Element) =>
  !!el.closest('[role=dialog], [role=alertdialog], [role=menu]') ||
  (!!el.closest('[role=listbox]') && !el.closest('[data-page]'));

const VERTICAL = ['ArrowUp', 'ArrowDown'];
const HORIZONTAL = ['ArrowLeft', 'ArrowRight'];

function caretAtEnd(el: HTMLElement, input: string): boolean {
  if (!(el instanceof HTMLInputElement) || !HORIZONTAL.includes(input))
    return false;
  const { value, selectionStart, selectionEnd } = el;
  const rtl = getComputedStyle(el).direction === 'rtl';
  const onward = (input === 'ArrowRight') !== rtl;
  return (
    selectionStart === selectionEnd &&
    selectionStart === (onward ? value.length : 0)
  );
}

export function ownsKey(el: Element | null, input: string): boolean {
  if (!el) return false;
  // Even read-only, as a TV keeps an open list's filter.
  if (el.matches('[role=combobox][aria-expanded=true]')) return true;
  // Nothing is typed into a read-only field, so the arrows leave it.
  if (
    (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) &&
    el.readOnly
  )
    return false;
  // Up and down leave a many-line field from its first and last line.
  if (el instanceof HTMLTextAreaElement && VERTICAL.includes(input)) {
    const { value, selectionStart, selectionEnd } = el;
    return input === 'ArrowUp'
      ? value.slice(0, selectionStart).includes('\n')
      : value.slice(selectionEnd).includes('\n');
  }
  if (
    el.matches(
      'textarea, select, [contenteditable=""], [contenteditable=true], [role=spinbutton]'
    )
  )
    return true;
  // Up and down leave a one-line field.
  if (isTextField(el))
    return !VERTICAL.includes(input) && !(tvLayout() && caretAtEnd(el, input));
  if (el.matches('[role=slider], input[type=range]'))
    return (
      el.getAttribute('aria-orientation') === 'vertical' ? VERTICAL : HORIZONTAL
    ).includes(input);
  return false;
}

export const topDialog = (): Element | null => openDialogs().at(-1) ?? null;

/** The open dialog on top, or the page. */
function scope(): Element {
  return topDialog() ?? document.body;
}

/** Out of reach by its markup alone, before anything is measured. */
const ruledOut = (el: HTMLElement) =>
  el.matches(
    ':disabled, input[type=hidden], [contenteditable=false], [role=tabpanel], [tabindex="-1"]:not([role=tab]):not([role=radio])'
  ) || !!el.closest('[inert], [aria-hidden=true], [data-nav=skip]');

/** A focusable standing for its whole card (`data-nav-card`) is measured as its `data-nav-box`. */
const rectOf = (el: HTMLElement) => {
  const box = el.hasAttribute('data-nav-card')
    ? (el.closest('[data-nav-box]') ?? el)
    : el;
  return settled(box, box.getBoundingClientRect());
};

const shifted = (r: DOMRect, x: number, y: number) =>
  new DOMRect(r.x + x, r.y + y, r.width, r.height);

/** Scrolls under way around what is measured, measured from where they end. */
let drifts: [Element, number, number][] = [];

function noteDrifts(el: Element): void {
  for (let box = el.parentElement; box; box = box.parentElement) {
    const [x, y] = drift(box);
    if (x || y) drifts.push([box, x, y]);
  }
}

/** Where `el` lies once scrolls under way end. */
export function placeOf(el: HTMLElement): DOMRect {
  noteDrifts(el);
  const rect = rectOf(el);
  drifts = [];
  return rect;
}

function settled(el: Element, r: DOMRect): DOMRect {
  let dx = 0;
  let dy = 0;
  for (const [box, x, y] of drifts) {
    if (box === el || !box.contains(el)) continue;
    // A bar inside the box stays put as it scrolls.
    const bar = barOf(el);
    if (bar && bar !== box && box.contains(bar)) continue;
    dx += x;
    dy += y;
  }
  return dx || dy ? shifted(r, dx, dy) : r;
}

export function canFocus(
  el: HTMLElement,
  rect = el.getBoundingClientRect()
): boolean {
  if (ruledOut(el) || !rect.width || !rect.height) return false;
  const style = getComputedStyle(el);
  return style.visibility !== 'hidden' && style.pointerEvents !== 'none';
}

const OPPOSITE: Record<Direction, Direction> = {
  up: 'down',
  down: 'up',
  left: 'right',
  right: 'left',
};

interface Way {
  score: number;
  gap: number;
  /** How far it lies beside `from`, across the way. */
  off: number;
  /** It overlaps `from` across the way. */
  inLine: boolean;
}

/** How far `to` lies from `from` going `dir`, or null when it lies another way. */
function distance(from: DOMRect, to: DOMRect, dir: Direction): Way | null {
  let gap: number;
  switch (dir) {
    case 'right':
      if (to.left <= from.left || to.right <= from.right) return null;
      gap = to.left - from.right;
      break;
    case 'left':
      if (to.right >= from.right || to.left >= from.left) return null;
      gap = from.left - to.right;
      break;
    case 'down':
      if (to.top <= from.top || to.bottom <= from.bottom) return null;
      gap = to.top - from.bottom;
      break;
    case 'up':
      if (to.bottom >= from.bottom || to.top >= from.top) return null;
      gap = from.top - to.bottom;
  }
  const across: [number, number, number, number] =
    dir === 'left' || dir === 'right'
      ? [from.top, from.bottom, to.top, to.bottom]
      : [from.left, from.right, to.left, to.right];
  const [a1, a2, b1, b2] = across;
  const off = Math.max(0, b1 - a2, a1 - b2);
  // Only partly that way, it is beside this one unless in line with it.
  if (gap < 0 && off > 0) return null;
  return {
    // Of those in line, the one whose edge lines up with this one's.
    score: Math.max(0, gap) + off * 2 + Math.abs(b1 - a1) / 100,
    gap,
    off,
    inLine: off === 0,
  };
}

type Candidate = Way & { el: HTMLElement; rect: DOMRect };

/** Neighbours in focus's own group that a sideways move may reach out of sight. */
const NEIGHBOURS = 3;

/** Each group's nearest box that clips it top and bottom, found once. */
const clippers = new WeakMap<Element, Element | null>();

/**
 * Scrolled wholly out of the box that clips it, as rows in a page's own
 * scroller are, which still lie beside what is on screen. Never in `from`'s
 * own scroller, which brings them in.
 */
function clippedAway(group: Element, r: DOMRect, from?: Element): boolean {
  let clip = clippers.get(group);
  if (clip === undefined) {
    clip = null;
    for (
      let up = group.parentElement;
      up && up !== document.body;
      up = up.parentElement
    )
      if (/auto|scroll|hidden/.test(getComputedStyle(up).overflowY)) {
        clip = up;
        break;
      }
    clippers.set(group, clip);
  }
  if (!clip || (from && clip.contains(from))) return false;
  const view = clip.getBoundingClientRect();
  return r.bottom <= view.top || r.top >= view.bottom;
}

/**
 * What a move weighs, as measuring each costs a slow TV dearly: not slides
 * scrolled out of sight (`data-nav-out`) save focus's neighbours, nor groups a
 * screen or more away, wholly the other way, or sideways, beside focus's own
 * band.
 */
function candidates(
  root: Element,
  from: HTMLElement,
  rect: DOMRect,
  dir: Direction
): HTMLElement[] {
  const sideways = dir === 'left' || dir === 'right';
  const all = [...root.querySelectorAll<HTMLElement>(FOCUSABLE)];
  const group = from.closest(GROUP);
  const near = new Set<HTMLElement>();
  const at = all.indexOf(from);
  if (sideways && group && at >= 0)
    for (let i = at - NEIGHBOURS; i <= at + NEIGHBOURS; i++)
      if (all[i] && group.contains(all[i])) near.add(all[i]);
  const far = new Map<Element, boolean>();
  return all.filter((el) => {
    if (ruledOut(el)) return false;
    if (near.has(el)) return true;
    if (el.closest('[data-nav-out]')) return false;
    const box = el.closest(GROUP);
    if (!box) return true;
    let away = far.get(box);
    if (away === undefined) {
      const r = settled(box, box.getBoundingClientRect());
      away =
        (sideways
          ? r.bottom < rect.top - rect.height ||
            r.top > rect.bottom + rect.height
          : r.bottom < -innerHeight ||
            r.top > 2 * innerHeight ||
            (dir === 'down' ? r.bottom <= rect.bottom : r.top >= rect.top)) ||
        clippedAway(box, r, from);
      far.set(box, away);
    }
    return !away;
  });
}

/** In a `data-nav-row`, whose cards lie in their order, the next one that way. */
function along(
  from: HTMLElement,
  rect: DOMRect,
  dir: Direction
): HTMLElement | null {
  const row = from.closest('[data-nav-row]');
  if (!row) return null;
  const all = [...row.querySelectorAll<HTMLElement>(FOCUSABLE)];
  const at = all.indexOf(from);
  if (at < 0) return null;
  const step = dir === 'right' ? 1 : -1;
  for (let i = at + step; i >= 0 && i < all.length; i += step) {
    if (ruledOut(all[i])) continue;
    const to = rectOf(all[i]);
    return distance(rect, to, dir)?.inLine && canFocus(all[i], to)
      ? all[i]
      : null;
  }
  return null;
}

function shownRect(from: HTMLElement): DOMRect {
  const r = rectOf(from);
  for (
    let box = from.parentElement;
    box && box !== document.body;
    box = box.parentElement
  ) {
    if (!/auto|scroll/.test(getComputedStyle(box).overflowY)) continue;
    const view = box.getBoundingClientRect();
    if (r.bottom <= view.top)
      return new DOMRect(r.x, view.top - r.height, r.width, r.height);
    if (r.top >= view.bottom)
      return new DOMRect(r.x, view.bottom, r.width, r.height);
  }
  return r;
}

/** Focus's nearest box that scrolls up and down and can still go `dir`. */
function scrollerToward(from: HTMLElement, dir: Direction): Element | null {
  for (
    let box = from.parentElement;
    box && box !== document.body;
    box = box.parentElement
  ) {
    if (!/auto|scroll/.test(getComputedStyle(box).overflowY)) continue;
    const [, top] = headedTo(box);
    if (dir === 'up' ? top > 0 : top + box.clientHeight < box.scrollHeight - 1)
      return box;
  }
  return null;
}

function nearest(
  root: Element,
  from: HTMLElement,
  dir: Direction,
  everything = false
): HTMLElement | null {
  // Sideways keeps to its own line, so focus stops at a row's end.
  const sideways = dir === 'left' || dir === 'right';
  // Sideways, a hidden row's own items still lie in line with it.
  const rect = sideways ? rectOf(from) : shownRect(from);
  const next = sideways && !everything ? along(from, rect, dir) : null;
  if (next) return next;
  const scored: Candidate[] = [];
  const els = everything
    ? [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
        (el) => !el.closest('[data-nav-out]')
      )
    : candidates(root, from, rect, dir);
  for (const el of els) {
    if (el === from || el.contains(from) || from.contains(el)) continue;
    const to = rectOf(el);
    const way = distance(rect, to, dir);
    if (way) scored.push({ ...way, el, rect: to });
  }
  scored.sort((a, b) => a.score - b.score);
  // A box that can still scroll that way keeps focus, as what it scrolled past lies over what's beyond its edge.
  const own = sideways ? null : scrollerToward(from, dir);
  const found =
    (own &&
      pick(
        scored.filter((way) => own.contains(way.el)),
        from,
        rect,
        dir,
        sideways
      )) ||
    pick(scored, from, rect, dir, sideways);
  // Something only out of sight or far off that way.
  return found || everything || sideways
    ? found
    : nearest(root, from, dir, true);
}

function pick(
  scored: Candidate[],
  from: HTMLElement,
  rect: DOMRect,
  dir: Direction,
  sideways: boolean
): HTMLElement | null {
  // A fixed or sticky bar, such as the sidebar, stays put as the page scrolls
  // past it, so focus keeps to its own side over a nearer bar for what's in line.
  const home = barOf(from);
  let other: HTMLElement | null = null;
  let otherGap = Infinity;
  const gaps = new Map<Element, number | null>();
  let beside = false;
  for (const way of scored) {
    if (sideways && !way.inLine && !inView(way.rect)) continue;
    if (!canFocus(way.el, way.rect)) continue;
    const bar = barOf(way.el);
    if (bar === home) {
      if (way.inLine)
        return (!sideways && rowBefore(scored, way, rect, dir, home)) || way.el;
      if (sideways) beside ||= way.off <= rect.height;
      else if (!other) return inNearestRow(scored, way, home);
    } else if (inView(way.el)) {
      // The nearest bar that way, as a page's own sticky column before the sidebar past it.
      const box = bar ?? way.el;
      if (!gaps.has(box)) gaps.set(box, barGap(home ?? from, box, dir));
      const gap = gaps.get(box);
      if (gap != null && gap < otherGap) {
        other = way.el;
        otherGap = gap;
      }
    }
  }
  // Sideways, a bar is entered only when nothing on this side sits just beside focus.
  return beside ? null : other;
}

/**
 * Up or down with nothing in line, the best of the nearest row, or of its
 * whole `data-nav-group`, so focus never jumps a row.
 */
function inNearestRow(
  ways: Candidate[],
  pick: Candidate,
  home: Element | null
): HTMLElement {
  const valid = (way: Candidate) =>
    canFocus(way.el, way.rect) && barOf(way.el) === home;
  const nearer = ways
    .filter((way) => way.gap < pick.gap)
    .sort((a, b) => a.gap - b.gap)
    .find(valid);
  if (!nearer) return pick.el;
  const group = nearer.el.closest(GROUP);
  const row = nearer.rect;
  return ways.find(
    (way) =>
      (group
        ? group.contains(way.el)
        : way.rect.top < row.bottom && way.rect.bottom > row.top) && valid(way)
  )!.el;
}

/**
 * The best of the nearest `data-nav-group` whose box lies across the way before
 * `to`, as a short row's cards may all sit to one side of focus.
 */
function rowBefore(
  ways: Candidate[],
  to: Candidate,
  rect: DOMRect,
  dir: Direction,
  home: Element | null
): HTMLElement | null {
  const seen = new Set<Element>();
  let row: { group: Element; gap: number } | null = null;
  for (const way of ways) {
    if (way.gap >= to.gap) continue;
    const group = way.el.closest(GROUP);
    if (!group || seen.has(group) || group.contains(to.el)) continue;
    seen.add(group);
    const box = settled(group, group.getBoundingClientRect());
    const across = distance(rect, box, dir);
    if (!across?.inLine || across.gap < 0) continue;
    const past = distance(box, to.rect, dir);
    if (!past || past.gap < 0) continue;
    if (!row || across.gap < row.gap) row = { group, gap: across.gap };
  }
  if (!row) return null;
  const { group } = row;
  return (
    ways.find(
      (way) =>
        group.contains(way.el) &&
        barOf(way.el) === home &&
        canFocus(way.el, way.rect)
    )?.el ?? null
  );
}

/**
 * How far a bar, or part of the page, lies wholly that way from the one focus
 * leaves, which focus crosses into only then.
 */
function barGap(
  left: Element,
  entered: Element,
  dir: Direction
): number | null {
  const a = left.getBoundingClientRect();
  const b = entered.getBoundingClientRect();
  const gap =
    dir === 'right'
      ? b.left - a.right
      : dir === 'left'
        ? a.left - b.right
        : dir === 'down'
          ? b.top - a.bottom
          : a.top - b.bottom;
  return gap >= -1 ? gap : null;
}

/** Boxes still loading, kept here as a search of the page each move costs a TV dearly. */
const loading = new Set<Element>();

/** A ref for a box still loading, as a row, which a move that way waits for. */
export function navWait(el: Element | null): (() => void) | undefined {
  if (!el) return;
  loading.add(el);
  return () => void loading.delete(el);
}

/** A box still loading lies that way before `to`. */
function waitsFor(
  root: Element,
  rect: DOMRect,
  to: HTMLElement | null,
  dir: Direction
): boolean {
  if (!loading.size) return false;
  const past = to && distance(rect, rectOf(to), dir);
  for (const box of loading) {
    if (!root.contains(box)) continue;
    const way = distance(rect, settled(box, box.getBoundingClientRect()), dir);
    if (way?.inLine && (!past || way.gap < past.gap)) return true;
  }
  return false;
}

const ENTERED = '[data-nav-enter]';

/**
 * Focus coming into a box from outside lands on what its `data-nav-enter`
 * selector names, or its first focusable without one, the outermost box first.
 * From outside any group, or into a `data-nav-resume` row from anywhere, a
 * `data-nav-group` is entered where focus last was there, else at the start of
 * the row it lands in.
 */
function entry(to: HTMLElement, from: HTMLElement): HTMLElement {
  let box: HTMLElement | null = null;
  for (
    let up = to.closest<HTMLElement>(ENTERED);
    up && !up.contains(from);
    up = up.parentElement?.closest<HTMLElement>(ENTERED) ?? null
  )
    box = up;
  const named = box && enterAt(box);
  if (named) return named;
  const group = to.closest(GROUP);
  if (!group || group.contains(from)) return to;
  // From another group, as from one row to the next, the one beside it.
  if (from.closest(GROUP) && !to.closest('[data-nav-resume]')) return to;
  const last = lastIn.get(group);
  if (last && group.contains(last) && canFocus(last)) return last;
  const row = rectOf(to);
  const edge = group.getBoundingClientRect();
  for (const el of group.querySelectorAll<HTMLElement>(FOCUSABLE)) {
    if (ruledOut(el) || el.closest('[data-nav-out]')) continue;
    const r = rectOf(el);
    if (r.bottom <= row.top || r.top >= row.bottom) continue;
    if (
      r.left >= Math.max(edge.left, 0) - 1 &&
      r.right <= Math.min(edge.right, innerWidth) + 1 &&
      canFocus(el, r)
    )
      return el;
  }
  return to;
}

/** Off a row's end in a `data-nav-wrap` grid, the next item along, as text wraps. */
function wrapped(from: HTMLElement, dir: Direction): HTMLElement | null {
  const grid = from.closest('[data-nav-wrap]');
  if (!grid || (dir !== 'left' && dir !== 'right')) return null;
  let cell: Element | null = from;
  while (cell && cell.parentElement !== grid) cell = cell.parentElement;
  const onward = getComputedStyle(grid).direction === 'rtl' ? 'left' : 'right';
  const step = (el: Element) =>
    dir === onward ? el.nextElementSibling : el.previousElementSibling;
  for (let next = cell && step(cell); next; next = step(next)) {
    const el = next.matches(FOCUSABLE)
      ? (next as HTMLElement)
      : next.querySelector<HTMLElement>(FOCUSABLE);
    if (el && canFocus(el)) return el;
  }
  return null;
}

const GROUP = '[data-nav-group]';
const lastIn = new WeakMap<Element, HTMLElement>();

export function remember(el: Element): void {
  if (!(el instanceof HTMLElement)) return;
  for (let group = el.closest(GROUP); group;) {
    lastIn.set(group, el);
    group = group.parentElement?.closest(GROUP) ?? null;
  }
}

/** Each ancestor's bar during one search, as candidates share most of theirs. */
let bars: Map<Element, Element | null> | null = null;

function barOf(el: Element): Element | null {
  const path: Element[] = [];
  let bar: Element | null = null;
  for (let box: Element | null = el; box; box = box.parentElement) {
    const known = bars?.get(box);
    if (known !== undefined) {
      bar = known;
      break;
    }
    path.push(box);
    if (
      box.hasAttribute('data-nav-pane') ||
      /fixed|sticky/.test(getComputedStyle(box).position)
    ) {
      bar = box;
      break;
    }
  }
  for (const box of path) bars?.set(box, bar);
  return bar;
}

const inView = (el: HTMLElement | DOMRect) => {
  const r = el instanceof DOMRect ? el : el.getBoundingClientRect();
  return (
    r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth
  );
};

/** Also false in a row scrolled out of its own scroller. */
function onScreen(el: HTMLElement): boolean {
  if (!inView(el)) return false;
  const group = el.closest(GROUP);
  return !group || !clippedAway(group, group.getBoundingClientRect());
}

export function startOf(root: ParentNode = document): HTMLElement | null {
  // Not one in a view hidden at this screen's size.
  const mark = [...root.querySelectorAll<HTMLElement>('[data-nav-start]')].find(
    (m) => !m.closest('[inert]') && m.getClientRects().length > 0
  );
  if (!mark) return null;
  if (!mark.matches(FOCUSABLE)) return firstIn(mark);
  return canFocus(mark) ? mark : null;
}

/** The page's start, else the first thing on screen in its main content, before any navigation there. */
function first(root: Element): HTMLElement | null {
  const start = startOf(root);
  if (start) return start;
  const area = root.querySelector('main') ?? root;
  const all = (el: Element) => [...el.querySelectorAll<HTMLElement>(FOCUSABLE)];
  const el =
    all(area).find(
      (el) => onScreen(el) && canFocus(el) && !el.closest('nav')
    ) ??
    all(area).find((el) => onScreen(el) && canFocus(el)) ??
    firstIn(root);
  const box = el?.closest<HTMLElement>(ENTERED);
  return (box && enterAt(box)) ?? el ?? null;
}

/** What lies nearest where `at` was, keeping to its row. */
export function nearestTo(at: DOMRect, root: Element): HTMLElement | null {
  const x = at.x + at.width / 2;
  const y = at.y + at.height / 2;
  let best: HTMLElement | null = null;
  let bestBy = Infinity;
  for (const el of root.querySelectorAll<HTMLElement>(FOCUSABLE)) {
    if (ruledOut(el) || !onScreen(el)) continue;
    const r = rectOf(el);
    const by =
      Math.abs(r.x + r.width / 2 - x) + 2 * Math.abs(r.y + r.height / 2 - y);
    if (by < bestBy && canFocus(el, r)) {
      best = el;
      bestBy = by;
    }
  }
  return best;
}

export function firstIn(box: Element): HTMLElement | null {
  const all = [...box.querySelectorAll<HTMLElement>(FOCUSABLE)];
  return all.find((el) => canFocus(el)) ?? null;
}

function enterAt(box: HTMLElement): HTMLElement | null {
  const named = box.querySelectorAll<HTMLElement>(
    box.dataset.navEnter || FOCUSABLE
  );
  const el = [...named].find((el) => canFocus(el));
  const inner = el?.closest<HTMLElement>(ENTERED);
  return (inner && inner !== box && enterAt(inner)) || el || null;
}

/** How far a box must scroll to show `rect` with some room around it. */
function shortfall(
  view: { start: number; end: number },
  start: number,
  end: number,
  room: number
): number {
  if (end - start > view.end - view.start - room * 2)
    return start - view.start - room;
  if (start < view.start + room) return start - view.start - room;
  if (end > view.end - room) return end - view.end + room;
  return 0;
}

/** Whether `el` is the first, or last, that focus reaches in `box`. */
function atEdge(box: Element, el: HTMLElement, last: boolean): boolean {
  const all = box.querySelectorAll<HTMLElement>(FOCUSABLE);
  const step = last ? -1 : 1;
  for (let i = last ? all.length - 1 : 0; i >= 0 && i < all.length; i += step)
    if (!ruledOut(all[i]) && all[i].getClientRects().length)
      return all[i] === el;
  return false;
}

/** To its start or end for its first or last focusable, so what lies past that shows too. */
function toEdge(
  box: Element,
  el: HTMLElement,
  rect: DOMRect,
  view: DOMRect,
  top: number
): number | null {
  const end = box.scrollHeight - box.clientHeight;
  if (
    top > 0 &&
    rect.bottom + top <= view.bottom - 24 &&
    atEdge(box, el, false)
  )
    return -top;
  if (
    top < end &&
    rect.top - (end - top) >= view.top + 24 &&
    atEdge(box, el, true)
  )
    return end - top;
  return null;
}

function shownBox(el: HTMLElement): Element {
  let box: Element = el;
  for (
    let up = el.closest('[data-nav-box]');
    up;
    up = up.parentElement?.closest('[data-nav-box]') ?? null
  )
    box = up;
  return box;
}

/**
 * Scrolls each box holding `el`, innermost first; carousels and boxes marked
 * `data-nav-self-scroll` move themselves. Inside `data-nav-box`es, the
 * outermost comes into view, at the top of a `data-nav-snap` box; inside
 * `data-nav-top`, the page goes to its top.
 */
function reveal(el: HTMLElement): void {
  let rect = shownBox(el).getBoundingClientRect();
  // A dialog or bar stays put as the page behind it scrolls.
  let onBar = false;
  for (let box: HTMLElement | null = el; box; box = box.parentElement) {
    if (box === document.body || box === document.documentElement) break;
    // Style first, as few boxes scroll and each size read is a layout check.
    const style = getComputedStyle(box);
    if (style.position === 'fixed' || style.position === 'sticky') onBar = true;
    if (box === el || box.hasAttribute('data-nav-self-scroll')) continue;
    const scrollsY =
      /auto|scroll/.test(style.overflowY) &&
      box.scrollHeight > box.clientHeight;
    const scrollsX =
      /auto|scroll/.test(style.overflowX) && box.scrollWidth > box.clientWidth;
    if (!scrollsY && !scrollsX) continue;
    const view = box.getBoundingClientRect();
    // Measured from where a scroll under way ends, not where its easing draws it.
    const [left, top] = headedTo(box);
    rect = shifted(rect, ...drift(box));
    const dy = !scrollsY
      ? 0
      : box.hasAttribute('data-nav-snap')
        ? Math.round(rect.top - view.top - 24)
        : (toEdge(box, el, rect, view, top) ??
          shortfall(
            { start: view.top, end: view.bottom },
            rect.top,
            rect.bottom,
            24
          ));
    const dx = scrollsX
      ? shortfall(
          { start: view.left, end: view.right },
          rect.left,
          rect.right,
          16
        )
      : 0;
    if (!dx && !dy) continue;
    glideTo(box, left + dx, top + dy);
    rect = shifted(rect, -dx, -dy);
  }
  if (onBar) return;
  // A TV keeps focus off the screen's edges, where it's hard to follow from across a room.
  const room = document.documentElement.hasAttribute('data-tv')
    ? innerHeight / 4
    : Math.min(96, innerHeight * 0.15);
  const page = document.documentElement;
  const [left, top] = headedTo(page);
  const [, drawn] = drift(page);
  const dy = el.closest('[data-nav-top]')
    ? -top
    : shortfall(
        { start: 0, end: innerHeight },
        rect.top + drawn,
        rect.bottom + drawn,
        room
      );
  if (dy) glideTo(page, left, top + dy);
}

/** Scrolls the box holding focus, or else the open dialog or the page, a step up or down. */
export function scrollStep(dir: 'up' | 'down'): void {
  const dy = (dir === 'up' ? -1 : 1) * Math.round(innerHeight / 4);
  const root = scope();
  const focused = document.activeElement;
  for (
    let box = root.contains(focused) ? focused : root;
    box && box !== document.body && box !== document.documentElement;
    box = box.parentElement
  ) {
    if (box.hasAttribute('data-nav-snap')) return;
    if (!/auto|scroll/.test(getComputedStyle(box).overflowY)) continue;
    if (
      dy < 0
        ? box.scrollTop > 0
        : box.scrollTop + box.clientHeight < box.scrollHeight - 1
    )
      return glideBy(box, 0, dy);
  }
  // The page behind a dialog, or beside the navigation, stays put.
  if (root === document.body && !focused?.closest('[data-nav-back]'))
    glideBy(document.documentElement, 0, dy);
}

export function focusOn(el: HTMLElement): void {
  // Script focus after a click hides the ring, which a remote or gamepad needs.
  el.focus({ preventScroll: true, focusVisible: true } as FocusOptions);
  reveal(el);
}

let lastMove: { from: HTMLElement; to: HTMLElement; dir: Direction } | null =
  null;

/**
 * Where focus came into a `data-nav-exit` box from, which a move out its exit
 * side returns to, whatever lies that way.
 */
const cameFrom = new WeakMap<Element, HTMLElement>();

/** Such boxes Back brought focus into, which the next Back goes on from rather than out of. */
const backedInto = new WeakSet<Element>();

function returnFrom(exit: HTMLElement, dir: Direction): boolean {
  const came = cameFrom.get(exit);
  if (!came?.isConnected || !canFocus(came)) return false;
  moveTo(came, dir);
  // A jump, not a step, so the other way from there is found afresh.
  lastMove = null;
  return true;
}

/** Back out of a `data-nav-exit` box a move brought focus into, to where it came from. */
export function backOut(): boolean {
  const exit = document.activeElement?.closest<HTMLElement>('[data-nav-exit]');
  const dir = navSide(exit?.dataset.navExit);
  return !!exit && !!dir && !backedInto.has(exit) && returnFrom(exit, dir);
}

/**
 * From a page the navigation leads to, its entry there, which Back moves onto
 * first; `data-nav-back` marks the way it lies from the page. A page another
 * page opened goes straight back to it.
 */
export function navigationBack(): {
  entry: HTMLElement;
  dir: Direction;
} | null {
  if (openedFromPage()) return null;
  const nav = document.querySelector<HTMLElement>('[data-nav-back]');
  // Narrow windows hide some navigations, and bars some of their entries.
  const entry = [
    ...(nav?.querySelectorAll<HTMLElement>('[aria-current=page]') ?? []),
  ].find((el) => el.getClientRects().length);
  if (!nav || !entry || nav.contains(document.activeElement)) return null;
  return { entry, dir: navSide(nav.dataset.navBack)! };
}

/** From further down a page, the way into its `data-nav-top` box, which Back moves onto before the navigation. */
export function pageTop(): HTMLElement | null {
  const from = document.activeElement;
  if (!(from instanceof HTMLElement)) return null;
  const top = from
    .closest('[data-page]')
    ?.querySelector<HTMLElement>('[data-nav-top]');
  if (!top || top.contains(from)) return null;
  const to = firstIn(top);
  return to && entry(to, from);
}

/** A side a `data-nav-*` mark names; `start` and `end` follow the page's direction. */
export function navSide(value: string | undefined): Direction | undefined {
  if (value === 'start') return pageRtl() ? 'right' : 'left';
  if (value === 'end') return pageRtl() ? 'left' : 'right';
  return value as Direction | undefined;
}

/** A marked vertical list follows its focusable DOM order, including off-screen items. */
function moveInColumn(from: HTMLElement, dir: Direction): boolean {
  if (dir !== 'up' && dir !== 'down') return false;
  const column = from.closest<HTMLElement>('[data-nav-column]');
  if (!column) return false;
  const items = Array.from(
    column.querySelectorAll<HTMLElement>(FOCUSABLE)
  ).filter((el) => canFocus(el));
  const index = items.indexOf(from);
  if (index < 0) return false;
  const next = items[index + (dir === 'up' ? -1 : 1)];
  if (!next) return false;
  moveTo(next, dir);
  return true;
}

/** Moves focus to the nearest thing that way; nothing focused starts at the first. */
export function move(dir: Direction): boolean {
  noteMove();
  const root = scope();
  const from = document.activeElement;
  if (
    !(from instanceof HTMLElement) ||
    from === document.body ||
    // A dialog holds focus itself once what had it is gone.
    from === root ||
    !root.contains(from)
  ) {
    const start = first(root);
    if (start) focusOn(start);
    return !!start;
  }
  if (moveInColumn(from, dir)) return true;
  const exit = from.closest<HTMLElement>('[data-nav-exit]');
  const out = navSide(exit?.dataset.navExit) === dir;
  if (out && returnFrom(exit!, dir)) return true;
  // Going back the way it came returns to where it was.
  const back =
    lastMove?.to === from &&
    lastMove.dir === OPPOSITE[dir] &&
    root.contains(lastMove.from)
      ? lastMove.from
      : null;
  bars = new Map();
  noteDrifts(from);
  // Any other way stays in such a box, as what it covers lies beside it.
  const within = exit && !out ? exit : root;
  let near = back && canFocus(back) ? back : null;
  // A box entered at its named element, as tabs at the picked one, has more of it to pass on the way back.
  const entered = near && from.closest<HTMLElement>(ENTERED);
  if (entered && !entered.contains(near)) {
    const inside = nearest(within, from, dir);
    if (inside && entered.contains(inside)) near = inside;
  }
  near ??= nearest(within, from, dir);
  const wait = waitsFor(within, rectOf(from), near, dir);
  bars = null;
  drifts = [];
  if (wait) return true;
  const grid = from.closest('[data-nav-wrap]');
  if (!near || (grid && near !== back && !grid.contains(near))) {
    const next = wrapped(from, dir);
    if (next) {
      moveTo(next, dir);
      return true;
    }
  }
  if (!near) {
    // Out of such a box with nowhere it came from, the page's start.
    const start = out ? first(root) : null;
    if (!start || exit!.contains(start)) return false;
    moveTo(start, dir);
    return true;
  }
  moveTo(near === back ? near : entry(near, from), dir);
  return true;
}

/** Focuses `to` as a move `dir` would, so the other way comes back. */
export function moveTo(
  to: HTMLElement,
  dir: Direction,
  { byBack = false }: { byBack?: boolean } = {}
): void {
  const from = document.activeElement;
  const box = to.closest<HTMLElement>('[data-nav-exit]');
  const exit = box && !box.contains(from) && navSide(box.dataset.navExit);
  if (exit) {
    if (byBack) backedInto.add(box);
    else backedInto.delete(box);
  }
  if (!(from instanceof HTMLElement) || from === document.body) {
    lastMove = null;
    return focusOn(to);
  }
  if (exit) cameFrom.set(box, from);
  // Into such a box, only its exit leads back.
  lastMove = { from, to, dir: exit ? OPPOSITE[exit] : dir };
  focusOn(to);
}

const quiet = new WeakSet<Event>();

/** Keys sent only for the focused widget, which shortcuts leave alone. */
export const isQuiet = (e: Event) => quiet.has(e);

export function sendKey(
  key: string,
  opts: { repeat?: boolean; quiet?: boolean } = {}
): KeyboardEvent {
  const e = new KeyboardEvent('keydown', {
    key,
    code: key === ' ' ? 'Space' : key,
    repeat: opts.repeat,
    bubbles: true,
    cancelable: true,
  });
  if (opts.quiet) quiet.add(e);
  (document.activeElement ?? document.body).dispatchEvent(e);
  return e;
}

/** The focused element's right-click menu, opened beside it. */
export function openMenu(): boolean {
  const el = document.activeElement;
  if (!(el instanceof HTMLElement) || el === document.body) return false;
  const rect = el.getBoundingClientRect();
  return !el.dispatchEvent(
    new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
      button: 2,
      clientX: rect.left + rect.width / 2,
      clientY: rect.top + rect.height / 2,
    })
  );
}

/** The key where a widget handles it, which menus and pickers open on; a click otherwise. */
export function activate(key?: string): boolean {
  const el = document.activeElement;
  // With nothing focused, a press shows where focus starts, as an arrow does.
  if (!(el instanceof HTMLElement) || el === document.body) return move('down');
  // A field types a space, and picks a list's highlighted option on Enter.
  key ??= isTextField(el) ? 'Enter' : ' ';
  if (!sendKey(key, { quiet: true }).defaultPrevented) el.click();
  return true;
}
