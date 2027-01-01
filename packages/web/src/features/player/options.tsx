import { plural, t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import React from 'react';
import {
  LuActivity,
  LuAudioLines,
  LuCaptions,
  LuCaptionsOff,
  LuCheck,
  LuChevronDown,
  LuChevronLeft,
  LuChevronRight,
  LuCrop,
  LuEar,
  LuFilePlus,
  LuGalleryVerticalEnd,
  LuGauge,
  LuLayers,
  LuListOrdered,
  LuListVideo,
  LuMaximize,
  LuMinimize,
  LuMinus,
  LuPictureInPicture,
  LuPlus,
  LuRatio,
  LuSignalHigh,
  LuSlidersHorizontal,
  LuStretchHorizontal,
  LuTimer,
  LuTv,
  LuType,
  LuUndo2,
  LuUsers,
  LuWandSparkles,
} from 'react-icons/lu';
import {
  DropdownMenu,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
} from '@aiostreams/ui/dropdown-menu';
import { cn } from '@aiostreams/ui/core/styling';
import { mergeRefs } from '@aiostreams/ui/core/utils';
import { tvLayout } from '@/lib/device';
import {
  subtitleTypeLabel,
  toggleStats,
  type PlayerController,
  type PlayerStats,
  type Track,
} from '@/lib/playback/controller';
import { tagName } from '@/lib/languages';
import {
  settings,
  useSetting,
  AUDIO_DELAY_LIMIT_MS,
  DIALOGUE_BOOSTS,
  SUBTITLE_POSITION_MAX,
  SUBTITLE_POSITION_MIN,
  SUBTITLE_SIZES,
  VIDEO_FITS,
  type VideoFit,
} from '@/lib/settings';
import {
  audioDelayLabel,
  dialogueLabel,
  stepAudioDelay,
} from '@/lib/playback/sound';
import { delayLabel, SUBTITLE_DELAY_STEP_MS } from '@/lib/subtitles/delay';
import {
  stepSubtitleHeight,
  stepSubtitleSize,
  subtitleSizeLabel,
} from '@/lib/subtitles/style';
import {
  byLanguage,
  type LanguageGroup,
  type PlayingRelease,
} from '@/lib/subtitles/tracks';
import {
  subtitleLanguages,
  usePlaybackPrefs,
} from '@/lib/jellyfin/user-config';
import { ControlButton } from './buttons';
import { useParty } from '@/lib/party/party';
import { RATES, rateLabel } from './keys';
import { useLatest } from '@/hooks/use-latest';
import { qualityOptions } from '@/lib/playback/quality';

/** Opens in the menu's place from a row under its list. */
interface MenuPage {
  name: string;
  label: string;
  icon: React.ReactNode;
  value?: string;
  content: React.ReactNode;
}

/** A row in the list that opens its own options in the menu's place. */
interface OptionGroup {
  id: string;
  label: string;
  detail?: string;
  sections: { heading: string; options: Track[] }[];
}

type MenuRow = Track | OptionGroup;

const isGroup = (row: MenuRow): row is OptionGroup => 'sections' in row;

const optionsOf = (group: OptionGroup) =>
  group.sections.flatMap((s) => s.options);

function Menu({
  name,
  label,
  icon,
  options,
  value,
  onSelect,
  open,
  onOpenChange,
  action,
  pages = [],
  more,
}: {
  name: string;
  label: string;
  icon: React.ReactNode;
  options: MenuRow[];
  value: string | null;
  onSelect(id: string | null): void;
  open: boolean;
  onOpenChange(open: boolean): void;
  action?: { name: string; label: string; icon: React.ReactNode; run(): void };
  pages?: MenuPage[];
  /** Listed after a press on `label`, which stands in for them until the menu closes. */
  more?: { label: string; options: MenuRow[] };
}) {
  const [expanded, setExpanded] = React.useState(false);
  const [pageName, setPageName] = React.useState<string | null>(null);
  const firstMore = React.useRef<HTMLDivElement>(null);
  const back = React.useRef<HTMLDivElement>(null);
  const pageStart = React.useRef<HTMLDivElement>(null);
  const rows = React.useRef(new Map<string, HTMLDivElement>());
  const left = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (open) return;
    setExpanded(false);
    setPageName(null);
    left.current = null;
  }, [open]);
  React.useEffect(() => {
    if (expanded) firstMore.current?.focus();
  }, [expanded]);
  React.useEffect(() => {
    if (pageName) (pageStart.current ?? back.current)?.focus();
    else if (left.current) rows.current.get(left.current)?.focus();
  }, [pageName]);
  const page = pages.find((p) => p.name === pageName);
  const group = [...options, ...(more?.options ?? [])].find(
    (row): row is OptionGroup => isGroup(row) && row.id === pageName
  );
  const opened = page ?? group;
  const chosen = (row: MenuRow) =>
    isGroup(row)
      ? optionsOf(row).some((o) => o.id === (value ?? ''))
      : (value ?? '') === row.id;
  const openPage = (name: string) => {
    left.current = name;
    setPageName(name);
  };
  const keep = (name: string) => (el: HTMLDivElement | null) => {
    if (el) rows.current.set(name, el);
    else rows.current.delete(name);
  };
  const item = (row: MenuRow, ref?: React.Ref<HTMLDivElement>) => (
    <DropdownMenuItem
      key={row.id}
      ref={isGroup(row) ? mergeRefs([ref, keep(row.id)]) : ref}
      data-ui="player-menu-item"
      data-selected={chosen(row) || undefined}
      onSelect={(e) => {
        if (!isGroup(row)) return onSelect(row.id === '' ? null : row.id);
        e.preventDefault();
        openPage(row.id);
      }}
    >
      <LuCheck
        className={cn('flex-none', chosen(row) ? 'opacity-100' : 'opacity-0')}
      />
      <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
        {row.label}
        {row.detail && (
          <span
            data-name="detail"
            className="line-clamp-2 text-[0.8em] text-gray-400"
          >
            {row.detail}
          </span>
        )}
      </span>
      {isGroup(row) && (
        <LuChevronRight className="!me-0 ms-1 flex-none rtl:-scale-x-100" />
      )}
    </DropdownMenuItem>
  );
  const inGroup = group && optionsOf(group);
  const groupStart =
    inGroup?.find((o) => o.id === (value ?? '')) ?? inGroup?.[0];
  return (
    <DropdownMenu
      data-ui="player-menu"
      data-name={name}
      side="top"
      align="end"
      sideOffset={8}
      open={open}
      onOpenChange={onOpenChange}
      onEscapeKeyDown={(e) => {
        if (!opened) return;
        e.preventDefault();
        setPageName(null);
      }}
      // Focus stays on what an item opened, rather than going back to the button.
      onCloseAutoFocus={(e) => {
        const at = document.activeElement;
        if (at && at !== document.body) e.preventDefault();
      }}
      className="flex max-h-[60vh] min-w-[12rem] max-w-[min(22rem,90vw)] flex-col bg-gray-950/95"
      trigger={
        <ControlButton name={name} label={label}>
          {icon}
        </ControlButton>
      }
    >
      {opened ? (
        <>
          <DropdownMenuItem
            ref={back}
            data-ui="player-menu-action"
            data-name="back"
            className="font-semibold"
            onSelect={(e) => {
              e.preventDefault();
              setPageName(null);
            }}
          >
            <LuChevronLeft className="flex-none rtl:-scale-x-100" />
            {opened.label}
          </DropdownMenuItem>
          <div
            data-ui="player-menu-page"
            data-name={page?.name ?? group?.id}
            className="-mx-2 min-h-0 overflow-y-auto px-2"
          >
            {page?.content ??
              group?.sections.map((section) => (
                <DropdownMenuGroup key={section.heading}>
                  <DropdownMenuLabel>{section.heading}</DropdownMenuLabel>
                  {section.options.map((option) =>
                    item(option, option === groupStart ? pageStart : undefined)
                  )}
                </DropdownMenuGroup>
              ))}
          </div>
        </>
      ) : (
        <>
          <DropdownMenuLabel>{label}</DropdownMenuLabel>
          {/* The list scrolls under the pinned page rows; a short screen scrolls both together. */}
          <div className="-mx-2 flex min-h-0 flex-col overflow-x-hidden px-2 [@media(max-height:640px)]:overflow-y-auto">
            {pages.length > 0 && (
              <div
                data-ui="player-menu-pages"
                className="-mx-2 mb-1 shrink-0 border-b px-2 pb-1"
              >
                {pages.map((p) => (
                  <DropdownMenuItem
                    key={p.name}
                    ref={keep(p.name)}
                    data-ui="player-menu-action"
                    data-name={p.name}
                    onSelect={(e) => {
                      e.preventDefault();
                      openPage(p.name);
                    }}
                  >
                    {p.icon}
                    <span className="flex-1">{p.label}</span>
                    {p.value && (
                      <span className="ms-3 tabular-nums text-[--muted]">
                        {p.value}
                      </span>
                    )}
                    <LuChevronRight className="!me-0 ms-1 flex-none rtl:-scale-x-100" />
                  </DropdownMenuItem>
                ))}
              </div>
            )}
            <div className="min-h-0 overflow-y-auto [@media(max-height:640px)]:shrink-0 [@media(max-height:640px)]:overflow-y-visible">
              {options.map((option) => item(option))}
              {more &&
                more.options.length > 0 &&
                (expanded ? (
                  more.options.map((option, i) =>
                    item(option, i === 0 ? firstMore : undefined)
                  )
                ) : (
                  <DropdownMenuItem
                    data-ui="player-menu-action"
                    data-name="more"
                    onSelect={(e) => {
                      e.preventDefault();
                      setExpanded(true);
                    }}
                  >
                    <LuChevronDown className="flex-none" />
                    {more.label}
                  </DropdownMenuItem>
                ))}
              {action && (
                <DropdownMenuItem
                  data-ui="player-menu-action"
                  data-name={action.name}
                  onClick={action.run}
                >
                  {action.icon}
                  {action.label}
                </DropdownMenuItem>
              )}
            </div>
          </div>
        </>
      )}
    </DropdownMenu>
  );
}

function languageRow(
  group: LanguageGroup<Track>,
  current: string | null
): MenuRow {
  if (group.tracks.length === 1) return group.tracks[0];
  const options = group.tracks.map((track) => {
    const kind = track.facts && subtitleTypeLabel(track.facts);
    return {
      ...track,
      label: kind ?? track.detail ?? track.label,
      detail: kind && track.detail !== kind ? track.detail : undefined,
    };
  });
  const headings: Record<NonNullable<Track['origin']>, string> = {
    added: t`Added`,
    file: t`Embedded`,
    server: t`External`,
  };
  const count = options.length;
  return {
    id: `language:${group.lang ?? ''}`,
    label: group.lang
      ? (tagName(group.lang) ?? group.lang)
      : t`Unknown language`,
    detail:
      options.find((o) => o.id === current)?.label ??
      plural(count, { one: '# subtitle', other: '# subtitles' }),
    sections: Object.entries(headings)
      .map(([origin, heading]) => ({
        heading,
        options: options.filter((o) => o.origin === origin),
      }))
      .filter((s) => s.options.length > 0),
  };
}

export const fitLabel = (fit: VideoFit) =>
  ({ fit: t`Fit`, crop: t`Crop`, stretch: t`Stretch` })[fit];

const FIT_ICONS: Record<VideoFit, React.ReactNode> = {
  fit: <LuRatio />,
  crop: <LuCrop />,
  stretch: <LuStretchHorizontal />,
};

function StatsButton({ stats }: { stats: PlayerStats }) {
  return (
    <ControlButton
      name="statistics"
      label={t`Statistics`}
      aria-pressed={!!stats.page}
      onClick={() => toggleStats(stats)}
    >
      <LuActivity />
    </ControlButton>
  );
}

function FitButton({ notice }: { notice: (text: string) => void }) {
  const [fit, setFit] = useSetting(settings.video.fit);
  const next = VIDEO_FITS[(VIDEO_FITS.indexOf(fit) + 1) % VIDEO_FITS.length];
  const current = fitLabel(fit);
  const coming = fitLabel(next);
  return (
    <ControlButton
      name="fit"
      label={t`Picture: ${current}`}
      onClick={() => {
        setFit(next);
        notice(t`Picture: ${coming}`);
      }}
    >
      {FIT_ICONS[fit]}
    </ControlButton>
  );
}

const keepOpen = (e: Event) => e.preventDefault();

interface Step {
  label: string;
  /** Missing at the end of the range. */
  onClick?: () => void;
}

const enabled = (el: Element) => !el.hasAttribute('data-disabled');

/** In a menu, left and right move along a row of items, and up and down step over the rest of it. */
function rowKeys(e: React.KeyboardEvent<HTMLDivElement>) {
  const row = e.currentTarget;
  const own = [...row.querySelectorAll('[role=menuitem]')].filter(enabled);
  const at = own.indexOf(e.target as Element);
  const menu = row.closest('[role=menu]');
  if (at < 0 || !menu) return;
  let to: Element | undefined;
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    const rtl = getComputedStyle(row).direction === 'rtl';
    to = own[at + ((e.key === 'ArrowRight') !== rtl ? 1 : -1)];
  } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    const all = [...menu.querySelectorAll('[role=menuitem]')].filter(enabled);
    const down = e.key === 'ArrowDown';
    to = all[all.indexOf(down ? own.at(-1)! : own[0]) + (down ? 1 : -1)];
  }
  if (!(to instanceof HTMLElement)) return;
  e.preventDefault();
  e.stopPropagation();
  to.focus();
}

function Stepper({
  label,
  value,
  less,
  more,
}: {
  label?: string;
  value: string;
  less: Step;
  more: Step;
}) {
  const button = (step: Step, icon: React.ReactNode) => (
    <DropdownMenuItem
      onSelect={keepOpen}
      onClick={step.onClick}
      disabled={!step.onClick}
      className="justify-center"
      aria-label={step.label}
    >
      {icon}
    </DropdownMenuItem>
  );
  return (
    <div
      className="flex items-center gap-1 px-1 pb-1"
      onKeyDownCapture={rowKeys}
    >
      {label && <span className="flex-1 px-1 text-sm">{label}</span>}
      {button(less, <LuMinus />)}
      <span
        className={cn(
          'min-w-16 text-center text-sm tabular-nums',
          !label && 'flex-1'
        )}
      >
        {value}
      </span>
      {button(more, <LuPlus />)}
    </div>
  );
}

function SubtitleStyleSteppers() {
  const [size] = useSetting(settings.subtitle.size);
  const [height] = useSetting(settings.subtitle.position);
  const at = SUBTITLE_SIZES.indexOf(size);
  return (
    <>
      <Stepper
        label={t`Size`}
        value={subtitleSizeLabel(size)}
        less={{
          label: t`Smaller subtitles`,
          onClick: at > 0 ? () => stepSubtitleSize(-1) : undefined,
        }}
        more={{
          label: t`Bigger subtitles`,
          onClick:
            at < SUBTITLE_SIZES.length - 1
              ? () => stepSubtitleSize(1)
              : undefined,
        }}
      />
      <Stepper
        label={t`Height`}
        value={t`${height}%`}
        less={{
          label: t`Lower subtitles`,
          onClick:
            height > SUBTITLE_POSITION_MIN
              ? () => stepSubtitleHeight(-1)
              : undefined,
        }}
        more={{
          label: t`Raise subtitles`,
          onClick:
            height < SUBTITLE_POSITION_MAX
              ? () => stepSubtitleHeight(1)
              : undefined,
        }}
      />
    </>
  );
}

function SoundControls() {
  const [boost, setBoost] = useSetting(settings.audio.dialogueBoost);
  const [nightMode, setNightMode] = useSetting(settings.audio.nightMode);
  const [delay, setDelay] = useSetting(settings.audio.delayMs);
  const at = DIALOGUE_BOOSTS.indexOf(boost);
  return (
    <>
      <Stepper
        label={t`Dialogue`}
        value={dialogueLabel(boost)}
        less={{
          label: t`Less dialogue boost`,
          onClick: at > 0 ? () => setBoost(DIALOGUE_BOOSTS[at - 1]) : undefined,
        }}
        more={{
          label: t`More dialogue boost`,
          onClick:
            at < DIALOGUE_BOOSTS.length - 1
              ? () => setBoost(DIALOGUE_BOOSTS[at + 1])
              : undefined,
        }}
      />
      <Stepper
        label={t`Delay`}
        value={audioDelayLabel(delay)}
        less={{
          label: t`Play the sound earlier`,
          onClick:
            delay > -AUDIO_DELAY_LIMIT_MS
              ? () => stepAudioDelay(-1)
              : undefined,
        }}
        more={{
          label: t`Play the sound later`,
          onClick:
            delay < AUDIO_DELAY_LIMIT_MS ? () => stepAudioDelay(1) : undefined,
        }}
      />
      <DropdownMenuItem
        onSelect={keepOpen}
        onClick={() => setNightMode(!nightMode)}
      >
        <LuCheck
          className={cn('flex-none', nightMode ? 'opacity-100' : 'opacity-0')}
        />
        <Trans>Night mode</Trans>
      </DropdownMenuItem>
      {delay !== 0 && (
        <DropdownMenuItem onSelect={keepOpen} onClick={() => setDelay(0)}>
          <LuUndo2 className="flex-none rtl:-scale-x-100" />
          <Trans>Reset delay</Trans>
        </DropdownMenuItem>
      )}
    </>
  );
}

function SubtitleTiming({
  delayMs,
  onChange,
  autoSync,
  onSyncByEar,
  onSyncToLine,
}: {
  delayMs: number;
  onChange(ms: number): void;
  autoSync?: PlayerController['autoSync'];
  onSyncByEar(): void;
  onSyncToLine?: () => void;
}) {
  const status = autoSync?.status;
  const said =
    status &&
    {
      hand: t`Set by hand`,
      synced: t`Synced automatically`,
      retimed: t`Retimed and synced automatically`,
      unmatched: t`Doesn't match the video's own subtitles`,
      speed: t`Runs at a different speed to the video`,
    }[status];
  return (
    <>
      <Stepper
        value={delayLabel(delayMs)}
        less={{
          label: t`Show subtitles earlier`,
          onClick: () => onChange(delayMs - SUBTITLE_DELAY_STEP_MS),
        }}
        more={{
          label: t`Show subtitles later`,
          onClick: () => onChange(delayMs + SUBTITLE_DELAY_STEP_MS),
        }}
      />
      {said && (
        <p
          data-ui="player-sync-status"
          data-status={status}
          className="px-2 pb-2 text-center text-xs text-[--muted]"
        >
          {said}
        </p>
      )}
      {status === 'hand' && (
        <DropdownMenuItem onClick={autoSync?.run}>
          <LuWandSparkles className="flex-none" />
          <Trans>Sync automatically</Trans>
        </DropdownMenuItem>
      )}
      <DropdownMenuItem onClick={onSyncByEar}>
        <LuEar className="flex-none" />
        <Trans>Sync by ear…</Trans>
      </DropdownMenuItem>
      {onSyncToLine && (
        <DropdownMenuItem onClick={onSyncToLine}>
          <LuListVideo className="flex-none" />
          <Trans>Sync to a line…</Trans>
        </DropdownMenuItem>
      )}
      {!autoSync && delayMs !== 0 && (
        <DropdownMenuItem onSelect={keepOpen} onClick={() => onChange(0)}>
          <LuUndo2 className="flex-none rtl:-scale-x-100" />
          <Trans>Reset</Trans>
        </DropdownMenuItem>
      )}
    </>
  );
}

/** Where the server converts a version, the most it may stream at, which starts it again. */
export interface Quality {
  value: number;
  select(bitrate: number): void;
}

/** Stays whole where a folding phone's crease, or a narrow screen, splits the options. */
function OptionGroup({ children }: { children: React.ReactNode }) {
  return (
    <div data-ui="player-option-group" data-moves className="contents">
      {children}
    </div>
  );
}

export function OptionButtons({
  player,
  onMenu,
  onVersions,
  onEpisodes,
  onChapters,
  onChannels,
  onPlaylist,
  onAddFile,
  onSyncByEar,
  onSyncToLine,
  onParty,
  quality,
  release,
  notice,
}: {
  player: PlayerController;
  onMenu(open: boolean): void;
  onParty?: () => void;
  onVersions?: () => void;
  onEpisodes?: () => void;
  onChapters?: () => void;
  onChannels?: () => void;
  onPlaylist?: () => void;
  onAddFile(): void;
  onSyncByEar(): void;
  onSyncToLine(): void;
  quality?: Quality;
  release?: PlayingRelease;
  notice(text: string): void;
}) {
  const { state } = player;
  const { prefs } = usePlaybackPrefs();
  const [subtitleSize] = useSetting(settings.subtitle.size);
  const subtitles = byLanguage(player.subtitleTracks, {
    languages: subtitleLanguages(prefs),
    current: state.subtitle,
    release,
    all: prefs.ListPreferredSubtitlesOnly === false,
  });
  const subtitleRow = (group: LanguageGroup<Track>) =>
    languageRow(group, state.subtitle);
  const tv = tvLayout();
  const unread = useParty()?.unread ?? 0;
  const hidden = subtitles.hidden.length;
  // One at a time: a menu opened over another leaves the first open.
  const [openMenu, setOpenMenu] = React.useState<string | null>(null);
  const menuState = (name: string) => ({
    open: openMenu === name,
    onOpenChange: (open: boolean) =>
      setOpenMenu((current) =>
        open ? name : current === name ? null : current
      ),
  });
  const reportMenu = useLatest(onMenu);
  const anyOpen = openMenu !== null;
  React.useEffect(() => {
    if (!anyOpen) return;
    reportMenu.current(true);
    return () => reportMenu.current(false);
  }, [anyOpen, reportMenu]);
  return (
    <div
      data-ui="player-options"
      className="ms-auto flex items-center sm:gap-1"
    >
      <OptionGroup>
        {onPlaylist && (
          <ControlButton
            name="playlist"
            label={t`Playlist`}
            onClick={onPlaylist}
          >
            <LuListVideo />
          </ControlButton>
        )}
        {onChannels && (
          <ControlButton
            name="channels"
            label={t`Channels`}
            onClick={onChannels}
          >
            <LuTv />
          </ControlButton>
        )}
        {onEpisodes && (
          <ControlButton
            name="episodes"
            label={t`Episodes`}
            onClick={onEpisodes}
          >
            <LuGalleryVerticalEnd />
          </ControlButton>
        )}
        {onChapters && (
          <ControlButton
            name="chapters"
            label={t`Chapters`}
            onClick={onChapters}
          >
            <LuListOrdered />
          </ControlButton>
        )}
        {onVersions && (
          <ControlButton
            name="versions"
            label={t`Versions`}
            onClick={onVersions}
          >
            <LuLayers />
          </ControlButton>
        )}
        {(player.audioTracks.length > 1 || player.sound) && (
          <Menu
            name="audio"
            label={t`Audio`}
            icon={<LuAudioLines />}
            options={player.audioTracks}
            value={state.audio}
            onSelect={(id) => id && player.setAudio(id)}
            {...menuState('audio')}
            pages={
              player.sound
                ? [
                    {
                      name: 'sound',
                      label: t`Sound`,
                      icon: <LuSlidersHorizontal className="flex-none" />,
                      content: <SoundControls />,
                    },
                  ]
                : []
            }
          />
        )}
        {(player.subtitleTracks.length > 0 || player.subtitleFiles) && (
          <Menu
            name="subtitles"
            label={t`Subtitles`}
            icon={state.subtitle ? <LuCaptions /> : <LuCaptionsOff />}
            options={[
              { id: '', label: t`Off` },
              ...subtitles.shown.map(subtitleRow),
            ]}
            more={{
              label: t`More languages (${hidden})`,
              options: subtitles.hidden.map(subtitleRow),
            }}
            value={state.subtitle}
            onSelect={player.setSubtitle}
            {...menuState('subtitles')}
            action={
              player.subtitleFiles && {
                name: 'add-file',
                label: t`Add a file…`,
                icon: <LuFilePlus className="flex-none" />,
                run: onAddFile,
              }
            }
            pages={
              state.subtitle
                ? [
                    ...(player.setSubtitleDelay
                      ? [
                          {
                            name: 'timing',
                            label: t`Timing`,
                            icon: <LuTimer className="flex-none" />,
                            value: delayLabel(state.subtitleDelayMs),
                            content: (
                              <SubtitleTiming
                                delayMs={state.subtitleDelayMs}
                                onChange={player.setSubtitleDelay}
                                autoSync={player.autoSync}
                                onSyncByEar={onSyncByEar}
                                onSyncToLine={
                                  player.subtitleLines &&
                                  (player.canReadSubtitle?.(state.subtitle) ??
                                    true)
                                    ? onSyncToLine
                                    : undefined
                                }
                              />
                            ),
                          },
                        ]
                      : []),
                    ...(player.external
                      ? []
                      : [
                          {
                            name: 'style',
                            label: t`Style`,
                            icon: <LuType className="flex-none" />,
                            value: subtitleSizeLabel(subtitleSize),
                            content: <SubtitleStyleSteppers />,
                          },
                        ]),
                  ]
                : []
            }
          />
        )}
      </OptionGroup>
      <OptionGroup>
        {player.setRate && (
          <Menu
            name="speed"
            label={t`Speed`}
            icon={<LuGauge />}
            options={RATES.map((rate) => ({
              id: String(rate),
              label: rateLabel(rate),
            }))}
            value={String(state.rate)}
            onSelect={(id) => id && player.setRate?.(Number(id))}
            {...menuState('speed')}
          />
        )}
        {quality && (
          <Menu
            name="quality"
            label={t`Quality`}
            icon={<LuSignalHigh />}
            options={qualityOptions()}
            value={String(quality.value)}
            onSelect={(id) =>
              id && Number(id) !== quality.value && quality.select(Number(id))
            }
            {...menuState('quality')}
          />
        )}
        {player.fit && <FitButton notice={notice} />}
        {onParty && (
          <ControlButton
            name="party"
            label={
              unread
                ? plural(unread, {
                    one: 'Watch party, # new message',
                    other: 'Watch party, # new messages',
                  })
                : player.shared
                  ? t`Watch party`
                  : t`Watch together`
            }
            onClick={onParty}
            className="relative"
          >
            <LuUsers />
            {unread > 0 && (
              <span
                data-ui="party-unread"
                className="absolute end-0.5 top-0.5 min-w-4 rounded-full bg-brand-500 px-1 text-[10px] font-semibold leading-4 text-white"
              >
                {unread > 9 ? '9+' : unread}
              </span>
            )}
          </ControlButton>
        )}
        {player.stats &&
          (player.stats.pages.length === 1 ? (
            <StatsButton stats={player.stats} />
          ) : (
            <Menu
              name="statistics"
              label={t`Statistics`}
              icon={<LuActivity />}
              options={[{ id: '', label: t`Off` }, ...player.stats.pages]}
              value={player.stats.page}
              onSelect={player.stats.show}
              {...menuState('statistics')}
            />
          ))}
        {player.togglePictureInPicture && !tv && (
          <ControlButton
            name="picture-in-picture"
            label={t`Picture-in-picture`}
            onClick={player.togglePictureInPicture}
          >
            <LuPictureInPicture />
          </ControlButton>
        )}
        {player.toggleFullscreen && !tv && (
          <ControlButton
            name="fullscreen"
            label={state.fullscreen ? t`Exit full screen` : t`Full screen`}
            onClick={player.toggleFullscreen}
          >
            {state.fullscreen ? <LuMinimize /> : <LuMaximize />}
          </ControlButton>
        )}
      </OptionGroup>
    </div>
  );
}
