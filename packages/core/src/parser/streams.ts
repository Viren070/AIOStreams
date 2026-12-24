import bytes from 'bytes';
import { Stream, ParsedStream, Addon, ParsedFile } from '../db/index.js';
import {
  constants,
  createLogger,
  Env,
  FULL_LANGUAGE_MAPPING,
  getLanguageDisplayName,
  normaliseLanguage,
  normaliseLangCode,
  ServiceId,
} from '../utils/index.js';
import { config as appConfig } from '../config/index.js';
import FileParser from './file.js';
import { breathe } from '../offload/index.js';
import { TITLE_BATCH_SIZE, warmFiles, warmTitles } from '../offload/titles.js';
import { parseTorrentTitleCached } from './title.js';
import {
  parseAgeString,
  parseDuration,
  extractInfoHashFromMagnet,
  convertFlagToLanguage,
  getRegexForTextAfterEmojis,
} from './utils.js';
import {
  mergeParsedFiles,
  arrayMerge,
  applySeasonPackHeuristics,
} from './merge.js';

const logger = createLogger('parser');

const PARSE_SLICE_MS = 8;
const DEFAULT_INDEXER_EMOJIS = ['🌐', '⚙️', '🔗', '🔎', '🔍', '☁️'];

let serviceRegexes: { id: ServiceId; regex: RegExp }[] | undefined;

function getServiceRegexes(): { id: ServiceId; regex: RegExp }[] {
  serviceRegexes ??= Object.values(constants.SERVICE_DETAILS).map(
    (service) => ({
      id: service.id,
      regex: new RegExp(
        `(^|(?<![^ |[(_\\/\\-.]))(${service.knownNames.join('|')})(?=[ ⬇️⏳⚡☁️🌩️📫+/|\\)\\]_.-]|$|\n)`,
        'im'
      ),
    })
  );
  return serviceRegexes;
}

class StreamParser {
  private count = 0;
  get errorRegexes(): { pattern: RegExp; message: string }[] | undefined {
    return [
      {
        pattern: /invalid\s+\w+\s+(account|apikey|token)/i,
        message: 'Invalid account or apikey or token',
      },
      {
        pattern: /public\s+rate[-\s]?limit\s+exceeded/i,
        message: 'Public rate limit exceeded',
      },
    ];
  }
  protected get filenameRegex(): RegExp | undefined {
    return undefined;
  }
  protected get folderNameRegex(): RegExp | undefined {
    return undefined;
  }

  protected get sizeRegex(): RegExp | undefined {
    return /(\d+(\.\d+)?)\s?(KB|MB|GB|TB)/i;
  }
  protected get sizeK(): 1024 | 1000 {
    return 1024;
  }

  protected get seedersRegex(): RegExp | undefined {
    return /[👥👤]\s*(\d+)/u;
  }

  protected get indexerEmojis(): string[] {
    return DEFAULT_INDEXER_EMOJIS;
  }

  protected get indexerRegex(): RegExp | undefined {
    return getRegexForTextAfterEmojis(this.indexerEmojis);
  }

  protected get ageRegex(): RegExp | undefined {
    return undefined;
  }

  constructor(protected readonly addon: Addon) {}

  protected getReleaseKey(stream: Stream): string | undefined {
    return undefined;
  }

  protected getIdMatched(stream: Stream): boolean | undefined {
    return undefined;
  }

  parse(stream: Stream): ParsedStream | { skip: true } {
    const parser = this.parseStream(stream);
    let step = parser.next();
    while (!step.done) step = parser.next();
    return step.value;
  }

  /** Pause at each title probe or file parse so only names actually needed are warmed. */
  async parseMany(streams: Stream[]): Promise<ParsedStream[]> {
    const results: (ParsedStream | { skip: true })[] = [];
    let sliceStart = performance.now();
    for (let start = 0; start < streams.length; start += TITLE_BATCH_SIZE) {
      const batch = streams.slice(start, start + TITLE_BATCH_SIZE);
      let pending = batch.map((stream, i) => ({
        parser: this.parseStream(stream),
        index: start + i,
      }));
      while (pending.length) {
        const titles: string[] = [];
        const files: string[] = [];
        const next: typeof pending = [];
        for (const entry of pending) {
          if (performance.now() - sliceStart >= PARSE_SLICE_MS) {
            await breathe();
            sliceStart = performance.now();
          }
          const step = entry.parser.next();
          if (step.done) {
            results[entry.index] = step.value;
          } else {
            if (typeof step.value === 'string') titles.push(step.value);
            else files.push(...step.value);
            next.push(entry);
          }
        }
        if (titles.length) await warmTitles(titles);
        if (files.length) await warmFiles(files);
        pending = next;
      }
    }
    return results.filter(
      (stream): stream is ParsedStream => !('skip' in stream)
    );
  }

  protected *parseStream(
    stream: Stream
  ): Generator<string | string[], ParsedStream | { skip: true }> {
    if (this.shouldSkip(stream)) {
      return { skip: true };
    }
    stream.description = stream.description || stream.title;
    if (stream.url && stream.url.startsWith('magnet:')) {
      stream.infoHash = extractInfoHashFromMagnet(stream.url);
      stream.url = undefined;
    }

    let parsedStream: ParsedStream = {
      id: this.getRandomId(),
      addon: this.addon,
      type: 'http',
      proxied: this.isProxied(stream),
      url: this.applyUrlModifications(stream.url ?? undefined),
      nzbUrl: stream.nzbUrl || undefined,
      infoUrl: stream.infoUrl || undefined,
      releaseKey: this.getReleaseKey(stream),
      idMatched: this.getIdMatched(stream),
      tarUrls: stream.tarUrls ?? undefined,
      tgzUrls: stream.tgzUrls ?? undefined,
      '7zipUrls': stream['7zipUrls'] ?? undefined,
      rarUrls: stream.rarUrls ?? undefined,
      servers: stream.servers ?? undefined,
      externalUrl: stream.externalUrl ?? undefined,
      ytId: stream.ytId ?? undefined,
      subtitles: stream.subtitles ?? undefined,
      requestHeaders: stream.behaviorHints?.proxyHeaders?.request,
      responseHeaders: stream.behaviorHints?.proxyHeaders?.response,
      notWebReady: stream.behaviorHints?.notWebReady ?? undefined,
      videoHash: stream.behaviorHints?.videoHash ?? undefined,
      originalName: stream.name ?? undefined,
      originalDescription: (stream.description || stream.title) ?? undefined,
      otherBehaviorHints: stream.behaviorHints ?? undefined,
    };

    this.raiseErrorIfNecessary(stream, parsedStream);

    parsedStream.error = this.getError(stream, parsedStream);
    if (parsedStream.error) {
      parsedStream.type = constants.ERROR_STREAM_TYPE;
      return parsedStream;
    }

    const infoStream = this.isInfoStream(stream);
    if (infoStream) {
      parsedStream.message = infoStream;
      parsedStream.type = constants.INFO_STREAM_TYPE;
      return parsedStream;
    }

    const normaliseText = (text: string) => {
      return text
        .replace(
          /(mkv|mp4|avi|mov|wmv|flv|webm|m4v|mpg|mpeg|3gp|3g2|m2ts|ts|vob|ogv|ogm|divx|xvid|rm|rmvb|asf|mxf|mka|mks|mk3d|webm|f4v|f4p|f4a|f4b)$/i,
          ''
        )
        .replace(/[^\p{L}\p{N}+]/gu, '')

        .toLowerCase()
        .trim();
    };

    parsedStream.filename = yield* this.getFilename(stream, parsedStream);
    parsedStream.folderName = this.getFolder(stream, parsedStream);
    if (
      parsedStream.folderName &&
      parsedStream.filename &&
      normaliseText(parsedStream.folderName) ===
        normaliseText(parsedStream.filename)
    ) {
      parsedStream.folderName = undefined;
    }
    parsedStream.size = this.getSize(stream, parsedStream);
    parsedStream.folderSize = this.getFolderSize(stream, parsedStream);
    if (
      parsedStream.size &&
      parsedStream.folderSize &&
      Math.abs(parsedStream.size - parsedStream.folderSize) /
        parsedStream.size <
        0.05
    ) {
      parsedStream.folderSize = undefined;
    }
    parsedStream.indexer = this.getIndexer(stream, parsedStream);
    parsedStream.service = this.getService(stream, parsedStream);
    parsedStream.duration = this.getDuration(stream, parsedStream);
    parsedStream.type = this.getStreamType(
      stream,
      parsedStream.service,
      parsedStream
    );
    parsedStream.library = this.getInLibrary(stream, parsedStream);
    parsedStream.age = this.getAge(stream, parsedStream);
    parsedStream.bitrate = this.getBitrate(stream, parsedStream);
    parsedStream.message = this.getMessage(stream, parsedStream);

    parsedStream.parsedFile = yield* this.getParsedFile(stream, parsedStream);

    const infoHash = stream.infoHash ?? this.getInfoHash(stream, parsedStream);
    parsedStream.torrent = {
      infoHash,
      file: infoHash
        ? this.getTorrentFile(stream, parsedStream)?.trim() || undefined
        : undefined,
      title: infoHash
        ? this.getTorrentTitle(stream, parsedStream)?.trim() || undefined
        : undefined,
      seeders: this.getSeeders(stream, parsedStream),
      sources: stream.sources ?? undefined,
      fileIdx:
        stream.fileIdx ?? this.getFileIdx(stream, parsedStream) ?? undefined,
      private: this.isPrivate(stream, parsedStream),
      freeleech: this.isFreeleech(stream, parsedStream),
    };

    parsedStream.extra = this.getExtras(stream, parsedStream);

    return parsedStream;
  }

  protected getExtras(
    _stream: Stream,
    _currentParsedStream: ParsedStream
  ): ParsedStream['extra'] {
    return undefined;
  }

  protected getRandomId(): string {
    return `${this.addon.instanceId}-${this.count++}`;
  }

  protected applyUrlModifications(url: string | undefined): string | undefined {
    if (url && appConfig.resources.streamUrlMappings) {
      let streamUrl;
      try {
        streamUrl = new URL(url);
      } catch (e) {
        return url;
      }
      for (const [key, value] of Object.entries(
        appConfig.resources.streamUrlMappings
      )) {
        if (streamUrl.origin === key) {
          const mappedUrl = new URL(value);
          streamUrl.protocol = mappedUrl.protocol;
          streamUrl.host = mappedUrl.host;
          streamUrl.port = mappedUrl.port;
        }
      }
      return streamUrl.toString();
    }
    return url;
  }

  protected shouldSkip(stream: Stream): boolean {
    return false;
  }

  protected raiseErrorIfNecessary(
    stream: Stream,
    currentParsedStream: ParsedStream
  ) {
    if (!this.errorRegexes) {
      return;
    }
    for (const errorRegex of this.errorRegexes) {
      if (errorRegex.pattern.test(stream.description || stream.title || '')) {
        throw new Error(errorRegex.message);
      }
    }
  }

  protected getError(
    stream: Stream,
    currentParsedStream: ParsedStream
  ): ParsedStream['error'] | undefined {
    return undefined;
  }

  protected *getFilename(
    stream: Stream,
    currentParsedStream: ParsedStream
  ): Generator<string, string | undefined> {
    let filename = stream.behaviorHints?.filename;

    if (filename) {
      return filename;
    }

    const description = stream.description || stream.title;
    if (!description) {
      return undefined;
    }

    if (this.filenameRegex) {
      const match = description.match(this.filenameRegex);
      if (match) {
        return match[1];
      }
    }

    // attempt to find a filename by finding the most suitable line that has more info
    const lines = description.split('\n');
    let probes = 0;
    for (const line of lines) {
      if (!line.trim()) continue;
      if (++probes > 5) break;
      yield line;
      const parsed = parseTorrentTitleCached(line);
      if (parsed.year || parsed.seasons?.length || parsed.episodes?.length) {
        filename = line;
        break;
      }
    }

    if (!filename) {
      filename = lines[0];
    }
    return filename
      ?.trim()
      ?.replace(/^\p{Emoji_Presentation}+/gu, '')
      ?.replace(/^[^\s:]+:\s*/, '');
  }

  protected getFolder(
    stream: Stream,
    currentParsedStream: ParsedStream
  ): string | undefined {
    if (this.folderNameRegex) {
      const match = stream.description?.match(this.folderNameRegex);
      if (match) {
        return match[1];
      }
    }
    if (typeof stream.behaviorHints?.folderName === 'string') {
      return stream.behaviorHints.folderName;
    }
    return undefined;
  }

  protected getResolution(
    stream: Stream,
    currentParsedStream: ParsedStream
  ): string | undefined {
    return undefined; //
  }

  protected getReleaseGroup(
    stream: Stream,
    currentParsedStream: ParsedStream
  ): string | undefined {
    return undefined; //
  }

  protected getSize(
    stream: Stream,
    currentParsedStream: ParsedStream
  ): number | undefined {
    let description = stream.description || stream.title;
    if (currentParsedStream.filename && description) {
      description = description.replace(currentParsedStream.filename, '');
    }
    if (currentParsedStream.folderName && description) {
      description = description.replace(currentParsedStream.folderName, '');
    }
    let size =
      stream.behaviorHints?.videoSize ||
      (stream as any).size ||
      (stream as any).sizeBytes ||
      (stream as any).sizebytes ||
      (description && this.calculateBytesFromSizeString(description)) ||
      (stream.name && this.calculateBytesFromSizeString(stream.name));

    if (typeof size === 'string') {
      size = bytes.parse(size);
    } else if (typeof size === 'number') {
      size = Math.round(size);
    }

    if (Number.isFinite(size) && size > 0) {
      return size;
    }
  }

  protected getFolderSize(
    stream: Stream,
    currentParsedStream: ParsedStream
  ): number | undefined {
    if (
      (stream.behaviorHints?.folderSize !== undefined &&
        typeof stream.behaviorHints?.folderSize === 'number') ||
      typeof stream.behaviorHints?.folderSize === 'string'
    ) {
      return (
        bytes.parse(stream.behaviorHints?.folderSize.toString()) ?? undefined
      );
    }
    return undefined;
  }

  protected getSeeders(
    stream: Stream,
    currentParsedStream: ParsedStream
  ): number | undefined {
    const seeders = stream.behaviorHints?.seeders;
    if (typeof seeders === 'number' && seeders >= 0) {
      return Math.round(seeders);
    }
    const regex = this.seedersRegex;
    if (!regex) {
      return undefined;
    }
    const match = stream.description?.match(regex);
    if (match) {
      return parseInt(match[1]);
    }

    return undefined;
  }

  protected getAge(
    stream: Stream,
    currentParsedStream: ParsedStream
  ): number | undefined {
    const publishDate = stream.behaviorHints?.publishDate;
    if (typeof publishDate === 'string') {
      const published = Date.parse(publishDate);
      if (!Number.isNaN(published)) {
        return Math.max(0, (Date.now() - published) / 3_600_000);
      }
    }
    const regex = this.ageRegex;
    if (!regex) {
      return undefined;
    }
    const match = stream.description?.match(regex);
    if (match) {
      return parseAgeString(match[1]);
    }

    return undefined;
  }

  /**
   * Converts age strings like "1d", "5h", "30m", "456d" to hours
   * @param ageString - The age string to parse (e.g. "1d", "5h", "30m")
   * @returns The age in hours, or undefined if parsing fails
   */

  protected isProxied(stream: Stream): boolean {
    return false;
  }

  protected isPrivate(
    stream: Stream,
    currentParsedStream: ParsedStream
  ): boolean | undefined {
    return false;
  }

  protected isFreeleech(
    stream: Stream,
    currentParsedStream: ParsedStream
  ): boolean | undefined {
    return false;
  }

  protected getIndexer(
    stream: Stream,
    currentParsedStream: ParsedStream
  ): string | undefined {
    const indexer = stream.behaviorHints?.indexer;
    if (typeof indexer === 'string' && indexer.trim()) {
      return indexer.trim();
    }
    const regex = this.indexerRegex;
    if (!regex) {
      return undefined;
    }
    const match = stream.description?.match(regex);
    if (match) {
      return match[1].trim();
    }

    return undefined;
  }

  protected isInfoStream(stream: Stream): string | undefined {
    return undefined;
  }

  protected getMessage(
    stream: Stream,
    currentParsedStream: ParsedStream
  ): string | undefined {
    return undefined;
  }

  protected getService(
    stream: Stream,
    currentParsedStream: ParsedStream
  ): ParsedStream['service'] | undefined {
    const service = stream.behaviorHints?.service;
    if (
      typeof service === 'string' &&
      (constants.SERVICES as readonly string[]).includes(service)
    ) {
      return {
        id: service as ServiceId,
        cached: stream.behaviorHints?.cached === true,
      };
    }
    return this.parseServiceData(stream.name || '');
  }

  protected getInfoHash(
    stream: Stream,
    currentParsedStream: ParsedStream
  ): string | undefined {
    if (!stream.url) return undefined;
    try {
      return decodeURIComponent(stream.url).match(
        /(?:(?<=btih:)|(?<=[-/[(;:&]))[a-fA-F0-9]{40}(?=$|[-\]\)/:;&?])/
      )?.[0];
    } catch {
      return undefined;
    }
  }

  protected getFileIdx(
    stream: Stream,
    currentParsedStream: ParsedStream
  ): number | undefined {
    return undefined;
  }

  /** A file inside the torrent, only where the addon names one reliably. */
  protected getTorrentFile(
    _stream: Stream,
    _currentParsedStream: ParsedStream
  ): string | undefined {
    return undefined;
  }

  protected getTorrentTitle(
    _stream: Stream,
    _currentParsedStream: ParsedStream
  ): string | undefined {
    return undefined;
  }

  protected getDuration(
    stream: Stream,
    currentParsedStream: ParsedStream
  ): number | undefined {
    const duration = stream.behaviorHints?.duration;
    if (typeof duration === 'number' && duration > 0) {
      return Math.round(duration * 1000);
    }
    return parseDuration(stream.description || '');
  }

  protected getBitrate(
    _: Stream,
    currentParsedStream: ParsedStream
  ): number | undefined {
    if (
      currentParsedStream.size &&
      currentParsedStream.duration &&
      !currentParsedStream.bitrate
    ) {
      const sizeBits = currentParsedStream.size * 8;
      const durationSeconds = currentParsedStream.duration / 1000;
      if (durationSeconds > 0) {
        return Math.round(sizeBits / durationSeconds);
      }
    }
    return undefined;
  }

  /** An HLS playlist, whatever query string the url carries. */
  protected isHlsUrl(url: string | null | undefined): boolean {
    if (!url) return false;
    const path = url.split('#')[0].split('?')[0];
    return /\.m3u8?$/i.test(path);
  }

  protected getStreamType(
    stream: Stream,
    service: ParsedStream['service'],
    currentParsedStream: ParsedStream
  ): ParsedStream['type'] {
    if (this.isHlsUrl(stream.url)) {
      return 'live';
    }

    if (stream.externalUrl && !stream.url) {
      return 'external';
    }

    if (service?.id === constants.EASYNEWS_SERVICE) {
      return 'usenet';
    } else if (service) {
      return 'debrid';
    }

    if (stream.url) {
      return 'http';
    }

    if (stream.infoHash) {
      return 'p2p';
    }

    if (stream.ytId) {
      return 'youtube';
    }

    if (stream.nzbUrl) {
      return 'stremio-usenet';
    }
    if (
      stream['7zipUrls']?.length ||
      stream.rarUrls?.length ||
      stream?.tarUrls?.length ||
      stream.tgzUrls?.length
    ) {
      return 'archive';
    }
    throw new Error('Invalid stream, missing a required stream property');
  }

  protected getParsedFileMergeOverrides(
    stream: Stream,
    currentParsedStream: ParsedStream
  ): Partial<ParsedFile> {
    return {};
  }

  protected *parseNames(parsedStream: ParsedStream) {
    yield [parsedStream.folderName, parsedStream.filename].filter(
      (name): name is string => !!name
    );
    const folderParsed = parsedStream.folderName
      ? FileParser.parse(parsedStream.folderName)
      : undefined;
    const fileParsed = parsedStream.filename
      ? FileParser.parse(parsedStream.filename)
      : undefined;
    return { folderParsed, fileParsed };
  }

  /**
   * Parses the filename and folder name from the stream, merges the results,
   * and applies season-pack detection heuristics.
   */
  protected *getParsedFile(
    stream: Stream,
    parsedStream: ParsedStream
  ): Generator<string[], ParsedFile | undefined> {
    const { folderParsed, fileParsed } = yield* this.parseNames(parsedStream);

    const merged = mergeParsedFiles(fileParsed, folderParsed, {
      // Overrides to include any info we can extract from the stream description
      resolution:
        this.getResolution(stream, parsedStream) ||
        fileParsed?.resolution ||
        folderParsed?.resolution,
      releaseGroup:
        this.getReleaseGroup(stream, parsedStream) ||
        fileParsed?.releaseGroup ||
        folderParsed?.releaseGroup,
      languages: arrayMerge(
        arrayMerge(folderParsed?.languages, fileParsed?.languages),
        this.getLanguages(stream, parsedStream)
      ),
      subtitles: arrayMerge(
        arrayMerge(folderParsed?.subtitles, fileParsed?.subtitles),
        this.getSubtitles(stream, parsedStream)
      ),
      ...this.getParsedFileMergeOverrides(stream, parsedStream),
    });

    if (!merged) return undefined;

    return applySeasonPackHeuristics(merged, {
      size: parsedStream.size,
      folderSize: parsedStream.folderSize,
    });
  }

  /**
   * Extracts languages from the stream description using country flags.
   * @param stream - The stream object containing the description.
   * @param currentParsedStream - The current parsed stream object.
   * @returns An array of language strings.
   */
  protected getLanguages(
    stream: Stream,
    currentParsedStream: ParsedStream
  ): string[] {
    const countryFlagPattern = /[\u{1F1E6}-\u{1F1FF}]{2}/gu;
    const descriptionMatches = stream.description?.match(countryFlagPattern);
    const nameMatches = stream.name?.match(countryFlagPattern);
    const flags = [
      ...(descriptionMatches ? [...new Set(descriptionMatches)] : []),
      ...(nameMatches ? [...new Set(nameMatches)] : []),
    ];
    return flags
      .map((flag) => convertFlagToLanguage(flag))
      .filter((language) => language !== undefined);
  }

  /**
   * Subtitle languages the addon says ship with the stream.
   */
  protected getSubtitles(
    stream: Stream,
    currentParsedStream: ParsedStream
  ): string[] {
    return [];
  }

  /** Languages of `stream.subtitles`, for presets whose attached subs ship with the release. */
  protected attachedSubtitleLanguages(stream: Stream): string[] {
    return (stream.subtitles ?? [])
      .map((subtitle) => normaliseLanguage(subtitle.lang))
      .filter((language) => language !== undefined);
  }

  protected convertISO6392ToLanguage(code: string): string | undefined {
    const normalised = normaliseLangCode(code);
    const lang = FULL_LANGUAGE_MAPPING.find(
      (language) => language.iso_639_2 === normalised
    );
    return lang ? getLanguageDisplayName(lang) : undefined;
  }

  protected getInLibrary(
    stream: Stream,
    currentParsedStream: ParsedStream
  ): boolean {
    return this.addon.library ?? false;
  }

  protected calculateBytesFromSizeString(
    size: string,
    sizeRegex?: RegExp
  ): number | undefined {
    const k = this.sizeK;
    const sizePattern = sizeRegex || this.sizeRegex;
    if (!sizePattern) {
      return undefined;
    }
    const match = size.match(sizePattern);
    if (!match) return 0;
    const value = parseFloat(match[1]);
    const unit = match[3];
    let result = 0;
    switch (unit.toUpperCase()) {
      case 'TB':
        result = value * k * k * k * k;
        break;
      case 'GB':
        result = value * k * k * k;
        break;
      case 'MB':
        result = value * k * k;
        break;
      case 'KB':
        result = value * k;
        break;
      default:
        return 0;
    }
    return Math.round(result);
  }

  protected parseServiceData(
    string: string
  ): ParsedStream['service'] | undefined {
    const cleanString = string.replace(/web-?dl/i, '');
    const cachedSymbols = ['⚡', '🚀', 'cached', '🌩️', '📫'];
    const uncachedSymbols = ['⏳', 'download', 'UNCACHED', '☁️'];
    let streamService: ParsedStream['service'] | undefined;
    getServiceRegexes().forEach(({ id, regex }) => {
      // check if the string contains the regex
      const match = cleanString.match(regex);
      if (match) {
        let cached: boolean = false;
        const followedByPlus =
          cleanString[(match.index ?? 0) + match[0].length] === '+';
        // check if any of the uncachedSymbols are in the string
        if (uncachedSymbols.some((symbol) => string.includes(symbol))) {
          cached = false;
        }
        // check if any of the cachedSymbols are in the string
        else if (
          followedByPlus ||
          cachedSymbols.some((symbol) => string.includes(symbol))
        ) {
          cached = true;
        }

        streamService = {
          id,
          cached: cached,
        };
      }
    });
    return streamService;
  }
}

export default StreamParser;
