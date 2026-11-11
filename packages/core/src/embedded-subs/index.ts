export {
  EmbeddedSubsError,
  encodeEmbeddedSubsPayload,
  decodeEmbeddedSubsPayload,
} from './payload.js';
export type { EmbeddedSubsErrorCode, EmbeddedSubsPayload } from './payload.js';
export {
  serveEmbeddedSubtitle,
  prewarmEmbeddedSubtitle,
  defaultEmbeddedSubsDeps,
} from './service.js';
export type { EmbeddedSubsDeps } from './service.js';
export {
  addEmbeddedSubtitleTracks,
  prewarmEmbeddedSubtitles,
} from './inject.js';
