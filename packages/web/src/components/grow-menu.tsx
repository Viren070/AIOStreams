import React from 'react';
import { createPortal } from 'react-dom';
import { clearEdges, useClearMarks } from '@aiostreams/ui/core/clear-area';
import { useMediaQuery } from '@aiostreams/ui/hooks/media-query';
import { cn } from '@aiostreams/ui/core/styling';
import { focusOn, usingKeys } from '@/lib/input';
import { pageRtl } from '@/lib/direction';
import { GlassSurface } from '@/components/shell/glass-surface';

/** As long as the surface's transition. */
const GROW_MS = 300;
const RADIUS = 24;
const MARGIN = 16;
const GUTTER = 8;
const PAD = 8;
const BORDER = 1;

interface Box {
  top: number;
  start: number;
  width: number;
  height: number;
  radius: number;
}

function anchorBox(el: HTMLElement): Box {
  const r = el.getBoundingClientRect();
  return {
    top: r.top,
    start: pageRtl() ? innerWidth - r.right : r.left,
    width: r.width,
    height: r.height,
    radius: r.height / 2,
  };
}

/** Grown out of `anchor`, which it covers: `head` is drawn in its place, so should look as it does. */
export function GrowMenu({
  anchor,
  open,
  onClose,
  label,
  head,
  children,
}: {
  anchor: React.RefObject<HTMLElement | null>;
  open: boolean;
  onClose(): void;
  label: string;
  head: React.ReactNode;
  children: React.ReactNode;
}) {
  const [shown, setShown] = React.useState(false);
  const [start, setStart] = React.useState<Box | null>(null);
  const [grown, setGrown] = React.useState(false);
  const [size, setSize] = React.useState({ width: 0, height: 0 });
  const dialog = React.useRef<HTMLDivElement>(null);
  const content = React.useRef<HTMLDivElement>(null);
  const list = React.useRef<HTMLDivElement>(null);
  const keyed = React.useRef(false);
  const phone = useMediaQuery('(max-width: 639px)');

  React.useEffect(() => {
    if (open) {
      keyed.current = usingKeys();
      setShown(true);
      return;
    }
    setGrown(false);
    const timer = setTimeout(() => {
      setShown(false);
      setStart(null);
    }, GROW_MS);
    return () => clearTimeout(timer);
  }, [open]);

  // Placed anew as the screen folds, it keeps the focus where it is.
  const placed = !!start;

  // It would show through the glass.
  React.useLayoutEffect(() => {
    const el = anchor.current;
    if (!el || !placed) return;
    el.style.visibility = 'hidden';
    return () => {
      el.style.visibility = '';
      if (keyed.current && el.isConnected) focusOn(el);
    };
  }, [anchor, placed]);

  React.useLayoutEffect(() => {
    if (!shown || !open || !anchor.current) return;
    setStart(anchorBox(anchor.current));
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => setGrown(true));
    });
    return () => cancelAnimationFrame(frame);
  }, [shown, open, anchor]);

  // A screen folding beneath it moves the button it grew from.
  const marks = useClearMarks();
  const placedFor = React.useRef(marks);
  React.useLayoutEffect(() => {
    if (placedFor.current === marks) return;
    placedFor.current = marks;
    if (anchor.current && start) setStart(anchorBox(anchor.current));
  }, [marks, anchor, start]);

  React.useLayoutEffect(() => {
    const el = content.current;
    if (!start || !el) return;
    const measure = () =>
      setSize({
        width: el.offsetWidth + 2 * BORDER,
        height: el.offsetHeight + 2 * BORDER,
      });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [start]);

  React.useEffect(() => {
    const box = list.current;
    if (!placed || !open || !box) return;
    const target =
      box.querySelector<HTMLElement>('[aria-current=true]') ??
      box.querySelector<HTMLElement>('button');
    if (target && keyed.current) focusOn(target);
    else dialog.current?.focus({ preventScroll: true });
  }, [placed, open]);

  if (!shown || !start) return null;

  const past = PAD + BORDER;
  const edges = clearEdges(anchor.current?.getBoundingClientRect());
  const before = (pageRtl() ? edges?.right : edges?.left) ?? 0;
  const after = (pageRtl() ? edges?.left : edges?.right) ?? 0;
  const highest = GUTTER + (edges?.top ?? 0);
  const lowest = innerHeight - MARGIN - (edges?.bottom ?? 0);
  // With a crease below it, a menu that would be cut short there moves up instead.
  const top = Math.max(
    highest,
    edges ? Math.min(start.top - past, lowest - size.height) : start.top - past
  );
  const room = {
    width: innerWidth - before - after - 2 * (GUTTER + BORDER),
    height: lowest - (edges ? highest : top) - 2 * BORDER,
  };
  const box = grown
    ? {
        ...size,
        top,
        start: Math.max(
          before + GUTTER,
          Math.min(start.start - past, innerWidth - after - GUTTER - size.width)
        ),
        radius: RADIUS,
      }
    : start;
  const inset = grown ? 0 : -past;
  const fade = cn('transition-opacity duration-300', !grown && 'opacity-0');

  return createPortal(
    <div
      ref={dialog}
      role="dialog"
      aria-modal="true"
      aria-label={label}
      tabIndex={-1}
      data-ui="grow-menu"
      data-focus="own"
      data-state={open ? 'open' : 'closed'}
      inert={!open}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        e.preventDefault();
        onClose();
      }}
      className="fixed inset-0 z-50"
    >
      <div
        aria-hidden
        onPointerDown={onClose}
        className={cn('absolute inset-0', fade)}
        style={{
          background: `radial-gradient(ellipse at ${pageRtl() ? innerWidth - start.start : start.start}px ${start.top}px, rgb(0 0 0 / 0.45), transparent 55%)`,
        }}
      />
      <GlassSurface
        data-ui="grow-menu-surface"
        className="absolute overflow-hidden transition-[top,inset-inline-start,width,height,border-radius] duration-300 ease-out motion-reduce:transition-none"
        style={{
          top: box.top,
          insetInlineStart: box.start,
          width: box.width,
          height: box.height,
          borderRadius: box.radius,
        }}
      >
        <div
          ref={content}
          className="absolute flex w-max flex-col transition-[top,inset-inline-start] duration-300 ease-out motion-reduce:transition-none"
          // Never sized from the surface, which is sized from this.
          style={{
            top: inset,
            insetInlineStart: inset,
            width: phone ? room.width : undefined,
            minWidth: Math.min(start.width + 2 * PAD, room.width),
            maxWidth: room.width,
            maxHeight: room.height,
          }}
        >
          <div className="flex-none" style={{ padding: PAD, paddingBottom: 0 }}>
            {head}
          </div>
          <div
            ref={list}
            className={cn(
              'flex min-h-0 flex-col overflow-y-auto overscroll-contain p-1.5 pt-0 [scrollbar-width:thin]',
              fade
            )}
          >
            {children}
          </div>
        </div>
      </GlassSurface>
    </div>,
    document.body
  );
}
