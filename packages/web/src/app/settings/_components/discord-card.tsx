import React from 'react';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { Button } from '@aiostreams/ui/button';
import { Modal } from '@aiostreams/ui/modal';
import { Select } from '@aiostreams/ui/select';
import { TextInput } from '@aiostreams/ui/text-input';
import { Switch } from '@/components/switch';
import { currentHost, type AppDiscord, type DiscordStatus } from '@/lib/hosts';
import {
  DISCORD_EVENTS,
  settings,
  useSetting,
  type DiscordEvent,
} from '@/lib/settings';
import { HIDDEN_LOCALES, LOCALES, localeName } from '@/lib/i18n';
import { useOnScreenTitle } from '@/lib/discord/on-screen';
import {
  DISCORD_LINK_SITES,
  DISCORD_PROFILE_DEFAULTS,
  baseId,
  profileFor,
  titleKey,
  type DiscordGlobalSettings,
  type DiscordLinkSite,
  type DiscordTitleProfile,
} from '@/lib/discord/profiles';
import { SettingsCard, SettingsRow } from './settings-card';

function discordStatus(status: DiscordStatus | null): string {
  switch (status?.state) {
    case undefined:
      return t`Checking…`;
    case 'connected':
      return t`Connected to Discord.`;
    case 'not-found':
      return t`Discord is not running on this computer.`;
    case 'failed': {
      const message = status.message ?? '';
      return t`Could not connect: ${message}`;
    }
    case 'refused': {
      const message = status.message ?? '';
      return t`Discord refused the status: ${message}`;
    }
  }
}

function discordEventHelp(event: DiscordEvent): string | undefined {
  switch (event) {
    case 'titles':
      return t`The movie or show whose page is open.`;
    case 'home':
      return t`The home page.`;
    case 'discover':
      return t`The Discover page.`;
    case 'search':
      return t`That you are searching, not what for.`;
    case 'calendar':
      return t`The calendar page.`;
    case 'favourites':
      return t`The favourites page.`;
    case 'activity':
      return t`The activity page.`;
    default:
      return undefined;
  }
}

function discordEventLabel(event: DiscordEvent): string {
  switch (event) {
    case 'playing':
      return t`Show on Discord`;
    case 'titles':
      return t`Title pages`;
    case 'home':
      return t`Home`;
    case 'discover':
      return t`Discover`;
    case 'search':
      return t`Search`;
    case 'calendar':
      return t`Calendar`;
    case 'favourites':
      return t`Favourites`;
    case 'activity':
      return t`Activity`;
  }
}

function ToggleRow({
  label,
  help,
  value,
  onChange,
}: {
  label: string;
  help: string;
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <Switch
      side="right"
      label={label}
      help={help}
      value={value}
      onValueChange={onChange}
    />
  );
}

function DiscordEventSwitch({ event }: { event: DiscordEvent }) {
  const [value, setValue] = useSetting(settings.app.discord[event]);
  const label = discordEventLabel(event);
  const help = discordEventHelp(event);
  return (
    <Switch
      side="right"
      label={label}
      help={help}
      value={value}
      onValueChange={setValue}
    />
  );
}

const LOCALE_OPTIONS = LOCALES.filter((locale) => !HIDDEN_LOCALES.includes(locale)).map(
  (locale) => ({ value: locale, label: localeName(locale) })
);

const siteLabel = (site: DiscordLinkSite) =>
  site === 'tmdb' ? 'TMDB' : 'IMDb';

type TitleHit = {
  id: string;
  ids: string[];
  name: string;
  poster?: string;
  year?: string;
  type?: DiscordTitleProfile['type'];
};

function AddTitleDialog({
  open,
  onPick,
  onClose,
}: {
  open: boolean;
  onPick: (hit: TitleHit) => void;
  onClose: () => void;
}) {
  const onScreen = useOnScreenTitle();
  const [name, setName] = React.useState('');
  const [id, setId] = React.useState('');
  const trimmedName = name.trim();
  const trimmedId = id.trim();
  const canAdd = !!(trimmedName || trimmedId);
  const addManual = () => {
    if (!canAdd) return;
    const profileId =
      trimmedId ||
      (trimmedName.startsWith('tt')
        ? trimmedName
        : trimmedName.startsWith('tmdb:')
          ? trimmedName
          : `name:${titleKey(trimmedName)}`);
    const displayName =
      trimmedName && !trimmedName.startsWith('tt') ? trimmedName : profileId;
    onPick({
      id: profileId,
      ids: profileId.startsWith('name:') ? [] : [profileId],
      name: displayName,
    });
    setName('');
    setId('');
    onClose();
  };
  return (
    <Modal
      data-ui="dialog"
      data-name="discord-add-title"
      open={open}
      onOpenChange={(next) => !next && onClose()}
      title={t`Add a title`}
      description={t`Give a single show or movie its own Discord card.`}
    >
      <div className="space-y-4">
        {onScreen?.name && (
          <SettingsRow
            label={t`On screen now: ${onScreen.name}`}
            help={t`Use the title on screen to link it to this profile.`}
          >
            <Button
              intent="gray-outline"
              className="w-full rounded-full sm:w-auto"
              onClick={() => {
                onPick(onScreen);
                onClose();
              }}
            >
              <Trans>Use the title on screen</Trans>
            </Button>
          </SettingsRow>
        )}
        <TextInput
          label={t`Title name`}
          value={name}
          onValueChange={setName}
          placeholder={t`For example: Harry Potter`}
        />
        <TextInput
          label={t`IMDb or TMDB id (optional)`}
          value={id}
          onValueChange={setId}
          placeholder="tt1234567"
        />
        <div className="flex justify-end gap-2">
          <Button intent="gray-outline" className="rounded-full" onClick={onClose}>
            <Trans>Cancel</Trans>
          </Button>
          <Button
            intent="primary"
            className="rounded-full"
            disabled={!canAdd}
            onClick={addManual}
          >
            <Trans>Add title</Trans>
          </Button>
        </div>
      </div>
    </Modal>
  );
}

export function DiscordCard({ discord }: { discord: AppDiscord }) {
  const [events] = useSetting(settings.app.discordEvents);
  const [playing, setPlaying] = useSetting(settings.app.discord.playing);
  const [global, setGlobal] = useSetting(settings.app.discordGlobal);
  const [profilesEnabled, setProfilesEnabled] = useSetting(
    settings.app.discordTitleProfilesEnabled
  );
  const [profiles, setProfiles] = useSetting(
    settings.app.discordTitleProfiles
  );
  const [selectedId, setSelectedId] = React.useState('global');
  const [adding, setAdding] = React.useState(false);
  const languageOptions = [
    { value: 'app', label: t`Match app language` },
    ...LOCALE_OPTIONS,
  ];
  const onScreen = useOnScreenTitle();
  const status = discord.useStatus();
  const any =
    playing ||
    (global.showBrowsing &&
      DISCORD_EVENTS.some(
        (event) => event !== 'playing' && events[event]
      ));

  React.useEffect(() => {
    if (any) discord.check();
  }, [any, discord]);

  const profile =
    profilesEnabled && selectedId !== 'global'
      ? (profiles.find((entry) => entry.id === selectedId) ?? null)
      : null;

  const patchGlobal = (patch: Partial<DiscordGlobalSettings>) =>
    setGlobal({ ...global, ...patch });

  const patchProfile = (patch: Partial<DiscordTitleProfile>) => {
    if (!profile) return;
    setProfiles(
      profiles.map((entry) =>
        entry.id === profile.id ? { ...entry, ...patch } : entry
      )
    );
  };

  const removeProfile = () => {
    if (!profile) return;
    setProfiles(profiles.filter((entry) => entry.id !== profile.id));
    setSelectedId('global');
  };

  const addTitle = (hit: TitleHit) => {
    const hitIds = [hit.id, ...(hit.ids ?? [])]
      .map((value) => baseId(value))
      .filter((value): value is string => !!value);
    const existing = profiles.find((entry) =>
      [entry.id, ...entry.ids]
        .map((value) => baseId(value))
        .some((value) => hitIds.includes(value))
    );
    if (existing) {
      setSelectedId(existing.id);
      return;
    }
    const next: DiscordTitleProfile = {
      ...DISCORD_PROFILE_DEFAULTS,
      id: hit.id,
      ids: hit.ids,
      name: hit.name,
    };
    if (hit.poster) next.poster = hit.poster;
    if (hit.year) next.year = hit.year;
    if (hit.type) next.type = hit.type;
    setProfiles([...profiles, next]);
    setSelectedId(next.id);
  };

  const onScreenIds = onScreen
    ? [onScreen.id, ...(onScreen.ids ?? [])]
    : [];
  const matchedNow = profile
    ? profileFor([profile], onScreenIds, onScreen?.name, onScreen?.poster) ===
      profile
    : false;

  const linkToOnScreen = () => {
    if (!profile || !onScreen) return;
    const nextIds = [
      ...new Set(
        [profile.id, ...profile.ids, onScreen.id, ...(onScreen.ids ?? [])]
          .map((value) => baseId(value))
          .filter((value): value is string => !!value)
      ),
    ];
    patchProfile({
      ids: nextIds,
      name: onScreen.name || profile.name,
      poster: onScreen.poster ?? profile.poster,
      year: onScreen.year ?? profile.year,
    });
  };

  const linkSiteToggleLabel = (site: DiscordLinkSite, episode: boolean) =>
    episode
      ? t`View Episode on ${siteLabel(site)}`
      : t`View on ${siteLabel(site)}`;

  return (
    <SettingsCard
      name="discord"
      title={t`Discord Rich Presence`}
      description={t`Control what appears on your Discord profile while you use AIOStreams.`}
      holds="device"
    >
      <ToggleRow
        label={t`Show on Discord`}
        help={t`Display what you are watching on your Discord profile, with the show poster and a live progress bar. Needs the Discord app open on this computer.`}
        value={playing}
        onChange={setPlaying}
      />
      {playing && (
        <SettingsRow
          label={t`Link Discord`}
          help={t`AIOStreams uses the Discord app on this computer. No account link is needed.`}
        >
          <DiscordStatusRow discord={discord} status={status} />
        </SettingsRow>
      )}
      {playing && (
        <ToggleRow
          label={t`Titles`}
          help={t`Give a single show or movie its own card, or keep it off Discord completely.`}
          value={profilesEnabled}
          onChange={setProfilesEnabled}
        />
      )}
      {playing && profilesEnabled && (
        <SettingsRow
          label={t`Settings for`}
          help={t`Global is the card for every title. A title has its own choices.`}
        >
          <div className="flex flex-wrap items-center gap-2">
            <Select
              aria-label={t`Settings for`}
              value={profile ? profile.id : 'global'}
              onValueChange={setSelectedId}
              options={[
                { value: 'global', label: t`Global` },
                ...profiles.map((entry) => ({
                  value: entry.id,
                  label: entry.year
                    ? `${entry.name} (${entry.year})`
                    : entry.name,
                })),
              ]}
              className="min-w-[200px]"
            />
            <Button
              intent="gray-outline"
              className="rounded-full"
              onClick={() => setAdding(true)}
            >
              + <Trans>Add a title</Trans>
            </Button>
            {profile && (
              <Button
                intent="gray-outline"
                className="rounded-full border-red-500/40 text-red-400"
                onClick={removeProfile}
              >
                <Trans>Remove this title</Trans>
              </Button>
            )}
          </div>
        </SettingsRow>
      )}

      {playing && profile && (
        <>
          <ToggleRow
            label={t`Hide the title`}
            help={t`The card clears while this title plays or is on screen.`}
            value={profile.hidden}
            onChange={(hidden) => patchProfile({ hidden })}
          />
          <ToggleRow
            label={t`Show while paused`}
            help={t`Keep the presence visible when playback is paused.`}
            value={profile.showWhenPaused}
            onChange={(showWhenPaused) => patchProfile({ showWhenPaused })}
          />
          <ToggleRow
            label={t`Show poster`}
            help={t`Reveal the artwork for this title.`}
            value={profile.showPoster}
            onChange={(showPoster) => patchProfile({ showPoster })}
          />
          <ToggleRow
            label={t`Fit the poster`}
            help={t`Keep the whole poster inside a square with empty sides, so Discord does not crop it. Uses the public wsrv.nl image resizer.`}
            value={profile.squarePosters ?? global.squarePosters}
            onChange={(squarePosters) => patchProfile({ squarePosters })}
          />
          <ToggleRow
            label={t`Show the name`}
            help={t`Show the title name. Off keeps 'Watching something'.`}
            value={profile.showName}
            onChange={(showName) => patchProfile({ showName })}
          />
          <ToggleRow
            label={t`Episode description`}
            help={t`Show the episode's description on this title's card.`}
            value={profile.showDescription}
            onChange={(showDescription) =>
              patchProfile({ showDescription })
            }
          />
          <ToggleRow
            label={t`Show elapsed time`}
            help={t`Display the progress bar for this title.`}
            value={profile.showTimestamp}
            onChange={(showTimestamp) => patchProfile({ showTimestamp })}
          />
          <ToggleRow
            label={linkSiteToggleLabel(profile.linkSite, false)}
            help={t`Add a button that opens the title on the site above.`}
            value={profile.showTitleLink ?? profile.showLinks}
            onChange={(showTitleLink) => patchProfile({ showTitleLink })}
          />
          <ToggleRow
            label={linkSiteToggleLabel(profile.linkSite, true)}
            help={t`Add a button that opens the episode that plays on the site above.`}
            value={profile.showEpisodeLink ?? profile.showLinks}
            onChange={(showEpisodeLink) =>
              patchProfile({ showEpisodeLink })
            }
          />
          <Select
            label={t`Open links on`}
            help={t`The site that the card's title and episode buttons open.`}
            value={profile.linkSite}
            onValueChange={(value) =>
              patchProfile({ linkSite: value as DiscordLinkSite })
            }
            options={DISCORD_LINK_SITES.map((site) => ({
              value: site,
              label: siteLabel(site),
            }))}
          />
          <ToggleRow
            label={t`AIOStreams website button`}
            help={t`Add a button that opens the AIOStreams website.`}
            value={profile.showWebsiteButton}
            onChange={(showWebsiteButton) =>
              patchProfile({ showWebsiteButton })
            }
          />
          <ToggleRow
            label={t`Wishlist note`}
            help={t`Add 'On your wishlist' to the card when the title you browse is in favourites.`}
            value={profile.showWishlist}
            onChange={(showWishlist) => patchProfile({ showWishlist })}
          />
          <Select
            label={t`Card language`}
            help={t`Language of the text AIOStreams writes on your Discord card. Titles and episodes keep the language of their own metadata.`}
            value={profile.language}
            onValueChange={(value) => patchProfile({ language: value })}
            options={languageOptions}
          />
          <div className="space-y-2">
            <p className="max-w-[70ch] text-sm text-[--muted]">
              {onScreen?.name
                ? `${t`On screen now: ${onScreen.name}`} — ${
                    matchedNow ? t`matched` : t`not matched`
                  }`
                : t`This title is not on screen now.`}
            </p>
            {onScreen && !matchedNow && (
              <SettingsRow
                label={t`Use the title on screen`}
                help={t`Link this entry to the title you look at now, so the card finds it in any language.`}
              >
                <Button
                  intent="gray-outline"
                  className="w-full rounded-full sm:w-auto"
                  onClick={linkToOnScreen}
                >
                  <Trans>Link it</Trans>
                </Button>
              </SettingsRow>
            )}
          </div>
        </>
      )}

      {playing && !profile && (
        <>
          <ToggleRow
            label={t`Hide the title`}
            help={t`Show 'Watching something' with no show name or poster.`}
            value={global.hideTitle}
            onChange={(hideTitle) => patchGlobal({ hideTitle })}
          />
          <ToggleRow
            label={t`Show while paused`}
            help={t`Keep the presence visible when playback is paused.`}
            value={global.showWhenPaused}
            onChange={(showWhenPaused) => patchGlobal({ showWhenPaused })}
          />
          <ToggleRow
            label={t`Show while browsing`}
            help={t`Display 'Browsing AIOStreams' when nothing is playing.`}
            value={global.showBrowsing}
            onChange={(showBrowsing) => patchGlobal({ showBrowsing })}
          />
          <ToggleRow
            label={t`Show poster`}
            help={t`Reveal the show or movie artwork. Off keeps the title but hides the poster.`}
            value={global.showPoster}
            onChange={(showPoster) => patchGlobal({ showPoster })}
          />
          <ToggleRow
            label={t`Fit the poster`}
            help={t`Keep the whole poster inside a square with empty sides, so Discord does not crop it. Uses the public wsrv.nl image resizer.`}
            value={global.squarePosters}
            onChange={(squarePosters) => patchGlobal({ squarePosters })}
          />
          <ToggleRow
            label={t`Show elapsed time`}
            help={t`Display the live progress bar showing how far into the title you are.`}
            value={global.showTimestamp}
            onChange={(showTimestamp) => patchGlobal({ showTimestamp })}
          />
          <ToggleRow
            label={t`Episode description`}
            help={t`Show the episode's description on the card. Off keeps the card short: the name, the score, and the season or year.`}
            value={global.showDescription}
            onChange={(showDescription) => patchGlobal({ showDescription })}
          />
          <Select
            label={t`Card language`}
            help={t`Language of the text AIOStreams writes on your Discord card. Titles and episodes keep the language of their own metadata.`}
            value={global.language}
            onValueChange={(value) => patchGlobal({ language: value })}
            options={languageOptions}
          />
          <ToggleRow
            label={t`Get AIOStreams button`}
            help={t`Add a button that opens the AIOStreams website.`}
            value={global.showWebsiteButton}
            onChange={(showWebsiteButton) =>
              patchGlobal({ showWebsiteButton })
            }
          />
          <Select
            label={t`Open links on`}
            help={t`The site that the card's title and episode buttons open.`}
            value={global.linkSite}
            onValueChange={(value) =>
              patchGlobal({ linkSite: value as DiscordLinkSite })
            }
            options={DISCORD_LINK_SITES.map((site) => ({
              value: site,
              label: siteLabel(site),
            }))}
          />
          <ToggleRow
            label={linkSiteToggleLabel(global.linkSite, false)}
            help={t`Add a button that opens the title on the site above.`}
            value={global.showTitleLink}
            onChange={(showTitleLink) => patchGlobal({ showTitleLink })}
          />
          <ToggleRow
            label={linkSiteToggleLabel(global.linkSite, true)}
            help={t`Add a button that opens the episode that plays on the site above.`}
            value={global.showEpisodeLink}
            onChange={(showEpisodeLink) =>
              patchGlobal({ showEpisodeLink })
            }
          />
          <ToggleRow
            label={t`Show what you are listening to`}
            help={t`Share the track, artist and album art while music plays, with a Listen in AIOStreams button.`}
            value={global.musicPresence}
            onChange={(musicPresence) => patchGlobal({ musicPresence })}
          />
          {global.musicPresence && global.showWhenPaused && (
            <ToggleRow
              label={t`Hide music after pausing`}
              help={t`Clear the music presence a few seconds after pausing instead of leaving 'Paused' visible. It comes back when playback resumes.`}
              value={global.hideMusicWhenPaused}
              onChange={(hideMusicWhenPaused) =>
                patchGlobal({ hideMusicWhenPaused })
              }
            />
          )}
          <ToggleRow
            label={t`Watch party join button`}
            help={t`Add a Join button with your room link while you're in a watch party.`}
            value={global.showPartyJoin}
            onChange={(showPartyJoin) => patchGlobal({ showPartyJoin })}
          />
          <ToggleRow
            label={t`Wishlist note`}
            help={t`Add 'On your wishlist' to the card when the title you browse is in favourites.`}
            value={global.showWishlist}
            onChange={(showWishlist) => patchGlobal({ showWishlist })}
          />
          <p className="max-w-[70ch] text-sm text-[--muted]">
            <Trans>
              Activity from adult sources is never shown on Discord.
            </Trans>
          </p>
          {global.showBrowsing &&
            DISCORD_EVENTS.filter((event) => event !== 'playing').map(
              (event) => <DiscordEventSwitch key={event} event={event} />
            )}
        </>
      )}

      {playing && (
        <SettingsRow label={t`Status`} help={discordStatus(status)}>
          <Button
            intent="gray-outline"
            className="w-full rounded-full sm:w-auto"
            onClick={discord.check}
          >
            <Trans>Check now</Trans>
          </Button>
        </SettingsRow>
      )}
      <AddTitleDialog
        open={adding}
        onPick={addTitle}
        onClose={() => setAdding(false)}
      />
    </SettingsCard>
  );
}

function DiscordStatusRow({
  discord,
  status,
}: {
  discord: AppDiscord;
  status: DiscordStatus | null;
}) {
  const host = currentHost();
  return (
    <div className="flex flex-wrap items-center gap-2">
      {!host.discord && (
        <span className="text-sm text-[--muted]">
          <Trans>Discord presence is available in the desktop app.</Trans>
        </span>
      )}
      {host.discord && (
        <Button
          intent="gray-outline"
          className="w-full rounded-full sm:w-auto"
          onClick={discord.check}
        >
          {discordStatus(status)}
        </Button>
      )}
    </div>
  );
}
