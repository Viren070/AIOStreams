import React from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@aiostreams/ui/core/styling';
import { focusOn, usingKeys } from '@/lib/input';
import { pageRtl } from '@/lib/direction';
import { GlassSurface } from '@/components/shell/glass-surface';

/** As long as the surface's transition. */
const GROW_MS = 300;
const RADIUS = 24;
const MARGIN = 16;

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

  // It would show through the glass.
  React.useLayoutEffect(() => {
    const el = anchor.current;
    if (!el || !start) return;
    el.style.visibility = 'hidden';
    return () => {
      el.style.visibility = '';
      if (keyed.current && el.isConnected) focusOn(el);
    };
  }, [anchor, start]);

  React.useLayoutEffect(() => {
    if (!shown || !open || !anchor.current) return;
    setStart(anchorBox(anchor.current));
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => setGrown(true));
    });
    return () => cancelAnimationFrame(frame);
  }, [shown, open, anchor]);

  React.useLayoutEffect(() => {
    const el = content.current;
    if (!start || !el) return;
    const measure = () =>
      setSize({ width: el.offsetWidth + 2, height: el.offsetHeight + 2 });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [start]);

  React.useEffect(() => {
    const box = list.current;
    if (!start || !open || !box) return;
    const target =
      box.querySelector<HTMLElement>('[aria-current=true]') ??
      box.querySelector<HTMLElement>('button');
    if (target && keyed.current) focusOn(target);
    else dialog.current?.focus({ preventScroll: true });
  }, [start, open]);

  if (!shown || !start) return null;

  const room = {
    width: innerWidth - start.start - MARGIN,
    height: innerHeight - start.top - MARGIN,
  };
  const box = grown
    ? {
        ...start,
        width: Math.min(Math.max(size.width, start.width), room.width),
        height: Math.min(size.height, room.height),
        radius: RADIUS,
      }
    : start;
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
        className="absolute overflow-hidden transition-[width,height,border-radius] duration-300 ease-out motion-reduce:transition-none"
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
          className="absolute start-0 top-0 flex w-max min-w-full flex-col"
          style={{ maxHeight: room.height }}
        >
          <div className="flex-none" style={{ minHeight: start.height }}>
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
