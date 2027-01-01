import React from 'react';
import { motion } from 'motion/react';
import { cn } from '@aiostreams/ui/core/styling';
import { PiPauseDuotone, PiPlayDuotone } from 'react-icons/pi';
import { LuFastForward, LuRotateCcw, LuRotateCw } from 'react-icons/lu';
import { clock } from '@/lib/format';
import { createLive, useLive, type Live } from '@/lib/live-value';
import { OVER_PICTURE } from './pose';

export function Notice({ text }: { text: string }) {
  return (
    <div
      data-ui="player-notice"
      className="pointer-events-none absolute inset-x-0 top-20 flex justify-center px-4 fold-book:start-[var(--fold-trailing)]"
    >
      <span className="rounded-full bg-black/70 px-4 py-1.5 text-center text-sm font-medium tabular-nums">
        {text}
      </span>
    </div>
  );
}

export function useNotice(): [
  React.ReactNode,
  (text: string, ms?: number) => void,
] {
  const [text, setText] = React.useState<string | null>(null);
  const timer = React.useRef<ReturnType<typeof setTimeout>>(undefined);
  React.useEffect(() => () => clearTimeout(timer.current), []);
  const show = React.useCallback((next: string, ms = 1200) => {
    clearTimeout(timer.current);
    setText(next);
    timer.current = setTimeout(() => setText(null), ms);
  }, []);
  return [text && <Notice text={text} />, show];
}

export function useToggleFlash(): [React.ReactNode, (paused: boolean) => void] {
  const [flash, setFlash] = React.useState<{
    key: number;
    playing: boolean;
  } | null>(null);
  const timer = React.useRef<ReturnType<typeof setTimeout>>(undefined);
  React.useEffect(() => () => clearTimeout(timer.current), []);
  const show = React.useCallback((wasPaused: boolean) => {
    clearTimeout(timer.current);
    setFlash({ key: Date.now(), playing: wasPaused });
    timer.current = setTimeout(() => setFlash(null), 200);
  }, []);
  const Icon = flash?.playing ? PiPlayDuotone : PiPauseDuotone;
  const node = flash && (
    <motion.div
      key={flash.key}
      initial={{ opacity: 0.2, scale: 1 }}
      animate={{ opacity: 0.5, scale: 1.6 }}
      transition={{ duration: 0.06, ease: 'easeOut' }}
      data-ui="play-flash"
      className={cn(
        'pointer-events-none absolute inset-0 flex items-center justify-center',
        OVER_PICTURE
      )}
    >
      <Icon className="size-10 text-white lg:size-24" />
    </motion.div>
  );
  return [node, show];
}

type SeekFlashed = { key: number; ms: number } | null;

export function useSeekFlash(): [React.ReactNode, (deltaMs: number) => void] {
  const [flash] = React.useState(() => createLive<SeekFlashed>(null));
  const timer = React.useRef<ReturnType<typeof setTimeout>>(undefined);
  React.useEffect(() => () => clearTimeout(timer.current), []);
  const show = React.useCallback(
    (deltaMs: number) => {
      clearTimeout(timer.current);
      const f = flash.get();
      // Another skip that way adds to the one showing, which stays put.
      flash.set(
        f && f.ms < 0 === deltaMs < 0
          ? { key: f.key, ms: f.ms + deltaMs }
          : { key: Date.now(), ms: deltaMs }
      );
      timer.current = setTimeout(() => flash.set(null), 700);
    },
    [flash]
  );
  return [<SeekFlash flash={flash} />, show];
}

function SeekFlash({ flash: shown }: { flash: Live<SeekFlashed> }) {
  const flash = useLive(shown);
  if (!flash) return null;
  const back = flash.ms < 0;
  const Icon = back ? LuRotateCcw : LuRotateCw;
  return (
    <div className="pointer-events-none absolute inset-0 flex items-center justify-center fold-laptop:bottom-[calc(100%-var(--fold-start))]">
      <div
        className={
          back
            ? '-translate-x-[min(14rem,25vw)]'
            : 'translate-x-[min(14rem,25vw)]'
        }
      >
        <motion.div
          key={flash.key}
          initial={{ opacity: 0.4, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.12, ease: 'easeOut' }}
          data-ui="seek-flash"
          className="flex flex-col items-center gap-1 drop-shadow-[0_1px_4px_rgba(0,0,0,0.8)]"
        >
          <Icon className="size-8 lg:size-10" />
          <span className="text-sm font-semibold tabular-nums lg:text-base">
            {Math.abs(flash.ms) / 1000}s
          </span>
        </motion.div>
      </div>
    </div>
  );
}

export function ScrubReadout({
  scrub,
  durationMs,
}: {
  scrub: Live<{ fromMs: number; toMs: number } | null>;
  durationMs: number;
}) {
  const shown = useLive(scrub);
  if (!shown) return null;
  const { fromMs, toMs } = shown;
  const delta = toMs - fromMs;
  return (
    <div
      data-ui="player-scrub"
      className={cn(
        'pointer-events-none absolute inset-0 flex items-center justify-center',
        OVER_PICTURE
      )}
    >
      <div className="flex flex-col items-center gap-1 rounded-2xl bg-black/60 px-6 py-3 tabular-nums">
        <span className="text-3xl font-semibold">
          {delta < 0 ? '−' : '+'}
          {clock(Math.abs(delta))}
        </span>
        <span className="text-sm text-gray-300">
          {clock(toMs)}
          {durationMs > 0 && ` / ${clock(durationMs)}`}
        </span>
      </div>
    </div>
  );
}

export function SpeedPill({ rate }: { rate: number }) {
  return (
    <div
      data-ui="player-held-speed"
      className="pointer-events-none absolute inset-x-0 top-[calc(1.25rem+env(safe-area-inset-top))] flex justify-center fold-book:start-[var(--fold-trailing)]"
    >
      <span className="flex items-center gap-1.5 rounded-full bg-black/70 px-4 py-1.5 text-sm font-semibold tabular-nums">
        {rate}×
        <LuFastForward />
      </span>
    </div>
  );
}
