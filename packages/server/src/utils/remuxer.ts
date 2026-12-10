import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, rmSync } from 'node:fs';
import {
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  stat,
  statfs,
  unlink,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { z } from 'zod';
import {
  appConfig,
  createLogger,
  hasPermission,
  Permission,
  validateCredentials,
  constants,
  tagLanguage,
} from '@aiostreams/core';

const logger = createLogger('remux');
const execFileAsync = promisify(execFile);
const audioCopy = new Set(['aac', 'ac3', 'eac3']);
const MIN_AVAILABLE_BYTES = 32 * 1024 * 1024;
const MAX_SEGMENTS_AHEAD = 20;
const PLAYLIST_WAIT_MS = 10_000;
const STDERR_LIMIT = 8192;
const PROBE_SIZE = '10M';
const PROBE_DURATION = '5000000';
const PROBE_TIMEOUT_MS = 30_000;

function safeRemuxStderr(
  stderr: string,
  url: string,
  id: string,
  truncated = false
): string {
  if (stderr.length > STDERR_LIMIT) {
    stderr = stderr.slice(-STDERR_LIMIT);
    truncated = true;
  }
  const start = truncated ? stderr.indexOf('\n') + 1 : 0;
  if (truncated && start === 0) return '';
  return stderr
    .slice(start)
    .replaceAll(url, '[redacted-url]')
    .replaceAll(id, '[redacted]')
    .replace(/\b(?:https?|file):\/\/[^\s"'<>]+/gi, '[redacted-url]')
    .trim()
    .split(/\r?\n/)
    .slice(-8)
    .join('\n');
}

interface StoragePool {
  limit: number;
  safetyLimit: number;
  reserved: number;
}

interface RemuxStorage {
  root: string;
  maxBytes: number;
  device: number;
}

export class RemuxPlaylistNotReadyError extends Error {
  constructor() {
    super('Remux playlist is not ready');
  }
}

export function remuxRedirect(
  url: string,
  mode: 'resolve' | 'source'
): string | undefined {
  const base = appConfig.bootstrap.baseUrl;
  if (!base || !URL.canParse(base) || !URL.canParse(url)) return undefined;
  const target = new URL(url);
  const proxy = new URL(
    `${base.replace(/\/$/, '')}${constants.BUILTIN_PROXY_PATH_PREFIX}`
  );
  if (
    target.origin !== proxy.origin ||
    !target.pathname.startsWith(proxy.pathname)
  )
    return undefined;
  target.searchParams.set('__aiostreams_remux', mode);
  return target.toString();
}

export function isRemuxFileName(name: string): boolean {
  return /^(playlist\.m3u8|init\.mp4|seg_\d{6}\.m4s)$/.test(name);
}

function playlistSegments(text: string) {
  const lines = text.split('\n');
  const segments: { number: number; duration: number }[] = [];
  for (let i = 0; i < lines.length - 1; i++) {
    const duration = /^#EXTINF:([\d.]+)/.exec(lines[i]);
    const segment = /^seg_(\d{6})\.m4s$/.exec(lines[i + 1]);
    if (duration && segment)
      segments.push({
        number: Number(segment[1]),
        duration: Number(duration[1]),
      });
  }
  const targetLine = lines.find((line) =>
    line.startsWith('#EXT-X-TARGETDURATION:')
  );
  const target = targetLine
    ? Number(targetLine.slice(targetLine.indexOf(':') + 1))
    : Math.ceil(
        segments.reduce((max, segment) => Math.max(max, segment.duration), 0)
      );
  if (!Number.isFinite(target) || target < 0)
    throw new Error('Invalid remux playlist target duration');
  return { segments, target, ended: lines.includes('#EXT-X-ENDLIST') };
}

function firstRetainedSegment(
  segments: { number: number; duration: number }[],
  target: number,
  servedThrough: number
): number {
  if (!segments.length) return 0;
  let first = segments.findIndex(
    (segment) => segment.number >= servedThrough - 1
  );
  if (first < 0) first = segments.length;
  let duration = segments
    .slice(first)
    .reduce((sum, segment) => sum + segment.duration, 0);
  while (first > 0 && (segments.length - first < 3 || duration < 3 * target)) {
    duration += segments[--first].duration;
  }
  return segments[first].number;
}

function playlistWindowReady(
  playlist: ReturnType<typeof playlistSegments>,
  first: number
): boolean {
  const retained = playlist.segments.filter(
    (segment) => segment.number >= first
  );
  return (
    retained.length > 0 &&
    (playlist.ended ||
      retained.reduce((sum, segment) => sum + segment.duration, 0) + 1e-6 >=
        3 * playlist.target)
  );
}

export async function selectRemuxStorage(
  candidates: string[],
  configuredBytes: number,
  availableMemory: number,
  pools: Map<number, StoragePool> = new Map()
): Promise<RemuxStorage> {
  const memoryLimit = Math.floor(availableMemory * 0.65);
  if (!Number.isFinite(memoryLimit) || memoryLimit < MIN_AVAILABLE_BYTES)
    throw new Error('Insufficient available memory for remux buffer');
  const target = Math.min(configuredBytes, memoryLimit);
  const filesystems: {
    candidate: string;
    device: number;
    available: number;
    safetyLimit: number;
  }[] = [];
  for (const candidate of candidates) {
    try {
      const [filesystem, directory] = await Promise.all([
        statfs(candidate),
        stat(candidate),
      ]);
      const free = filesystem.bavail * filesystem.bsize;
      const available = Math.floor(free * 0.65);
      filesystems.push({
        candidate,
        device: directory.dev,
        available,
        safetyLimit: Math.floor(available * 1.3),
      });
    } catch (error) {
      logger.warn(
        { err: error, directory: candidate },
        'Unable to inspect remux storage'
      );
    }
  }
  let selected: RemuxStorage | undefined;
  let selectedLimit = 0;
  let selectedSafetyLimit = 0;
  for (const { candidate, device, available, safetyLimit } of filesystems) {
    const pool = pools.get(device);
    // The pool is based on free space before its first reservation. Current
    // free space is a separate bound, so written output isn't subtracted twice.
    const limit = pool?.limit ?? available;
    const remaining = limit - (pool?.reserved ?? 0);
    if (available < MIN_AVAILABLE_BYTES || remaining < MIN_AVAILABLE_BYTES)
      continue;
    if (candidate === '/dev/shm' && (available < target || remaining < target))
      continue;
    const storage = {
      root: path.join(candidate, 'aiostreams-remux'),
      maxBytes: Math.min(target, available, remaining),
      device,
    };
    if (!selected || storage.maxBytes > selected.maxBytes) {
      selected = storage;
      selectedLimit = limit;
      selectedSafetyLimit = pool?.safetyLimit ?? safetyLimit;
    }
    if (storage.maxBytes >= target) {
      selected = storage;
      selectedLimit = limit;
      selectedSafetyLimit = pool?.safetyLimit ?? safetyLimit;
      break;
    }
  }
  if (!selected) throw new Error('Insufficient free space for remux buffer');
  const pool = pools.get(selected.device) ?? {
    limit: selectedLimit,
    safetyLimit: selectedSafetyLimit,
    reserved: 0,
  };
  pool.reserved += selected.maxBytes;
  pools.set(selected.device, pool);
  return selected;
}

async function availableMemory(): Promise<number> {
  if (process.platform === 'linux') {
    try {
      const info = await readFile('/proc/meminfo', 'utf8');
      const match = /^MemAvailable:\s+(\d+)\s+kB$/m.exec(info);
      if (match) return Number(match[1]) * 1024;
      logger.warn('MemAvailable missing from /proc/meminfo');
    } catch (error) {
      logger.warn({ err: error }, 'Unable to inspect available system memory');
    }
  }
  return os.freemem();
}

const ProbeResultSchema = z.object({
  format: z
    .object({
      format_name: z.string().optional(),
      duration: z.string().optional(),
    })
    .optional(),
  streams: z
    .array(
      z.object({
        index: z.number().optional(),
        codec_type: z.string().optional(),
        codec_name: z.string().optional(),
        width: z.number().optional(),
        height: z.number().optional(),
        sample_rate: z.string().optional(),
        channels: z.number().optional(),
        tags: z
          .object({
            language: z.string().optional(),
            title: z.string().optional(),
          })
          .optional(),
        disposition: z
          .object({
            default: z.number().optional(),
            comment: z.number().optional(),
          })
          .optional(),
        side_data_list: z
          .array(
            z.object({
              side_data_type: z.string().optional(),
              dv_profile: z.number().optional(),
            })
          )
          .optional(),
      })
    )
    .optional(),
});
type ProbeResult = z.infer<typeof ProbeResultSchema>;

function needsDolbyVisionStrip(
  video: NonNullable<ProbeResult['streams']>[number]
) {
  return (
    video.codec_name === 'hevc' &&
    video.side_data_list?.some(
      (side) =>
        side.side_data_type === 'DOVI configuration record' &&
        side.dv_profile === 7
    ) === true
  );
}

function selectedAudio(
  probe: ProbeResult,
  languages: string[] = [],
  selectedIndex?: number
) {
  if (selectedIndex !== undefined)
    return probe.streams?.find(
      (stream) =>
        stream.codec_type === 'audio' && stream.index === selectedIndex
    );
  const tracks =
    probe.streams?.filter(
      (s) => s.codec_type === 'audio' && !isCommentary(s)
    ) ?? [];
  const language = (track: (typeof tracks)[number]) => {
    const value = track.tags?.language?.trim().toLowerCase();
    return value === 'en' ? 'eng' : value;
  };
  const wanted = languages
    .map((code) =>
      tracks.find((track) => {
        const value = language(track);
        return (
          value &&
          (value === code.toLowerCase() ||
            (tagLanguage(value) && tagLanguage(value) === tagLanguage(code)))
        );
      })
    )
    .find((track) => track !== undefined);
  const english = (track: (typeof tracks)[number]) => language(track) === 'eng';
  const preferred =
    wanted ??
    tracks.find(
      (track) => english(track) && track.disposition?.default === 1
    ) ??
    tracks.find(english) ??
    tracks.find((track) => track.disposition?.default === 1) ??
    tracks[0];
  if (!preferred || !language(preferred)) return preferred;
  const compatible = tracks.filter(
    (track) =>
      language(track) === language(preferred) &&
      audioCopy.has(track.codec_name ?? '')
  );
  return (
    compatible.find((track) => track.disposition?.default === 1) ??
    compatible[0] ??
    preferred
  );
}

function isCommentary(track: NonNullable<ProbeResult['streams']>[number]) {
  return (
    track.disposition?.comment === 1 ||
    /\bcommentary\b/i.test(track.tags?.title ?? '')
  );
}

function completeProbe(probe: ProbeResult, languages: string[] = []): boolean {
  const video = probe.streams?.find((stream) => stream.codec_type === 'video');
  const audio = selectedAudio(probe, languages);
  return !!(
    video?.codec_name &&
    video.codec_name !== 'unknown' &&
    video.width &&
    video.width > 0 &&
    video.height &&
    video.height > 0 &&
    (!audio ||
      (audio.index !== undefined &&
        audio.codec_name &&
        audio.codec_name !== 'unknown' &&
        Number(audio.sample_rate) > 0 &&
        audio.channels &&
        audio.channels > 0))
  );
}

interface RemuxSession {
  id: string;
  username: string;
  password: string;
  clientIp?: string;
  headers: Record<string, string | string[] | undefined>;
  dir?: string;
  process?: ChildProcess;
  lastAccess: number;
  failed?: string;
  servedThrough: number;
  servedRanges: Map<number, { size: number; ranges: [number, number][] }>;
  highestRemovedSegment: number;
  firstListedSegment: number;
  source?: string;
  playbackRedirect?: { from: string; to: string };
  probe?: ProbeResult;
  audioLanguages: string[];
  audioIndex?: number;
  duration?: number;
  startOffset: number;
  generation: number;
  seeking: boolean;
  pausedForBuffer: boolean;
  storage?: RemuxStorage;
  starting?: Promise<void>;
  stopping?: Promise<void>;
}

function firstAvailableSegment(
  session: RemuxSession,
  snapshot: ReturnType<typeof playlistSegments>
): number {
  let first = firstRetainedSegment(
    snapshot.segments,
    snapshot.target,
    session.servedThrough
  );
  for (const number of session.servedRanges.keys())
    first = Math.min(first, number);
  return Math.max(
    first,
    session.highestRemovedSegment + 1,
    session.firstListedSegment
  );
}

export class RemuxManager {
  private readonly sessions = new Map<string, RemuxSession>();
  private readonly storagePools = new Map<number, StoragePool>();
  private readonly starting = new Set<Promise<void>>();
  private readonly cleanup = new Set<RemuxSession>();
  private closed = false;
  private closing = 0;
  private sweeping = false;
  private readonly timer = setInterval(() => {
    void this.sweep().catch((error: unknown) =>
      logger.error({ err: error }, 'Remux cleanup failed')
    );
  }, 1000).unref();

  create(
    username: string,
    password: string,
    clientIp: string | undefined,
    headers: Record<string, string | string[] | undefined>,
    audioLanguages: string[] = []
  ): RemuxSession {
    if (this.closed) throw new Error('Remux manager is closed');
    const session: RemuxSession = {
      id: randomBytes(32).toString('hex'),
      username,
      password,
      clientIp,
      headers,
      audioLanguages,
      lastAccess: Date.now(),
      servedThrough: -1,
      servedRanges: new Map(),
      highestRemovedSegment: -1,
      firstListedSegment: 0,
      startOffset: 0,
      generation: 0,
      seeking: false,
      pausedForBuffer: false,
    };
    this.sessions.set(session.id, session);
    return session;
  }

  internal(id: string | undefined): RemuxSession | undefined {
    return id ? this.sessions.get(id) : undefined;
  }

  get(id: string): RemuxSession | undefined {
    const session = this.sessions.get(id);
    if (
      !session ||
      !validateCredentials(session.username, session.password) ||
      !hasPermission(session.username, Permission.Proxy)
    )
      return undefined;
    session.lastAccess = Date.now();
    return session;
  }

  async probe(url: string, id: string): Promise<ProbeResult> {
    const started = Date.now();
    const read = async (headersOnly: boolean) => {
      const { stdout } = await execFileAsync(
        appConfig.mediaInfo.ffprobePath,
        [
          '-v',
          'error',
          ...(headersOnly ? ['-nofind_stream_info'] : []),
          '-probesize',
          PROBE_SIZE,
          '-analyzeduration',
          PROBE_DURATION,
          ...(/^https?:\/\//i.test(url)
            ? [
                '-reconnect',
                '1',
                '-reconnect_streamed',
                '1',
                '-reconnect_delay_max',
                '2',
                '-headers',
                `x-aiostreams-remux-internal: ${id}\r\n`,
              ]
            : []),
          '-show_entries',
          'format=format_name,duration:stream=index,codec_type,codec_name,width,height,sample_rate,channels:stream_tags=language,title:stream_disposition=default,comment:stream_side_data=side_data_type,dv_profile',
          '-of',
          'json',
          url,
        ],
        {
          timeout: Math.max(1, PROBE_TIMEOUT_MS - (Date.now() - started)),
          maxBuffer: 1024 * 1024,
        }
      );
      return ProbeResultSchema.parse(JSON.parse(stdout));
    };
    try {
      const languages = this.sessions.get(id)?.audioLanguages;
      // Proxy URLs can omit the filename; check their headers too, but only
      // trust a complete Matroska result before skipping packet analysis.
      const filename = url.split(/[?#]/, 1)[0].split('/').pop() ?? '';
      if (!path.extname(filename) || filename.toLowerCase().endsWith('.mkv')) {
        const headers = await read(true);
        if (
          headers.format?.format_name?.split(',').includes('matroska') &&
          completeProbe(headers, languages)
        )
          return headers;
      }
      const result = await read(false);
      if (!completeProbe(result, languages))
        throw new Error('Incomplete video or audio stream parameters');
      return result;
    } catch (error) {
      const failure =
        error instanceof Error
          ? (error as Error & {
              code?: string | number;
              killed?: boolean;
              signal?: string;
              stderr?: string;
            })
          : undefined;
      const stderr =
        typeof failure?.stderr === 'string'
          ? safeRemuxStderr(failure.stderr, url, id)
          : '';
      logger.warn(
        {
          durationMs: Date.now() - started,
          code: failure?.code,
          signal: failure?.signal,
          killed: failure?.killed,
          incomplete:
            failure?.message === 'Incomplete video or audio stream parameters',
          ...(stderr ? { stderr } : {}),
        },
        'Remux probe failed'
      );
      throw error;
    }
  }

  shouldRemux(probe: ProbeResult, audioLanguages: string[] = []): boolean {
    const video = probe.streams?.find(
      (stream) => stream.codec_type === 'video'
    );
    const selected = selectedAudio(probe, audioLanguages);
    const audio = selected?.codec_name;
    const tracks = probe.streams?.filter((s) => s.codec_type === 'audio') ?? [];
    const defaultAudio =
      tracks.find((track) => track.disposition?.default === 1) ?? tracks[0];
    if (!video || !['h264', 'hevc', 'av1'].includes(video.codec_name ?? ''))
      return false;
    if (needsDolbyVisionStrip(video)) return true;
    const mp4 = probe.format?.format_name?.split(',').includes('mp4');
    return !(
      mp4 &&
      (!audio || audioCopy.has(audio)) &&
      (!defaultAudio ||
        (!isCommentary(defaultAudio) &&
          audioCopy.has(defaultAudio.codec_name ?? '')))
    );
  }

  start(
    session: RemuxSession,
    url: string,
    probe: ProbeResult,
    startSeconds = 0
  ): Promise<void> {
    if (this.closed || this.sessions.get(session.id) !== session)
      return Promise.reject(new Error('Remux session expired'));
    if (session.starting || session.dir || session.storage || session.stopping)
      return Promise.reject(new Error('Remux is already started or stopping'));
    const pending = this.startSession(session, url, probe, startSeconds);
    session.starting = pending;
    this.starting.add(pending);
    void pending.then(
      () => {
        this.starting.delete(pending);
        if (session.starting === pending) session.starting = undefined;
      },
      () => {
        this.starting.delete(pending);
        if (session.starting === pending) session.starting = undefined;
      }
    );
    return pending;
  }

  private async startSession(
    session: RemuxSession,
    url: string,
    probe: ProbeResult,
    startSeconds: number
  ): Promise<void> {
    const storage = await selectRemuxStorage(
      [...(existsSync('/dev/shm') ? ['/dev/shm'] : []), os.tmpdir()],
      appConfig.bootstrap.remuxMaxBufferMb * 1024 * 1024,
      await availableMemory(),
      this.storagePools
    );
    session.storage = storage;
    try {
      await this.startInStorage(session, url, probe, startSeconds, storage);
    } catch (error) {
      await this.stop(session);
      throw error;
    }
  }

  private async startInStorage(
    session: RemuxSession,
    url: string,
    probe: ProbeResult,
    startSeconds: number,
    storage: RemuxStorage
  ): Promise<void> {
    if (this.sessions.get(session.id) !== session || this.closed)
      throw new Error('Remux session expired');
    const { root } = storage;
    await mkdir(root, { recursive: true, mode: 0o700 });
    const rootStat = await lstat(root);
    if (
      !rootStat.isDirectory() ||
      (rootStat.mode & 0o077) !== 0 ||
      rootStat.dev !== storage.device ||
      (typeof process.getuid === 'function' &&
        rootStat.uid !== process.getuid())
    ) {
      throw new Error(
        'Remux directory must be private, owned by this user, and on the selected filesystem'
      );
    }
    const dir = await mkdtemp(path.join(root, 'session-'));
    session.dir = dir;
    if (this.sessions.get(session.id) !== session || this.closed) {
      throw new Error('Remux session expired');
    }
    session.source = url;
    session.probe = probe;
    const duration = Number(probe.format?.duration);
    session.duration =
      Number.isFinite(duration) && duration > 0 ? duration : undefined;
    session.failed = undefined;
    session.servedThrough = -1;
    session.servedRanges.clear();
    session.highestRemovedSegment = -1;
    session.firstListedSegment = 0;
    const video = probe.streams?.find(
      (stream) => stream.codec_type === 'video'
    );
    const audio = selectedAudio(
      probe,
      session.audioLanguages,
      session.audioIndex
    );
    if (audio && audio.index === undefined)
      throw new Error('Selected audio stream is missing its index');
    session.audioIndex = audio?.index;
    const hasAudio = probe.streams?.some((s) => s.codec_type === 'audio');
    const args = [
      '-hide_banner',
      '-loglevel',
      'error',
      ...(/^https?:\/\//i.test(url)
        ? [
            '-reconnect',
            '1',
            '-reconnect_streamed',
            '1',
            '-reconnect_delay_max',
            '2',
            '-headers',
            `x-aiostreams-remux-internal: ${session.id}\r\n`,
          ]
        : []),
      '-probesize',
      PROBE_SIZE,
      '-analyzeduration',
      PROBE_DURATION,
      ...(startSeconds > 0
        ? [
            '-copyts',
            '-start_at_zero',
            '-noaccurate_seek',
            '-ss',
            String(startSeconds),
          ]
        : []),
      // Guards buffer overshoot between sweeps; the burst lets Safari start
      // without waiting on the pacing.
      '-readrate',
      '4',
      '-readrate_initial_burst',
      '10',
      '-i',
      url,
      '-map',
      '0:v:0',
      ...(audio
        ? ['-map', `0:${audio.index}?`]
        : hasAudio
          ? ['-an']
          : ['-map', '0:a:0?']),
      '-c:v',
      'copy',
      ...(video?.codec_name === 'hevc' ? ['-tag:v', 'hvc1'] : []),
      ...(video && needsDolbyVisionStrip(video)
        ? ['-bsf:v', 'dovi_rpu=strip=1,filter_units=remove_types=63']
        : []),
      ...(audioCopy.has(audio?.codec_name ?? '') || !audio
        ? ['-c:a', 'copy']
        : ['-c:a', 'aac', '-b:a', '384k', '-ac', '2']),
      // make_zero also shifts positive timestamps, losing the source keyframe
      // time that seek() and the player's full-movie timeline depend on.
      ...(startSeconds > 0 ? [] : ['-avoid_negative_ts', 'make_zero']),
      '-f',
      'hls',
      '-hls_time',
      '2',
      '-hls_list_size',
      '0',
      '-hls_flags',
      'temp_file',
      '-hls_segment_type',
      'fmp4',
      '-hls_fmp4_init_filename',
      'init.mp4',
      '-hls_segment_filename',
      path.join(session.dir, 'seg_%06d.m4s'),
      path.join(session.dir, 'playlist.m3u8'),
    ];
    const launch = (fallback: boolean) => {
      const child = spawn('ffmpeg', args, {
        stdio: ['ignore', 'ignore', 'pipe'],
      });
      session.process = child;
      let stderr = '';
      let stderrTruncated = false;
      child.stderr?.setEncoding('utf8');
      child.stderr?.on('data', (chunk: string) => {
        stderr += chunk;
        if (stderr.length > STDERR_LIMIT) {
          stderr = stderr.slice(-STDERR_LIMIT);
          stderrTruncated = true;
        }
      });
      const active = () =>
        !this.closed &&
        this.sessions.get(session.id) === session &&
        session.process === child &&
        session.dir === dir &&
        !session.stopping &&
        !session.failed;
      child.once('error', (error) => {
        if (!active()) return;
        session.failed = `FFmpeg failed to start: ${error.message}`;
        logger.error({ err: error }, 'Remux process failed');
      });
      child.once('close', (code, signal) => {
        const finish = async () => {
          if (!active()) return;
          if (code !== 0) {
            const details =
              code !== null
                ? safeRemuxStderr(stderr, url, session.id, stderrTruncated)
                : '';
            logger.warn(
              { code, signal, ...(details ? { stderr: details } : {}) },
              'Remux process exited'
            );
          }
          if (code === null) {
            session.failed = `FFmpeg exited (${signal})`;
            return;
          }
          let hasSegment = session.servedThrough >= 0;
          if (!hasSegment) {
            try {
              hasSegment = (
                await stat(path.join(dir, 'seg_000000.m4s'))
              ).isFile();
            } catch (error) {
              if ((error as NodeJS.ErrnoException).code !== 'ENOENT')
                throw error;
            }
          }
          if (!active()) return;
          hasSegment ||= session.servedThrough >= 0;
          if (!hasSegment && !fallback) {
            for (const name of await readdir(dir)) {
              if (
                !/^(?:init\.mp4|playlist\.m3u8|seg_\d{6}\.m4s)(?:\.tmp)?$/.test(
                  name
                )
              )
                continue;
              try {
                await unlink(path.join(dir, name));
              } catch (error) {
                if ((error as NodeJS.ErrnoException).code !== 'ENOENT')
                  throw error;
              }
            }
            if (!active()) return;
            logger.warn(
              'Remux process exited before its first segment; retrying'
            );
            launch(true);
          } else if (code !== 0 || !hasSegment) {
            session.failed = `FFmpeg exited (${code})`;
          }
        };
        void finish().catch((error: unknown) => {
          if (!active()) return;
          session.failed = 'Failed to retry remux startup';
          logger.error({ err: error }, 'Remux startup retry failed');
        });
      });
    };
    launch(false);
  }

  async seek(
    session: RemuxSession,
    seconds: number,
    audioIndex?: number
  ): Promise<number> {
    if (session.seeking) throw new Error('Remux seek already in progress');
    if (
      !Number.isFinite(seconds) ||
      seconds < 0 ||
      (session.duration !== undefined && seconds >= session.duration)
    ) {
      throw new Error('Invalid remux seek position');
    }
    if (!session.source || !session.probe)
      throw new Error('Remux is not started');
    if (
      audioIndex !== undefined &&
      !session.probe.streams?.some(
        (stream) => stream.codec_type === 'audio' && stream.index === audioIndex
      )
    )
      throw new Error('Invalid remux audio track');
    session.seeking = true;
    session.lastAccess = Date.now();
    try {
      const { source, probe } = session;
      if (audioIndex !== undefined) session.audioIndex = audioIndex;
      session.generation++;
      await this.stop(session);
      if (!this.sessions.has(session.id))
        throw new Error('Remux session expired');
      await this.start(session, source, probe, seconds);
      await this.readStartOffset(session, seconds);
      return session.startOffset;
    } catch (error) {
      session.failed = 'Remux seek failed';
      await this.stop(session);
      throw error;
    } finally {
      session.seeking = false;
    }
  }

  async readStartOffset(session: RemuxSession, seconds: number): Promise<void> {
    const segment = await this.file(session, 'seg_000000.m4s');
    session.startOffset = 0;
    if (!seconds) return;
    const init = path.join(path.dirname(segment), 'init.mp4');
    const { stdout } = await execFileAsync(
      appConfig.mediaInfo.ffprobePath,
      [
        '-v',
        'error',
        '-select_streams',
        'v:0',
        '-show_entries',
        'stream=start_time',
        '-of',
        'json',
        `concat:${init}|${segment}`,
      ],
      { timeout: 10_000, maxBuffer: 1024 * 1024 }
    );
    const result = z
      .object({
        streams: z.array(z.object({ start_time: z.string() })).min(1),
      })
      .parse(JSON.parse(stdout));
    const offset = Number(result.streams[0].start_time);
    if (!Number.isFinite(offset))
      throw new Error('Invalid remux start timestamp');
    session.startOffset = Math.max(0, offset);
  }

  async file(session: RemuxSession, name: string): Promise<string> {
    if (!isRemuxFileName(name)) {
      throw new Error('Invalid remux file');
    }
    if (session.failed) throw new Error(session.failed);
    if (!session.dir) throw new Error('Remux output unavailable');
    const file = path.join(session.dir, name);
    const generation = session.generation;
    const deadline = Date.now() + 45_000;
    while (Date.now() < deadline) {
      session.lastAccess = Date.now();
      if (session.failed) throw new Error(session.failed);
      if (!this.sessions.has(session.id))
        throw new Error('Remux session expired');
      if (session.generation !== generation)
        throw new Error('Remux generation changed');
      try {
        if ((await stat(file)).isFile()) return file;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    throw new Error('Timed out waiting for remux output');
  }

  async playlist(session: RemuxSession): Promise<string> {
    const generation = session.generation;
    const dir = session.dir;
    await this.file(session, 'playlist.m3u8');
    const deadline = Date.now() + PLAYLIST_WAIT_MS;
    let text: string;
    let first: number;
    while (true) {
      text = await readFile(await this.file(session, 'playlist.m3u8'), 'utf8');
      if (generation !== session.generation || dir !== session.dir)
        throw new Error('Remux generation changed');
      const snapshot = playlistSegments(text);
      first = firstAvailableSegment(session, snapshot);
      if (
        playlistWindowReady(snapshot, first) ||
        (first === 0 &&
          session.highestRemovedSegment < 0 &&
          snapshot.segments[0]?.number === 0)
      )
        break;
      if (Date.now() >= deadline) throw new RemuxPlaylistNotReadyError();
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    const lines = text.split('\n');
    session.firstListedSegment = first;
    let skipped = 0;
    const filtered: string[] = [];
    for (let i = 0; i < lines.length; i++) {
      if (
        lines[i].startsWith('#EXTINF:') &&
        /^seg_\d{6}\.m4s$/.test(lines[i + 1] ?? '')
      ) {
        const number = Number(lines[i + 1].slice(4, 10));
        if (number < first) {
          skipped++;
          i++;
          continue;
        }
      }
      filtered.push(lines[i]);
    }
    return filtered
      .map((line) => {
        if (!line.startsWith('#EXT-X-MEDIA-SEQUENCE:')) return line;
        return `#EXT-X-MEDIA-SEQUENCE:${Number(line.slice(line.indexOf(':') + 1)) + skipped}`;
      })
      .join('\n');
  }

  async served(
    session: RemuxSession,
    name: string,
    generation = session.generation,
    range?: { start: number; end: number; size: number }
  ): Promise<void> {
    const match = /^seg_(\d{6})\.m4s$/.exec(name);
    if (!match || !session.dir || generation !== session.generation) return;
    const dir = session.dir;
    const number = Number(match[1]);
    if (range) {
      if (
        !Number.isSafeInteger(range.start) ||
        !Number.isSafeInteger(range.end) ||
        !Number.isSafeInteger(range.size) ||
        range.start < 0 ||
        range.end < range.start ||
        range.end >= range.size
      )
        throw new Error('Invalid served remux range');
      const previous = session.servedRanges.get(number);
      if (previous && previous.size !== range.size)
        throw new Error('Remux segment size changed');
      const ranges = [
        ...(previous?.ranges ?? []),
        [range.start, range.end] as [number, number],
      ].sort((a, b) => a[0] - b[0]);
      const merged: [number, number][] = [];
      for (const [start, end] of ranges) {
        const last = merged.at(-1);
        if (last && start <= last[1] + 1) last[1] = Math.max(last[1], end);
        else merged.push([start, end]);
      }
      if (
        merged.length !== 1 ||
        merged[0][0] !== 0 ||
        merged[0][1] !== range.size - 1
      ) {
        session.servedRanges.set(number, { size: range.size, ranges: merged });
        return;
      }
    }
    session.servedThrough = Math.max(session.servedThrough, number);
    session.servedRanges.delete(number);
    let text: string;
    try {
      text = await readFile(path.join(dir, 'playlist.m3u8'), 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
      throw error;
    }
    if (generation !== session.generation || session.dir !== dir) return;
    const snapshot = playlistSegments(text);
    const first = firstAvailableSegment(session, snapshot);
    if (!playlistWindowReady(snapshot, first)) return;
    let entries: string[];
    try {
      entries = await readdir(dir);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
      throw error;
    }
    if (generation !== session.generation || session.dir !== dir) return;
    // Retire the range before unlinking, so concurrent playlists cannot list it.
    session.highestRemovedSegment = Math.max(
      session.highestRemovedSegment,
      first - 1
    );
    for (const entry of entries) {
      const segment = /^seg_(\d{6})\.m4s$/.exec(entry);
      if (segment && Number(segment[1]) < first) {
        try {
          await unlink(path.join(dir, entry));
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
        }
      }
    }
  }

  async remove(id: string): Promise<void> {
    const session = this.sessions.get(id);
    if (!session) return;
    this.sessions.delete(id);
    if (session.starting) await Promise.allSettled([session.starting]);
    await this.stop(session);
  }

  private stop(session: RemuxSession): Promise<void> {
    if (session.stopping) return session.stopping;
    if (session.dir || session.storage) this.cleanup.add(session);
    const stopping = this.stopSession(session);
    session.stopping = stopping;
    void stopping.then(
      () => {
        if (session.stopping === stopping) session.stopping = undefined;
      },
      () => {
        if (session.stopping === stopping) session.stopping = undefined;
      }
    );
    return stopping;
  }

  private async stopSession(session: RemuxSession): Promise<void> {
    const child = session.process;
    session.pausedForBuffer = false;
    if (child?.pid && child.exitCode === null && child.signalCode === null) {
      if (!child.kill('SIGKILL'))
        throw new Error('Failed to kill remux process');
      await new Promise<void>((resolve) =>
        child.once('close', () => resolve())
      );
    }
    session.process = undefined;
    const dir = session.dir;
    if (dir) {
      try {
        await rm(dir, { recursive: true, force: true });
      } catch (error) {
        this.cleanup.add(session);
        logger.warn({ err: error }, 'Remux directory cleanup will be retried');
        throw error;
      }
    }
    session.dir = undefined;
    const storage = session.storage;
    session.storage = undefined;
    if (storage) {
      const pool = this.storagePools.get(storage.device);
      if (pool) {
        pool.reserved -= storage.maxBytes;
        if (pool.reserved <= 0) this.storagePools.delete(storage.device);
      }
    }
    this.cleanup.delete(session);
  }

  private async sweep(): Promise<void> {
    if (this.sweeping) return;
    this.sweeping = true;
    try {
      for (const session of this.cleanup) {
        try {
          await this.stop(session);
        } catch (error) {
          logger.warn({ err: error }, 'Remux directory cleanup retry failed');
        }
      }
      const scanned: {
        session: RemuxSession;
        dir: string;
        child: ChildProcess | undefined;
        storage: RemuxStorage | undefined;
        bytes: number;
        unconsumed: number;
        segmentsAhead: number;
        readyAhead: boolean;
      }[] = [];
      for (const session of new Set([
        ...this.sessions.values(),
        ...this.cleanup,
      ])) {
        if (
          this.sessions.get(session.id) === session &&
          !session.seeking &&
          Date.now() - session.lastAccess > 30_000
        ) {
          await this.remove(session.id);
          continue;
        }
        const dir = session.dir;
        if (!dir) continue;
        const child = session.process;
        const storage = session.storage;
        let names: string[];
        try {
          names = await readdir(dir);
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue;
          throw error;
        }
        let size = 0;
        let unconsumed = 0;
        let segmentsAhead = 0;
        let readyAhead = false;
        for (const name of names) {
          let fileSize = 0;
          try {
            fileSize = (await stat(path.join(dir, name))).size;
          } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
          }
          size += fileSize;
          const match = /^seg_(\d{6})\.m4s(\.tmp)?$/.exec(name);
          if (match && Number(match[1]) > session.servedThrough) {
            unconsumed += fileSize;
            if (!match[2]) {
              readyAhead = true;
              segmentsAhead++;
            }
          }
        }
        scanned.push({
          session,
          dir,
          child,
          storage,
          bytes: size,
          unconsumed,
          segmentsAhead,
          readyAhead,
        });
      }
      const isActive = ({
        session,
        dir,
        child,
        storage,
      }: (typeof scanned)[number]) =>
        this.sessions.get(session.id) === session &&
        session.dir === dir &&
        session.process === child &&
        session.storage === storage &&
        !session.stopping;
      const active = scanned.filter(isActive);
      let bytes = 0;
      let unconsumedBytes = 0;
      const filesystemBytes = new Map<number, number>();
      for (const entry of active) {
        bytes += entry.bytes;
        unconsumedBytes += entry.unconsumed;
      }
      for (const entry of scanned) {
        const { session, dir, storage } = entry;
        const awaitingCleanup =
          this.cleanup.has(session) &&
          session.dir === dir &&
          session.storage === storage;
        if (!isActive(entry) && !awaitingCleanup) continue;
        if (entry.storage)
          filesystemBytes.set(
            entry.storage.device,
            (filesystemBytes.get(entry.storage.device) ?? 0) + entry.bytes
          );
      }
      const limit = appConfig.bootstrap.remuxMaxBufferMb * 1024 * 1024;
      for (const entry of active) {
        const { session, child, unconsumed, segmentsAhead, readyAhead } = entry;
        if (
          !isActive(entry) ||
          !child?.pid ||
          child.exitCode !== null ||
          child.signalCode !== null
        )
          continue;
        const sessionLimit = Math.min(
          limit,
          session.storage?.maxBytes ?? limit
        );
        const pool =
          session.storage && this.storagePools.get(session.storage.device);
        const onFilesystem = session.storage
          ? (filesystemBytes.get(session.storage.device) ?? 0)
          : 0;
        const factor = session.pausedForBuffer ? 0.7 : 1;
        const pause =
          readyAhead &&
          (unconsumedBytes >= limit * factor ||
            unconsumed >= sessionLimit * factor ||
            (!!pool && onFilesystem >= pool.limit * factor) ||
            segmentsAhead >= MAX_SEGMENTS_AHEAD * factor);
        if (pause !== session.pausedForBuffer) {
          if (process.platform === 'win32' && pause) continue;
          const signal = pause ? 'SIGSTOP' : 'SIGCONT';
          if (!child.kill(signal))
            throw new Error(`Failed to send ${signal} to remux process`);
          session.pausedForBuffer = pause;
        }
      }
      if (
        bytes > limit * 2 ||
        active.some(
          ({ session, bytes: size }) =>
            size > (session.storage?.maxBytes ?? limit) * 2 ||
            (session.storage &&
              (filesystemBytes.get(session.storage.device) ?? 0) >
                (this.storagePools.get(session.storage.device)?.safetyLimit ??
                  limit * 1.3))
        )
      ) {
        const largest = active
          .filter((entry) => {
            const { session, bytes: size } = entry;
            return (
              isActive(entry) &&
              (bytes > limit * 2 ||
                size > (session.storage?.maxBytes ?? limit) * 2 ||
                (session.storage &&
                  (filesystemBytes.get(session.storage.device) ?? 0) >
                    (this.storagePools.get(session.storage.device)
                      ?.safetyLimit ?? limit * 1.3)))
            );
          })
          .sort((a, b) => b.bytes - a.bytes)[0];
        if (largest) {
          largest.session.failed = 'Remux buffer limit exceeded';
          logger.warn(
            { bytes, sessionBytes: largest.bytes },
            'Remux buffer exceeded safety limit; stopping largest session'
          );
          await this.stop(largest.session);
        }
      }
    } finally {
      this.sweeping = false;
      if (this.closed && this.closing === 0 && this.cleanup.size === 0)
        clearInterval(this.timer);
    }
  }

  async close(): Promise<void> {
    this.closed = true;
    this.closing++;
    try {
      const sessions = [...this.sessions.values()];
      const results = await Promise.allSettled(
        sessions.map((session) => this.remove(session.id))
      );
      await Promise.allSettled([...this.starting]);
      const retries = await Promise.allSettled(
        [...this.cleanup].map((session) => this.stop(session))
      );
      const errors = retries.flatMap((result) =>
        result.status === 'rejected' ? [result.reason] : []
      );
      for (let i = 0; i < results.length; i++) {
        const result = results[i];
        if (
          result.status === 'rejected' &&
          !this.cleanup.has(sessions[i]) &&
          (sessions[i].dir || sessions[i].storage)
        )
          errors.push(result.reason);
      }
      if (errors.length)
        throw new AggregateError(errors, 'Remux cleanup failed');
    } finally {
      this.closing--;
      if (this.closing === 0 && this.cleanup.size === 0)
        clearInterval(this.timer);
    }
  }

  closeSync(): void {
    this.closed = true;
    for (const session of new Set([
      ...this.sessions.values(),
      ...this.cleanup,
    ])) {
      session.process?.kill('SIGKILL');
      if (session.dir) {
        try {
          rmSync(session.dir, { recursive: true, force: true });
        } catch (error) {
          logger.error({ err: error }, 'Remux exit cleanup failed');
        }
      }
    }
    this.sessions.clear();
  }
}

export const remuxManager = new RemuxManager();
process.once('exit', () => remuxManager.closeSync());
