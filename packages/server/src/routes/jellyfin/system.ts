import { Router, type Request } from 'express';
import {
  appReportsForward,
  config as appConfig,
  isConfigUuid,
  isEncrypted,
  JellyfinRepository,
  serverId as instanceServerId,
} from '@aiostreams/core';
import {
  jf,
  jfOptional,
  param,
  qs,
  requestOrigin,
  resolveConfig,
} from './context.js';
import { relayMode } from '../../party/mode.js';
import { prefsScope } from './preferences.js';

const router: Router = Router({ mergeParams: true });

export const JELLYFIN_PRODUCT_NAME = 'Jellyfin Server';

export function serverName(): string {
  return appConfig.branding.addonName || 'AIOStreams';
}

/**
 * The extensions this server implements, each with its version, so a client
 * checks for the one it needs rather than for AIOStreams.
 */
const FEATURES = {
  /** Sign-in with a configuration's UUID or alias. */
  configSignIn: 1,
  /** `POST /AIOStreams/Reports`, while `aiostreams.reports` says the server keeps them. */
  reports: 1,
  /** `/AIOStreams/Users` and `/AIOStreams/Token`. */
  users: 1,
  /** `/AIOStreams/History`, its `Clear` and `Export`, and `/AIOStreams/Activity`. */
  history: 1,
  /** `/AIOStreams/PlayedUpTo/{id}`. */
  playedUpTo: 1,
  /** A series rated `Likes=false` is dropped. */
  dropped: 1,
  /** `Refresh` in a PlaybackInfo body runs the addons again. */
  refreshVersions: 1,
  /** Every version carries the `aiostreams` object with its own `id`. */
  versions: 1,
  /** A library that needs a genre picked says so, as `aiostreams.genreRequired`. */
  genreRequired: 1,
  /** A filler or recap episode says so, as `aiostreams.filler` or `aiostreams.recap`. */
  fillers: 1,
  /** SyncPlay, and a watch party relay at `/party/v1`; `aiostreams.parties` says who it admits. */
  parties: 1,
  /** CORS lets the `X-AIOStreams-*` headers through. */
  clientHints: 1,
  /** `POST /AIOStreams/Segments/{id}`, for a user whose `aiostreams.submitSegments` is set. */
  segmentSubmissions: 1,
} as const;

export async function publicInfo(req: Request) {
  const addressed = addressedConfig(req);
  const config = await configOf(req);
  return {
    LocalAddress: `${requestOrigin(req)}${req.baseUrl}`.replace(/\/$/, ''),
    ServerName: config?.addonName || serverName(),
    // Jellyfin has no field for a logo; clients ignore what they don't know.
    aiostreams: {
      // The instance's own logo when unset, as the Stremio manifest falls back too.
      logo: config?.addonLogo || `${requestOrigin(req)}/logo.png`,
      configureUrl: addressed
        ? `${requestOrigin(req)}/stremio/${addressed.uuid}/${addressed.encryptedPassword}/configure`
        : `${requestOrigin(req)}/stremio/configure`,
      pinSignIn: appConfig.jellyfin.pinSignIn && !!mountOf(req),
      /** A user's own sign-in address, which signs in that user alone. */
      personal: !!req.jfMount?.profile,
      features: FEATURES,
      // Not Branding's CustomCss, which stock clients apply too.
      css: appConfig.branding.appCustomCss || null,
      community: appConfig.community.url,
      reports:
        appConfig.appReports.accept === 'off'
          ? null
          : { forward: appReportsForward() },
      parties: {
        relay: relayMode(),
        defaultRelay:
          relayMode() === 'off' ? appConfig.party.defaultRelay : null,
      },
      version: {
        tag: appConfig.bootstrap.tag,
        channel: appConfig.bootstrap.channel,
        commit: appConfig.bootstrap.gitCommit,
      },
    },
    Version: appConfig.jellyfin.version,
    ProductName: JELLYFIN_PRODUCT_NAME,
    OperatingSystem: '',
    Id: instanceServerId(),
    StartupWizardCompleted: true,
  };
}

router.get('/System/Info/Public', async (req, res) => {
  res.json(await publicInfo(req));
});

router.get(
  '/System/Info',
  jf(async (req, res) => {
    res.json({
      ...(await publicInfo(req)),
      SystemArchitecture: 'X64',
      OperatingSystemDisplayName: '',
      HasPendingRestart: false,
      IsShuttingDown: false,
      SupportsLibraryMonitor: false,
      WebSocketPortNumber: appConfig.bootstrap.port,
      CompletedInstallations: [],
      CanSelfRestart: true,
      CanLaunchWebBrowser: false,
      ProgramDataPath: '/config',
      WebPath: '/web',
      ItemsByNamePath: '/config/metadata',
      CachePath: '/cache',
      LogPath: '/config/log',
      InternalMetadataPath: '/config/metadata',
      TranscodingTempPath: '/cache/transcodes',
      CastReceiverApplications: [],
      HasUpdateAvailable: false,
      EncoderLocation: 'System',
      PackageName: 'aiostreams',
    });
  })
);

router.all('/System/Ping', (_req, res) => {
  res.json(JELLYFIN_PRODUCT_NAME);
});

router.get('/System/Endpoint', (_req, res) => {
  res.json({ IsLocal: false, IsInNetwork: false });
});

router.get(
  '/System/Configuration',
  jf(async (_req, res) => {
    res.json({
      EnableMetrics: false,
      ServerName: serverName(),
      PreferredMetadataLanguage: 'en',
      MetadataCountryCode: 'US',
      EnableCaseSensitiveItemIds: true,
      EnableFolderView: false,
      EnableGroupingIntoCollections: false,
      DisplaySpecialsWithinSeasons: true,
      UICulture: 'en-US',
      SaveMetadataHidden: false,
      ContentTypes: [],
      RemoteClientBitrateLimit: 0,
      EnableSlowResponseWarning: false,
      LibraryScanFanoutConcurrency: 0,
      LibraryMetadataRefreshConcurrency: 0,
      PluginRepositories: [],
      CorsHosts: ['*'],
      IsStartupWizardCompleted: true,
      EnableLegacyAuthorization: true,
    });
  })
);

router.get('/Branding/Configuration', (_req, res) => {
  res.json({
    LoginDisclaimer: `Sign in with your ${serverName()} configuration UUID or alias and its password, or approve a Quick Connect code from the configuration page.`,
    CustomCss: '',
    SplashscreenEnabled: false,
  });
});
router.get(['/Branding/Css', '/Branding/Css.css'], (_req, res) => {
  res.type('text/css').send('');
});

router.get('/Localization/Cultures', (_req, res) => {
  res.json([
    {
      Name: 'English',
      DisplayName: 'English',
      TwoLetterISOLanguageName: 'en',
      ThreeLetterISOLanguageName: 'eng',
      ThreeLetterISOLanguageNames: ['eng'],
    },
  ]);
});
router.get('/Localization/Countries', (_req, res) => {
  res.json([
    {
      Name: 'US',
      DisplayName: 'United States',
      TwoLetterISORegionName: 'US',
      ThreeLetterISORegionName: 'USA',
    },
  ]);
});
router.get('/Localization/Options', (_req, res) => {
  res.json([{ Name: 'English (United States)', Value: 'en-US' }]);
});
router.get('/Localization/ParentalRatings', (_req, res) => {
  res.json([]);
});

/* Clients read these keys unguarded, so every one has to be present. */
const DEFAULT_DISPLAY_PREFS = (id: string, client: string) => ({
  Id: id,
  ViewType: null,
  SortBy: 'SortName',
  IndexBy: null,
  RememberIndexing: false,
  PrimaryImageHeight: 250,
  PrimaryImageWidth: 250,
  CustomPrefs: {
    chromecastVersion: 'stable',
    skipForwardLength: '30000',
    skipBackLength: '10000',
    enableNextVideoInfoOverlay: 'true',
    tvhome: null,
    dashboardTheme: null,
  },
  ScrollDirection: 'Horizontal',
  ShowBackdrop: true,
  RememberSorting: false,
  SortOrder: 'Ascending',
  ShowSidebar: false,
  Client: client,
});

router.get(
  '/DisplayPreferences/:id',
  jf(async (req, res, ctx) => {
    const client = qs(req, 'client') || 'emby';
    const id = param(req, 'id');
    const stored = await JellyfinRepository.getDisplayPrefs(
      prefsScope(ctx, qs(req, 'userId'), false)!,
      id,
      client
    );
    const defaults = DEFAULT_DISPLAY_PREFS(id, client);
    res.json({
      ...defaults,
      ...(stored ?? {}),
      CustomPrefs: {
        ...defaults.CustomPrefs,
        ...((stored?.CustomPrefs as object) ?? {}),
      },
    });
  })
);
router.post(
  '/DisplayPreferences/:id',
  jf(async (req, res, ctx) => {
    const client = qs(req, 'client') || 'emby';
    const body =
      req.body && typeof req.body === 'object'
        ? (req.body as Record<string, unknown>)
        : {};
    const scope = prefsScope(ctx, qs(req, 'userId'), true);
    if (!scope) {
      res.status(403).json({ Message: 'Only the owner sets these' });
      return;
    }
    await JellyfinRepository.setDisplayPrefs(
      scope,
      param(req, 'id'),
      client,
      body
    );
    res.status(204).end();
  })
);

router.get('/Startup/{*rest}', (_req, res) => {
  res.json({});
});
router.post('/Startup/{*rest}', (_req, res) => {
  res.status(204).end();
});

/** The configuration named in the address itself, not one an alias resolves to. */
function addressedConfig(req: Request) {
  const p = req.params as Record<string, string | undefined>;
  return p.uuid &&
    p.encryptedPassword &&
    isConfigUuid(p.uuid) &&
    isEncrypted(p.encryptedPassword)
    ? { uuid: p.uuid, encryptedPassword: p.encryptedPassword }
    : null;
}

/** A picker address's configuration, before or after `jellyfinContext` ran. */
function mountOf(req: Request) {
  return req.jfMount ?? addressedConfig(req);
}

/** The signed-in configuration, else the one a picker address names. */
async function configOf(req: Request) {
  if (req.jf) return req.jf.userData;
  const mount = mountOf(req);
  return mount
    ? resolveConfig(mount.uuid, mount.encryptedPassword).catch(() => null)
    : null;
}

/** The web app's name: its configuration's addon name on a picker address. */
export async function webAppName(req: Request): Promise<string> {
  return (await configOf(req))?.addonName || serverName();
}

const WEB_APP_COLOUR = '#070707';
const WEB_APP_ICONS = [192, 512].flatMap((size) =>
  ['any', 'maskable'].map((purpose) => ({
    src: `/web-app-manifest-${size}x${size}.png`,
    sizes: `${size}x${size}`,
    type: 'image/png',
    purpose,
  }))
);

router.get(
  '/web/manifest.json',
  jfOptional(async (req, res) => {
    const name = await webAppName(req);
    res.type('application/manifest+json').send(
      JSON.stringify({
        name,
        short_name: name,
        start_url: './',
        scope: './',
        display: 'standalone',
        background_color: WEB_APP_COLOUR,
        theme_color: WEB_APP_COLOUR,
        icons: WEB_APP_ICONS,
      })
    );
  })
);

export default router;
