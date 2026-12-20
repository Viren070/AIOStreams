import { t } from '@lingui/core/macro';
import React from 'react';
import { firstIn, focusOn, keyboardFocus } from '@/lib/input';

export function useHeld(
  row: React.RefObject<HTMLElement | null>,
  loading: boolean,
  items: React.ReactNode[],
  start: number
) {
  const [held, setHeld] = React.useState(false);
  React.useLayoutEffect(() => {
    if (!held || loading || !items.length) return;
    const slides = row.current?.querySelectorAll('[data-ui=media-row-item]');
    const card = slides?.[start] && firstIn(slides[start]);
    if (!card) return;
    setHeld(false);
    focusOn(card);
  }, [held, loading, items, start, row]);
  return [held, setHeld] as const;
}

export function LoadingCard({
  onHeld,
  children,
}: {
  onHeld(held: boolean): void;
  children: React.ReactNode;
}) {
  return (
    <div
      data-ui="media-row-loading"
      data-focus="own"
      role="progressbar"
      aria-label={t`Loading`}
      tabIndex={0}
      onFocus={() => onHeld(!!keyboardFocus())}
      onBlur={() => onHeld(false)}
    >
      {children}
    </div>
  );
}
