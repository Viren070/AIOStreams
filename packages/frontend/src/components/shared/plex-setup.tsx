import React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useUserData } from '@/context/userData';
import {
  getPlexLink,
  removePlexLink,
  savePlexLink,
  syncPlexLink,
} from '@/lib/api';
import { Button } from '@aiostreams/ui/button';
import { TextInput } from '@aiostreams/ui/text-input';
import { SettingsCard } from './settings-card';

function httpUrl(value: string) {
  const url = new URL(value.trim());
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new Error(
      'Enter an HTTP(S) URL without credentials or query parameters.'
    );
  }
  return url;
}

function download(config: object, filename: string) {
  const blob = new Blob([JSON.stringify(config, null, 2) + '\n'], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

type Library = { directory: string; section: string };

function PlexLibrary({
  title,
  library,
  onChange,
}: {
  title: string;
  library: Library;
  onChange: (value: Library) => void;
}) {
  return (
    <fieldset className="grid gap-2 sm:grid-cols-2">
      <legend className="mb-2 text-sm font-medium">{title}</legend>
      <TextInput
        label="Media directory"
        value={library.directory}
        onValueChange={(directory) => onChange({ ...library, directory })}
      />
      <TextInput
        label="Plex library section ID"
        inputMode="numeric"
        value={library.section}
        onValueChange={(section) => onChange({ ...library, section })}
      />
    </fieldset>
  );
}

export function PlexAccountLink() {
  const { uuid, password } = useUserData();
  const [token, setToken] = React.useState('');
  const queryClient = useQueryClient();
  const queryKey = ['plex-link', uuid];
  const status = useQuery({
    queryKey,
    queryFn: () => getPlexLink(uuid!, password),
    enabled: !!uuid,
    // The linked-accounts limiter allows 20 requests a minute, shared by every
    // open tab, so the poll stays well under it.
    refetchInterval: (query) => (query.state.data?.linked ? 15_000 : false),
  });
  const update = useMutation({
    mutationFn: async (action: 'link' | 'unlink' | 'sync') => {
      if (!uuid) throw new Error('Open an AIOStreams configuration first.');
      if (action === 'link') await savePlexLink(uuid, password, token.trim());
      else if (action === 'unlink') await removePlexLink(uuid, password);
      else await syncPlexLink(uuid, password);
    },
    onSuccess: (_data, action) => {
      setToken('');
      void queryClient.invalidateQueries({ queryKey });
      if (action === 'sync') toast.success('Sync requested.');
    },
    onError: (error) => toast.error(error.message),
  });

  React.useEffect(() => setToken(''), [uuid]);
  if (!uuid) return null;
  // A failed request is not "Plex is not configured": show it and let it retry.
  if (status.isError && !status.data)
    return (
      <SettingsCard title="Plex account">
        <p className="text-sm text-red-300" role="alert">
          Could not load the Plex status: {status.error.message}
        </p>
        <Button type="button" onClick={() => void status.refetch()}>
          Retry
        </Button>
      </SettingsCard>
    );
  if (!status.data?.configured) return null;
  const { linked, plexUrl, running, lastRunAt, lastStatus, mode } = status.data;

  return (
    <SettingsCard title="Plex account" description={plexUrl}>
      {mode === 'virtual' && (
        <p className="text-sm text-[--muted]">
          Virtual library. Mount <code>/plex-webdav/plex</code> on the Plex host
          using your AIOStreams configuration credentials.
        </p>
      )}

      {linked ? (
        <>
          <p className="text-sm" role="status">
            {running
              ? 'Syncing…'
              : lastRunAt
                ? `Last sync: ${new Date(lastRunAt).toLocaleString()} (${lastStatus ?? 'unknown'})`
                : 'Linked. The server syncs every hour.'}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              disabled={running || update.isPending}
              onClick={() => update.mutate('sync')}
            >
              Sync now
            </Button>
            <Button
              type="button"
              disabled={running || update.isPending}
              onClick={() => update.mutate('unlink')}
            >
              Unlink Plex
            </Button>
          </div>
        </>
      ) : (
        <>
          <TextInput
            label="Plex access token"
            type="password"
            autoComplete="off"
            value={token}
            onValueChange={setToken}
          />
          <Button
            type="button"
            disabled={!token.trim() || update.isPending}
            onClick={() => update.mutate('link')}
          >
            Link Plex
          </Button>
        </>
      )}
    </SettingsCard>
  );
}

export function PlexSyncSetup({ baseUrl }: { baseUrl: string }) {
  const { uuid } = useUserData();
  const [virtual, setVirtual] = React.useState(false);
  const [plexUrl, setPlexUrl] = React.useState('http://localhost:32400');
  const [catalogs, setCatalogs] = React.useState('');
  const [movies, setMovies] = React.useState<Library>({
    directory: '',
    section: '',
  });
  const [shows, setShows] = React.useState<Library>({
    directory: '',
    section: '',
  });
  const [groups, setGroups] = React.useState(false);
  const [error, setError] = React.useState('');

  function exportConfig() {
    try {
      const catalogIds = [
        ...new Set(
          catalogs
            .split(',')
            .map((id) => id.trim())
            .filter(Boolean)
        ),
      ];
      const libraries = (
        [
          ['movies', movies],
          ['shows', shows],
        ] as const
      ).flatMap(([type, { directory, section }]) => {
        if (!directory && !section) return [];
        if (!directory.trim() || !/^\d+$/.test(section.trim())) {
          throw new Error(
            'Enter a directory and numeric section ID for each library.'
          );
        }
        // The server checks these against its own filesystem, where a
        // Windows drive or share path is not absolute.
        if (virtual && !directory.trim().startsWith('/')) {
          throw new Error(
            'Enter an absolute directory, starting with /, for each virtual library.'
          );
        }
        return [
          [type, { directory: directory.trim(), section: Number(section) }],
        ];
      });
      if (!catalogIds.length || !libraries.length) {
        throw new Error('Enter at least one catalog ID and one Plex library.');
      }
      const plexOrigin = httpUrl(plexUrl);
      if (virtual && plexOrigin.pathname !== '/') {
        throw new Error('Enter the Plex server URL without a path.');
      }
      const plan = {
        plexUrl: plexOrigin.href,
        catalogIds,
        groups,
        ...Object.fromEntries(libraries),
      };
      if (virtual) {
        if (!uuid) throw new Error('Open an AIOStreams configuration first.');
        download({ [uuid]: { ...plan, mode: 'virtual' } }, 'plex-plans.json');
      } else {
        download(
          {
            ...plan,
            jellyfinUrl: httpUrl(`${baseUrl.replace(/\/$/, '')}/jellyfin`).href,
          },
          'plex-sync.json'
        );
      }
      setError('');
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Could not export configuration.'
      );
    }
  }

  return (
    <SettingsCard
      id="plex-sync"
      title="Plex library sync"
      description="Choose your Plex server, source catalogs and destination libraries."
    >
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={virtual}
          onChange={(event) => setVirtual(event.target.checked)}
        />
        Use a virtual WebDAV library
      </label>
      {virtual && (
        <p className="text-xs text-[--muted]">
          Use the mounted Plex paths below. Add the exported plan to the
          server's AIOSTREAMS_PLEX_PLANS_FILE configuration.
        </p>
      )}
      <TextInput
        label="Plex server URL"
        type="url"
        value={plexUrl}
        onValueChange={setPlexUrl}
      />
      <TextInput
        label="AIOStreams catalog IDs"
        value={catalogs}
        onValueChange={setCatalogs}
        help="Comma-separated IDs from the AIOStreams Jellyfin UserViews API."
      />
      <PlexLibrary title="Movies" library={movies} onChange={setMovies} />
      <PlexLibrary title="TV shows" library={shows} onChange={setShows} />
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={groups}
          onChange={(event) => setGroups(event.target.checked)}
        />
        Sync collections and playlists
      </label>
      {!virtual && (
        <p className="text-xs text-[--muted]">
          Run the companion sync with this file. Supply the AIOStreams session
          token and any Plex token through the companion process environment.
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-300">
          {error}
        </p>
      )}
      <Button type="button" onClick={exportConfig}>
        {virtual
          ? 'Download virtual library plan'
          : 'Download sync configuration'}
      </Button>
    </SettingsCard>
  );
}

export function PlexTunerSetup({ baseUrl }: { baseUrl: string }) {
  const [tunerUrl, setTunerUrl] = React.useState('http://127.0.0.1:8098');
  const [port, setPort] = React.useState('8098');
  const [host, setHost] = React.useState('127.0.0.1');
  const [deviceId, setDeviceId] = React.useState('');
  const [error, setError] = React.useState('');

  function exportConfig() {
    try {
      const url = httpUrl(tunerUrl);
      if (url.protocol !== 'http:' || url.pathname !== '/') {
        throw new Error('Enter an HTTP origin for the tuner.');
      }
      const listenerPort = Number(port);
      if (
        !/^[0-9a-f]{8}$/i.test(deviceId.trim()) ||
        !/^\d+$/.test(port) ||
        listenerPort < 1 ||
        listenerPort > 65535 ||
        !host.trim()
      ) {
        throw new Error(
          'Enter a listen address, a port from 1 to 65535 and an eight-digit hexadecimal device ID.'
        );
      }
      download(
        {
          jellyfinUrl: httpUrl(`${baseUrl.replace(/\/$/, '')}/jellyfin`).href,
          liveTv: {
            url: url.origin,
            port: listenerPort,
            host: host.trim(),
            deviceId: deviceId.trim(),
          },
        },
        'plex-tuner.json'
      );
      setError('');
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Could not export configuration.'
      );
    }
  }

  return (
    <SettingsCard
      id="plex-tuner"
      title="Plex Live TV tuner"
      description="Prepare the companion tuner configuration for Plex Live TV & DVR."
    >
      <TextInput
        label="Tuner URL reachable by Plex"
        type="url"
        value={tunerUrl}
        onValueChange={setTunerUrl}
      />
      <div className="grid gap-2 sm:grid-cols-2">
        <TextInput
          label="Listen address"
          value={host}
          onValueChange={setHost}
        />
        <TextInput
          label="Listen port"
          inputMode="numeric"
          value={port}
          onValueChange={setPort}
        />
      </div>
      <TextInput
        label="Device ID"
        value={deviceId}
        onValueChange={setDeviceId}
        placeholder="12345678"
        help="A unique eight-digit hexadecimal ID for this tuner."
      />
      <p className="text-xs text-[--muted]">
        Run the companion tuner with this file, then add it under Live TV &amp;
        DVR in Plex.
      </p>
      {error && (
        <p role="alert" className="text-sm text-red-300">
          {error}
        </p>
      )}
      <Button type="button" onClick={exportConfig}>
        Download tuner configuration
      </Button>
    </SettingsCard>
  );
}
