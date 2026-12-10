/* eslint-disable lingui/no-unlocalized-strings -- test descriptions are never shown in the web app */
import { describe, expect, it } from 'vitest';
import { launchAfterAuth, parseLaunchHash } from './launch';

describe('parseLaunchHash', () => {
  it('accepts a movie without a video ID or start position', () => {
    expect(parseLaunchHash('#/open?type=movie&metaId=tt0133093')).toEqual({
      type: 'movie',
      metaId: 'tt0133093',
    });
  });

  it('accepts a matching movie video ID and an explicit start at zero', () => {
    expect(
      parseLaunchHash(
        '#/open?type=movie&metaId=tt0133093&videoId=tt0133093&start=0'
      )
    ).toEqual({
      type: 'movie',
      metaId: 'tt0133093',
      videoId: 'tt0133093',
      start: 0,
    });
  });

  it('decodes exact episode IDs and reads the start in milliseconds', () => {
    expect(
      parseLaunchHash(
        '#/open?videoId=tt0903747%3A1%3A2&start=12345&metaId=tt0903747&type=series'
      )
    ).toMatchObject({
      type: 'series',
      metaId: 'tt0903747',
      videoId: 'tt0903747:1:2',
      start: 12345,
    });
  });

  it('preserves encoded internal spaces in the parent and video IDs', () => {
    expect(
      parseLaunchHash(
        '#/open?type=series&metaId=local%3Amy%20series&videoId=local%3Amy%20%20episode'
      )
    ).toEqual({
      type: 'series',
      metaId: 'local:my series',
      videoId: 'local:my  episode',
    });
  });

  it('accepts an anime tuple with a Kitsu episode ID', () => {
    expect(
      parseLaunchHash(
        '#/open?type=anime&metaId=kitsu%3A1&videoId=kitsu%3A1%3A3'
      )
    ).toMatchObject({
      type: 'anime',
      metaId: 'kitsu:1',
      videoId: 'kitsu:1:3',
    });
  });

  it.each([
    '#/play/tt0133093?type=movie&metaId=tt0133093',
    '/open?type=movie&metaId=tt0133093',
    '#/open',
    '#/open?type=episode&metaId=tt0903747',
    '#/open?metaId=tt0133093',
    '#/open?type=movie&metaId=',
    '#/open?type=movie&metaId=tt0133093&videoId=tt0903747',
    '#/open?type=series&metaId=tt0903747',
    '#/open?type=anime&metaId=kitsu%3A1&videoId=',
    '#/open?type=movie&metaId=%20tt0133093',
    '#/open?type=movie&metaId=tt0133093%20',
    '#/open?type=movie&metaId=tt0133093%7Ctt0903747',
    '#/open?type=movie&metaId=local%3Amy%09title',
    '#/open?type=series&metaId=tt0903747&videoId=local%3Amy%00episode',
    '#/open?type=series&metaId=tt0903747&videoId=local%3Aepisode%C2%A0',
    '#/open?type=movie&metaId=tt0133093%ZZ',
    '#/open?type=movie&metaId=tt0133093#extra',
    '#/open??type=movie&metaId=tt0133093',
    '#/open?type=movie&type=movie&metaId=tt0133093',
    '#/open?type=movie&metaId=tt0133093&meta%49d=tt0133093',
    '#/open?type=movie&metaId=tt0133093&start=0&start=45',
    '#/open?type=movie&metaId=tt0133093&source=direct',
  ])('rejects %s', (hash) => {
    expect(parseLaunchHash(hash)).toBeNull();
  });

  it.each(['', '-1', '1.5', '1e3', '%2B3', '%203', 'NaN', '9007199254740992'])(
    'rejects the invalid start value "%s"',
    (start) => {
      expect(
        parseLaunchHash(`#/open?type=movie&metaId=tt0133093&start=${start}`)
      ).toBeNull();
    }
  );
});

describe('launchAfterAuth', () => {
  const startPath = '/discover';
  const validLaunch =
    '#/open?type=series&metaId=tt0903747&videoId=tt0903747%3A1%3A2&start=0';

  it('keeps the original encoded launch as the navigation path after authentication', () => {
    expect(launchAfterAuth(validLaunch, startPath)).toBe(validLaunch.slice(1));
  });

  it('keeps malformed launch links on the launch error page', () => {
    expect(
      launchAfterAuth('#/open?type=movie&metaId=tt0133093&start=-1', startPath)
    ).toBe('/open');
  });

  it.each([
    '',
    '#/',
    '#/item/existing',
    '#/open-something',
    '#//example.com/open',
  ])('uses the configured start page for %s', (hash) => {
    expect(launchAfterAuth(hash, startPath)).toBe(startPath);
  });
});
