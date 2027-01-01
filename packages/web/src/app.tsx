import React from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { RouterProvider } from '@tanstack/react-router';
import { useQueryClient } from '@tanstack/react-query';
import { t } from '@lingui/core/macro';
import { useLingui } from '@lingui/react';
import { ThemeProvider } from 'next-themes';
import { Toaster } from '@aiostreams/ui/toaster';
import { DirectionProvider } from '@aiostreams/ui/core/direction';
import { LoadingOverlay } from '@aiostreams/ui/loading-spinner';
import {
  asksWho,
  enterOn,
  pickerAccount,
  SessionProvider,
  useSessionPhase,
} from './lib/jellyfin/session';
import { useAeroSharing } from './lib/jellyfin/aero-sharing.js';
import { pickerServers, usePickerProfiles } from './lib/profiles';
import { webRouter } from './router';
import { SignInScreen, Unreachable, UserPicker } from './app/sign-in/page';
import { PageBackground } from './components/shell/layout';
import { apiBase, JellyfinClient } from './lib/jellyfin/client';
import { isShown, navigate, to } from './lib/paths';
import {
  NO_SERVER_INFO,
  ServerInfoProvider,
  useServerInfoQuery,
  useShareServerInfo,
} from './lib/jellyfin/server-info';
import {
  currentServer,
  enterServer,
  leaveServer,
  sameServer,
  savedServers,
  serverAddress,
  type SavedServer,
} from './lib/jellyfin/servers';
import { holdRemote, sendRemote } from './lib/remote/commands';
import { ServersPage } from './app/servers/page';
import { currentHost } from './lib/hosts';
import { isRtl } from './lib/i18n';
import { ShellSetup, shellHost, useShellLinks } from './lib/hosts/shell';
import { parseAppLink } from './lib/app-links';
import { playInPlace } from './lib/playback/session';
import { party } from './lib/party/party';
import { toast } from '@/lib/toast';
import {
  ConfirmationDialog,
  useConfirmationDialog,
} from '@aiostreams/ui/shared/confirmation-dialog';
import { ServerStyles, ThemeStyles } from './components/shell/theme-styles';
import { WindowControls } from './components/shell/window-controls';
import { InputSetup } from './components/shell/input-setup';
import { LinkCode } from './components/shell/link-code';
import { CrashReportDialog } from './components/shell/crash-report';
import { SplashEnd } from './lib/splash';

/** The web app served at the Jellyfin API's `/web`. */
export default function JellyfinWebApp() {
  React.useEffect(() => {
    const html = document.documentElement;
    document.body.classList.add('jellyfin-web');
    html.dataset.host = currentHost().name;
    html.toggleAttribute('data-keyboard-pans', !!currentHost().keyboardPans);
    return () => {
      document.body.classList.remove('jellyfin-web');
      delete html.dataset.host;
      html.removeAttribute('data-keyboard-pans');
    };
  }, []);
  useStableScrollbar();
  useNoFileDrops();
  const { i18n } = useLingui();
  const rtl = isRtl(i18n.locale);
  return (
    <DirectionProvider dir={rtl ? 'rtl' : 'ltr'}>
      <ThemeProvider attribute="class" defaultTheme="dark" forcedTheme="dark">
        <MotionConfig reducedMotion="user">
          <Toaster
            // It reads its props once.
            key={rtl ? 'rtl' : 'ltr'}
            dir={rtl ? 'rtl' : 'ltr'}
            swipeDirections={['top', rtl ? 'left' : 'right']}
            containerAriaLabel={t`Notifications`}
            offset={{ top: 'calc(24px + env(safe-area-inset-top))' }}
            mobileOffset={{ top: 'calc(16px + env(safe-area-inset-top))' }}
          />
          <PageBackground router={webRouter} />
          <ThemeStyles />
          <InputSetup router={webRouter} />
          {shellHost() && <ShellSetup />}
          {currentHost().window && <WindowControls />}
          {currentHost().noBrowser && <LinkCode />}
          {__STANDALONE__ ? <Standalone /> : <Served />}
        </MotionConfig>
      </ThemeProvider>
    </DirectionProvider>
  );
}

/**
 * Keeps the page's own scrollbar on every screen, since an embedded engine can
 * drop the gutter an overlay's scroll lock reserves, and a see-through page
 * shows the empty gutter as a strip of the video surface.
 */
function useStableScrollbar() {
  React.useEffect(() => {
    const html = document.documentElement;
    html.style.overflowY = 'scroll';
    return () => {
      html.style.overflowY = '';
    };
  }, []);
}

/** A file dropped where nothing takes it would replace the page. */
function useNoFileDrops() {
  React.useEffect(() => {
    const stop = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes('Files')) e.preventDefault();
    };
    window.addEventListener('dragover', stop);
    window.addEventListener('drop', stop);
    return () => {
      window.removeEventListener('dragover', stop);
      window.removeEventListener('drop', stop);
    };
  }, []);
}

function Served() {
  const base = React.useMemo(apiBase, []);
  return <Session base={base} />;
}

/** Picks a server first; changing server comes back here without a reload. */
function Standalone() {
  const queryClient = useQueryClient();
  const [base, setBase] = React.useState(currentServer);
  // Who's watching, asked across the saved servers.
  const [picking, setPicking] = React.useState(() => {
    const here = currentServer();
    return !!here && pickerServers(here).length > 0 && asksWho(here);
  });
  // A linked server fills in the add form; it never connects on its own.
  const [linked, setLinked] = React.useState<string | null>(null);
  const [asking, setAsking] = React.useState<string | null>(null);

  const choose = React.useCallback((server: SavedServer) => {
    enterServer(server);
    setLinked(null);
    setPicking(false);
    setBase(server.base);
  }, []);
  const leave = React.useCallback(() => {
    leaveServer();
    navigate(to.home, { replace: true });
    queryClient.clear();
    setPicking(false);
    setBase(null);
  }, [queryClient]);
  const openServer = React.useCallback(
    (server: SavedServer) => {
      if (server.base === base) return setPicking(false);
      leave();
      choose(server);
    },
    [base, choose, leave]
  );
  const askAll = React.useCallback(() => setPicking(true), []);

  const from = base ? serverAddress(base) : '';
  const adding = asking ? serverAddress(asking) : '';
  const confirmLeave = useConfirmationDialog({
    title: t`Add a server`,
    description: !asking
      ? undefined
      : base
        ? t`Leave ${from} to add ${adding}?`
        : t`Leave this server to add ${adding}?`,
    actionText: t`Continue`,
    onConfirm: () => {
      setLinked(asking);
      leave();
    },
  });
  const openConfirm = confirmLeave.open;
  const [switching, setSwitching] = React.useState<SavedServer | null>(null);
  const target = switching ? serverAddress(switching.base) : '';
  const confirmSwitch = useConfirmationDialog({
    title: t`Switch server`,
    description: switching
      ? t`Leave ${from} to open this on ${target}?`
      : undefined,
    actionText: t`Continue`,
    onConfirm: () => {
      if (!switching) return;
      leave();
      choose(switching);
    },
  });
  const openSwitch = confirmSwitch.open;
  useShellLinks((raw) => {
    const link = parseAppLink(raw);
    if (!link) return void toast.error(t`The app cannot open that link`);
    if (link.kind === 'route')
      return navigate(link.path, { replace: isShown(link.path) });
    if (link.kind === 'open') return playInPlace(link.path);
    if (link.kind === 'party') return party.hold(link.invite);
    if (link.kind === 'remote') {
      const { command, server } = link;
      if (!server || (base && sameServer(server, base)))
        return sendRemote(command);
      holdRemote(command, server);
      const saved = savedServers().find((s) => sameServer(s.base, server));
      if (saved && !base) return choose(saved);
      if (saved) {
        setSwitching(saved);
        return openSwitch();
      }
      if (!base) return setLinked(server);
      setAsking(server);
      return openConfirm();
    }
    if (!base) return setLinked(link.address);
    setAsking(link.address);
    openConfirm();
  });

  return (
    <>
      <AnimatePresence mode="wait">
        <motion.div
          key={picking && base ? 'picker' : (base ?? 'servers')}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
        >
          {picking && base ? (
            <ServerInfoProvider value={NO_SERVER_INFO}>
              <SharedPicker base={base} onOpen={openServer} onManage={leave} />
            </ServerInfoProvider>
          ) : base ? (
            <Session
              base={base}
              changeServer={leave}
              askAll={pickerServers(base).length > 0 ? askAll : undefined}
            />
          ) : (
            <ServerInfoProvider value={NO_SERVER_INFO}>
              <ServersPage key={linked} onChoose={choose} address={linked} />
              <SplashEnd />
            </ServerInfoProvider>
          )}
        </motion.div>
      </AnimatePresence>
      <ConfirmationDialog {...confirmLeave} />
      <ConfirmationDialog {...confirmSwitch} />
    </>
  );
}

function SharedPicker({
  base,
  onOpen,
  onManage,
}: {
  base: string;
  onOpen: (server: SavedServer) => void;
  onManage: () => void;
}) {
  const queryClient = useQueryClient();
  const profiles = usePickerProfiles(base);
  if (!profiles.some((p) => p.server.base === base)) return <LoadingOverlay />;
  return (
    <>
      <UserPicker
        users={profiles.flatMap((p) => (p.state === 'ready' ? p.users : []))}
        servers={profiles.flatMap((p) => (p.state === 'ready' ? [] : [p]))}
        onPick={async ({ user, server }, secret) => {
          if (await enterOn(server!.base, user.Id!, secret))
            queryClient.removeQueries({ queryKey: ['jf'] });
          onOpen(server!);
        }}
        onOpenServer={onOpen}
        links={[{ label: t`Manage servers`, onClick: onManage }]}
      />
      <SplashEnd />
    </>
  );
}

const pageRendered = () =>
  webRouter.state.status === 'idle' && !!webRouter.state.resolvedLocation;

function Session({
  base,
  changeServer: leave,
  askAll,
}: {
  base: string;
  changeServer?: () => void;
  askAll?: () => void;
}) {
  const { phase, signIn, signInWithQuickConnect, switchUser, signOut, retry } =
    useSessionPhase(base, askAll);
  const changeServer = leave ?? currentHost().selectServer;
  const { crashReports } = currentHost();

  React.useEffect(() => currentHost().start?.({ base }), [base]);

  const ready = phase.kind === 'ready' ? phase : null;
  const aero = useAeroSharing(ready?.client, ready?.user.Id ?? undefined);
  // Built anew in another language, as some text is written outside React.
  const { i18n } = useLingui();
  const anonymous = React.useMemo(() => new JellyfinClient(base), [base]);
  const infoQuery = useServerInfoQuery(
    phase.kind === 'ready' || phase.kind === 'picking'
      ? phase.client
      : anonymous
  );
  const branding = phase.kind === 'picking' ? phase.branding : undefined;
  const info = React.useMemo(
    () => ({ ...(infoQuery.data ?? NO_SERVER_INFO), ...branding }),
    [infoQuery.data, branding]
  );
  useShareServerInfo(info);
  React.useEffect(() => {
    document.title = info.name || 'AIOStreams';
  }, [info.name]);
  React.useEffect(() => {
    if (ready) currentHost().signedIn?.(ready.client);
  }, [ready]);

  const waiting =
    phase.kind === 'loading' ||
    (phase.kind === 'signed-out' && infoQuery.isLoading);
  let screen: React.ReactNode;
  switch (phase.kind) {
    case 'loading':
      screen = <LoadingOverlay />;
      break;
    case 'unreachable':
      screen = (
        <Unreachable
          address={serverAddress(base)}
          onRetry={retry}
          onChangeServer={changeServer}
        />
      );
      break;
    case 'signed-out':
      // The form asks for what this server takes, so it waits to know.
      screen = infoQuery.isLoading ? (
        <LoadingOverlay />
      ) : infoQuery.isError ? (
        <Unreachable
          address={serverAddress(base)}
          onRetry={() => void infoQuery.refetch()}
          onChangeServer={changeServer}
        />
      ) : (
        <SignInScreen
          client={anonymous}
          defaultUsername={
            info.features.configSignIn && !info.pinSignIn
              ? pickerAccount(base)
              : ''
          }
          onSignIn={signIn}
          onQuickConnect={signInWithQuickConnect}
          onChangeServer={changeServer}
        />
      );
      break;
    case 'picking':
      screen = (
        <UserPicker
          users={phase.users}
          onPick={(user, secret) => phase.choose(user.user.Id!, secret)}
          onChangeServer={changeServer}
        />
      );
      break;
    case 'ready':
      screen = (
        <SessionProvider
          client={phase.client}
          user={phase.user}
          switchUser={() => {
            const restore = aero.stop();
            return switchUser().catch((error) => {
              restore();
              throw error;
            });
          }}
          signOut={() => { aero.stop(); void signOut(); }}
          changeServer={changeServer ? () => { aero.stop(); changeServer(); } : undefined}
        >
          <RouterProvider router={webRouter} />
          {/* Inside a session, which its report is sent through. */}
          {crashReports && <CrashReportDialog reports={crashReports} />}
        </SessionProvider>
      );
      break;
  }

  return (
    <ServerInfoProvider value={info}>
      <ServerStyles />
      <AnimatePresence mode="wait">
        <motion.div
          key={`${ready ? `ready-${ready.user.Id}` : phase.kind}-${i18n.locale}`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
        >
          {screen}
          {!waiting && (
            <SplashEnd rendered={ready ? pageRendered : undefined} />
          )}
        </motion.div>
      </AnimatePresence>
      {crashReports && !ready && (
        <CrashReportDialog reports={crashReports} canSend={false} />
      )}
    </ServerInfoProvider>
  );
}
