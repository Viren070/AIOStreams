import React from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { configSessionToken, hasConfigSessionCookie } from './config-session';
import { ConnectionError, JellyfinClient, JellyfinError } from './client';
import {
  includesViewer,
  loadPickerUsers,
  loadStoredViewer,
} from './session-auth';
import { currentHost } from '@/lib/hosts';
import {
  clearCredentials,
  readCredentials,
  saveCredentials,
  signedOut,
} from './credentials';
import { storage } from '@/lib/storage';
import { settings, syncPreferences } from '@/lib/settings';
import { useLatest } from '@/hooks/use-latest';
import { forgetSavedUser, forgetUser, savedUser, saveUser } from '@/lib/cache';
import { watchServer } from './connection';
import { isLaunchHash, launchAfterAuth } from '@/lib/launch';
import { startOver } from '@/lib/paths';
import { startPath } from '@/lib/start-page';
import type {
  AiostreamsUser,
  AuthenticationResult,
  Branding,
  PickableUser,
  UserDto,
} from './types';

interface SessionValue {
  client: JellyfinClient;
  user: UserDto;
  verifyLaunch(): boolean;
  /** A client acting as another user of the configuration. */
  clientFor(userId: string): Promise<JellyfinClient>;
  switchUser(): void;
  signOut(reason?: 'expired'): void;
  /** Only in the standalone build. */
  changeServer?: () => void;
}

const SessionContext = React.createContext<SessionValue | null>(null);

export function useSession(): SessionValue {
  const value = React.useContext(SessionContext);
  if (!value) throw new Error('useSession must be used within a session');
  return value;
}

export type SessionPhase =
  | { kind: 'loading' }
  | { kind: 'signed-out' }
  /** Signed in, but the server did not answer; nothing is forgotten. */
  | { kind: 'unreachable' }
  /** The profile picker needs fresh prompt state after the configuration PIN. */
  | {
      kind: 'config-pin' | 'picking';
      /** Whatever can already speak for the configuration, for its branding. */
      client: JellyfinClient;
      branding?: Branding;
      users: PickableUser[];
      choose(userId: string, secret?: string): Promise<void>;
    }
  | {
      kind: 'ready';
      client: JellyfinClient;
      user: UserDto;
      launchVerified: boolean;
    };

const lastUserKey = (base: string) => `aiostreams-web-last-user:${base}`;
/**
 * The user who left for the picker here. Until then a user with a PIN stays
 * unlocked; after, they need it to come back, even once the app restarts.
 */
const leftKey = (base: string) => `aiostreams-web-left-user:${base}`;
/** Picked on the shared picker, so its launch doesn't ask again. */
const pickedKey = (base: string) => `aiostreams-web-picked-user:${base}`;
const AWAY_MS = 30 * 60_000;

function isHostedLaunch(): boolean {
  return !__STANDALONE__ && isLaunchHash(location.hash);
}

function entryPath(): string {
  return __STANDALONE__
    ? startPath()
    : launchAfterAuth(location.hash, startPath());
}

export function asksWho(base: string): boolean {
  const stored = readCredentials(base);
  if (!stored) return false;
  if (storage.get<string>(leftKey(base)) === stored.userId) return true;
  return (
    storage.get<string>(pickedKey(base)) !== stored.userId &&
    settings.account.askWho.read()
  );
}

/** Who carries on without their PIN: the last user, unless they left for the picker. */
export function stayingUser(base: string): string | null {
  const stored = readCredentials(base);
  return stored && storage.get<string>(leftKey(base)) !== stored.userId
    ? stored.userId
    : null;
}

/** Through the session this device already has on that server; true when it switched user. */
export async function enterOn(
  base: string,
  userId: string,
  secret?: string
): Promise<boolean> {
  const stored = readCredentials(base);
  if (!stored) throw new Error('Not signed in there');
  if (stored.userId !== userId || secret) {
    const auth = await new JellyfinClient(
      base,
      stored.token
    ).post<AuthenticationResult>('/AIOStreams/Token', {
      UserId: userId,
      ...(secret ? { Pw: secret } : {}),
    });
    saveCredentials(base, {
      serverId: auth.ServerId ?? '',
      token: auth.AccessToken!,
      userId,
    });
    saveUser(base, auth.User!);
  }
  storage.set(lastUserKey(base), userId);
  storage.remove(leftKey(base));
  storage.set(pickedKey(base), userId);
  return stored.userId !== userId;
}

/** Ends the token on the server and forgets the sign-in here. */
export function endSession(
  base: string,
  token: string | null,
  reason?: 'expired'
): void {
  if (token) {
    void new JellyfinClient(base, token)
      .post('/Sessions/Logout')
      .catch(() => undefined);
  }
  forgetUser(base, readCredentials(base)?.userId);
  clearCredentials(base, reason);
  storage.remove(lastUserKey(base));
  storage.remove(leftKey(base));
  currentHost().watchNext?.show({ rows: [], items: [] });
}

/** The configuration page's hand-off, which asks first when the account has a PIN. */
type WebTokenResult =
  | AuthenticationResult
  | {
      needsPin: true;
      User: UserDto;
      avatar: string | null;
      branding: Branding;
    };

// Check which session owns a token exchange before applying its result or error.
function tokenResult(request: Promise<AuthenticationResult>) {
  return request.then(
    (auth) => ({ auth }),
    (error: unknown) => ({ error })
  );
}

interface ConfigurationEntry {
  expectedToken?: string;
  preferredUser?: string;
  primaryAfterPin?: boolean;
}

/** The uuid or `/u/<alias>` a picker address names, as a sign-in takes it. */
export function pickerAccount(base: string): string {
  const parts = new URL(base).pathname.split('/').filter(Boolean);
  if (parts.length < 3) return '';
  const kind = parts[1].toLowerCase();
  // A user's own address names no account.
  if (kind === 'p') return '';
  return kind === 'u' ? decodeURIComponent(parts[2]).toLowerCase() : parts[1];
}

/**
 * Signs in the way jellyfin-web does, then lets a configuration with several
 * users pick one. With `askAll`, switching and coming back ask on the shared
 * picker instead.
 */
export function useSessionPhase(base: string, askAll?: () => void) {
  const queryClient = useQueryClient();
  const [phase, setPhase] = React.useState<SessionPhase>({ kind: 'loading' });
  React.useEffect(() => watchServer(base), [base]);
  const askShared = React.useCallback(async () => {
    await startOver(startPath());
    askAll?.();
  }, [askAll]);

  const adopt = React.useCallback(
    (
      proof: JellyfinClient,
      auth: AuthenticationResult,
      expectedUser = auth.User?.Id,
      pickerVerified = true
    ) => {
      const verified =
        !!auth.AccessToken && !!expectedUser && auth.User?.Id === expectedUser;
      if (isHostedLaunch() && !verified) {
        setPhase({ kind: 'signed-out' });
        return;
      }
      const user = auth.User!;
      saveCredentials(base, {
        serverId: auth.ServerId ?? '',
        token: auth.AccessToken!,
        userId: user.Id!,
      });
      storage.set(lastUserKey(base), user.Id);
      storage.remove(leftKey(base));
      saveUser(base, user);
      setPhase({
        kind: 'ready',
        client: proof.withToken(auth.AccessToken!),
        user,
        launchVerified: verified && pickerVerified,
      });
    },
    [base]
  );

  const switchTo = React.useCallback(
    async (
      proof: JellyfinClient,
      userId: string,
      secret?: string,
      pickerVerified = true,
      isCurrent?: () => boolean
    ) => {
      const result = await tokenResult(
        proof.post<AuthenticationResult>('/AIOStreams/Token', {
          UserId: userId,
          ...(secret ? { Pw: secret } : {}),
        })
      );
      if (isCurrent && !isCurrent()) return;
      if ('error' in result) throw result.error;
      queryClient.removeQueries({ queryKey: ['jf'] });
      adopt(proof, result.auth, userId, pickerVerified);
    },
    [adopt, queryClient]
  );

  /**
   * `stay`, still signed in here, carries on without a PIN. Reset history to
   * the destination before the profile picker takes the router off screen.
   */
  const pick = React.useCallback(
    async (
      proof: JellyfinClient,
      users: PickableUser[],
      stay?: {
        user: UserDto;
        auth?: AuthenticationResult;
        launchVerified: boolean;
      },
      path = startPath(),
      isCurrent?: () => boolean
    ) => {
      // Before the session's router unmounts: mounted again, it doesn't load a place it moved to meanwhile.
      await startOver(path);
      if (isCurrent && !isCurrent()) return;
      setPhase({
        kind: 'picking',
        client: proof,
        users: users.map((u) =>
          stay && u.user.Id === stay.user.Id ? { ...u, needs: null } : u
        ),
        choose: async (id, secret) => {
          if (isCurrent && !isCurrent()) return;
          if (!stay || id !== stay.user.Id)
            return switchTo(proof, id, secret, true, isCurrent);
          if (stay.auth)
            return adopt(proof, stay.auth, id, stay.launchVerified);
          setPhase({
            kind: 'ready',
            client: proof,
            user: stay.user,
            launchVerified: stay.launchVerified,
          });
        },
      });
    },
    [adopt, switchTo]
  );

  /** Who to pick from as the app opens, or null to carry on as before. */
  const askWho = React.useCallback(async (proof: JellyfinClient) => {
    if (!settings.account.askWho.read()) return null;
    const users = await loadPickerUsers(proof).catch(() => null);
    return users && users.length > 1 ? users : null;
  }, []);

  // Retry the profile lookup with the sign-in that already succeeded.
  const pendingEntry = React.useRef<{
    proof: JellyfinClient;
    auth: AuthenticationResult;
    configuration?: ConfigurationEntry;
    isCurrent: () => boolean;
  } | null>(null);

  /** Takes the only user or the last one used, and asks otherwise. */
  const enter = React.useCallback(
    async (
      proof: JellyfinClient,
      signedIn: AuthenticationResult,
      configuration: ConfigurationEntry | undefined,
      isCurrent: () => boolean
    ) => {
      const preferredUser = configuration?.preferredUser;
      const viewerId = signedIn.User?.Id;
      if (isHostedLaunch() && (!viewerId || !signedIn.AccessToken)) {
        setPhase({ kind: 'signed-out' });
        return;
      }
      const picker = await loadPickerUsers(proof).then(
        (users) => ({ users }),
        (error: unknown) => ({ error })
      );
      if (!isCurrent()) return;
      const launch = isHostedLaunch() || !!preferredUser;
      if ('error' in picker) {
        if ((launch || configuration) && isTransientAuthError(picker.error)) {
          pendingEntry.current = {
            proof,
            auth: signedIn,
            configuration,
            isCurrent,
          };
          setPhase({ kind: 'unreachable' });
          return;
        }
        // Ordinary navigation supports servers with no profile picker.
        if (!launch && !(picker.error instanceof JellyfinError))
          throw picker.error;
      }
      const users = 'users' in picker ? picker.users : null;
      const pickerVerified = !!viewerId && includesViewer(users, viewerId);
      if (!users || (launch && !pickerVerified)) {
        if (!launch) return adopt(proof, signedIn, viewerId, false);
        setPhase({ kind: 'signed-out' });
        return;
      }
      const last = storage.get<string>(lastUserKey(base));
      const target =
        preferredUser || configuration?.primaryAfterPin
          ? users.find((u) => u.user.Id === (preferredUser ?? viewerId))
          : users.length === 1
            ? users[0]
            : users.find((u) => u.user.Id === last);
      if (preferredUser && !target) {
        setPhase({ kind: 'signed-out' });
        return;
      }
      const left =
        preferredUser && storage.get<string>(leftKey(base)) === preferredUser;
      const stay =
        !left && target && target.user.Id === viewerId
          ? signedIn.User
          : undefined;
      const ask = left || (settings.account.askWho.read() && users.length > 1);
      if (stay && !(launch && ask)) {
        adopt(proof, signedIn, viewerId, pickerVerified && !ask);
      } else if (!target || target.needs || ask) {
        await pick(
          proof,
          users,
          stay && {
            user: stay,
            auth: signedIn,
            launchVerified: pickerVerified,
          },
          entryPath(),
          isCurrent
        );
      } else {
        await switchTo(
          proof,
          target.user.Id!,
          undefined,
          pickerVerified,
          isCurrent
        );
      }
    },
    [adopt, base, pick, switchTo]
  );

  const [attempt, setAttempt] = React.useState(0);
  const checkingViewer = React.useRef(false);
  const activePhase = useLatest(phase);
  const retry = React.useCallback(() => {
    activePhase.current = { kind: 'loading' };
    setPhase(activePhase.current);
    setAttempt((n) => n + 1);
  }, [activePhase]);
  const verifyLaunch = React.useCallback(() => {
    // An outgoing page can remain mounted during the transition to the picker.
    if (phase.kind !== 'ready' || phase !== activePhase.current) return false;
    if (phase.launchVerified) return true;
    if (isHostedLaunch() && !checkingViewer.current) retry();
    return false;
  }, [phase, activePhase, retry]);

  React.useEffect(() => {
    let cancelled = false;
    checkingViewer.current = true;
    const anonymous = new JellyfinClient(base);
    // A profile check can span a PIN prompt or retry. Prefer any newer sign-in.
    const stillCurrent = (expectedToken?: string) => {
      if (cancelled) return false;
      if (
        readCredentials(base)?.token === expectedToken &&
        (expectedToken || !signedOut(base))
      )
        return true;
      retry();
      return false;
    };
    const run = async () => {
      const pending = pendingEntry.current;
      pendingEntry.current = null;
      if (pending?.proof.base === base) {
        const { configuration } = pending;
        const isCurrent = configuration
          ? () => stillCurrent(configuration.expectedToken)
          : pending.isCurrent;
        if (!isCurrent()) return;
        return enter(pending.proof, pending.auth, configuration, isCurrent);
      }
      let preferredUser: string | undefined;
      const stored = readCredentials(base);
      if (stored) {
        const client = anonymous.withToken(stored.token);
        // Opens with the saved user at once; the server's answer replaces it.
        const saved = savedUser(base, stored.userId);
        const left = storage.get<string>(leftKey(base)) === stored.userId;
        const requiresProfileCheck = () =>
          isHostedLaunch() || (!__STANDALONE__ && left);
        const mayAsk = asksWho(base);
        storage.remove(pickedKey(base));
        if (saved && !mayAsk && !isLaunchHash(location.hash))
          setPhase({
            kind: 'ready',
            client,
            user: saved,
            launchVerified: false,
          });
        const viewer = await loadStoredViewer(client, stored.userId, {
          ask: mayAsk,
          launch: requiresProfileCheck,
        });
        const isCurrent = () => stillCurrent(stored.token);
        if (!isCurrent()) return;
        if (viewer.kind === 'confirmed') {
          const { user, users, launchVerified } = viewer;
          saveUser(base, user);
          if (users && (left || users.length > 1)) {
            return pick(
              client,
              users,
              left ? undefined : { user, launchVerified },
              entryPath(),
              isCurrent
            );
          }
          setPhase((current) =>
            current.kind === 'ready' &&
            current.client === client &&
            current.launchVerified === launchVerified &&
            JSON.stringify(current.user) === JSON.stringify(user)
              ? current
              : { kind: 'ready', client, user, launchVerified }
          );
          return;
        }
        const expired = viewer.kind === 'error' && isUnauthorized(viewer.error);
        if (requiresProfileCheck() && !expired) {
          if (viewer.kind === 'error' && isTransientAuthError(viewer.error)) {
            setPhase({ kind: 'unreachable' });
          } else {
            endSession(base, null);
            setPhase({ kind: 'signed-out' });
          }
          return;
        }
        if (!expired) {
          // Ordinary navigation can still open with the last user offline.
          setPhase((current) =>
            current.kind === 'ready'
              ? current
              : saved
                ? { kind: 'ready', client, user: saved, launchVerified: false }
                : { kind: 'unreachable' }
          );
          return;
        }
        if (requiresProfileCheck()) {
          // Use the cookie as proof to recover this profile, even if it signs in as the owner.
          preferredUser = stored.userId;
          forgetUser(base, stored.userId);
          clearCredentials(base, 'expired');
          setPhase({ kind: 'loading' });
          queryClient.removeQueries({ queryKey: ['jf'] });
        } else {
          forgetSavedUser(base);
          await startOver(entryPath());
        }
      }
      if (!__STANDALONE__ && hasConfigSessionCookie() && !signedOut(base)) {
        const configuration = {
          preferredUser,
          expectedToken: preferredUser ? undefined : stored?.token,
        };
        const isCurrent = () => stillCurrent(configuration.expectedToken);
        if (!isCurrent()) return;
        const auth = await configSessionToken<WebTokenResult>().catch(
          () => null
        );
        if (!isCurrent()) return;
        if (auth && 'needsPin' in auth) {
          setPhase({
            kind: 'config-pin',
            client: anonymous,
            branding: auth.branding,
            users: [
              {
                user: auth.User,
                avatar: auth.avatar,
                needs: 'pin',
              },
            ],
            choose: async (_id, pin) => {
              if (!isCurrent()) return;
              const result = await tokenResult(
                configSessionToken<AuthenticationResult>({ pin: pin ?? '' })
              );
              if (!isCurrent()) return;
              if ('error' in result) throw result.error;
              const signedIn = result.auth;
              // The hand-off PIN signs in as the primary, unless recovering a
              // specific expired profile. Hosted links still verify the picker.
              if (!preferredUser && !isHostedLaunch())
                return adopt(anonymous, signedIn, signedIn.User?.Id, false);
              await enter(
                anonymous.withToken(signedIn.AccessToken!),
                signedIn,
                { ...configuration, primaryAfterPin: true },
                isCurrent
              );
            },
          });
          return;
        }
        if (auth?.AccessToken) {
          await enter(
            anonymous.withToken(auth.AccessToken),
            auth,
            configuration,
            isCurrent
          );
          return;
        }
      }
      if (!cancelled) setPhase({ kind: 'signed-out' });
    };
    run()
      .catch(() => {
        if (!cancelled) setPhase({ kind: 'signed-out' });
      })
      .finally(() => {
        if (!cancelled) checkingViewer.current = false;
      });
    return () => {
      cancelled = true;
    };
  }, [base, adopt, enter, pick, attempt, queryClient, retry]);

  const signIn = React.useCallback(
    async (username: string, password: string) => {
      const storedToken = readCredentials(base)?.token;
      const wasSignedOut = signedOut(base);
      const isCurrent = () => {
        if (
          readCredentials(base)?.token === storedToken &&
          signedOut(base) === wasSignedOut
        )
          return true;
        retry();
        return false;
      };
      const auth = await new JellyfinClient(base).post<AuthenticationResult>(
        '/Users/AuthenticateByName',
        { Username: username, Pw: password }
      );
      if (!isCurrent()) return;
      const proof = new JellyfinClient(base, auth.AccessToken ?? null);
      // A name that carries or is a user signs in as that user.
      const named =
        username.toLowerCase() === (auth.User?.Name ?? '').toLowerCase();
      if (username.includes('/') || named) adopt(proof, auth);
      else await enter(proof, auth, undefined, isCurrent);
    },
    [adopt, base, enter, retry]
  );

  /** Signs in as the user the approving app chose. */
  const signInWithQuickConnect = React.useCallback(
    async (secret: string) => {
      const auth = await new JellyfinClient(base).post<AuthenticationResult>(
        '/Users/AuthenticateWithQuickConnect',
        { Secret: secret }
      );
      adopt(new JellyfinClient(base, auth.AccessToken ?? null), auth);
    },
    [adopt, base]
  );

  const switchUser = React.useCallback(async () => {
    if (phase.kind !== 'ready') return;
    const proof = phase.client;
    if (!__STANDALONE__ && !askAll) {
      storage.set(leftKey(base), phase.user.Id);
      retry();
      return;
    }
    const users = askAll
      ? null
      : await proof.get<PickableUser[]>('/AIOStreams/Users');
    storage.set(leftKey(base), phase.user.Id);
    await (users ? pick(proof, users) : askShared());
  }, [base, phase, pick, askAll, askShared, retry]);

  // Back after a while away counts as opening the app.
  const latest = useLatest({ pick, askWho, askAll, askShared });
  React.useEffect(() => {
    let hiddenAt = 0;
    const onVisibility = () => {
      if (document.hidden) return void (hiddenAt = Date.now());
      const away = hiddenAt > 0 && Date.now() - hiddenAt >= AWAY_MS;
      hiddenAt = 0;
      const { pick, askWho, askAll, askShared } = latest.current;
      const phase = activePhase.current;
      if (
        !away ||
        phase.kind !== 'ready' ||
        location.hash.startsWith('#/play/')
      )
        return;
      if (askAll) {
        if (settings.account.askWho.read()) void askShared();
        return;
      }
      const checkLaunch = !__STANDALONE__ && settings.account.askWho.read();
      if (checkLaunch && isHostedLaunch()) {
        retry();
        return;
      }
      // Keep the current page open, but check again before resolving a title link.
      const checkingPhase =
        checkLaunch && phase.launchVerified
          ? { ...phase, launchVerified: false }
          : phase;
      if (checkingPhase !== phase) {
        activePhase.current = checkingPhase;
        setPhase(checkingPhase);
      }
      void askWho(phase.client).then((users) => {
        if (checkingPhase !== activePhase.current) return;
        if (checkLaunch && isHostedLaunch()) return retry();
        if (users) return pick(phase.client, users, phase);
      });
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [activePhase, latest, retry]);

  const signOut = React.useCallback(
    async (reason?: 'expired') => {
      await startOver(reason === 'expired' ? entryPath() : startPath());
      endSession(
        base,
        phase.kind === 'ready' ? phase.client.token : null,
        reason
      );
      queryClient.removeQueries({ queryKey: ['jf'] });
      setPhase({ kind: 'signed-out' });
    },
    [base, phase, queryClient]
  );

  // A token the server stops taking ends the session, rather than failing every page.
  React.useEffect(() => {
    if (phase.kind !== 'ready') return;
    return queryClient.getQueryCache().subscribe((event) => {
      if (
        event.type === 'updated' &&
        event.action.type === 'error' &&
        isUnauthorized(event.action.error) &&
        // The launch check handles cookie recovery while the saved viewer is unconfirmed.
        (!isHostedLaunch() || phase.launchVerified)
      )
        signOut('expired');
    });
  }, [phase, queryClient, signOut]);

  return {
    base,
    phase,
    signIn,
    signInWithQuickConnect,
    switchUser,
    signOut,
    retry,
    verifyLaunch,
  };
}

export function SessionProvider({
  client,
  user,
  verifyLaunch,
  switchUser,
  signOut,
  changeServer,
  children,
}: {
  client: JellyfinClient;
  user: UserDto;
  verifyLaunch: () => boolean;
  switchUser: () => void;
  signOut: (reason?: 'expired') => void;
  changeServer?: () => void;
  children: React.ReactNode;
}) {
  const others = React.useRef(new Map<string, Promise<JellyfinClient>>());
  React.useEffect(() => others.current.clear(), [client]);
  const everyoneId = (user as AiostreamsUser).aiostreams?.everyone;
  React.useEffect(
    () => syncPreferences(client, user.Id!, everyoneId),
    [client, user.Id, everyoneId]
  );

  const clientFor = React.useCallback(
    (userId: string) => {
      if (userId === user.Id) return Promise.resolve(client);
      let pending = others.current.get(userId);
      if (!pending) {
        pending = client
          .post<AuthenticationResult>('/AIOStreams/Token', { UserId: userId })
          .then((auth) => client.withToken(auth.AccessToken!));
        pending.catch(() => others.current.delete(userId));
        others.current.set(userId, pending);
      }
      return pending;
    },
    [client, user.Id]
  );

  const value = React.useMemo(
    () => ({
      client,
      user,
      verifyLaunch,
      clientFor,
      switchUser,
      signOut,
      changeServer,
    }),
    [client, user, verifyLaunch, clientFor, switchUser, signOut, changeServer]
  );
  return (
    <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
  );
}

export function isUnauthorized(error: unknown): boolean {
  return error instanceof JellyfinError && error.status === 401;
}

function isTransientAuthError(error: unknown): boolean {
  return (
    error instanceof ConnectionError ||
    (error instanceof JellyfinError &&
      (error.status === 408 || error.status === 429 || error.status >= 500))
  );
}
