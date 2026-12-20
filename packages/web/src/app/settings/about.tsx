import { useQuery } from '@tanstack/react-query';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { Button } from '@aiostreams/ui/button';
import { Switch } from '@aiostreams/ui/switch';
import { useSession } from '@/lib/jellyfin/session';
import { settings, useSetting } from '@/lib/settings';
import { chooseUsageStats, usageStatsOffered } from '@/lib/usage-stats';
import { usageStatsText } from '@/components/shell/usage-stats';
import { currentHost } from '@/lib/hosts';
import { useShellInfo, type ShellInfo } from '@/lib/hosts/shell';
import { appKind } from '@/lib/hosts/shell/bridge';
import { serverAddress } from '@/lib/jellyfin/servers';
import { useServerInfo } from '@/lib/jellyfin/server-info';
import { LicensesSetting } from './_components/licenses';
import { SettingsCard, SettingsRow } from './_components/settings-card';
import { DOCS_URL } from './_components/common';

const REPO_URL = 'https://github.com/Viren070/AIOStreams';

/** The desktop app's stable release, whose notes link each download. */
const DESKTOP_DOWNLOAD_URL = `${REPO_URL}/releases/tag/desktop`;

function appLabel(): string {
  switch (appKind()) {
    case 'android':
    case 'android-tv':
      return t`Android app`;
    case 'tizen':
      return t`Samsung TV app`;
    case 'webos':
      return t`LG TV app`;
    default:
      return t`Desktop app`;
  }
}

const links = () => [
  {
    name: t`Source code`,
    help: t`Where the app is made, and where to report a problem.`,
    url: REPO_URL,
  },
  {
    name: t`Documentation`,
    help: t`How to use the app and what each setting does.`,
    url: `${DOCS_URL}/apps`,
  },
];

export function AboutSection() {
  const { client } = useSession();
  const shell = useShellInfo();
  const { version } = useServerInfo();
  const info = useQuery({
    queryKey: ['jf-system-info', client.base],
    queryFn: () =>
      client.get<{ ServerName?: string; Version?: string }>(
        '/System/Info/Public'
      ),
    staleTime: 5 * 60_000,
  });
  const rows: [string, string | null | undefined][] = [
    [
      t`Server`,
      info.data?.ServerName &&
        (version
          ? `${info.data.ServerName} (${version})`
          : info.data.ServerName),
    ],
    [t`Address`, serverAddress(client.base)],
    [t`Jellyfin API`, info.data?.Version],
    [t`Web app`, __APP_COMMIT__],
    ...(shell
      ? ([
          [appLabel(), shell.app],
          ...(shell.player && !shell.mpv
            ? [[t`Player`, shell.player]]
            : [
                ['mpv', shell.mpv],
                ['FFmpeg', shell.ffmpeg],
              ]),
          ...(shell.engine ? [[t`Stream engine`, shell.engine]] : []),
        ] as [string, string | null][])
      : []),
  ];
  return (
    <>
      <SettingsCard>
        {rows.map(([label, value]) => (
          <SettingsRow key={label} label={label}>
            <span className="break-all text-sm text-[--muted]">
              {value || '…'}
            </span>
          </SettingsRow>
        ))}
        {currentHost().name === 'browser' && (
          <SettingsRow
            label={t`Desktop app`}
            help={t`This web app with a player of its own, which plays what a browser can't, on Windows, Mac and Linux.`}
          >
            <Button
              intent="gray-outline"
              className="w-full rounded-full sm:w-auto"
              onClick={() =>
                window.open(DESKTOP_DOWNLOAD_URL, '_blank', 'noopener')
              }
            >
              <Trans>Download</Trans>
            </Button>
          </SettingsRow>
        )}
        {links().map((link) => (
          <SettingsRow key={link.name} label={link.name} help={link.help}>
            <Button
              intent="gray-outline"
              className="w-full rounded-full sm:w-auto"
              onClick={() => window.open(link.url, '_blank', 'noopener')}
            >
              <Trans>Visit</Trans>
            </Button>
          </SettingsRow>
        ))}
      </SettingsCard>
      {usageStatsOffered() && <UsageStatsCard />}
      <SettingsCard
        name="credits"
        title={t({
          context: 'Projects the app is built on',
          message: 'Credits',
        })}
      >
        {credits(shell).map((credit) => (
          <SettingsRow key={credit.name} label={credit.name} help={credit.help}>
            <Button
              intent="gray-outline"
              className="w-full rounded-full sm:w-auto"
              onClick={() => window.open(credit.url, '_blank', 'noopener')}
            >
              <Trans>Visit</Trans>
            </Button>
          </SettingsRow>
        ))}
        <LicensesSetting />
      </SettingsCard>
    </>
  );
}

function UsageStatsCard() {
  const [on] = useSetting(settings.app.usageStats);
  return (
    <SettingsCard name="usage-stats" title={t`Usage statistics`} holds="local">
      <Switch
        side="right"
        label={t`Send usage statistics`}
        help={usageStatsText()}
        value={on}
        onValueChange={chooseUsageStats}
      />
    </SettingsCard>
  );
}

function credits(
  shell: ShellInfo | null
): { name: string; help: string; url: string }[] {
  return [
    {
      name: 'Seanime',
      help: t`The interface is built on its components.`,
      url: 'https://github.com/5rahim/seanime',
    },
    {
      name: 'Jellyfin',
      help: t`The API this app speaks.`,
      url: 'https://jellyfin.org',
    },
    ...(shell
      ? [
          { name: 'mpv', help: t`Plays the video.`, url: 'https://mpv.io' },
          {
            name: 'FFmpeg',
            help: t`Decodes what mpv plays.`,
            url: 'https://ffmpeg.org',
          },
        ]
      : []),
    ...(shell?.platform === 'macos'
      ? [
          {
            name: 'MPVKit',
            help: t`Its Metal and AVFoundation video outputs.`,
            url: 'https://github.com/edde746/MPVKit',
          },
        ]
      : []),
  ];
}
