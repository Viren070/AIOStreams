import React from 'react';
import { t } from '@lingui/core/macro';
import type { SourceInfo } from '@/lib/jellyfin/types';
import { settings } from '@/lib/settings';
import { appLog } from '@/lib/hosts/shell/bridge';
import { useLatest } from '@/hooks/use-latest';
import type { PlayerState } from './controller';

/** Buffering this long while playing counts as the version failing. */
const STALL_MS = 15_000;

/** Versions that failed for this title, until one plays. */
const failed = new Map<string, Set<string>>();

export function noteFailed(itemId: string, source: SourceInfo): void {
  const set = failed.get(itemId) ?? new Set();
  set.add(source.Id!);
  failed.set(itemId, set);
}

export function noteStarted(itemId: string): void {
  failed.delete(itemId);
}

/** The versions after `source` in the list that haven't failed here, to fail over to. */
export function nextVersions(
  itemId: string,
  versions: SourceInfo[],
  source: SourceInfo
): SourceInfo[] {
  const tried = failed.get(itemId);
  const at = versions.findIndex((v) => v.Id === source.Id);
  return versions
    .slice(at + 1)
    .filter((v) => v.Id !== source.Id && !tried?.has(v.Id!));
}

interface Retry {
  label: string;
  run(): void;
}

interface Actions {
  positionMs(): number;
  /** Opens the version again from `positionMs`. */
  load(positionMs: number): void;
  /** Shows `error`, offering `retry`. */
  failed(error: string, retry: Retry): void;
  /** Takes back a failure a stall showed, as the stream moves again. */
  cleared(): void;
  next(positionMs: number): Promise<boolean>;
}

export interface Failover {
  /** The version failed to play, offering `retry` when failover can't help. */
  failed(error: string, retry?: Retry): void;
}

/**
 * Keeps a version playing: one that fails or stalls once it has played is
 * opened again from where it stopped, and the next version plays when that
 * fails too or a version never starts. With failover off, or none left, the
 * failure shows with a way to try again.
 */
export function useFailover(
  enabled: boolean,
  startMs: number,
  state: Pick<
    PlayerState,
    'started' | 'waiting' | 'paused' | 'error' | 'remuxSeeking'
  >,
  actions: Actions
): Failover {
  const latest = useLatest({ enabled, state, actions });
  const [failover] = React.useState(() => {
    let reopened = false;
    let resumeAt = startMs;
    let stalled = false;
    const failed = (error: string, retry?: Retry) => {
      const { enabled, state, actions } = latest.current;
      const at = state.started ? actions.positionMs() : resumeAt;
      const load = () => {
        resumeAt = at;
        actions.load(at);
      };
      const fail = () =>
        actions.failed(error, retry ?? { label: t`Try again`, run: load });
      if (!enabled || !settings.failover.enabled.read()) return fail();
      if (state.started && !reopened) {
        reopened = true;
        appLog('info', `failover: opening the version again: ${error}`);
        return load();
      }
      void actions.next(at).then((moved) => moved || fail());
    };
    return {
      failed,
      stall() {
        stalled = true;
        failed(
          t({
            comment: 'Follows "Playback failed:"',
            message: 'the stream stalled',
          })
        );
      },
      moving() {
        if (!stalled) return;
        stalled = false;
        if (latest.current.state.error) latest.current.actions.cleared();
      },
    };
  });

  const { started, waiting, paused, error, remuxSeeking } = state;
  const stuck =
    enabled && started && waiting && !paused && !error && !remuxSeeking;
  React.useEffect(() => {
    if (!stuck) return;
    const timer = setTimeout(() => failover.stall(), STALL_MS);
    return () => clearTimeout(timer);
  }, [failover, stuck]);
  React.useEffect(() => {
    if (!waiting) failover.moving();
  }, [failover, waiting]);

  return failover;
}
