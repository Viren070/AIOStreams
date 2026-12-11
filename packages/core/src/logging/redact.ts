import { config as appConfig, settingsStore } from '../config/index.js';

const REDACT_CENSOR = '<redacted>';
/**
 * Query/fragment params whose key contains a credential word. Substring match
 * on the key so `apiKey`, `api_key`, `session_token`, `access_token` etc. are
 * all caught; anchored on `?`/`&`/`#` so plain prose like "token=..." in a
 * regex or filter description is left alone.
 */
const URL_PARAM_PATTERN =
  /([?&#][^&\s'"=#]*(?:apikey|api_key|token|secret|password|passwd|passkey|torrent_pass|authkey|code)[^&\s'"=#]*=)([^&\s'"#]+)/gi;
/**
 * The password half of `scheme://user:password@host` userinfo. The username is
 * kept
 */
const URL_USERINFO_PATTERN = /(\/\/[^/@\s:]*:)([^/@\s]+)@/g;

/** Param names, as in {@link URL_PARAM_PATTERN}, that hold a credential. */
const CREDENTIAL_PARAM_NAME =
  /apikey|api_key|token|secret|password|passwd|passkey|code/i;

function isCredentialParam(name: string): boolean {
  // Newznab download links carry the API key as `r=`
  // (`/getnzb/<guid>.nzb?i=1&r=KEY`), a name no credential word matches.
  return name === 'r' || CREDENTIAL_PARAM_NAME.test(name);
}

/** The plain newznab `r=` key (other credential names: {@link URL_PARAM_PATTERN}). */
const NAB_KEY_PARAM_PATTERN = /([?&#]r=)([^&\s'"#]+)/g;

/** How many percent-encoding layers of a nested URL are looked into. */
const MAX_ENCODING_DEPTH = 3;
/**
 * The start of a param inside a percent-encoded URL: an encoded `?`, `&` or
 * `#`, its name, an encoded `=`. Group 1 holds one `25` per extra encoding
 * layer; the name cannot contain `%`, so every position is tried once.
 */
const ENCODED_PARAM_START =
  /%((?:25){0,3})(?:3F|26|23)([A-Za-z0-9_.-]{1,64})%\1(?:3D)/gi;

/**
 * Where a value that starts at `from`, encoded `depth` extra times, ends: at
 * whitespace, a quote, a plain `&`/`#`, or an encoded `&`/`#` of its own
 * layer or an outer one. Deeper-encoded `%2526` is part of the value.
 */
function encodedValueEnd(s: string, from: number, depth: number): number {
  let i = from;
  while (i < s.length) {
    const c = s[i];
    if (c === '&' || c === '#' || c === "'" || c === '"' || /\s/.test(c)) {
      return i;
    }
    if (c === '%') {
      let j = i + 1;
      let layers = 0;
      while (layers < depth && s.slice(j, j + 2) === '25') {
        j += 2;
        layers++;
      }
      const hex = s.slice(j, j + 2).toUpperCase();
      if (hex === '26' || hex === '23') return i;
    }
    i++;
  }
  return i;
}

/**
 * Credential params of nested, percent-encoded URLs, at any layer up to
 * {@link MAX_ENCODING_DEPTH}. Only credential values are skipped over, so a
 * URL nested inside an ordinary param's value is still scanned.
 */
function redactEncodedParams(s: string): string {
  let out = '';
  let last = 0;
  ENCODED_PARAM_START.lastIndex = 0;
  for (let m; (m = ENCODED_PARAM_START.exec(s));) {
    const depth = m[1].length / 2;
    if (depth > MAX_ENCODING_DEPTH || !isCredentialParam(m[2])) {
      // Resume just after the name, so a nested URL in the value is seen.
      ENCODED_PARAM_START.lastIndex = m.index + 1;
      continue;
    }
    const valueStart = m.index + m[0].length;
    const valueEnd = encodedValueEnd(s, valueStart, depth);
    if (valueEnd === valueStart) continue;
    out += s.slice(last, valueStart) + REDACT_CENSOR;
    last = valueEnd;
    ENCODED_PARAM_START.lastIndex = valueEnd;
  }
  return last === 0 ? s : out + s.slice(last);
}

/**
 * Candidate base64/base64url-encoded JSON objects, starting at a token
 * boundary, in the base64 alphabet with `/`, `+` and `=` plain or
 * percent-encoded (up to {@link MAX_ENCODING_DEPTH} layers), plus any
 * `.`-separated segments after it. `{"` encodes to `eyJ`; `{` followed by a
 * space, tab, CR or LF (pretty-printed JSON) to `eyA`, `ewk`, `ew0` or `ewo`.
 * Addons keep their whole user config this way in manifest and stream URLs,
 * keys included, and the same strings end up in cache and lock keys.
 */
const ENCODED_JSON_PATTERN =
  /(?:(?<![A-Za-z0-9+_-])|(?<=%(?:25){0,3}[0-9A-Fa-f]{2}))(eyJ|eyA|ewk|ew0|ewo)(?:[A-Za-z0-9_+=/-]|%(?:25){0,3}(?:2[FfBb]|3[Dd])){16,}((?:\.[A-Za-z0-9_-]*)*)/g;
const ENCODED_SLASH = /%(?:25){0,3}2F/gi;
const ENCODED_PLUS = /%(?:25){0,3}2B/gi;
const ENCODED_EQUALS = /%(?:25){0,3}3D/gi;
const MAX_SLASH_SPLITS = 32;

function stripPadding(s: string): string {
  let end = s.length;
  while (end > 0 && s[end - 1] === '=') end--;
  return s.slice(0, end);
}

function decodesToJsonObject(
  candidate: string
): Record<string, unknown> | undefined {
  const b64 = candidate
    .replace(ENCODED_SLASH, '/')
    .replace(ENCODED_PLUS, '+')
    .replace(ENCODED_EQUALS, '=')
    .replace(/-/g, '+')
    .replace(/_/g, '/');
  // Node's decoder stops quietly at padding or junk, so a config with a path
  // after it would still "decode": insist on an exact round trip.
  const unpadded = stripPadding(b64);
  if (unpadded.length < 4 || unpadded.includes('=')) return undefined;
  const bytes = Buffer.from(unpadded, 'base64');
  if (stripPadding(bytes.toString('base64')) !== unpadded) return undefined;
  try {
    const parsed = JSON.parse(bytes.toString('utf8'));
    return parsed && typeof parsed === 'object' ? parsed : undefined;
  } catch {
    return undefined;
  }
}

/** `.`-separated segments: any that is itself encoded JSON is redacted. */
function redactDottedSegments(dotted: string): string {
  if (!dotted) return dotted;
  return dotted
    .split('.')
    .map((seg) =>
      seg.length >= 4 && decodesToJsonObject(seg) ? REDACT_CENSOR : seg
    )
    .join('.');
}

/**
 * Redact one candidate. `/` is a base64 character, so the config is the
 * longest prefix ending at a `/` boundary that decodes to a JSON object; the
 * rest is scanned again, since it may hold further configs. An `eyJ`
 * candidate that does not decode at all (truncated, not JSON) is redacted
 * whole; the pretty-printed prefixes are only redacted once they decode,
 * since they also start ordinary words. A JWT header takes its segments.
 */
function redactEncodedJson(
  match: string,
  prefix: string,
  dotted: string
): string {
  const body = match.slice(0, match.length - dotted.length);
  const whole = decodesToJsonObject(body);
  if (whole && ('alg' in whole || 'typ' in whole)) return REDACT_CENSOR;
  if (whole) return REDACT_CENSOR + redactDottedSegments(dotted);
  // The config ends near the path, so keep only the last boundaries.
  const cuts: number[] = [];
  const boundary = /\/|%(?:25){0,3}2F/gi;
  for (let m; (m = boundary.exec(body));) {
    cuts.push(m.index);
    if (cuts.length > MAX_SLASH_SPLITS) cuts.shift();
  }
  for (let i = cuts.length - 1; i >= 0; i--) {
    if (decodesToJsonObject(body.slice(0, cuts[i]))) {
      const rest = body.slice(cuts[i]) + dotted;
      // A fresh regex: the shared global one is mid-replace in the caller.
      return (
        REDACT_CENSOR +
        rest.replace(
          new RegExp(ENCODED_JSON_PATTERN.source, 'g'),
          redactEncodedJson
        )
      );
    }
  }
  if (prefix !== 'eyJ') return match;
  return REDACT_CENSOR + redactDottedSegments(dotted);
}

export function redactUrlParams(s: string): string {
  // Userinfo first: a password may itself look like an encoded param
  // (`user:pa%3Ftoken%3Dss@host`), and that pass would take the `@` with it.
  return redactEncodedParams(
    s
      .replace(URL_USERINFO_PATTERN, `$1${REDACT_CENSOR}@`)
      .replace(URL_PARAM_PATTERN, `$1${REDACT_CENSOR}`)
      .replace(NAB_KEY_PARAM_PATTERN, `$1${REDACT_CENSOR}`)
  ).replace(ENCODED_JSON_PATTERN, redactEncodedJson);
}

function sensitiveLoggingEnabled(): boolean {
  if (!settingsStore.initialised) {
    return false;
  }
  return appConfig.logging.logSensitiveInfo;
}

/**
 * Redaction applied by the logger to every record (message and serialized
 * errors) before any sink sees it. A no-op when `LOG_SENSITIVE_INFO` is on.
 */
export function redactForLog(s: string): string {
  if (sensitiveLoggingEnabled()) {
    return s;
  }
  return redactUrlParams(s);
}

/**
 * Log-record fields whose *name* marks the value as a credential. Unlike
 * {@link URL_PARAM_PATTERN} this catches bare values (`{ apikey: 'x' }`)
 * that carry no `apikey=` anchor to pattern-match on.
 */
const SECRET_FIELD_PATTERN =
  /(api[-_]?key|passkey|password|passwd|secret|token|credential|authorization)/i;

/**
 * Redact a top-level string field of a log record: fields with a
 * credential-like name are fully masked, everything else gets the URL-param
 * pass.
 */
export function redactLogField(key: string, value: string): string {
  if (sensitiveLoggingEnabled()) {
    return value;
  }
  if (SECRET_FIELD_PATTERN.test(key)) {
    return REDACT_CENSOR;
  }
  return redactUrlParams(value);
}

/**
 * Mask a value to `<redacted>` unless `LOG_SENSITIVE_INFO` is set.
 */
export function maskSensitiveInfo(message: string): string {
  if (sensitiveLoggingEnabled()) {
    return message;
  }
  return REDACT_CENSOR;
}
