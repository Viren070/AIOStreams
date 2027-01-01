import { createPortal } from 'react-dom';
import { t } from '@lingui/core/macro';
import { LuArrowLeft } from 'react-icons/lu';
import { cn } from '@aiostreams/ui/core/styling';
import { useFoldingPhone } from '@/lib/fold';
import { goBackInApp } from '@/lib/paths';
import { slideBack } from '@/lib/hosts/shell/back-slide';
import { useLive } from '@/lib/live-value';
import { usePageShown } from '@/lib/page-shown';
import { GlassSurface } from '@/components/shell/glass-surface';
import { columnTop } from '@/components/shell/nav/column';

/** In the bar column where there is one, else where it's put. */
export function BackButton({
  fallback,
  className,
}: {
  fallback: string;
  className?: string;
}) {
  const column = useLive(columnTop);
  const shown = usePageShown();
  const button = (
    <GlassSurface
      data-ui="back-button"
      className={cn(
        'flex-none rounded-full',
        column ? 'pointer-events-auto' : className
      )}
    >
      <button
        type="button"
        aria-label={t`Back`}
        className={cn(
          'flex items-center justify-center rounded-full text-xl text-white/80 transition-colors hover:bg-white/10 hover:text-white',
          column ? 'size-11' : 'size-10'
        )}
        onClick={() => {
          if (!slideBack()) goBackInApp(fallback);
        }}
      >
        <LuArrowLeft className="rtl:-scale-x-100" />
      </button>
    </GlassSurface>
  );
  if (!column) return button;
  // A page kept behind another would leave its own there too.
  return shown ? createPortal(button, column) : null;
}

/** For pages that leave going back to the system's gesture, but on a phone that folds, where every pose has the button. */
export function FoldingBack({ fallback }: { fallback: string }) {
  return (
    useFoldingPhone() && (
      <BackButton
        fallback={fallback}
        className="fixed start-4 top-[calc(0.5rem+env(safe-area-inset-top))] z-40"
      />
    )
  );
}
