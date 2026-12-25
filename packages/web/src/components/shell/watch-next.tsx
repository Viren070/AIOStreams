import React from 'react';
import { t } from '@lingui/core/macro';
import { itemLink, playLink } from '@/lib/app-links';
import { itemTitle, ticksToMs } from '@/lib/format';
import { currentHost, type WatchNext, type WatchNextItem } from '@/lib/hosts';
import { backdropUrl, landscapeUrl, logoUrl } from '@/lib/artwork/urls';
import { readCredentials } from '@/lib/jellyfin/credentials';
import {
  mergeRows,
  useNextUp,
  upNextAt,
  useResume,
} from '@/lib/jellyfin/queries';
import { useSession } from '@/lib/jellyfin/session';
import type { BaseItemDto } from '@/lib/jellyfin/types';
import { settings, useSetting } from '@/lib/settings';

const MAX_IN_ROW = 10;
const REPORTED_MS = 2000;

/** Hands the home page's resume points and next episodes to the TV's home screen. */
export function WatchNextSync() {
  const { client, user } = useSession();
  const resume = useResume();
  const nextUp = useNextUp();
  const [mergeNextUp] = useSetting(settings.interface.mergeNextUp);
  const { watchNext } = currentHost();
  const next = React.useMemo((): WatchNext | null => {
    if (!resume.data || !nextUp.data || !watchNext) return null;
    const apart = watchNext.hasRows && !mergeNextUp;
    const rows = apart
      ? [t`Continue watching`, t`Next up`]
      : [t`Continue watching`];
    const second = new Set(apart ? nextUp.data.Items : []);
    const rowOf = (item: BaseItemDto) => (second.has(item) ? 1 : 0);
    const room = rows.map(() => MAX_IN_ROW);
    const items = mergeRows(resume.data.Items, nextUp.data.Items)
      .filter((item) => room[rowOf(item)]-- > 0)
      .map((item): WatchNextItem => {
        const episode = item.Type === 'Episode';
        const positionMs = ticksToMs(item.UserData?.PlaybackPositionTicks);
        const playedAt = upNextAt(item);
        const { imageWidth: maxWidth, logoWidth } = watchNext;
        // A movie thumb can already carry a title. Keep an episode's own still.
        const backdrop =
          logoWidth && !episode
            ? backdropUrl(client, item, { maxWidth })
            : null;
        return {
          id: item.Id!,
          kind: episode ? 'episode' : 'movie',
          title: itemTitle(item),
          episodeTitle: (episode && item.Name) || undefined,
          season: (episode && item.ParentIndexNumber) || undefined,
          episode: (episode && item.IndexNumber) || undefined,
          description: item.Overview || undefined,
          image:
            backdrop ?? landscapeUrl(client, item, { maxWidth }) ?? undefined,
          logo: logoWidth
            ? (logoUrl(client, item, { maxWidth: logoWidth }) ?? undefined)
            : undefined,
          positionMs,
          durationMs: ticksToMs(item.RunTimeTicks) || undefined,
          playedAt: playedAt || undefined,
          link: playLink(client.base, item.Id!, positionMs),
          pageLink: itemLink(client.base, item.Id!),
          row: rowOf(item),
        };
      });
    return { rows, items };
  }, [client, resume.data, nextUp.data, mergeNextUp, watchNext]);
  React.useEffect(() => {
    // Signed out, the page can fetch the list once more as it fades out.
    if (readCredentials(client.base)?.userId !== user.Id) return;
    if (next) watchNext?.show(next);
  }, [client, user, next, watchNext]);
  const { refetch: refetchResume } = resume;
  const { refetch: refetchNextUp } = nextUp;
  React.useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onVisibility = () => {
      clearTimeout(timer);
      if (!document.hidden) return;
      // Once the pause the player sends as the app leaves has reached the server.
      timer = setTimeout(() => {
        void refetchResume();
        void refetchNextUp();
      }, REPORTED_MS);
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      clearTimeout(timer);
    };
  }, [refetchResume, refetchNextUp]);
  return null;
}
