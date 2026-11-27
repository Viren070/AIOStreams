import type { Request } from 'express';

/**
 * Query and form fields as single string values, form winning, the way
 * download-client APIs read them.
 */
export function flatParams(req: Request): Record<string, string> {
  const out: Record<string, string> = {};
  const merge = (src: Record<string, unknown> | undefined) => {
    for (const [key, value] of Object.entries(src ?? {})) {
      if (Array.isArray(value)) {
        if (typeof value[0] === 'string') out[key] = value[0];
      } else if (typeof value === 'string') {
        out[key] = value;
      }
    }
  };
  merge(req.query as Record<string, unknown>);
  merge(req.body as Record<string, unknown>);
  return out;
}
