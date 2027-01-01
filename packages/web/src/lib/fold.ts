import { useMediaQuery } from '@aiostreams/ui/hooks/media-query';
import type { Fold } from '@/lib/hosts';
import { currentHost } from '@/lib/hosts';
import { useLive, type Live } from '@/lib/live-value';

/**
 * Marks the page for styles to keep clear of the crease: `data-foldable` on a
 * screen that can fold, `data-fold` while it's bent, and where the crease is
 * in `--fold-start` and `--fold-end`.
 */
export function followFold(fold: Live<Fold | null>): () => void {
  const root = document.documentElement;
  const mark = () => {
    const at = fold.get();
    root.toggleAttribute('data-foldable', !!at);
    if (at?.active) root.dataset.fold = at.axis;
    else delete root.dataset.fold;
    for (const [name, value] of [
      ['--fold-start', at?.start],
      ['--fold-end', at?.end],
    ] as const)
      if (value === undefined) root.style.removeProperty(name);
      else root.style.setProperty(name, `${value}px`);
  };
  mark();
  return fold.subscribe(mark);
}

/** The crease while the screen is bent along it. */
export function useFold(): Fold | null {
  const fold = useLive(currentHost().fold);
  return fold?.active ? fold : null;
}

/** Whether an unfolded phone's screen is at least this wide, for two panes side by side. */
export function useUnfolded(minWidth: number): boolean {
  const foldable = !!useLive(currentHost().fold);
  return useMediaQuery(`(min-width: ${minWidth}px)`) && foldable;
}

let folds = false;

/** Whether the phone folds, on whichever screen: in full screen the outer one shows neither a crease nor a column. */
export function isFoldingPhone(): boolean {
  const { fold, statusColumn } = currentHost();
  folds ||= !!fold?.get() || !!statusColumn?.get();
  return folds;
}

export function useFoldingPhone(): boolean {
  const { fold, statusColumn } = currentHost();
  useLive(fold);
  useLive(statusColumn);
  return isFoldingPhone();
}
