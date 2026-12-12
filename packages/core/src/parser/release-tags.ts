// Technical tags allowed after a verified title or episode boundary.
export const technicalReleaseTag = [
  '(?:360|480|540|576|720|1080|1440|2160)p|[48]k|UHD',
  String.raw`\d{3,4}[x×](?:360|480|540|576|720|1080|1440|2160)`,
  'BD(?:Rip|Remux)?|BRRip|Blu[ ._-]?Ray|WEB[ ._-]?(?:DL|Rip)|DVDRip|HDTV',
  String.raw`[xh×]\.?26[45]|HEVC|AV1|Hi10p|(?:8|10|12)[ ._-]?bit`,
  String.raw`FLAC|Opus|(?:AAC|DDP?|AC3)(?:2\.0|5\.1|7\.1)?`,
].join('|');
