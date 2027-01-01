import type { StatusColumn } from '@/lib/hosts';
import type { Live } from '@/lib/live-value';

/**
 * Marks the page for styles to keep clear of the column the status bar runs
 * down: its side in `data-side-bar`, and what is taken of its ends in
 * `--side-bar-top` and `--side-bar-bottom`.
 */
export function followStatusColumn(
  statusColumn: Live<StatusColumn | null>
): () => void {
  const root = document.documentElement;
  const mark = () => {
    const column = statusColumn.get();
    if (!column) {
      delete root.dataset.sideBar;
      root.style.removeProperty('--side-bar-top');
      root.style.removeProperty('--side-bar-bottom');
      return;
    }
    root.dataset.sideBar = column.side;
    // Beside another app the status bar may be over that one.
    root.style.setProperty('--side-bar-top', `max(1rem, ${column.top}px)`);
    root.style.setProperty(
      '--side-bar-bottom',
      `max(env(safe-area-inset-bottom), ${column.bottom}px)`
    );
  };
  mark();
  return statusColumn.subscribe(mark);
}
