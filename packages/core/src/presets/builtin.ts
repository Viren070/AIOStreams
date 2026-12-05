import { Option, ParsedStream, Stream, UserData } from '../db/index.js';
import { StreamParser, getRegexForTextAfterEmojis } from '../parser/index.js';
import FileParser from '../parser/file.js';
import {
  arrayMerge,
  mergeParsedFiles,
  applySeasonPackHeuristics,
} from '../parser/merge.js';
import { ServiceId } from '../utils/constants.js';
import {
  constants,
  ParsedMediaInfo,
  normaliseParsedMediaInfo,
  supportedCapabilities,
  toUrlSafeBase64,
} from '../utils/index.js';
import { Preset } from './preset.js';
import { releaseKeyKind } from '../release-blocklist/keys.js';
import { stremthruSpecialCases } from './stremthru.js';
import { encodeQbittorrentCredential } from '../debrid/qbittorrent/index.js';

export class BuiltinStreamParser extends StreamParser {
  protected override getReleaseKey(stream: Stream): string | undefined {
    return releaseKeyKind(stream.releaseKey) === 'usenet'
      ? stream.releaseKey
      : undefined;
  }

  protected override getIdMatched(stream: Stream): boolean | undefined {
    return stream.idMatched === true ? true : undefined;
  }

  protected override getLanguages(
    stream: Stream,
    currentParsedStream: ParsedStream
  ): string[] {
    const languages = super.getLanguages(stream, currentParsedStream);
    const builtinLanguages = (stream as Record<string, unknown>).languages as
      string[] | undefined;
    if (builtinLanguages) {
      for (const lang of builtinLanguages) {
        if (!languages.includes(lang)) {
          languages.push(lang);
        }
      }
    }
    return languages;
  }

  protected override getParsedFile(stream: Stream, parsedStream: ParsedStream) {
    const folderParsed = parsedStream.folderName
      ? FileParser.parse(parsedStream.folderName)
      : undefined;
    const fileParsed = parsedStream.filename
      ? FileParser.parse(parsedStream.filename)
      : undefined;
    const provided = stream.parsedMediaInfo as ParsedMediaInfo | undefined;
    if (provided) {
      if (typeof provided.duration === 'number')
        parsedStream.duration = provided.duration * 1000;
      if (typeof provided.bitrate === 'number')
        parsedStream.bitrate = provided.bitrate;
    }

    const providedParsedMediaInfo = normaliseParsedMediaInfo(provided);

    const merged = mergeParsedFiles(fileParsed, folderParsed, {
      ...providedParsedMediaInfo,
      resolution:
        providedParsedMediaInfo?.resolution ||
        this.getResolution(stream, parsedStream) ||
        fileParsed?.resolution ||
        folderParsed?.resolution,
      releaseGroup:
        this.getReleaseGroup(stream, parsedStream) ||
        fileParsed?.releaseGroup ||
        folderParsed?.releaseGroup,
      languages: providedParsedMediaInfo?.languages?.length
        ? [...providedParsedMediaInfo.languages]
        : arrayMerge(
            arrayMerge(folderParsed?.languages, fileParsed?.languages),
            this.getLanguages(stream, parsedStream)
          ),
      subtitles: providedParsedMediaInfo?.subtitles?.length
        ? [...providedParsedMediaInfo.subtitles]
        : arrayMerge(folderParsed?.subtitles, fileParsed?.subtitles),
      audioTags: arrayMerge(
        providedParsedMediaInfo?.audioTags,
        arrayMerge(folderParsed?.audioTags, fileParsed?.audioTags)
      ),
      audioChannels: arrayMerge(
        providedParsedMediaInfo?.audioChannels,
        arrayMerge(folderParsed?.audioChannels, fileParsed?.audioChannels)
      ),
      visualTags: arrayMerge(
        providedParsedMediaInfo?.visualTags,
        arrayMerge(folderParsed?.visualTags, fileParsed?.visualTags)
      ),
      encode:
        providedParsedMediaInfo?.encode ||
        fileParsed?.encode ||
        folderParsed?.encode,
      hasChapters: providedParsedMediaInfo?.hasChapters,
    });

    if (!merged) return undefined;

    return applySeasonPackHeuristics(merged, {
      size: parsedStream.size,
      folderSize: parsedStream.folderSize,
    });
  }

  protected getFolder(
    stream: Stream,
    currentParsedStream: ParsedStream
  ): string | undefined {
    if (!stream.description) {
      return undefined;
    }
    const folderName = stream.description.split('\n')[0];
    return folderName.trim() || undefined;
  }

  // An index below 0 means no file was picked and the name is the torrent's.
  protected override getTorrentFile(stream: Stream): string | undefined {
    return (stream.fileIdx ?? -1) >= 0
      ? (stream.behaviorHints?.filename ?? undefined)
      : undefined;
  }

  protected override getTorrentTitle(
    stream: Stream,
    currentParsedStream: ParsedStream
  ): string | undefined {
    return this.getFolder(stream, currentParsedStream);
  }

  protected getError(
    stream: Stream,
    currentParsedStream: ParsedStream
  ): ParsedStream['error'] | undefined {
    if (stream.name?.startsWith('[❌]')) {
      return {
        // title: stream.name.replace('[❌]', ''),
        title: this.addon.name,
        description: stream.description || 'Unknown error',
      };
    }
    return undefined;
  }

  protected getService(
    stream: Stream,
    currentParsedStream: ParsedStream
  ): ParsedStream['service'] | undefined {
    const service = this.parseServiceData(
      stream.name?.replace('Easynews', '') || ''
    );
    if (
      service &&
      (service.id === constants.NZBDAV_SERVICE ||
        service.id === constants.ALTMOUNT_SERVICE)
    ) {
      currentParsedStream.proxied = !stream.behaviorHints?.proxyHeaders;
    }
    return service;
  }

  protected parseServiceData(
    string: string
  ): ParsedStream['service'] | undefined {
    return super.parseServiceData(string.replace('TorBox', ''));
  }

  protected getInLibrary(
    stream: Stream,
    currentParsedStream: ParsedStream
  ): boolean {
    return stream.name?.includes('🗃️') ?? false;
  }

  protected getAge(
    stream: Stream,
    currentParsedStream: ParsedStream
  ): number | undefined {
    if (typeof stream.age === 'number') {
      currentParsedStream.duration = undefined;
      return stream.age;
    }
  }

  protected override isPrivate(
    stream: Stream,
    _currentParsedStream: ParsedStream
  ): boolean | undefined {
    return stream.name?.includes('🔑') ? true : false;
  }

  protected override isFreeleech(
    stream: Stream,
    _currentParsedStream: ParsedStream
  ): boolean | undefined {
    return stream.name?.includes('FREELEECH') ? true : false;
  }

  protected getStreamType(
    stream: Stream,
    service: ParsedStream['service'],
    currentParsedStream: ParsedStream
  ): ParsedStream['type'] {
    return stream.type === 'torrent'
      ? 'debrid'
      : (stream.type as 'usenet' | 'stremio-usenet');
  }

  protected getReleaseGroup(
    stream: Stream,
    currentParsedStream: ParsedStream
  ): string | undefined {
    return stream.description?.match(getRegexForTextAfterEmojis(['🏷️']))?.[1];
  }
}

export class BuiltinAddonPreset extends Preset {
  static override getParser(): typeof StreamParser {
    return BuiltinStreamParser;
  }

  protected static get torrentLookupOption(): Option {
    return {
      id: 'torrentLookup',
      name: '.torrent Lookups',
      description:
        "When the `.torrent` of a result that came without an info hash is fetched to find it: before showing results, in the background so the next search has it, or only when it's played. Uses the instance's setting when left empty. A private tracker's results are only fetched when played.",
      type: 'select',
      required: false,
      showInSimpleMode: false,
      default: undefined,
      options: [
        { label: 'Before showing results', value: 'search' },
        { label: 'In the background', value: 'background' },
        { label: 'When played', value: 'play' },
      ],
    };
  }

  /** The services built-in torrent addons check their results with. */
  protected static get torrentServices(): ServiceId[] {
    return constants.BUILTIN_SUPPORTED_SERVICES.filter((id) =>
      supportedCapabilities(id).includes('torrents')
    );
  }

  protected static getServiceCredential(
    serviceId: ServiceId,
    userData: UserData,
    specialCases?: Partial<Record<ServiceId, (credentials: any) => any>>
  ) {
    const nzbDavSpecialCase: Partial<
      Record<ServiceId, (credentials: any) => any>
    > = {
      [constants.NZBDAV_SERVICE]: (credentials: any) =>
        toUrlSafeBase64(
          JSON.stringify({
            nzbdavUrl: credentials.url,
            publicNzbdavUrl: credentials.publicUrl,
            nzbdavApiKey: credentials.apiKey,
            webdavUser: credentials.username,
            webdavPassword: credentials.password,
            aiostreamsAuth: credentials.aiostreamsAuth,
          })
        ),
      [constants.NNTP_SERVICE]: (credentials: any) => credentials.servers, // this will be a base64 encoded json string of the nntp server config { username, password, host, port, useSsl, connections }[]
      [constants.EASYNEWS_SERVICE]: (credentials: any) =>
        toUrlSafeBase64(
          JSON.stringify({
            username: credentials.username,
            password: credentials.password,
          })
        ),
      [constants.STREMTHRU_NEWZ_SERVICE]: (credentials: any) =>
        toUrlSafeBase64(
          JSON.stringify({
            url: credentials.url,
            authToken: credentials.authToken,
            publicUrl: credentials.publicUrl,
          })
        ),
      [constants.AIOSTREAMS_SERVICE]: (credentials: any) =>
        toUrlSafeBase64(
          JSON.stringify({
            aiostreamsAuth: credentials.aiostreamsAuth,
          })
        ),
      [constants.QBITTORRENT_SERVICE]: encodeQbittorrentCredential,
    };
    const altmountSpecialCase: Partial<
      Record<ServiceId, (credentials: any) => any>
    > = {
      [constants.ALTMOUNT_SERVICE]: (credentials: any) =>
        toUrlSafeBase64(
          JSON.stringify({
            altmountUrl: credentials.url,
            publicAltmountUrl: credentials.publicUrl,
            altmountApiKey: credentials.apiKey,
            webdavUser: credentials.username,
            webdavPassword: credentials.password,
            aiostreamsAuth: credentials.aiostreamsAuth,
          })
        ),
    };
    return super.getServiceCredential(serviceId, userData, {
      ...stremthruSpecialCases,
      ...specialCases,
      ...nzbDavSpecialCase,
      ...altmountSpecialCase,
    });
  }

  protected static getBaseConfig(userData: UserData, services: ServiceId[]) {
    return {
      tmdbReadAccessToken: userData.tmdbAccessToken,
      tmdbApiKey: userData.tmdbApiKey,
      tvdbApiKey: userData.tvdbApiKey,
      services: services.map((service) => ({
        id: service,
        credential: this.getServiceCredential(service, userData),
        capabilities: userData.services?.find((s) => s.id === service)
          ?.capabilities,
      })),
      cacheAndPlay: userData.cacheAndPlay,
      autoRemoveDownloads: userData.autoRemoveDownloads,
      checkOwned: userData.checkOwned ?? true,
    };
  }
}
