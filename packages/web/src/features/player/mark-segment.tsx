import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import React from 'react';
import { LuFlagTriangleLeft, LuFlagTriangleRight, LuX } from 'react-icons/lu';
import { Button } from '@aiostreams/ui/button';
import { cn } from '@aiostreams/ui/core/styling';
import { TextInput } from '@aiostreams/ui/text-input';
import { focusOn, useAction, usingKeys } from '@/lib/input';
import { useSession } from '@/lib/jellyfin/session';
import { useFeature } from '@/lib/jellyfin/server-info';
import type { AiostreamsUser, BaseItemDto } from '@/lib/jellyfin/types';
import { parsePreciseClock, preciseClock } from '@/lib/precise-time';

type Mark = 'start' | 'end';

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
 * own key. Each mark is also a field, to the millisecond, so a tap can be
 * nudged or a time typed outright.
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
  // The fields are the marks: a tap writes the playhead into one.
  const [drafts, setDrafts] = React.useState<Record<Mark, string>>({
    start: '',
    end: '',
  });
  const [sending, setSending] = React.useState(false);
  const [status, setStatus] = React.useState<{
    text: string;
    failed?: boolean;
  } | null>(null);
  useAction('back', onClose);

  const startMs = parsePreciseClock(drafts.start);
  const endMs = parsePreciseClock(drafts.end);
  const unreadable = (which: Mark) =>
    drafts[which].trim() !== '' &&
    (which === 'start' ? startMs : endMs) === null;
  const backwards = startMs !== null && endMs !== null && endMs <= startMs;
  const ready = startMs !== null && endMs !== null && !backwards;

  const edit = (which: Mark, value: string) => {
    setStatus(null);
    setDrafts((current) => ({ ...current, [which]: value }));
  };
  const mark = (which: Mark) => edit(which, preciseClock(now()));

  const submit = async () => {
    if (startMs === null || endMs === null || endMs <= startMs || sending)
      return;
    setSending(true);
    setStatus(null);
    try {
      await client.post(`/AIOStreams/Segments/${item.Id}`, {
        Type: type,
        StartMs: startMs,
        EndMs: endMs,
      });
      setDrafts({ start: '', end: '' });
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

  const field = (which: Mark) => (
    <div className="space-y-1.5">
      <Button
        data-name={`mark-${which}`}
        className="w-full"
        intent={drafts[which] ? 'white' : 'gray-subtle'}
        rounded
        leftIcon={
          which === 'start' ? <LuFlagTriangleRight /> : <LuFlagTriangleLeft />
        }
        onClick={() => mark(which)}
      >
        {which === 'start' ? <Trans>Start</Trans> : <Trans>End</Trans>}
      </Button>
      <TextInput
        data-name={`${which}-time`}
        aria-label={which === 'start' ? t`Start time` : t`End time`}
        className="text-center tabular-nums"
        placeholder="00:00.000"
        spellCheck={false}
        autoComplete="off"
        value={drafts[which]}
        onValueChange={(value) => edit(which, value)}
        error={unreadable(which) ? t`Use mm:ss.mmm or hh:mm:ss.mmm` : undefined}
      />
    </div>
  );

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
                t`Tap Start and End at the playhead, or type the times, then send it to IntroDB.`}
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
          {field('start')}
          {field('end')}
        </div>
        {backwards && (
          <p className="mt-2 text-xs text-[--orange]">
            <Trans>The end must come after the start.</Trans>
          </p>
        )}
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
