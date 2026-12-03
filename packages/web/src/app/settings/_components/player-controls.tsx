import React from 'react';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import type { IconType } from 'react-icons';
import {
  LuActivity,
  LuArrowDown,
  LuArrowLeft,
  LuArrowUp,
  LuAudioLines,
  LuCaptions,
  LuCheck,
  LuChevronDown,
  LuChevronUp,
  LuGauge,
  LuGalleryVerticalEnd,
  LuLayers,
  LuListOrdered,
  LuListVideo,
  LuLock,
  LuMaximize,
  LuPictureInPicture,
  LuPlay,
  LuRatio,
  LuRotateCcw,
  LuRotateCw,
  LuSignalHigh,
  LuSkipBack,
  LuSkipForward,
  LuTv,
  LuUsers,
  LuVolume2,
} from 'react-icons/lu';
import { Button, IconButton } from '@aiostreams/ui/button';
import { cn } from '@aiostreams/ui/core/styling';
import { useMediaQuery } from '@aiostreams/ui/hooks/media-query';
import { currentHost } from '@/lib/hosts';
import { appBridge } from '@/lib/hosts/shell/bridge';
import { canUseDocumentPip } from '@/lib/playback/document-pip';
import { canFullscreen } from '@/lib/playback/fullscreen';
import { canMinimise } from '@/lib/playback/session';
import { canPlayWithWebGpu } from '@/lib/playback/player-choice';
import { pageRtl } from '@/lib/direction';
import { focusOn } from '@/lib/input';
import { settings, useSetting } from '@/lib/settings';
import {
  BAR_DIVIDER,
  bottomGroups,
  controlAvailableOnDevice,
  controlShown,
  formatPlayerControls,
  isTransport,
  middleControlOrder,
  moveControl,
  parsePlayerControls,
  showControl,
  type PlayerControl,
  type PlayerControlDevice,
  type PlayerMode,
} from '@/lib/player-controls';
import { SettingsSearch } from './settings-card';
import { moveLabel } from './common';

const icons: Record<PlayerControl, IconType> = {
  play: LuPlay,
  previous: LuSkipBack,
  next: LuSkipForward,
  back: LuRotateCcw,
  forward: LuRotateCw,
  mute: LuVolume2,
  playlist: LuListVideo,
  episodes: LuGalleryVerticalEnd,
  chapters: LuListOrdered,
  channels: LuTv,
  versions: LuLayers,
  audio: LuAudioLines,
  subtitles: LuCaptions,
  speed: LuGauge,
  quality: LuSignalHigh,
  fit: LuRatio,
  party: LuUsers,
  statistics: LuActivity,
  'picture-in-picture': LuPictureInPicture,
  fullscreen: LuMaximize,
  'mini-player': LuChevronDown,
  lock: LuLock,
  'from-start': LuRotateCcw,
};

function controlName(id: PlayerControl, mode: PlayerMode): string {
  switch (id) {
    case 'play':
      return t`Play / Pause`;
    case 'previous':
      return mode === 'live' ? t`Previous channel` : t`Previous episode`;
    case 'next':
      return mode === 'live' ? t`Next channel` : t`Next episode`;
    case 'back':
      return t`Skip backwards`;
    case 'forward':
      return t`Skip forwards`;
    case 'mute':
      return t`Volume / Mute`;
    case 'playlist':
      return t`Playlist`;
    case 'episodes':
      return t`Episodes`;
    case 'chapters':
      return t`Chapters`;
    case 'channels':
      return t`Channels`;
    case 'versions':
      return t`Versions`;
    case 'audio':
      return t`Audio`;
    case 'subtitles':
      return t`Subtitles`;
    case 'speed':
      return t`Speed`;
    case 'quality':
      return t`Quality`;
    case 'fit':
      return t`Picture fit`;
    case 'party':
      return t`Watch party`;
    case 'statistics':
      return t`Statistics`;
    case 'picture-in-picture':
      return t`Picture-in-picture`;
    case 'fullscreen':
      return t`Full screen`;
    case 'mini-player':
      return t`Mini player`;
    case 'lock':
      return t`Lock screen`;
    case 'from-start':
      return t`From the start`;
  }
}

/** An independent device preference for each full-player mode. */
export function PlayerControlSettings({ mode }: { mode: PlayerMode }) {
  const host = currentHost();
  const shell = appBridge();
  const tv = !!host.tv;
  const coarse = useMediaQuery('(pointer: coarse)');
  const anyCoarse = useMediaQuery('(any-pointer: coarse)');
  const anyFine = useMediaQuery('(any-pointer: fine)');
  const wide = useMediaQuery('(min-width: 1024px)');
  const device: PlayerControlDevice = {
    tv,
    touch: coarse || anyCoarse,
    pointer: !coarse || anyFine,
    miniPlayer: canMinimise(),
    pictureInPicture: host.player
      ? !!shell?.pip
      : !!document.pictureInPictureEnabled || canUseDocumentPip(),
    fullscreen: !!shell || host.name === 'jellyfin-desktop' || canFullscreen(),
    // AVPlay has no speed control. Fit is available on page engines and the
    // AIOStreams native players, not standalone Jellyfin Desktop/AVPlay.
    speed: !host.player || host.name !== 'tizen',
    fit: !host.player || !!shell,
    statistics:
      !!host.playerFeatures?.includes('stats') ||
      !!host.streams ||
      (!host.player && canPlayWithWebGpu()),
  };
  const supported = (id: PlayerControl) => controlAvailableOnDevice(id, device);
  const rtl = pageRtl();
  const startLabel = rtl ? t`Right side` : t`Left side`;
  const endLabel = rtl ? t`Left side` : t`Right side`;
  const transportInMiddle = !tv && (coarse || !wide);
  const [stored, setStored] = useSetting(
    mode === 'live' ? settings.controls.liveLayout : settings.controls.vodLayout
  );
  const value = React.useMemo(
    () => parsePlayerControls(stored, mode),
    [stored, mode]
  );
  const top = value.top.filter(supported);
  const bottom = value.bottom.filter(
    (id) => id === BAR_DIVIDER || supported(id)
  );
  const groups = bottomGroups(value);
  const [open, setOpen] = React.useState(false);
  const searching = React.useContext(SettingsSearch).length > 0;
  const expanded = open || searching;
  const panel = React.useId();
  const moving = React.useRef<HTMLButtonElement | null>(null);
  const title =
    mode === 'live' ? t`Live player controls` : t`VOD player controls`;
  React.useLayoutEffect(() => {
    const button = moving.current;
    moving.current = null;
    if (
      button?.isConnected &&
      (document.activeElement === document.body ||
        document.activeElement === button)
    ) {
      focusOn(button);
    }
  }, [stored]);
  const save = (next: typeof value) =>
    setStored(formatPlayerControls(next, mode));
  const move = (
    region: 'top' | 'bottom',
    id: PlayerControl,
    by: -1 | 1,
    e: React.MouseEvent<HTMLButtonElement>
  ) => {
    const next = moveControl(
      value,
      region,
      id,
      by,
      region === 'top' ? top : bottom
    );
    if (next === value) return;
    if (document.activeElement === e.currentTarget)
      moving.current = e.currentTarget;
    save(next);
  };
  const entry = (id: PlayerControl, region?: 'top' | 'bottom', index = 0) => {
    const Icon = icons[id];
    const name = controlName(id, mode);
    const shown = controlShown(value, id);
    const last = region ? (region === 'top' ? top : bottom).length - 1 : 0;
    return (
      <li
        key={id}
        data-ui="player-control-setting"
        data-name={id}
        className="flex items-center gap-2 rounded-xl bg-[--subtle] py-1 ps-3 pe-1"
      >
        <button
          type="button"
          role="checkbox"
          aria-checked={shown}
          disabled={id === 'play'}
          onClick={() => save(showControl(value, id, !shown))}
          className="flex min-w-0 flex-1 items-center gap-3 rounded-lg py-2 text-start focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/60 disabled:opacity-70"
        >
          <span
            aria-hidden
            className={cn(
              'flex size-6 flex-none items-center justify-center rounded-md border text-lg',
              shown
                ? 'border-brand-500 bg-brand-500 text-white'
                : 'border-gray-500 bg-gray-700'
            )}
          >
            {shown && <LuCheck />}
          </span>
          <Icon aria-hidden className="flex-none text-lg" />
          <span className="min-w-0 text-sm">{name}</span>
        </button>
        {region && (
          <>
            <IconButton
              size="sm"
              intent="gray-subtle"
              className={cn('size-9 rounded-full', index === 0 && 'opacity-40')}
              icon={<LuArrowUp />}
              aria-label={moveLabel(name, -1)}
              aria-disabled={index === 0 || undefined}
              onClick={(e) => move(region, id, -1, e)}
            />
            <IconButton
              size="sm"
              intent="gray-subtle"
              className={cn(
                'size-9 rounded-full',
                index === last && 'opacity-40'
              )}
              icon={<LuArrowDown />}
              aria-label={moveLabel(name, 1)}
              aria-disabled={index === last || undefined}
              onClick={(e) => move(region, id, 1, e)}
            />
          </>
        )}
      </li>
    );
  };
  const preview = (ids: readonly PlayerControl[]) =>
    ids
      .filter((id) => supported(id) && controlShown(value, id))
      .map((id) => {
        const Icon = icons[id];
        return (
          <Icon
            key={id}
            role="img"
            aria-label={controlName(id, mode)}
            className="flex-none text-lg"
          />
        );
      });
  return (
    <div data-ui="player-control-settings" data-name={mode}>
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={panel}
        onClick={() => setOpen(!open)}
        disabled={searching}
        className="flex w-full items-center gap-3 rounded-lg text-start focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/60"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold">{title}</span>
          <span className="block text-sm text-[--muted]">
            <Trans>Select and reorder the player buttons on this device.</Trans>
          </span>
        </span>
        {expanded ? (
          <LuChevronUp className="flex-none" />
        ) : (
          <LuChevronDown className="flex-none" />
        )}
      </button>
      <div id={panel} hidden={!expanded} className="mt-3 space-y-3">
        <p className="text-sm text-[--muted]">
          <Trans>
            Back and Play / Pause are always available. Only controls supported
            on this device are listed. Some depend on what is playing.
          </Trans>
        </p>
        {top.length > 0 && (
          <>
            <p className="text-sm font-semibold">
              <Trans>Top bar</Trans>
            </p>
            <ol className="space-y-1">
              {top.map((id, i) => entry(id, 'top', i))}
            </ol>
          </>
        )}
        <p className="text-sm font-semibold">
          <Trans>Playback controls</Trans>
        </p>
        <p className="text-sm text-[--muted]">
          <Trans>
            Move a button above or below the divider to change its side. Other
            buttons stay on their own side.
          </Trans>
        </p>
        <ol className="space-y-1">
          {bottom.map((id, i) =>
            id === BAR_DIVIDER ? (
              <li
                key={BAR_DIVIDER}
                data-ui="player-control-divider"
                className="flex items-center gap-2 rounded-lg border border-dashed border-[--border] px-3 py-2 text-sm font-semibold"
              >
                <LuArrowUp aria-hidden className="flex-none" />
                <span>{startLabel}</span>
                <span
                  aria-hidden
                  className="flex-1 border-t border-[--border]"
                />
                <span>{endLabel}</span>
                <LuArrowDown aria-hidden className="flex-none" />
              </li>
            ) : (
              entry(id, 'bottom', i)
            )
          )}
        </ol>
        {mode === 'live' && (
          <>
            <p className="text-sm font-semibold">
              <Trans>Programme actions</Trans>
            </p>
            <ol className="space-y-1">{entry('from-start')}</ol>
            <p className="text-sm text-[--muted]">
              <Trans>
                You can always use Go live when playback is behind.
              </Trans>
            </p>
          </>
        )}
        <div
          data-ui="player-control-preview"
          className="space-y-3 rounded-xl bg-black p-3 text-white"
        >
          <p className="text-sm font-semibold">
            <Trans>Control order preview</Trans>
          </p>
          <div className="flex items-center gap-3">
            <LuArrowLeft className="flex-none rtl:-scale-x-100" aria-hidden />
            <span className="min-w-0 flex-1 text-sm text-gray-400">
              <Trans>Title</Trans>
            </span>
            {preview(top)}
          </div>
          {transportInMiddle && (
            <div className="flex flex-wrap items-center justify-center gap-3 py-2">
              {preview(middleControlOrder(value, mode))}
            </div>
          )}
          <div className="h-1 overflow-hidden rounded-full bg-white/25">
            <div className="h-full w-1/3 rounded-full bg-white" />
          </div>
          <div className="flex items-start gap-4">
            <div
              data-ui="player-control-preview-group"
              data-side="start"
              className="min-w-0 flex-1"
            >
              <p className="mb-2 text-xs text-gray-400">{startLabel}</p>
              <div className="flex flex-wrap items-center gap-3">
                {preview(
                  groups.start.filter(
                    (id) => !transportInMiddle || !isTransport(id)
                  )
                )}
              </div>
            </div>
            <div
              aria-hidden
              className="self-stretch border-s border-dashed border-white/25"
            />
            <div
              data-ui="player-control-preview-group"
              data-side="end"
              className="min-w-0 flex-1 text-end"
            >
              <p className="mb-2 text-xs text-gray-400">{endLabel}</p>
              <div className="flex flex-wrap items-center justify-end gap-3">
                {preview(
                  groups.end.filter(
                    (id) => !transportInMiddle || !isTransport(id)
                  )
                )}
              </div>
            </div>
          </div>
          {!tv && (
            <p className="text-xs text-gray-400">
              <Trans>
                On touchscreens and narrow screens, playback buttons keep their
                centre placement.
              </Trans>
            </p>
          )}
          <p className="text-xs text-gray-400">
            <Trans>
              Actual controls and positions depend on the screen and available
              features.
            </Trans>
          </p>
        </div>
        <Button
          intent="gray-outline"
          size="sm"
          className="w-full rounded-full sm:w-auto"
          onClick={() => setStored('')}
        >
          {mode === 'live'
            ? t`Restore default Live controls`
            : t`Restore default VOD controls`}
        </Button>
      </div>
    </div>
  );
}
