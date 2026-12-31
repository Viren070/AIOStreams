import type { JellyfinClient } from './client';
import type { PickableUser, UserDto } from './types';

type LookupClient = Pick<JellyfinClient, 'get'>;

/** The server includes the authenticated viewer in its switchable profiles. */
export function includesViewer(
  users: PickableUser[] | null,
  viewerId: string
): boolean {
  return (
    Array.isArray(users) &&
    users.every((entry) => !!entry?.user?.Id) &&
    users.some((entry) => entry.user.Id === viewerId)
  );
}

export function loadPickerUsers(client: LookupClient): Promise<PickableUser[]> {
  return client.get<PickableUser[]>('/AIOStreams/Users');
}

export async function loadStoredViewer(
  client: LookupClient,
  userId: string,
  { ask, launch }: { ask: boolean; launch: () => boolean }
) {
  const [me, picker] = await Promise.all([
    client.get<UserDto>('/Users/Me').then(
      (user) => ({ user }),
      (error: unknown) => ({ error })
    ),
    ask
      ? loadPickerUsers(client).then(
          (users) => ({ users }),
          (error: unknown) => ({ error })
        )
      : { users: null },
  ]);
  if ('error' in me) return { kind: 'error' as const, error: me.error };
  const strict = launch();
  const matches = me.user?.Id === userId;
  const users = 'users' in picker ? picker.users : null;
  const validPicker = !ask || includesViewer(users, userId);
  if (strict && !matches) return { kind: 'mismatch' as const };
  if (strict && 'error' in picker)
    return { kind: 'error' as const, error: picker.error };
  if (strict && !validPicker) return { kind: 'unavailable' as const };
  return {
    kind: 'confirmed' as const,
    user: me.user,
    users,
    launchVerified: matches && validPicker,
  };
}
