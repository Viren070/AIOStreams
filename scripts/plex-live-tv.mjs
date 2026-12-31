import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { pipeline } from 'node:stream/promises';
import { items, jellyfinClient } from './export-plex-movie.mjs';

function xml(value) {
  return String(value ?? '')
    .replace(
      /[<>&"']/g,
      (char) =>
        ({
          '<': '&lt;',
          '>': '&gt;',
          '&': '&amp;',
          '"': '&quot;',
          "'": '&apos;',
        })[char]
    )
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '');
}

function xmltvDate(date) {
  return (
    new Date(date)
      .toISOString()
      .slice(0, 19)
      .replace(/[^0-9]/g, '') + ' +0000'
  );
}

async function lineup(client, base) {
  const entries = [];
  for await (const channel of items(client, 'LiveTv/Channels', {
    AddCurrentProgram: false,
  })) {
    entries.push(channel);
  }
  const reserved = new Set(entries.map((entry) => String(entry.ChannelNumber)));
  const numbers = new Set();
  const channels = entries.map((channel) => {
    const preferred = String(channel.ChannelNumber);
    let number = preferred;
    if (!/^\d+(?:\.\d+)?$/.test(preferred) || numbers.has(preferred)) {
      // Plex ties guide data to this number, so it comes from the channel's
      // own id and survives channels being added, removed or reordered.
      let candidate =
        10000 +
        (createHash('sha256')
          .update(String(channel.Id))
          .digest()
          .readUInt32BE(0) %
          90000);
      while (reserved.has(String(candidate)) || numbers.has(String(candidate)))
        candidate = candidate >= 99999 ? 10000 : candidate + 1;
      number = String(candidate);
    }
    numbers.add(number);
    return {
      id: channel.Id,
      GuideNumber: number,
      GuideName: channel.Name,
      URL: `${base}/auto/${encodeURIComponent(channel.Id)}`,
    };
  });
  return channels;
}

async function guide(client, channels) {
  const from = new Date();
  const to = new Date(from.getTime() + 48 * 3600_000);
  const definitions = channels.map(
    (channel) =>
      `<channel id="${xml(channel.id)}"><display-name>${xml(channel.GuideName)}</display-name></channel>`
  );
  const programmes = [];
  for (const channel of channels) {
    for await (const program of items(client, 'LiveTv/Programs', {
      ChannelIds: channel.id,
      MinEndDate: from.toISOString(),
      MaxStartDate: to.toISOString(),
    })) {
      if (
        !Number.isFinite(Date.parse(program.StartDate)) ||
        !Number.isFinite(Date.parse(program.EndDate))
      )
        continue;
      const description = program.Overview
        ? `<desc>${xml(program.Overview)}</desc>`
        : '';
      programmes.push(
        `<programme channel="${xml(channel.id)}" start="${xmltvDate(program.StartDate)}" stop="${xmltvDate(program.EndDate)}"><title>${xml(program.Name)}</title>${description}</programme>`
      );
    }
  }
  return `<?xml version="1.0" encoding="UTF-8"?>\n<tv>\n${[...definitions, ...programmes].join('\n')}\n</tv>\n`;
}

async function stream(client, id, res) {
  // A viewer that leaves during the lookup must not hold the tuner until it ends.
  const lookup = new AbortController();
  const cancel = () => lookup.abort();
  res.once('close', cancel);
  let MediaSources;
  try {
    ({ MediaSources } = await client(
      `Items/${encodeURIComponent(id)}/PlaybackInfo`,
      { IsPlayback: 'true' },
      // The tuner forwards the headers a source requires to ffmpeg.
      { signal: lookup.signal, body: { EnableRequiredHttpHeaders: true } }
    ));
  } finally {
    res.off('close', cancel);
  }
  const source = MediaSources?.find(
    (entry) =>
      entry.Type === 'Default' &&
      entry.SupportsDirectPlay &&
      /^https?:\/\//i.test(entry.Path)
  );
  if (!source) {
    res.writeHead(404).end();
    return;
  }
  if (res.destroyed) return;
  const sourceHeaders = Object.entries(source.RequiredHttpHeaders ?? {});
  const headers = sourceHeaders
    .map(([name, value]) => {
      if (!/^[!#$%&'*+.^_`|~\w-]+$/.test(name) || /[\r\n]/.test(value)) {
        throw new Error('Invalid live source headers.');
      }
      return `${name}: ${value}\r\n`;
    })
    .join('');
  const child = spawn(
    'ffmpeg',
    [
      '-nostdin',
      '-hide_banner',
      '-loglevel',
      'error',
      '-protocol_whitelist',
      'http,https,tcp,tls,crypto',
      '-rw_timeout',
      '15000000',
      ...(headers ? ['-headers', headers] : []),
      '-i',
      source.Path,
      '-map',
      '0:v:0',
      '-map',
      '0:a:0?',
      '-c:v',
      'copy',
      '-c:a',
      'mp2',
      '-ar',
      '48000',
      '-ac',
      '2',
      '-b:a',
      '192k',
      '-f',
      'mpegts',
      'pipe:1',
    ],
    { stdio: ['ignore', 'pipe', 'ignore'] }
  );
  let spawnError;
  child.once('error', (error) => {
    spawnError = error;
  });
  const stop = () => child.kill('SIGKILL');
  res.once('close', stop);
  try {
    const output = child.stdout[Symbol.asyncIterator]();
    const first = await output.next();
    if (spawnError || first.done) {
      res.writeHead(502).end();
      return;
    }
    res.writeHead(200, { 'Content-Type': 'video/mp2t' });
    await pipeline(
      (async function* () {
        yield first.value;
        yield* output;
      })(),
      res
    );
  } finally {
    res.off('close', stop);
    stop();
  }
}

try {
  const config = JSON.parse(await readFile(process.argv[2], 'utf8'));
  const token = process.env.AIOSTREAMS_JELLYFIN_TOKEN;
  const { liveTv } = config;
  if (
    !token ||
    !liveTv ||
    !/^[0-9a-f]{8}$/i.test(liveTv.deviceId) ||
    !Number.isInteger(liveTv.port) ||
    liveTv.port < 1 ||
    liveTv.port > 65535
  ) {
    throw new Error(
      'Configure liveTv.port, liveTv.deviceId and AIOSTREAMS_JELLYFIN_TOKEN.'
    );
  }
  const baseUrl = new URL(liveTv.url);
  if (
    baseUrl.protocol !== 'http:' ||
    baseUrl.pathname !== '/' ||
    baseUrl.search ||
    baseUrl.hash ||
    baseUrl.username ||
    baseUrl.password
  ) {
    throw new Error('liveTv.url must be an HTTP origin reachable by Plex.');
  }
  const base = baseUrl.origin;
  const client = jellyfinClient(config.jellyfinUrl, token);
  let active = false;
  let cached;
  const channels = async () => {
    if (!cached || Date.now() >= cached.expires) {
      const entry = {
        expires: Date.now() + 60_000,
        result: lineup(client, base),
      };
      cached = entry;
      // Only the lookup that still owns the cache may clear it: a newer one
      // must not lose its result to an older one that fails late.
      entry.result.catch(() => {
        if (cached === entry) cached = undefined;
      });
    }
    return cached.result;
  };
  const server = createServer(async (req, res) => {
    try {
      if (req.method !== 'GET') return res.writeHead(405).end();
      const path = new URL(req.url, base).pathname;
      if (path === '/discover.json') {
        res.setHeader('Content-Type', 'application/json');
        return res.end(
          JSON.stringify({
            FriendlyName: 'AIOStreams',
            Manufacturer: 'Silicondust',
            ModelNumber: 'HDHR3-US',
            FirmwareName: 'hdhomerun3_atsc',
            FirmwareVersion: '20200101',
            DeviceID: liveTv.deviceId,
            DeviceAuth: 'AIOStreams',
            BaseURL: base,
            LineupURL: `${base}/lineup.json`,
            TunerCount: 1,
          })
        );
      }
      if (path === '/lineup_status.json') {
        res.setHeader('Content-Type', 'application/json');
        return res.end(
          JSON.stringify({
            ScanInProgress: 0,
            ScanPossible: 1,
            Source: 'Antenna',
            SourceList: ['Antenna'],
          })
        );
      }
      if (path === '/lineup.json') {
        res.setHeader('Content-Type', 'application/json');
        const rows = (await channels()).map(({ id, ...row }) => row);
        return res.end(JSON.stringify(rows));
      }
      if (path === '/guide.xml') {
        res.setHeader('Content-Type', 'application/xml; charset=utf-8');
        return res.end(await guide(client, await channels()));
      }
      const channel = (await channels()).find(
        (row) => new URL(row.URL).pathname === path
      );
      if (!channel) return res.writeHead(404).end();
      // A viewer that left while the lineup loaded must not take the tuner.
      if (res.destroyed) return;
      if (active) return res.writeHead(503).end();
      active = true;
      try {
        await stream(client, channel.id, res);
      } finally {
        active = false;
      }
    } catch {
      if (!res.headersSent) res.writeHead(502).end();
      else res.destroy();
    }
  });
  server.on('error', (error) => {
    console.error(`Plex tuner: ${error.code ?? error.message}`);
    process.exitCode = 1;
  });
  server.listen(liveTv.port, liveTv.host ?? '127.0.0.1', () => {
    console.log(`AIOStreams Plex tuner available at ${base}`);
  });
} catch (error) {
  console.error(`Plex tuner: ${error.code ?? error.message}`);
  process.exitCode = 1;
}
