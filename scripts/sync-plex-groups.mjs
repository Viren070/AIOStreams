import { request as requestHttp } from 'node:http';
import { request as requestHttps } from 'node:https';

export function plexClient(server, token) {
  return async (path, query = {}, method = 'GET', pagination = {}) => {
    const url = new URL(path, server);
    url.search = new URLSearchParams(query);
    const headers = { Accept: 'application/json', ...pagination };
    if (token) headers['X-Plex-Token'] = token;
    const request = url.protocol === 'https:' ? requestHttps : requestHttp;
    const response = await new Promise((resolve, reject) => {
      const outgoing = request(
        url,
        {
          method,
          headers,
          signal: AbortSignal.timeout(30_000),
        },
        resolve
      );
      outgoing.once('error', reject);
      outgoing.end();
    });
    if (response.statusCode < 200 || response.statusCode >= 300) {
      response.destroy();
      throw new Error(`Plex ${method} ${path}: HTTP ${response.statusCode}`);
    }
    if (!response.headers['content-type']?.includes('application/json')) {
      response.destroy();
      return;
    }
    const chunks = [];
    let bytes = 0;
    for await (const chunk of response) {
      bytes += chunk.length;
      if (bytes > 16 * 1024 * 1024)
        throw new Error('Plex response is too large.');
      chunks.push(chunk);
    }
    return JSON.parse(Buffer.concat(chunks).toString()).MediaContainer;
  };
}

async function list(plex, path, query) {
  const entries = [];
  const size = 100;
  for (let start = 0; ;) {
    const result = await plex(path, query, 'GET', {
      'X-Plex-Container-Start': String(start),
      'X-Plex-Container-Size': String(size),
    });
    const page = result?.Metadata ?? [];
    entries.push(...page);
    start += page.length;
    // A server may answer with fewer entries than asked for, so only the
    // total (or an empty page, when none is reported) ends the listing.
    if (
      !page.length ||
      (Number.isInteger(result?.totalSize)
        ? start >= result.totalSize
        : page.length < size)
    )
      return entries;
  }
}

export async function syncGroups(plex, groups, exports, configured = []) {
  const { machineIdentifier } = await plex('/identity');
  const uri = (keys) =>
    `server://${machineIdentifier}/com.plexapp.plugins.library/library/metadata/${keys.join(',')}`;
  const indexed = new Map();
  const exported = new Set([...exports.values()].map((entry) => entry.section));
  // A configured section with nothing exported is still reconciled, so the
  // members a group lost there are removed.
  const sections = new Set([...exported, ...configured.map(String)]);
  for (const section of exported) {
    const leafType = [...exports.values()].some(
      (entry) => entry.section === section && entry.show
    )
      ? 4
      : 1;
    for (const item of await list(plex, `/library/sections/${section}/all`, {
      type: leafType,
    })) {
      for (const part of (item.Media ?? []).flatMap(
        (media) => media.Part ?? []
      )) {
        indexed.set(part.file, item);
      }
    }
  }
  const playlists = await list(plex, '/playlists');
  const collections = new Map();
  for (const group of groups.values()) {
    // A member that was never exported, for lack of a playable source or a
    // configured library, is left out; only an exported one that Plex has not
    // indexed yet makes the group wait.
    const members = group.members.map((id) => exports.get(id)).filter(Boolean);
    if (members.some((entry) => !indexed.has(entry.path))) {
      console.log(
        `Waiting for all members of "${group.Name}" to be indexed in Plex.`
      );
      continue;
    }
    const keys = (entries) =>
      entries.map((entry) => {
        const row = indexed.get(entry.path);
        return String(entry.show ? row.grandparentRatingKey : row.ratingKey);
      });
    const suffix = ` [AIOStreams ${group.Id}]`;
    const title = `${group.Name}${suffix}`;
    const belongsToGroup = (entry) => entry.title.endsWith(suffix);
    if (group.Type === 'Playlist') {
      // A Plex video playlist takes playable leaves. Jellyfin expands shows
      // and seasons to playable entries when building playlist items.
      if (members.some((entry) => entry.show)) continue;
      const wanted = keys(members);
      const existing = playlists.find(belongsToGroup);
      if (!existing) {
        if (wanted.length)
          await plex(
            '/playlists',
            { type: 'video', smart: 0, title, uri: uri(wanted) },
            'POST'
          );
        continue;
      }
      if (existing.title !== title)
        await plex(`/playlists/${existing.ratingKey}`, { title }, 'PUT');
      const path = `/playlists/${existing.ratingKey}/items`;
      const entries = await list(plex, path);
      const current = entries.map((entry) => String(entry.ratingKey));
      if (JSON.stringify(current) === JSON.stringify(wanted)) continue;
      // The playlist is never emptied: the new entries are added first and
      // the old ones removed one by one, so a failure part way leaves a
      // playlist with content instead of an empty one.
      if (!wanted.length) {
        await plex(path, {}, 'DELETE');
        continue;
      }
      if (entries.some((entry) => entry.playlistItemID === undefined))
        throw new Error(`Plex playlist "${title}" has entries without an id.`);
      // A run that stopped after adding leaves the new entries at the end.
      const tail = current.length - wanted.length;
      const added =
        tail > 0 &&
        JSON.stringify(current.slice(tail)) === JSON.stringify(wanted);
      if (!added) {
        await plex(path, { uri: uri(wanted) }, 'PUT');
        // A server that skipped entries already in the playlist would leave
        // it empty once the old ones are removed, so check what was added.
        const known = new Set(entries.map((entry) => entry.playlistItemID));
        const fresh = (await list(plex, path))
          .filter((entry) => !known.has(entry.playlistItemID))
          .map((entry) => String(entry.ratingKey));
        if (JSON.stringify(fresh) !== JSON.stringify(wanted))
          throw new Error(
            `Plex did not add every entry to playlist "${title}"; its old entries were kept.`
          );
      }
      for (const entry of added ? entries.slice(0, tail) : entries)
        await plex(`${path}/${entry.playlistItemID}`, {}, 'DELETE');
    } else {
      // Every exported section is reconciled, so a section the group no longer
      // reaches loses its stale members instead of keeping them.
      for (const section of sections) {
        const entries = members.filter((entry) => entry.section === section);
        const wanted = [...new Set(keys(entries))];
        if (!collections.has(section))
          collections.set(
            section,
            await list(plex, `/library/sections/${section}/collections`)
          );
        const existing = collections.get(section).find(belongsToGroup);
        if (!existing) {
          if (!entries.length) continue;
          await plex(
            '/library/collections',
            {
              type: entries[0].show ? 2 : 1,
              smart: 0,
              title,
              sectionId: section,
              uri: uri(wanted),
            },
            'POST'
          );
          continue;
        }
        if (existing.title !== title) {
          await plex(
            `/library/metadata/${existing.ratingKey}`,
            { 'title.value': title, 'title.locked': 1 },
            'PUT'
          );
        }
        const path = `/library/collections/${existing.ratingKey}/items`;
        const current = (await list(plex, path)).map((entry) =>
          String(entry.ratingKey)
        );
        const added = wanted.filter((key) => !current.includes(key));
        if (added.length) await plex(path, { uri: uri(added) }, 'PUT');
        for (const key of current.filter((key) => !wanted.includes(key)))
          await plex(`${path}/${key}`, {}, 'DELETE');
      }
    }
  }
}
