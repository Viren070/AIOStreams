import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { AnimeEntry } from '../anime-database/index.js';
import {
  buildAmbiguousAnimeQueryWaves,
  buildAnimeTitles,
  calculateLogicalEpisode,
  extractLogicalSeasonFromTitles,
  selectAmbiguousAnimeBaseTitles,
  selectAmbiguousAnimeEntryTitles,
} from './anime-search.js';

describe('anime search metadata helpers', () => {
  it('extracts logical season numbers from common anime sequel titles', () => {
    assert.equal(
      extractLogicalSeasonFromTitles(['Bungo Stray Dogs 4th Season']),
      4
    );
    assert.equal(extractLogicalSeasonFromTitles(['Frieren Season 2']), 2);
    assert.equal(
      extractLogicalSeasonFromTitles(['Example Anime III Season']),
      3
    );
    assert.equal(
      extractLogicalSeasonFromTitles([
        'Example Anime XI Season',
        'Example Anime 4th Season',
      ]),
      4
    );
    assert.equal(
      extractLogicalSeasonFromTitles(['Example Anime Final Season Part 2']),
      undefined
    );
  });

  it('converts external episode numbers to entry-relative logical episodes', () => {
    const animeEntry = {
      type: 'TV',
      tmdb: { seasonNumber: 3, seasonId: 1, fromEpisode: 14 },
      tvdb: { seasonNumber: 3, seasonId: 1 },
    } as unknown as AnimeEntry;

    assert.equal(calculateLogicalEpisode(14, animeEntry), 1);
    assert.equal(calculateLogicalEpisode(25, animeEntry), 12);
  });

  it('selects the fromEpisode offset matching the request coordinate system', () => {
    const tmdbVsImdb = {
      type: 'TV',
      tmdb: { seasonNumber: 5, seasonId: 1, fromEpisode: 1 },
      imdb: { seasonNumber: 3, fromEpisode: 14 },
    } as unknown as AnimeEntry;
    assert.equal(
      calculateLogicalEpisode(14, tmdbVsImdb, { idType: 'themoviedbId' }),
      14
    );

    const tvdbVsImdb = {
      type: 'TV',
      tvdb: { seasonNumber: 3, seasonId: 1, fromEpisode: 14 },
      imdb: { seasonNumber: 3, fromEpisode: 1 },
    } as unknown as AnimeEntry;
    assert.equal(
      calculateLogicalEpisode(14, tvdbVsImdb, { idType: 'thetvdbId' }),
      1
    );
    const enrichedKitsu = {
      type: 'TV',
      tvdb: { seasonNumber: 3, seasonId: 1, fromEpisode: 14 },
    } as unknown as AnimeEntry;
    assert.equal(
      calculateLogicalEpisode(14, enrichedKitsu, {
        idType: 'kitsuId',
        enriched: false,
      }),
      14
    );
    assert.equal(
      calculateLogicalEpisode(14, enrichedKitsu, {
        idType: 'kitsuId',
        enriched: true,
      }),
      1
    );
  });

  it('keeps sequel-specific titles while deriving base-title search candidates', () => {
    const animeEntry = {
      title: 'Bungo Stray Dogs 4th Season',
      synonyms: ['Bungou Stray Dogs 4th Season'],
      type: 'TV',
      tmdb: { seasonNumber: 3, seasonId: 1 },
      tvdb: { seasonNumber: 3, seasonId: 1 },
    } as unknown as AnimeEntry;

    const titles = buildAnimeTitles(animeEntry, 'Bungo Stray Dogs', 4, 2023);

    assert.ok(titles.includes('Bungo Stray Dogs 4th Season'));
    assert.ok(
      selectAmbiguousAnimeBaseTitles({
        primaryTitle: titles[0],
        titles,
        externalTitle: 'Bungo Stray Dogs',
        logicalSeason: 4,
        seasonYear: 2023,
      }).includes('Bungo Stray Dogs')
    );
    assert.deepEqual(
      selectAmbiguousAnimeBaseTitles({
        primaryTitle: 'Bungo Stray Dogs 4th Season',
        titles: [
          'Bungo Stray Dogs 4th Season',
          'Bungo Stray Dogs Season 4',
          'Bungou Stray Dogs 4th Season',
        ],
        logicalSeason: 4,
      }),
      ['Bungo Stray Dogs', 'Bungou Stray Dogs']
    );
    assert.ok(
      selectAmbiguousAnimeEntryTitles({
        primaryTitle: titles[0],
        titles,
      }).includes('Bungo Stray Dogs 4th Season')
    );
  });

  it('builds bounded Bungo-style query waves for split-cour anime entries', () => {
    const waves = buildAmbiguousAnimeQueryWaves({
      primaryTitle: 'Bungo Stray Dogs 4th Season',
      titles: ['Bungo Stray Dogs 4th Season', 'Bungou Stray Dogs 4th Season'],
      externalTitle: 'Bungo Stray Dogs',
      externalTitles: ['Bungo Stray Dogs'],
      logicalSeason: 4,
      logicalEpisode: 1,
      seasonYear: 2023,
    });

    assert.deepEqual(waves, [
      [
        'Bungo Stray Dogs S04E01',
        'Bungo Stray Dogs S04',
        'Bungou Stray Dogs S04E01',
        'Bungou Stray Dogs S04',
      ],
      [
        'Bungo Stray Dogs 4th Season 01',
        'Bungo Stray Dogs 4th Season E01',
        'Bungou Stray Dogs 4th Season 01',
        'Bungou Stray Dogs 4th Season E01',
      ],
    ]);
  });

  it('starts the second Bungo cour at its entry-relative episode one', () => {
    const animeEntry = {
      title: 'Bungou Stray Dogs 5th Season',
      synonyms: ['Bungo Stray Dogs 5th Season'],
      type: 'TV',
      tvdb: { seasonNumber: 3, fromEpisode: 14 },
    } as unknown as AnimeEntry;
    const logicalEpisode = calculateLogicalEpisode(14, animeEntry);
    const titles = buildAnimeTitles(animeEntry, 'Bungo Stray Dogs', 5, 2023);

    assert.equal(logicalEpisode, 1);
    assert.deepEqual(
      buildAmbiguousAnimeQueryWaves({
        primaryTitle: titles[0],
        titles,
        externalTitle: 'Bungo Stray Dogs',
        logicalSeason: 5,
        logicalEpisode,
      })[0],
      [
        'Bungo Stray Dogs S05E01',
        'Bungo Stray Dogs S05',
        'Bungou Stray Dogs S05E01',
        'Bungou Stray Dogs S05',
      ]
    );
  });
});
