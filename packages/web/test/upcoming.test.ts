import { describe, expect, it } from 'vitest';
import {
  homeUpcoming,
  isReleasedMovie,
  releasedUpcoming,
} from '../src/lib/upcoming';

const film = { Id: 'film', Type: 'Movie', PremiereDate: '2030-01-03' } as const;
const episode = {
  Type: 'Episode',
  Id: 'episode',
  SeriesId: 'show',
  PremiereDate: '2030-01-01',
} as const;

describe('Upcoming movie availability', () => {
  const premiere = Date.parse(film.PremiereDate);
  const movie = {
    ...film,
    LocationType: 'FileSystem',
    PlayAccess: 'Full',
  } as const;

  it('waits for the premiere even when the server already allows playback', () => {
    expect(isReleasedMovie(movie, premiere - 1)).toBe(false);
    expect(isReleasedMovie(movie, premiere)).toBe(true);
  });

  it('requires a valid date and respects explicit playback restrictions', () => {
    expect(isReleasedMovie({ Type: 'Movie' }, premiere)).toBe(false);
    expect(
      isReleasedMovie({ ...movie, PremiereDate: 'unknown' }, premiere)
    ).toBe(false);
    expect(
      isReleasedMovie({ ...movie, LocationType: 'Virtual' }, premiere)
    ).toBe(false);
    expect(isReleasedMovie({ ...movie, PlayAccess: 'None' }, premiere)).toBe(
      false
    );
    expect(isReleasedMovie({ ...movie, IsPlaceHolder: true }, premiere)).toBe(
      false
    );
  });
});

describe('Upcoming on home', () => {
  it('orders movies and episodes together without changing cached data or imposing a window', () => {
    const later = { ...film, Id: 'later', PremiereDate: '2030-03-01' };
    const cached = Object.freeze([later, film, episode]);
    expect(homeUpcoming(cached, undefined, null)).toEqual([
      episode,
      film,
      later,
    ]);
  });

  it('keeps the earliest premiere per show and skips repeated ids', () => {
    const later = { ...episode, Id: 'later', PremiereDate: '2030-02-01' };
    expect(homeUpcoming([later, film, episode, film], [], [])).toEqual([
      episode,
      film,
    ]);
  });

  it('gives both Resume and a separately shown Next Up priority', () => {
    const resume = [{ Id: film.Id }];
    const next = [{ Id: 'earlier', SeriesId: episode.SeriesId }];
    expect(homeUpcoming([episode, film], resume, next)).toEqual([]);
    expect(homeUpcoming([episode, film], next, resume)).toEqual([]);
  });

  it('drops a cached episode as soon as Next Up supplies it', () => {
    const cached = [episode];
    expect(homeUpcoming(cached, [], [])).toEqual([episode]);
    expect(homeUpcoming(cached, [], [{ Id: episode.Id }])).toEqual([]);
    expect(homeUpcoming(undefined, [film], [episode])).toEqual([]);
  });

  it('updates a followed title from either playable row, preferring Resume', () => {
    const playing = { ...film, UserData: { PlaybackPositionTicks: 10 } };
    const details = { ...film, PremiereDate: '2000-01-01' };
    expect(releasedUpcoming(film.Id, [playing], [film], details)).toBe(playing);
    expect(releasedUpcoming(episode.Id, undefined, [episode])).toBe(episode);
  });

  it('releases an unplayed movie from its own details alone', () => {
    const details = { ...film, PremiereDate: '2000-01-01' };
    expect(releasedUpcoming(film.Id, [], [], details)).toBe(details);
    expect(releasedUpcoming('other', [], [], details)).toBeUndefined();
    expect(
      releasedUpcoming(film.Id, [], [], { ...film, PremiereDate: '2999-01-01' })
    ).toBeUndefined();
  });

  it('still requires a playable row for a past episode', () => {
    const details = { ...episode, PremiereDate: '2000-01-01' };
    expect(releasedUpcoming(episode.Id, [], [], details)).toBeUndefined();
  });

  it('does not make the followed episode playable on a series match alone', () => {
    const other = { ...episode, Id: 'other' };
    expect(releasedUpcoming(episode.Id, [other], [other])).toBeUndefined();
    expect(releasedUpcoming(episode.Id, null, undefined)).toBeUndefined();
  });

  it('puts undated entries last and skips entries without a details link', () => {
    const missing = { Id: 'missing' };
    const invalid = { Id: 'invalid', PremiereDate: 'unknown' };
    expect(homeUpcoming([missing, invalid, {}, film], [], [])).toEqual([
      film,
      missing,
      invalid,
    ]);
  });
});
