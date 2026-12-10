import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import React from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  LuEye,
  LuFlagTriangleLeft,
  LuFlagTriangleRight,
  LuStepBack,
  LuStepForward,
  LuX,
} from 'react-icons/lu';
import { Button, IconButton } from '@aiostreams/ui/button';
import { cn } from '@aiostreams/ui/core/styling';
import { LoadingSpinner } from '@aiostreams/ui/loading-spinner';
import { TextInput } from '@aiostreams/ui/text-input';
import { focusOn, useAction, usingKeys } from '@/lib/input';
import { useSession } from '@/lib/jellyfin/session';
import { useFeature } from '@/lib/jellyfin/server-info';
import type { AiostreamsUser, BaseItemDto } from '@/lib/jellyfin/types';
import type { PlayerController } from '@/lib/playback/controller';
import { parsePreciseClock, preciseClock } from '@/lib/precise-time';
import { previewingFrame } from './segments';

type Mark = 'start' | 'end';

/**
 * One frame at 24 fps. The server knows no file's frame rate, and this is
 * finer than the gap between two releases of the same episode anyway.
 */
const FRAME_MS = 1000 / 24;
/** How long a previewed frame stays before playback goes back. */
const PREVIEW_MS = 3000;
/** How long a frame that never showed says so before going back. */
const FAILED_MS = 2000;

interface Preview {
  ms: number;
  phase: 'loading' | 'shown' | 'failed';
}

/**
 * Shows the frame at a time, paused, for a few seconds, then puts playback
 * back where it was and as it was. A new frame asked for meanwhile replaces
 * the shown one and starts the wait over, still returning to the first
 * place. Playing on during a preview keeps the new place instead.
 */
function useFramePreview(player: PlayerController, now: () => number) {
  // Shared playback seeks and pauses everyone, so it is not one viewer's to preview on.
  const available = !!player.seekShown && !player.shared;
  const [preview, setPreview] = React.useState<Preview | null>(null);
  /** Where and how to go back. */
  const origin = React.useRef<{ ms: number; playing: boolean } | null>(null);
  const timer = React.useRef<ReturnType<typeof setTimeout>>(undefined);
  // Bumped by each new preview, so an older one's late answer does nothing.
  const turn = React.useRef(0);
  const latest = React.useRef(player);
  latest.current = player;
  // What this panel holds the auto-skip hold as.
  const [owner] = React.useState(() => ({}));
  const letGo = React.useCallback(() => {
    if (previewingFrame.get() === owner) previewingFrame.set(null);
  }, [owner]);

  // The seek moves the playhead at once, so auto-skips can go after the
  // next paint; waiting on the player's report would outlast it once
  // playback has moved on, holding them back.
  const restore = React.useCallback(() => {
    turn.current++;
    clearTimeout(timer.current);
    const back = origin.current;
    origin.current = null;
    setPreview(null);
    // Through the player as it is now, so a replacement engine (after a
    // fallback) is the one that goes back. Once a party has bound, the
    // group's place and pause rule: the party moves this player there,
    // and a local seek or resume would be read as the viewer's and sent
    // to everyone.
    const player = latest.current;
    if (back && !player.shared) {
      player.seek(back.ms);
      if (back.playing) player.setPaused(false);
    }
    requestAnimationFrame(() => {
      if (!origin.current) letGo();
    });
  }, [letGo]);

  const show = React.useCallback(
    async (ms: number) => {
      const player = latest.current;
      if (!player.seekShown || player.shared) return;
      const mine = ++turn.current;
      clearTimeout(timer.current);
      origin.current ??= { ms: now(), playing: !player.state.paused };
      previewingFrame.set(owner);
      player.setPaused(true);
      setPreview({ ms, phase: 'loading' });
      // Past the end there is no frame to wait for.
      const { durationMs } = player.state;
      const shown =
        (!durationMs || ms <= durationMs) && (await player.seekShown(ms));
      if (mine !== turn.current) return;
      setPreview({ ms, phase: shown ? 'shown' : 'failed' });
      timer.current = setTimeout(restore, shown ? PREVIEW_MS : FAILED_MS);
    },
    [now, restore, owner]
  );

  // Pressing play takes over: playback stays where the preview left it.
  const { paused } = player.state;
  const pausedSince = React.useRef(false);
  React.useEffect(() => {
    if (!preview) {
      pausedSince.current = false;
      return;
    }
    if (paused) pausedSince.current = true;
    else if (pausedSince.current) {
      turn.current++;
      clearTimeout(timer.current);
      origin.current = null;
      setPreview(null);
      letGo();
    }
  }, [paused, preview, letGo]);

  // Closing the panel mid-preview goes back at once.
  React.useEffect(() => restore, [restore]);

  return { preview, show, available };
}

/** Over the video while a frame is previewed, so it reads as a look, not a jump. */
function PreviewVeil({ preview }: { preview: Preview }) {
  const at = preciseClock(preview.ms);
  return (
    <div
      data-ui="frame-preview"
      data-phase={preview.phase}
      className={cn(
        'pointer-events-none absolute inset-0 z-10 flex items-end justify-center pb-40 transition-colors',
        preview.phase === 'loading' ? 'bg-black/40' : 'bg-brand-500/10',
        'ring-4 ring-inset ring-brand-500/50'
      )}
    >
      <div className="flex items-center gap-2 rounded-full bg-black/70 px-4 py-2 text-sm font-medium tabular-nums shadow-lg backdrop-blur">
        {preview.phase === 'loading' ? (
          <>
            <LoadingSpinner className="m-0 size-4" />
            <Trans>Loading frame at {at}…</Trans>
          </>
        ) : preview.phase === 'failed' ? (
          <span className="text-[--orange]">
            <Trans>Couldn&apos;t show the frame at {at}</Trans>
          </span>
        ) : (
          <>
            <LuEye className="size-4" />
            <Trans>Preview · {at}</Trans>
          </>
        )}
      </div>
    </div>
  );
}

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

/** How old the answer may be when a player opens before it is asked again. */
const KEY_CHECK_MS = 30_000;

/**
 * Whether this server and configuration take segments marked in the player.
 * The key can be added or removed on the configure page while the app stays
 * open, so this asks again rather than trusting the user it signed in as.
 */
export function useCanMarkSegments(item: BaseItemDto): boolean {
  const { client, user } = useSession();
  const offered = useFeature('segmentSubmissions');
  const markable = markableKind(item) !== null;
  const { data: hasKey } = useQuery({
    queryKey: ['jf', client.base, user.Id, 'submit-segments'],
    queryFn: async () =>
      !!(await client.get<AiostreamsUser>('/Users/Me')).aiostreams
        ?.submitSegments,
    enabled: offered && markable,
    initialData: !!(user as AiostreamsUser).aiostreams?.submitSegments,
    initialDataUpdatedAt: 0,
    staleTime: KEY_CHECK_MS,
    refetchOnWindowFocus: true,
  });
  return offered && markable && !!hasKey;
}

/**
 * Two taps at the playhead, one where the segment starts and one where it
 * ends, then a type, sent to IntroDB by the server with the configuration's
 * own key. Each mark is also a field, to the millisecond, so a tap can be
 * nudged or a time typed outright.
 */
export function MarkSegment({
  item,
  player,
  now,
  onClose,
}: {
  item: BaseItemDto;
  player: PlayerController;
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
  const { preview, show, available: previews } = useFramePreview(player, now);
  const markMs = (which: Mark) => (which === 'start' ? startMs : endMs);
  // From an empty mark, a step starts at the playhead.
  const step = (which: Mark, frames: number) => {
    const from = markMs(which) ?? now();
    const ms = Math.max(0, Math.round(from + frames * FRAME_MS));
    edit(which, preciseClock(ms));
    if (previews) void show(ms);
  };

  const submit = async () => {
    if (startMs === null || endMs === null || endMs <= startMs || sending)
      return;
    setSending(true);
    setStatus(null);
    try {
      const sent = await client.post<{ Status?: string | null } | undefined>(
        `/AIOStreams/Segments/${item.Id}`,
        { Type: type, StartMs: startMs, EndMs: endMs }
      );
      // Kept, so times IntroDB turned down can be adjusted and sent again.
      if (sent?.Status === 'rejected') {
        setStatus({
          text: t`IntroDB didn't accept these times.`,
          failed: true,
        });
        return;
      }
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
      <div className="flex gap-1.5">
        <Button
          data-name={`mark-${which}`}
          className="min-w-0 flex-1"
          intent={drafts[which] ? 'white' : 'gray-subtle'}
          rounded
          leftIcon={
            which === 'start' ? <LuFlagTriangleRight /> : <LuFlagTriangleLeft />
          }
          disabled={sending}
          onClick={() => mark(which)}
        >
          {which === 'start' ? <Trans>Start</Trans> : <Trans>End</Trans>}
        </Button>
        {previews && (
          <IconButton
            data-name={`preview-${which}`}
            aria-label={
              which === 'start'
                ? t`Show the frame at the start`
                : t`Show the frame at the end`
            }
            intent="gray-subtle"
            rounded
            icon={<LuEye />}
            disabled={sending || markMs(which) === null}
            onClick={() => {
              const ms = markMs(which);
              if (ms !== null) void show(ms);
            }}
          />
        )}
      </div>
      <div className="flex items-center gap-1">
        <IconButton
          data-name={`back-${which}`}
          aria-label={t`A frame earlier`}
          intent="gray-subtle"
          size="sm"
          rounded
          icon={<LuStepBack />}
          disabled={sending}
          onClick={() => step(which, -1)}
        />
        <TextInput
          data-name={`${which}-time`}
          aria-label={which === 'start' ? t`Start time` : t`End time`}
          className="text-center tabular-nums"
          placeholder="00:00.000"
          spellCheck={false}
          autoComplete="off"
          value={drafts[which]}
          disabled={sending}
          onValueChange={(value) => edit(which, value)}
          error={
            unreadable(which) ? t`Use mm:ss.mmm or hh:mm:ss.mmm` : undefined
          }
        />
        <IconButton
          data-name={`forward-${which}`}
          aria-label={t`A frame later`}
          intent="gray-subtle"
          size="sm"
          rounded
          icon={<LuStepForward />}
          disabled={sending}
          onClick={() => step(which, 1)}
        />
      </div>
    </div>
  );

  return (
    <>
      {preview && <PreviewVeil preview={preview} />}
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
                disabled={sending}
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
    </>
  );
}
