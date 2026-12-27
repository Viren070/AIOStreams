/**
 * Square card art for Discord.
 *
 * Discord draws the large image as a square and crops the middle of anything else, so
 * a 2:3 poster loses its top and bottom. A resize proxy can place the whole poster in a
 * square, centred, with a transparent pad on the sides. The image stays a public HTTPS
 * URL, which is all Discord can fetch.
 */

const PROXY = 'https://wsrv.nl/';
/** Discord drops an image URL longer than this. */
const IMAGE_URL_MAX = 256;
const SIDE = 512;

/** Public artwork only: other poster addresses can carry the user's API key or a signed link. */
const ART_HOSTS = new Set([
  'image.tmdb.org',
  'images.metahub.space',
  'artworks.thetvdb.com',
  'assets.fanart.tv',
  'fanart.tv',
]);

function isPublicArtwork(url: string): boolean {
  const host = /^https:\/\/([^/?#@:]+)\/[^?#]*$/.exec(url)?.[1];
  return !!host && ART_HOSTS.has(host);
}

/** The square version of a poster, or undefined when it cannot be built. */
export function squarePoster(url: string | undefined): string | undefined {
  if (!url || !isPublicArtwork(url)) return undefined;
  // The proxy wants the source without its scheme.
  const source = encodeURIComponent(url.slice('https://'.length));
  const built = `${PROXY}?url=${source}&w=${SIDE}&h=${SIDE}&fit=contain&cbg=00000000&output=png`;
  return built.length <= IMAGE_URL_MAX ? built : undefined;
}

/** The image the card should use: a square one when the setting is on. */
export function cardImage(
  url: string | undefined,
  square: boolean
): string | undefined {
  if (!url) return undefined;
  return square ? (squarePoster(url) ?? url) : url;
}
