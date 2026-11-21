import React from 'react';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { Button } from '@aiostreams/ui/button';
import { LuffyError } from '@aiostreams/ui/shared/luffy-error';
import { PageMessage } from '@/components/shell/page';
import { useRouterState } from '@tanstack/react-router';
import { useVersionPicker } from '@/features/versions/version-picker';
import { ticksToMs, unavailableLabel } from '@/lib/format';
import { useSession } from '@/lib/jellyfin/session';
import { JellyfinError } from '@/lib/jellyfin/client';
import type { BaseItemDto } from '@/lib/jellyfin/types';
import { parseLaunchHash } from '@/lib/launch';
import { usePageShown } from '@/lib/page-shown';
import { itemPath, navigate, to } from '@/lib/paths';

export function OpenPage() {
  const { client, launchVerified, verifyLaunch, signOut } = useSession();
  const picker = useVersionPicker();
  const shown = usePageShown();
  // The router parses JSON-like search values. Read the original fragment so
  // duplicate IDs, leading zeroes and explicit zero keep their wire meaning.
  const hash = useRouterState({ select: () => location.hash });
  const [error, setError] = React.useState('');
  React.useEffect(() => {
    if (!shown) return;
    const intent = parseLaunchHash(hash);
    if (!intent || __STANDALONE__) {
      setError(t`This title link is invalid.`);
      return;
    }
    setError('');
    if (!launchVerified) {
      verifyLaunch();
      return;
    }
    const controller = new AbortController();
    const { start, ...body } = intent;
    const { signal } = controller;
    client
      .request<BaseItemDto>('POST', '/AIOStreams/ResolveLaunch', {
        body,
        signal,
      })
      .then((item) => {
        if (signal.aborted || location.hash !== hash) return;
        const unavailable =
          item.Type === 'Episode' ? unavailableLabel(item) : null;
        if (unavailable !== null) {
          setError(unavailable);
          return;
        }
        // Consume the link before Play. Closing the picker or player returns to this item.
        navigate(itemPath(item), { replace: true });
        picker.play(item, {
          startMs: start ?? ticksToMs(item.UserData?.PlaybackPositionTicks),
        });
      })
      .catch((cause: unknown) => {
        if (signal.aborted || location.hash !== hash) return;
        if (cause instanceof JellyfinError && cause.status === 401) {
          signOut('expired');
          return;
        }
        setError(
          cause instanceof JellyfinError && cause.status === 409
            ? t`More than one item matches this title link.`
            : t`Could not open this title on this server.`
        );
      });
    return () => controller.abort();
  }, [client, hash, launchVerified, picker, shown, signOut, verifyLaunch]);

  return (
    <PageMessage>
      {error ? (
        <LuffyError title={error} className="mt-0">
          <Button onClick={() => navigate(to.home, { replace: true })}>
            <Trans>Go home</Trans>
          </Button>
        </LuffyError>
      ) : (
        <p>
          <Trans>Opening title…</Trans>
        </p>
      )}
    </PageMessage>
  );
}
