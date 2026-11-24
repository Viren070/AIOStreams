import { createRoute, createRouter, redirect } from '@tanstack/react-router';
import { rootRoute } from './routes/root';
import { IndexPage } from './routes/index-page';
import { LoginPage, safeNext } from './routes/login-page';
import { DashboardLayout } from './routes/dashboard-layout';
import {
  DashboardHome,
  AnalyticsPage,
  LogsPage,
  SystemPage,
  SettingsPage,
  UsersPage,
  TasksPage,
  CachePage,
  BlocklistLayout,
  BlocklistSourcesPage,
  BlocklistEntriesPage,
  BlocklistPublishingPage,
  StreamsLayout,
  StreamsActivePage,
  StreamsHistoryPage,
  StreamsBandwidthPage,
  StreamsBansPage,
  UsenetLayout,
  UsenetLibraryPage,
  UsenetStatsPage,
  UsenetProvidersPage,
  MediaInfoPage,
  ReportsPage,
  TorrentsPage,
  CommunityLayout,
  CommunityPendingPage,
  CommunityPublishedPage,
  CommunityBlocksPage,
} from './routes/dashboard-pages';
import { SplashscreenPage } from './routes/splashscreen-page';
import { ConfigureRoute } from './routes/configure-route';
import { OAuthCallback } from './routes/oauth-callback';
import { PartyInvitePage } from './routes/party-invite-page';
import { sessionQuery, statusQuery } from './lib/queries';
import { queryClient } from './lib/query-client';
import type { StatusResponse } from '@aiostreams/core';

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  component: IndexPage,
});

const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/login',
  beforeLoad: async () => {
    const session = await queryClient
      .ensureQueryData(sessionQuery)
      .catch(() => null);
    if (session) {
      // Honour `?next=` so deeplinks (e.g. Stremio's configure intermediary
      // 302→/login?next=/stremio/<uuid>/<blob>/configure) round-trip back to
      // the originally requested page when the user is already logged in.
      // `safeNext` rejects anything that isn't a same-origin absolute path.
      const params = new URLSearchParams(window.location.search);
      const target = safeNext(params.get('next'));
      // Non-admin users trying to reach a dashboard route should see the
      // login form so they can sign in as a different (admin) account.
      if (!session.isAdmin && target.startsWith('/dashboard')) {
        return;
      }
      throw redirect({ href: target } as never);
    }
  },
  component: LoginPage,
});

const oauthGdriveRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/oauth/callback/gdrive',
  component: OAuthCallback,
});

const splashscreenRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/splashscreen',
  component: SplashscreenPage,
});

const partyInviteRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/party/join',
  component: PartyInvitePage,
});

// Auth gate for the configure routes: if the instance is protected, a valid
// session is required. Also pre-fetches status so the page renders immediately.
async function configureBeforeLoad({
  location,
}: {
  location: { href: string };
}) {
  const status = await queryClient
    .ensureQueryData(statusQuery)
    .catch(() => null);
  if ((status as StatusResponse | null)?.settings?.protected) {
    const session = await queryClient
      .ensureQueryData(sessionQuery)
      .catch(() => null);
    if (!session) {
      throw redirect({
        to: '/login',
        search: { next: location.href } as never,
      });
    }
  }
}

const stremioConfigureRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/stremio/configure',
  beforeLoad: configureBeforeLoad,
  component: ConfigureRoute,
});

const stremioConfigureAuthRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/stremio/$uuid/$encryptedPassword/configure',
  beforeLoad: configureBeforeLoad,
  component: ConfigureRoute,
});

const stremioConfigureVariantRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/stremio/$uuid/$encryptedPassword/v/$variantSelector/configure',
  beforeLoad: configureBeforeLoad,
  component: ConfigureRoute,
});

const dashboardRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/dashboard',
  beforeLoad: async ({ location }) => {
    const session = await queryClient
      .ensureQueryData(sessionQuery)
      .catch(() => null);
    if (!session) {
      throw redirect({
        to: '/login',
        search: { next: location.href } as never,
      });
    }
    if (!session.isAdmin) {
      throw redirect({
        to: '/login',
        search: { next: location.href, error: 'forbidden' } as never,
      });
    }
  },
  component: DashboardLayout,
});

const dashboardIndexRoute = createRoute({
  getParentRoute: () => dashboardRoute,
  path: '/',
  component: DashboardHome,
});

const dashboardAnalyticsRoute = createRoute({
  getParentRoute: () => dashboardRoute,
  path: 'analytics',
  component: AnalyticsPage,
});

const dashboardLogsRoute = createRoute({
  getParentRoute: () => dashboardRoute,
  path: 'logs',
  component: LogsPage,
});

const dashboardSystemRoute = createRoute({
  getParentRoute: () => dashboardRoute,
  path: 'system',
  component: SystemPage,
});

/** `field` is a transient deep-link target: the settings page scrolls to it,
 *  highlights it, then strips it from the URL. Every key is optional, so
 *  navigating to these routes without a search object stays valid. */
const optionalString = (value: unknown): string | undefined =>
  typeof value === 'string' && value ? value : undefined;

const dashboardSettingsRoute = createRoute({
  getParentRoute: () => dashboardRoute,
  path: 'settings',
  validateSearch: (
    search: Record<string, unknown>
  ): { tab?: string; field?: string } => ({
    tab: optionalString(search.tab),
    field: optionalString(search.field),
  }),
  component: SettingsPage,
});

const dashboardStreamsRoute = createRoute({
  getParentRoute: () => dashboardRoute,
  path: 'streams',
  component: StreamsLayout,
});

// `/dashboard/streams` → redirect to the default section.
const dashboardStreamsIndexRoute = createRoute({
  getParentRoute: () => dashboardStreamsRoute,
  path: '/',
  beforeLoad: () => {
    throw redirect({ to: '/dashboard/streams/active' });
  },
});

const dashboardStreamsActiveRoute = createRoute({
  getParentRoute: () => dashboardStreamsRoute,
  path: 'active',
  component: StreamsActivePage,
});

const dashboardStreamsHistoryRoute = createRoute({
  getParentRoute: () => dashboardStreamsRoute,
  path: 'history',
  component: StreamsHistoryPage,
});

const dashboardStreamsBandwidthRoute = createRoute({
  getParentRoute: () => dashboardStreamsRoute,
  path: 'bandwidth',
  component: StreamsBandwidthPage,
});

const dashboardStreamsBansRoute = createRoute({
  getParentRoute: () => dashboardStreamsRoute,
  path: 'bans',
  component: StreamsBansPage,
});

const dashboardCommunityRoute = createRoute({
  getParentRoute: () => dashboardRoute,
  path: 'community',
  component: CommunityLayout,
});

const dashboardCommunityIndexRoute = createRoute({
  getParentRoute: () => dashboardCommunityRoute,
  path: '/',
  beforeLoad: () => {
    throw redirect({ to: '/dashboard/community/pending' });
  },
});

const dashboardCommunityPendingRoute = createRoute({
  getParentRoute: () => dashboardCommunityRoute,
  path: 'pending',
  component: CommunityPendingPage,
});

const dashboardCommunityPublishedRoute = createRoute({
  getParentRoute: () => dashboardCommunityRoute,
  path: 'published',
  component: CommunityPublishedPage,
});

const dashboardCommunityBlocksRoute = createRoute({
  getParentRoute: () => dashboardCommunityRoute,
  path: 'blocks',
  component: CommunityBlocksPage,
});

const dashboardUsersRoute = createRoute({
  getParentRoute: () => dashboardRoute,
  path: 'users',
  component: UsersPage,
});

const dashboardTasksRoute = createRoute({
  getParentRoute: () => dashboardRoute,
  path: 'tasks',
  component: TasksPage,
});

const dashboardCacheRoute = createRoute({
  getParentRoute: () => dashboardRoute,
  path: 'cache',
  component: CachePage,
});

const dashboardBlocklistRoute = createRoute({
  getParentRoute: () => dashboardRoute,
  path: 'blocklist',
  component: BlocklistLayout,
});

const dashboardBlocklistIndexRoute = createRoute({
  getParentRoute: () => dashboardBlocklistRoute,
  path: '/',
  beforeLoad: () => {
    throw redirect({ to: '/dashboard/blocklist/sources' });
  },
});

const dashboardBlocklistSourcesRoute = createRoute({
  getParentRoute: () => dashboardBlocklistRoute,
  path: 'sources',
  component: BlocklistSourcesPage,
});

const dashboardBlocklistEntriesRoute = createRoute({
  getParentRoute: () => dashboardBlocklistRoute,
  path: 'entries',
  component: BlocklistEntriesPage,
});

const dashboardBlocklistPublishingRoute = createRoute({
  getParentRoute: () => dashboardBlocklistRoute,
  path: 'publishing',
  component: BlocklistPublishingPage,
});

const dashboardUsenetRoute = createRoute({
  getParentRoute: () => dashboardRoute,
  path: 'usenet',
  component: UsenetLayout,
});

// `/dashboard/usenet` → redirect to the default section.
const dashboardUsenetIndexRoute = createRoute({
  getParentRoute: () => dashboardUsenetRoute,
  path: '/',
  beforeLoad: () => {
    throw redirect({ to: '/dashboard/usenet/library' });
  },
});

const dashboardUsenetLibraryRoute = createRoute({
  getParentRoute: () => dashboardUsenetRoute,
  path: 'library',
  component: UsenetLibraryPage,
});

// `?nzb=<hash>` narrows the files to one NZB, as the usenet library links it.
const dashboardMediaInfoRoute = createRoute({
  getParentRoute: () => dashboardRoute,
  path: 'media-info',
  validateSearch: (search: Record<string, unknown>): { nzb?: string } => ({
    nzb: optionalString(search.nzb),
  }),
  component: MediaInfoPage,
});

const dashboardReportsRoute = createRoute({
  getParentRoute: () => dashboardRoute,
  path: 'reports',
  component: ReportsPage,
});

const dashboardTorrentsRoute = createRoute({
  getParentRoute: () => dashboardRoute,
  path: 'torrents',
  component: TorrentsPage,
});

const dashboardUsenetStatsRoute = createRoute({
  getParentRoute: () => dashboardUsenetRoute,
  path: 'stats',
  component: UsenetStatsPage,
});

// Provider accounts keep their own page: the editor is a substantial thing in
// its own right (add / test / speed-test / order), not a settings field.
const dashboardUsenetProvidersRoute = createRoute({
  getParentRoute: () => dashboardUsenetRoute,
  path: 'providers',
  component: UsenetProvidersPage,
});

const routeTree = rootRoute.addChildren([
  indexRoute,
  stremioConfigureRoute,
  stremioConfigureAuthRoute,
  stremioConfigureVariantRoute,
  loginRoute,
  oauthGdriveRoute,
  splashscreenRoute,
  partyInviteRoute,
  dashboardRoute.addChildren([
    dashboardIndexRoute,
    dashboardAnalyticsRoute,
    dashboardLogsRoute,
    dashboardSystemRoute,
    dashboardSettingsRoute,
    dashboardUsersRoute,
    dashboardTasksRoute,
    dashboardCacheRoute,
    dashboardStreamsRoute.addChildren([
      dashboardStreamsIndexRoute,
      dashboardStreamsActiveRoute,
      dashboardStreamsHistoryRoute,
      dashboardStreamsBandwidthRoute,
      dashboardStreamsBansRoute,
    ]),
    dashboardBlocklistRoute.addChildren([
      dashboardBlocklistIndexRoute,
      dashboardBlocklistSourcesRoute,
      dashboardBlocklistEntriesRoute,
      dashboardBlocklistPublishingRoute,
    ]),
    dashboardUsenetRoute.addChildren([
      dashboardUsenetIndexRoute,
      dashboardUsenetLibraryRoute,
      dashboardUsenetStatsRoute,
      dashboardUsenetProvidersRoute,
    ]),
    dashboardMediaInfoRoute,
    dashboardReportsRoute,
    dashboardTorrentsRoute,
    dashboardCommunityRoute.addChildren([
      dashboardCommunityIndexRoute,
      dashboardCommunityPendingRoute,
      dashboardCommunityPublishedRoute,
      dashboardCommunityBlocksRoute,
    ]),
  ]),
]);

export const router = createRouter({
  routeTree,
  context: { queryClient },
  trailingSlash: 'never',
  defaultPreload: 'intent',
});

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
