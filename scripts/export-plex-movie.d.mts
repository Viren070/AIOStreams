export function jellyfinClient(
  server: string,
  token: string
): (
  path: string,
  query?: Record<string, string | number | boolean>
) => Promise<unknown>;
