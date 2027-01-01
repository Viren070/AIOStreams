import type { MediaTrack, ParsedStream, UserData } from '../db/schemas.js';
import * as constants from '../utils/constants.js';
import { formatHours, makeSmall } from './utils.js';
import { languageToCode, languageToEmoji } from '../utils/languages.js';
import { describedTracks } from '../utils/media-info.js';
import { compileTemplate as engineCompileTemplate } from './engine/compile.js';
import { canonicaliseField } from './engine/fields.js';
import { NEW_LINE_SENTINEL, REMOVE_LINE_SENTINEL } from './engine/sentinels.js';
import { comparatorFunctions } from './engine/comparators.js';

/**
 *
 * The custom formatter code in this file was adapted from https://github.com/diced/zipline/blob/trunk/src/lib/parser/index.ts
 *
 * The original code is licensed under the MIT License.
 *
 * MIT License
 *
 * Copyright (c) 2023 dicedtomato
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */

type FormatterTrack = {
  [K in keyof Omit<MediaTrack, 'index'>]-?: NonNullable<MediaTrack[K]> | null;
};

// stored tracks omit unset fields, which would read as unknown properties
const TRACK_DEFAULTS: FormatterTrack = {
  lang: null,
  codec: null,
  tag: null,
  tags: null,
  channels: null,
  bitrate: null,
  sampleRate: null,
  title: null,
  default: false,
  forced: false,
  commentary: false,
  dub: false,
  original: false,
  hearingImpaired: false,
  visualImpaired: false,
};

function formatterTracks(tracks: MediaTrack[] | undefined): FormatterTrack[] {
  return describedTracks(tracks).map(({ index: _index, ...track }) => ({
    ...TRACK_DEFAULTS,
    ...track,
  }));
}

interface AddonSection {
  name: string | null;
  presetId: string | null;
  manifestUrl: string | null;
}

interface ServiceSection {
  id: string | null;
  shortName: string | null;
  name: string | null;
  cached: boolean | null;
}

function addonSection(addon: ParsedStream['addon'] | undefined): AddonSection {
  return {
    name: addon?.name || null,
    presetId: addon?.preset?.type || null,
    manifestUrl: addon?.manifestUrl || null,
  };
}

function serviceSection(service: ParsedStream['service']): ServiceSection {
  const details =
    service &&
    Object.values(constants.SERVICE_DETAILS).find((s) => s.id === service.id);
  return {
    id: service?.id || null,
    shortName: details?.shortName || null,
    name: details?.name || null,
    cached: service?.cached ?? null,
  };
}

export interface FormatterConfig {
  name: string;
  description: string;
}

export interface ParseValue {
  config?: {
    addonName: string | null;
  };
  stream?: {
    filename: string | null;
    folderName: string | null;
    size: number | null;
    bitrate: number | null;
    folderSize: number | null;
    library: boolean;
    failovers: number;
    quality: string | null;
    resolution: string | null;
    videoWidth: number | null;
    videoHeight: number | null;
    aspectRatio: number | null;
    subbed: boolean;
    dubbed: boolean;
    mediaInfoQuality: string | null;
    mediaInfoSource: string | null;
    languages: string[] | null;
    uLanguages: string[] | null;
    subtitles: string[] | null;
    uSubtitles: string[] | null;
    languageEmojis: string[] | null;
    uLanguageEmojis: string[] | null;
    subtitleEmojis: string[] | null;
    uSubtitleEmojis: string[] | null;
    languageCodes: string[] | null;
    uLanguageCodes: string[] | null;
    subtitleCodes: string[] | null;
    uSubtitleCodes: string[] | null;
    smallLanguageCodes: string[] | null;
    uSmallLanguageCodes: string[] | null;
    smallSubtitleCodes: string[] | null;
    uSmallSubtitleCodes: string[] | null;
    wedontknowwhatakilometeris: string[] | null;
    uWedontknowwhatakilometeris: string[] | null;
    visualTags: string[] | null;
    dvProfile: number | null;
    dvCompatibilityId: number | null;
    dvLevel: number | null;
    audioTags: string[] | null;
    audioTracks: FormatterTrack[];
    subtitleTracks: FormatterTrack[];
    releaseGroup: string | null;
    regexMatched: string | null;
    rankedRegexMatched: string[];
    regexScore: number | null;
    nRegexScore: number | null; // normalised (0-100) regex score
    encode: string | null;
    audioChannels: string[] | null;
    edition: string | null;
    editions: string[] | null;
    /** @deprecated moved into `editions`; kept null so old templates don't error */
    remastered: null;
    regraded: boolean;
    repack: boolean;
    proper: boolean;
    uncensored: boolean;
    unrated: boolean;
    upscaled: boolean;
    hasChapters: boolean;
    network: string | null;
    site: string | null;
    container: string | null;
    extension: string | null;
    indexer: string | null;
    year: string | null;
    title: string | null;
    country: string | null;
    episodeTitle: string | null;
    date: string | null;
    folderSeasons: number[] | null;
    formattedFolderSeasons: string | null;
    seasons: number[] | null;
    season: number | null;
    formattedSeasons: string | null;
    episodes: number[] | null;
    episode: number | null;
    formattedEpisodes: string | null;
    folderEpisodes: number[] | null;
    formattedFolderEpisodes: string | null;
    seasonEpisode: string[] | null;
    seasonPack: boolean;
    seeders: number | null;
    private: boolean;
    freeleech: boolean | null;
    age: string | null;
    ageHours: number | null;
    duration: number | null;
    infoHash: string | null;
    type: string | null;
    message: string | null;
    proxied: boolean;
    seadex: boolean;
    seadexBest: boolean;
    seScore: number | null;
    nSeScore: number | null; // normalised (0-100) based on max and min scores (neg scores become 0)
    seMatched: string | null;
    rseMatched: string[];
    preloading: boolean;
    idMatched: boolean;
    duplicates: {
      addon: AddonSection;
      service: ServiceSection;
    }[];
  };
  metadata?: {
    queryType: string | null;
    type: string | null;
    isAnime: boolean;
    title: string | null;
    titles: string[] | null;
    year: number | null;
    yearEnd: number | null;
    runtime: number | null;
    episodeRuntime: number | null;
    genres: string[] | null;
    originalLanguage: string | null;
    country: string | null;
    season: number | null;
    episode: number | null;
    absoluteEpisode: number | null;
    relativeAbsoluteEpisode: number | null;
    episodeTitle: string | null;
    episodeTitles: string[] | null;
    latestSeason: number | null;
    daysSinceRelease: number | null;
    daysSinceFirstAired: number | null;
    daysSinceLastAired: number | null;
    hasNextEpisode: boolean;
    daysUntilNextEpisode: number | null;
    anilistId: number | null;
    malId: number | null;
    hasSeaDex: boolean;
    logicalSeason: number | null;
    externalSeason: number | null;
    logicalEpisode: number | null;
    externalEpisode: number | null;
  };
  user?: {
    languages: string[];
    subtitles: string[];
    resolutions: string[];
    qualities: string[];
    visualTags: string[];
    audioTags: string[];
    audioChannels: string[];
    encodes: string[];
    streamTypes: string[];
    releaseGroups: string[];
    keywords: string[];
  };
  track?: FormatterTrack;
  service?: ServiceSection;
  addon?: AddonSection;
  debug?: {
    json: string | null;
    jsonf: string | null;
  };
}

/** Reads a `section.property` path off the parse value. */
function readField(source: string, parseValue: unknown): unknown {
  const [section, property] = source.trim().split('.');
  if (!section || !property) return undefined;
  const canonical = canonicaliseField(section, property);
  if (!canonical) return undefined;
  return (parseValue as any)?.[canonical[0]]?.[canonical[1]];
}

interface CachedTemplate {
  compiled: CompiledParseFunction;
  chars: number;
  uses: number;
}

/**
 * Pre-compiled function that takes ParseValue and returns formatted string
 */
type CompiledParseFunction = (parseValue: ParseValue) => string;

// Kept free of node-only imports so the SPA can render previews with it.
export interface FormatterContext {
  userData: UserData;
  addonName?: string;
  onWarning?: (message: string) => void;
  // From ExpressionContext
  type?: string;
  isAnime?: boolean;
  queryType?: string;
  season?: number;
  episode?: number;
  title?: string;
  titles?: string[];
  year?: number;
  yearEnd?: number;
  genres?: string[];
  runtime?: number;
  episodeRuntime?: number;
  absoluteEpisode?: number;
  relativeAbsoluteEpisode?: number;
  logicalSeason?: number;
  externalSeason?: number;
  logicalEpisode?: number;
  externalEpisode?: number;
  originalLanguage?: string;
  country?: string;
  episodeTitles?: string[];
  daysSinceRelease?: number;
  hasNextEpisode?: boolean;
  daysUntilNextEpisode?: number;
  daysSinceFirstAired?: number;
  daysSinceLastAired?: number;
  latestSeason?: number;
  anilistId?: number;
  malId?: number;
  hasSeaDex?: boolean;
  maxSeScore?: number;
  maxRegexScore?: number;
}

export abstract class BaseFormatter {
  protected config: FormatterConfig;
  protected userData: UserData;
  protected formatterContext: FormatterContext;

  private precompiledNameFunction: CompiledParseFunction | null = null;
  private precompiledDescriptionFunction: CompiledParseFunction | null = null;

  private _compilationPromise: Promise<void>;

  constructor(config: FormatterConfig, ctx: FormatterContext) {
    this.config = config;
    this.userData = ctx.userData;
    this.formatterContext = ctx;

    // Start template compilation asynchronously in the background
    this._compilationPromise = this.compileTemplatesAsync();
  }

  private async compileTemplatesAsync(): Promise<void> {
    this.precompiledNameFunction = await this.getCompiledTemplate(
      this.config.name
    );
    this.precompiledDescriptionFunction = await this.getCompiledTemplate(
      this.config.description
    );
  }

  /**
   * Compiled templates, least-recently-used first. Budgeted by source length
   * because a compiled template costs roughly 40 bytes of heap per character.
   */
  private static compiledTemplates = new Map<string, CachedTemplate>();
  private static cachedTemplateChars = 0;
  /** ~40 MiB of compiled templates, whatever the per-template limit is. */
  private static readonly MAX_CACHED_TEMPLATE_CHARS = 1_000_000;
  private static readonly EVICTION_SAMPLE = 16;

  private async getCompiledTemplate(
    template: string
  ): Promise<CompiledParseFunction> {
    const cache = BaseFormatter.compiledTemplates;
    const cached = cache.get(template);
    if (cached) {
      cached.uses += 1;
      // re-inserting moves it to the end, so it is evicted last
      cache.delete(template);
      cache.set(template, cached);
      return cached.compiled;
    }

    const compiled = await this.compileTemplate(template);

    if (template.length > BaseFormatter.MAX_CACHED_TEMPLATE_CHARS) {
      return compiled;
    }

    cache.set(template, { compiled, chars: template.length, uses: 1 });
    BaseFormatter.cachedTemplateChars += template.length;
    while (
      BaseFormatter.cachedTemplateChars >
      BaseFormatter.MAX_CACHED_TEMPLATE_CHARS
    ) {
      if (!BaseFormatter.evictOne()) break;
    }
    return compiled;
  }

  /**
   * Least-used of the oldest few, so one-off configurations cannot push out a
   * shared template. Surviving a scan costs a use, which ages out stale ones.
   */
  private static evictOne(): boolean {
    const cache = BaseFormatter.compiledTemplates;
    const sample: [string, CachedTemplate][] = [];
    for (const entry of cache) {
      sample.push(entry);
      if (sample.length >= BaseFormatter.EVICTION_SAMPLE) break;
    }
    if (!sample.length) return false;

    // strict `<` leaves ties with the oldest, where the walk started
    let [victimKey, victim] = sample[0];
    for (const [key, entry] of sample) {
      if (entry.uses < victim.uses) [victimKey, victim] = [key, entry];
    }
    for (const [key, entry] of sample) {
      if (key !== victimKey && entry.uses > 1) entry.uses -= 1;
    }

    cache.delete(victimKey);
    BaseFormatter.cachedTemplateChars -= victim.chars;
    return true;
  }

  public async format(
    stream: ParsedStream
  ): Promise<{ name: string; description: string }> {
    // Wait for template compilation to complete if it hasn't already
    await this._compilationPromise;

    if (!this.precompiledNameFunction || !this.precompiledDescriptionFunction) {
      throw new Error('Template compilation failed - formatter not ready');
    }

    const parseValue = this.convertStreamToParseValue(stream);
    return {
      name: this.precompiledNameFunction(parseValue),
      description: this.precompiledDescriptionFunction(parseValue),
    };
  }

  protected convertStreamToParseValue(stream: ParsedStream): ParseValue {
    // Get original language from formatter context instead of from the stream's languages array hack

    const getPaddedNumber = (number: number, length: number) =>
      number.toString().padStart(length, '0');
    const formattedSeasonString = stream.parsedFile?.seasons?.length
      ? stream.parsedFile.seasons.length === 1
        ? `S${getPaddedNumber(stream.parsedFile.seasons[0], 2)}`
        : `S${getPaddedNumber(stream.parsedFile.seasons[0], 2)}-${getPaddedNumber(stream.parsedFile.seasons[stream.parsedFile.seasons.length - 1], 2)}`
      : undefined;
    const formattedEpisodeString = stream.parsedFile?.episodes?.length
      ? stream.parsedFile.episodes.length === 1
        ? `E${getPaddedNumber(stream.parsedFile.episodes[0], 2)}`
        : `E${getPaddedNumber(stream.parsedFile.episodes[0], 2)}-${getPaddedNumber(stream.parsedFile.episodes[stream.parsedFile.episodes.length - 1], 2)}`
      : undefined;
    const seasonEpisode = [
      formattedSeasonString,
      formattedEpisodeString,
    ].filter((v) => v !== undefined);

    const formattedFolderSeasonString = stream.parsedFile?.folderSeasons?.length
      ? stream.parsedFile.folderSeasons.length === 1
        ? `S${getPaddedNumber(stream.parsedFile.folderSeasons[0], 2)}`
        : `S${getPaddedNumber(stream.parsedFile.folderSeasons[0], 2)}-${getPaddedNumber(stream.parsedFile.folderSeasons[stream.parsedFile.folderSeasons.length - 1], 2)}`
      : undefined;

    const formattedFolderEpisodesString = stream.parsedFile?.folderEpisodes
      ?.length
      ? stream.parsedFile.folderEpisodes.length === 1
        ? `E${getPaddedNumber(stream.parsedFile.folderEpisodes[0], 2)}`
        : `E${getPaddedNumber(stream.parsedFile.folderEpisodes[0], 2)}-${getPaddedNumber(stream.parsedFile.folderEpisodes[stream.parsedFile.folderEpisodes.length - 1], 2)}`
      : undefined;

    const getFieldValues = (field: string): string[] => {
      // capitalise first letter
      const key = field.charAt(0).toUpperCase() + field.slice(1);
      return [
        ...((this.userData[`preferred${key}` as keyof UserData] ||
          []) as string[]),
        ...((this.userData[`required${key}` as keyof UserData] ||
          []) as string[]),
        ...((this.userData[`included${key}` as keyof UserData] ||
          []) as string[]),
      ];
    };

    const uniqueFieldValues = (field: string): string[] => [
      ...new Set(getFieldValues(field)),
    ];

    const sortByUserPreference = <T extends string>(
      items: T[] | undefined,
      userPrefs: string[]
    ): T[] | null => {
      if (!items) return null;
      if (!userPrefs.length) return items;
      return [...items].sort((a, b) => {
        const aIndex = userPrefs.indexOf(a);
        const bIndex = userPrefs.indexOf(b);
        const aInPrefs = aIndex !== -1;
        const bInPrefs = bIndex !== -1;
        if (aInPrefs && bInPrefs) {
          return aIndex - bIndex;
        }
        return aInPrefs ? -1 : bInPrefs ? 1 : 0;
      });
    };

    const userSpecifiedLanguages = [
      ...new Set(
        getFieldValues('languages').map((lang) =>
          lang === 'Original' && this.formatterContext.originalLanguage
            ? this.formatterContext.originalLanguage
            : lang
        )
      ),
    ];
    const userSpecifiedSubtitles = [
      ...new Set(
        getFieldValues('subtitles').map((lang) =>
          lang === 'Original' && this.formatterContext.originalLanguage
            ? this.formatterContext.originalLanguage
            : lang
        )
      ),
    ];

    const buildLanguageVariants = (
      values: string[] | undefined,
      userSpecifiedValues: string[]
    ) => {
      const sortedValues = sortByUserPreference(values, userSpecifiedValues);

      const userValues = sortedValues
        ? sortedValues.filter((value) =>
            userSpecifiedValues.includes(value as any)
          )
        : null;

      const applyModifiers = (
        list: string[] | null,
        ...modifiers: Array<(value: string) => string | undefined>
      ): string[] | null => {
        if (!list) return null;

        const modified = list.map((value) =>
          modifiers.reduce<string | undefined>(
            (acc, modifier) =>
              acc !== undefined ? (modifier(acc) ?? acc) : undefined,
            value
          )
        );

        return [...new Set(modified.filter(Boolean) as string[])];
      };
      const emojis = applyModifiers(sortedValues, languageToEmoji);
      const userEmojis = applyModifiers(userValues, languageToEmoji);
      const codes = applyModifiers(
        sortedValues,
        (value) => languageToCode(value) || value.toUpperCase()
      );
      const userCodes = applyModifiers(
        userValues,
        (value) => languageToCode(value) || value.toUpperCase()
      );
      const smallCodes = applyModifiers(
        sortedValues,
        languageToCode,
        makeSmall
      );
      const userSmallCodes = applyModifiers(
        userValues,
        languageToCode,
        makeSmall
      );
      const usEmojis = applyModifiers(sortedValues, languageToEmoji, (emoji) =>
        emoji.replace('🇬🇧', '🇺🇸🦅')
      );
      const userUsEmojis = applyModifiers(
        userValues,
        languageToEmoji,
        (emoji) => emoji.replace('🇬🇧', '🇺🇸🦅')
      );

      return {
        sortedValues,
        userValues,
        emojis,
        userEmojis,
        codes,
        userCodes,
        smallCodes,
        userSmallCodes,
        usEmojis,
        userUsEmojis,
      };
    };

    // built on first read: most templates reference none of the twenty
    // language/subtitle variants
    const memo = <T>(build: () => T): (() => T) => {
      let value: T | undefined;
      let built = false;
      return () => {
        if (!built) {
          value = build();
          built = true;
        }
        return value as T;
      };
    };

    const languageVariants = memo(() =>
      buildLanguageVariants(
        stream.parsedFile?.languages,
        userSpecifiedLanguages
      )
    );
    const subtitleVariants = memo(() =>
      buildLanguageVariants(
        stream.parsedFile?.subtitles,
        userSpecifiedSubtitles?.length
          ? userSpecifiedSubtitles
          : userSpecifiedLanguages
      )
    );
    // Original is resolved above, so these compare against stream values as-is
    const userLists = memo(() => ({
      languages: userSpecifiedLanguages,
      subtitles: userSpecifiedSubtitles.length
        ? userSpecifiedSubtitles
        : userSpecifiedLanguages,
      resolutions: uniqueFieldValues('resolutions'),
      qualities: uniqueFieldValues('qualities'),
      visualTags: uniqueFieldValues('visualTags'),
      audioTags: uniqueFieldValues('audioTags'),
      audioChannels: uniqueFieldValues('audioChannels'),
      encodes: uniqueFieldValues('encodes'),
      streamTypes: uniqueFieldValues('streamTypes'),
      releaseGroups: uniqueFieldValues('releaseGroups'),
      keywords: uniqueFieldValues('keywords'),
    }));

    const sortedAudioChannels = sortByUserPreference(
      stream.parsedFile?.audioChannels,
      getFieldValues('audioChannels')
    );
    const sortedAudioTags = sortByUserPreference(
      stream.parsedFile?.audioTags,
      getFieldValues('audioTags')
    );
    const sortedVisualTags = sortByUserPreference(
      stream.parsedFile?.visualTags,
      getFieldValues('visualTags')
    );

    const formattedAge = stream.age ? formatHours(stream.age) : null;
    const parseValue: ParseValue = {
      get user() {
        return userLists();
      },
      config: {
        addonName:
          this.userData.addonName ||
          this.formatterContext.addonName ||
          'AIOStreams',
      },
      stream: {
        filename: stream.filename || null,
        folderName: stream.folderName || null,
        size: stream.size || null,
        folderSize: stream.folderSize || null,
        library: stream.library ?? false,
        failovers: stream.failoverVariants?.length ?? 0,
        quality: stream.parsedFile?.quality || null,
        resolution: stream.parsedFile?.resolution || null,
        videoWidth: stream.parsedFile?.videoWidth ?? null,
        videoHeight: stream.parsedFile?.videoHeight ?? null,
        aspectRatio:
          stream.parsedFile?.videoWidth && stream.parsedFile?.videoHeight
            ? Math.round(
                (stream.parsedFile.videoWidth * 100) /
                  stream.parsedFile.videoHeight
              ) / 100
            : null,
        subbed:
          stream.parsedFile?.subbed || !!stream.parsedFile?.subtitles?.length,
        dubbed: stream.parsedFile?.dubbed || false,
        mediaInfoQuality: stream.parsedFile?.mediaInfoQuality ?? null,
        mediaInfoSource: stream.parsedFile?.mediaInfoSource ?? null,
        get languages() {
          return languageVariants().sortedValues;
        },
        get uLanguages() {
          return languageVariants().userValues;
        },
        get subtitles() {
          return subtitleVariants().sortedValues;
        },
        get uSubtitles() {
          return subtitleVariants().userValues;
        },
        get languageEmojis() {
          return languageVariants().emojis;
        },
        get uLanguageEmojis() {
          return languageVariants().userEmojis;
        },
        get subtitleEmojis() {
          return subtitleVariants().emojis;
        },
        get uSubtitleEmojis() {
          return subtitleVariants().userEmojis;
        },
        get languageCodes() {
          return languageVariants().codes;
        },
        get uLanguageCodes() {
          return languageVariants().userCodes;
        },
        get subtitleCodes() {
          return subtitleVariants().codes;
        },
        get uSubtitleCodes() {
          return subtitleVariants().userCodes;
        },
        get smallLanguageCodes() {
          return languageVariants().smallCodes;
        },
        get uSmallLanguageCodes() {
          return languageVariants().userSmallCodes;
        },
        get smallSubtitleCodes() {
          return subtitleVariants().smallCodes;
        },
        get uSmallSubtitleCodes() {
          return subtitleVariants().userSmallCodes;
        },
        get wedontknowwhatakilometeris() {
          return languageVariants().usEmojis;
        },
        get uWedontknowwhatakilometeris() {
          return languageVariants().userUsEmojis;
        },
        visualTags: sortedVisualTags,
        dvProfile: stream.parsedFile?.dvProfile ?? null,
        dvCompatibilityId: stream.parsedFile?.dvCompatibilityId ?? null,
        dvLevel: stream.parsedFile?.dvLevel ?? null,
        audioTags: sortedAudioTags,
        audioTracks: formatterTracks(stream.parsedFile?.audioTracks),
        subtitleTracks: formatterTracks(stream.parsedFile?.subtitleTracks),
        releaseGroup: stream.parsedFile?.releaseGroup || null,
        regexMatched:
          stream.regexMatched?.name || stream.rankedRegexesMatched?.[0] || null,
        rankedRegexMatched:
          stream.rankedRegexesMatched?.filter(
            (name): name is string => typeof name === 'string'
          ) || [],
        regexScore: stream.regexScore ?? null,
        nRegexScore:
          stream.regexScore != undefined &&
          this.formatterContext.maxRegexScore != undefined &&
          this.formatterContext.maxRegexScore > 0
            ? Math.max(
                0,
                Math.min(
                  100,
                  Math.round(
                    (stream.regexScore / this.formatterContext.maxRegexScore) *
                      100
                  )
                )
              )
            : null,
        encode: stream.parsedFile?.encode || null,
        audioChannels: sortedAudioChannels || null,
        indexer: stream.indexer || null,
        seeders: stream.torrent?.seeders ?? null,
        private: stream.torrent?.private ?? false,
        freeleech: stream.torrent?.freeleech ?? null,
        year: stream.parsedFile?.year || null,
        type: stream.type || null,
        title: stream.parsedFile?.title || null,
        country: stream.parsedFile?.country || null,
        episodeTitle: stream.parsedFile?.episodeTitle || null,
        date: stream.parsedFile?.date || null,
        season: stream.parsedFile?.seasons?.[0] || null,
        formattedSeasons: formattedSeasonString || null,
        seasons: stream.parsedFile?.seasons || null,
        folderSeasons: stream.parsedFile?.folderSeasons || null,
        formattedFolderSeasons: formattedFolderSeasonString || null,
        episode: stream.parsedFile?.episodes?.[0] || null,
        formattedEpisodes: formattedEpisodeString || null,
        episodes: stream.parsedFile?.episodes || null,
        formattedFolderEpisodes: formattedFolderEpisodesString || null,
        folderEpisodes: stream.parsedFile?.folderEpisodes || null,
        seasonEpisode: seasonEpisode || null,
        seasonPack: stream.parsedFile?.seasonPack ?? false,
        duration: stream.duration || null,
        bitrate: stream.bitrate ?? null,
        infoHash: stream.torrent?.infoHash || null,
        age: formattedAge,
        ageHours: stream.age || null,
        message: stream.message || null,
        proxied: stream.proxied ?? false,
        edition: stream.parsedFile?.editions?.[0] || null,
        editions: stream.parsedFile?.editions || null,
        regraded: stream.parsedFile?.regraded ?? false,
        remastered: null,
        repack: stream.parsedFile?.repack ?? false,
        proper: stream.parsedFile?.proper ?? false,
        uncensored: stream.parsedFile?.uncensored ?? false,
        unrated: stream.parsedFile?.unrated ?? false,
        upscaled: stream.parsedFile?.upscaled ?? false,
        hasChapters: stream.parsedFile?.hasChapters ?? false,
        network: stream.parsedFile?.network || null,
        site: stream.parsedFile?.site || null,
        container: stream.parsedFile?.container || null,
        extension: stream.parsedFile?.extension || null,
        seadex: stream.seadex?.isSeadex ?? false,
        seadexBest: stream.seadex?.isBest ?? false,
        nSeScore:
          stream.streamExpressionScore != undefined &&
          this.formatterContext.maxSeScore != undefined &&
          this.formatterContext.maxSeScore > 0
            ? Math.max(
                0,
                Math.min(
                  100,
                  Math.round(
                    (stream.streamExpressionScore /
                      this.formatterContext.maxSeScore) *
                      100
                  )
                )
              )
            : null,
        seScore: stream.streamExpressionScore ?? null,
        seMatched: stream.streamExpressionMatched?.name || null,
        rseMatched:
          stream.rankedStreamExpressionsMatched?.filter(
            (name): name is string => typeof name === 'string'
          ) || [],
        preloading: stream.preloading ?? false,
        idMatched: stream.idMatched ?? false,
        duplicates: (stream.duplicates ?? []).map((copy) => ({
          addon: addonSection(copy.addon),
          service: serviceSection(copy.service),
        })),
      },
      metadata: {
        queryType: this.formatterContext.queryType || null,
        type: this.formatterContext.type || null,
        isAnime: this.formatterContext.isAnime ?? false,
        title: this.formatterContext.title || null,
        titles: this.formatterContext.titles || null,
        year: this.formatterContext.year || null,
        yearEnd: this.formatterContext.yearEnd || null,
        runtime: this.formatterContext.runtime || null,
        episodeRuntime: this.formatterContext.episodeRuntime || null,
        genres: this.formatterContext.genres || null,
        originalLanguage: this.formatterContext.originalLanguage || null,
        country: this.formatterContext.country || null,
        // ?? rather than ||: season 0 (specials) and a 0-day age are real values
        season: this.formatterContext.season ?? null,
        episode: this.formatterContext.episode ?? null,
        absoluteEpisode: this.formatterContext.absoluteEpisode ?? null,
        relativeAbsoluteEpisode:
          this.formatterContext.relativeAbsoluteEpisode ?? null,
        episodeTitle: this.formatterContext.episodeTitles?.[0] || null,
        episodeTitles: this.formatterContext.episodeTitles || null,
        latestSeason: this.formatterContext.latestSeason ?? null,
        daysSinceRelease: this.formatterContext.daysSinceRelease ?? null,
        daysSinceFirstAired: this.formatterContext.daysSinceFirstAired ?? null,
        daysSinceLastAired: this.formatterContext.daysSinceLastAired ?? null,
        hasNextEpisode: this.formatterContext.hasNextEpisode ?? false,
        daysUntilNextEpisode:
          this.formatterContext.daysUntilNextEpisode ?? null,
        anilistId: this.formatterContext.anilistId ?? null,
        malId: this.formatterContext.malId ?? null,
        hasSeaDex: this.formatterContext.hasSeaDex ?? false,
        logicalSeason: this.formatterContext.logicalSeason ?? null,
        externalSeason: this.formatterContext.externalSeason ?? null,
        logicalEpisode: this.formatterContext.logicalEpisode ?? null,
        externalEpisode: this.formatterContext.externalEpisode ?? null,
      },
      addon: addonSection(stream.addon),
      service: serviceSection(stream.service),
    };
    // spreading invokes the getters above, so every field is still present,
    // in declaration order
    parseValue.debug = {
      get json() {
        return JSON.stringify({ ...parseValue, debug: undefined });
      },
      get jsonf() {
        return JSON.stringify(
          { ...parseValue, debug: undefined },
          (_, value) => value,
          2
        );
      },
    } as ParseValue['debug'];
    return parseValue;
  }

  protected async compileTemplate(str: string): Promise<CompiledParseFunction> {
    const compiled = this.compileWithEngine(str);
    return (parseValue: ParseValue) => {
      // layout comes from sentinels the template emitted, never from rendered text
      return compiled(parseValue)
        .split('\n')
        .filter(
          (line) => line.trim() !== '' && !line.includes(REMOVE_LINE_SENTINEL)
        )
        .join('\n')
        .replaceAll(NEW_LINE_SENTINEL, '\n');
    };
  }

  /**
   */
  private compileWithEngine(str: string): CompiledParseFunction {
    // Cached templates outlive this formatter, so no hook may reach `this`.
    let warn = this.formatterContext.onWarning;
    const compiled = engineCompileTemplate<ParseValue>(str, {
      resolveVariable: (source, parseValue) => {
        const value = readField(source, parseValue);
        return value == null ? undefined : String(value);
      },
      resolveValues: (source, parseValue) => {
        const value = readField(source, parseValue);
        if (value == null) return undefined;
        return Array.isArray(value)
          ? value.filter((item): item is string => typeof item === 'string')
          : [String(value)];
      },
      comparators: comparatorFunctions,
      onDepthExceeded: (max) =>
        warn?.(
          `Template nesting depth exceeded (max ${max}). Returning literal text.`
        ),
    });
    warn = undefined;
    return compiled;
  }
}
