/**
 * RFC 5987 ext-value encoder: `encodeURIComponent` leaves `'()*` unescaped,
 * which are not valid attr-chars.
 */
function encodeRfc5987(value: string): string {
  return encodeURIComponent(value).replace(
    /['()*]/g,
    (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase()
  );
}

/** A `Content-Disposition` value naming `filename`, with an ASCII fallback. */
export function contentDisposition(
  kind: 'inline' | 'attachment',
  filename: string
): string {
  const ascii = filename.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  return `${kind}; filename="${ascii}"; filename*=UTF-8''${encodeRfc5987(filename)}`;
}
