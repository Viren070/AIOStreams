interface PlexContainer {
  claimed?: boolean;
  machineIdentifier?: string;
  Directory?: { key: string; type: string }[];
}

export function plexClient(
  server: string,
  token?: string
): (path: string) => Promise<PlexContainer | undefined>;
