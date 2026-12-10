import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import React from 'react';
import { LuFlagTriangleLeft, LuFlagTriangleRight, LuX } from 'react-icons/lu';
import { Button } from '@aiostreams/ui/button';
import { cn } from '@aiostreams/ui/core/styling';
import { clock } from '@/lib/format';
import { focusOn, useAction, usingKeys } from '@/lib/input';
import { useSession } from '@/lib/jellyfin/session';
import { useFeature } from '@/lib/jellyfin/server-info';
import type { AiostreamsUser, BaseItemDto } from '@/lib/jellyfin/types';

/** What the server passes on to IntroDB; `PostCredits` is a movie's scene after its credits. */
export type MarkableType = 'Intro' | 'Recap' | 'Outro' | 'PostCredits';

/** IntroDB takes these for each kind; it has no intro or recap for a movie. */
const TYPES: Record<'episode' | 'movie', MarkableType[]> = {
  episode: ['Intro', 'Recap', 'Outro'],
  movie: ['Outro', 'PostCredits'],
};

const typeLabel = (type: MarkableType) =>
  ({
    Intro: t`Intro`,
    Recap: t`Recap`,
    Outro: t`Credits`,
    PostCredits: t`After credits`,
  })[type];

/** The kind of item a segment can be marked on, or null where none can. */
export function markableKind(item: BaseItemDto): 'episode' | 'movie' | null {
  if (item.Type === 'Episode') return 'episode';
  if (item.Type === 'Movie') return 'movie';
  return null;
}

/** Whether this server and configuration take segments marked in the player. */
export function useCanMarkSegments(item: BaseItemDto): boolean {
  const { user } = useSession();
  const offered = useFeature('segmentSubmissions');
  return (
    offered &&
    !!(user as AiostreamsUser).aiostreams?.submitSegments &&
    markableKind(item) !== null
  );
}

/**
 * Two taps at the playhead, one where the segment starts and one where it
 * ends, then a type, sent to IntroDB by the server with the configuration's
 * own key.
 */
export function MarkSegment({
  item,
  now,
  onClose,
}: {
  item: BaseItemDto;
  /** The playback position at this moment. */
  now(): number;
  onClose(): void;
}) {
  const { client } = useSession();
  const kind = markableKind(item) ?? 'episode';
  const types = TYPES[kind];
  const [type, setType] = React.useState<MarkableType>(types[0]);
  const [startMs, setStartMs] = React.useState<number | null>(null);
  const [endMs, setEndMs] = React.useState<number | null>(null);
  const [sending, setSending] = React.useState(false);
  const [status, setStatus] = React.useState<{
    text: string;
    failed?: boolean;
  } | null>(null);
  useAction('back', onClose);

  const ready = startMs !== null && endMs !== null && endMs > startMs;

  const mark = (which: 'start' | 'end') => {
    const at = now();
    setStatus(null);
    if (which === 'start') {
      setStartMs(at);
      if (endMs !== null && endMs <= at) setEndMs(null);
    } else {
      setEndMs(at);
      if (startMs !== null && startMs >= at) setStartMs(null);
    }
  };

  const submit = async () => {
    if (startMs === null || endMs === null || endMs <= startMs || sending)
      return;
    setSending(true);
    setStatus(null);
    try {
      await client.post(`/AIOStreams/Segments/${item.Id}`, {
        Type: type,
        StartMs: Math.round(startMs),
        EndMs: Math.round(endMs),
      });
      setStartMs(null);
      setEndMs(null);
      setStatus({ text: t`Sent to IntroDB. Thank you!` });
    } catch (e) {
      setStatus({
        text: e instanceof Error ? e.message : String(e),
        failed: true,
      });
    } finally {
      setSending(false);
    }
  };

  // Arrows can't reach it from the player's bar, so keys start on it, once
  // the menu that opened it lets focus go.
  const panel = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const timer = setTimeout(() => {
      const first = panel.current?.querySelector<HTMLElement>(
        '[data-name=mark-start]'
      );
      if (first && usingKeys()) focusOn(first);
    });
    return () => clearTimeout(timer);
  }, []);

  const marked = (ms: number | null) => (ms === null ? '–' : clock(ms));

  return (
    <div className="pointer-events-none absolute inset-x-0 top-20 z-20 flex justify-center px-4">
      <div
        ref={panel}
        data-ui="mark-segment"
        className="pointer-events-auto w-full max-w-md rounded-2xl border border-white/10 bg-black/80 p-4 shadow-lg backdrop-blur"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="font-semibold">
              <Trans>Mark a segment</Trans>
            </p>
            <p
              className={cn(
                'text-sm',
                status?.failed ? 'text-[--orange]' : 'text-gray-300'
              )}
            >
              {status?.text ??
                t`Tap Start where it begins and End where it ends, then send it to IntroDB.`}
            </p>
          </div>
          <button
            type="button"
            aria-label={t`Done`}
            onClick={onClose}
            className="flex-none rounded-full p-1 text-gray-300 hover:bg-white/10 hover:text-white"
          >
            <LuX className="size-5" />
          </button>
        </div>
        <div
          role="radiogroup"
          aria-label={t`Segment type`}
          className="mt-3 flex flex-wrap gap-2"
        >
          {types.map((option) => (
            <Button
              key={option}
              role="radio"
              aria-checked={type === option}
              data-name={`type-${option}`}
              size="sm"
              rounded
              intent={type === option ? 'white' : 'gray-subtle'}
              onClick={() => setType(option)}
            >
              {typeLabel(option)}
            </Button>
          ))}
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <Button
            data-name="mark-start"
            intent={startMs !== null ? 'white' : 'gray-subtle'}
            rounded
            leftIcon={<LuFlagTriangleRight />}
            onClick={() => mark('start')}
          >
            <Trans>Start</Trans>
            <span className="ms-2 tabular-nums opacity-70">
              {marked(startMs)}
            </span>
          </Button>
          <Button
            data-name="mark-end"
            intent={endMs !== null ? 'white' : 'gray-subtle'}
            rounded
            leftIcon={<LuFlagTriangleLeft />}
            onClick={() => mark('end')}
          >
            <Trans>End</Trans>
            <span className="ms-2 tabular-nums opacity-70">
              {marked(endMs)}
            </span>
          </Button>
        </div>
        <Button
          data-name="submit-segment"
          className="mt-3 w-full"
          intent="primary"
          rounded
          disabled={!ready}
          loading={sending}
          onClick={() => void submit()}
        >
          <Trans>Send to IntroDB</Trans>
        </Button>
      </div>
    </div>
  );
}
