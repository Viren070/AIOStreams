'use client';

import { useEffect, useState } from 'react';

export const COMMUNITY_URL = 'https://community.aiostreams.org';

export interface ChannelStatus {
  channel: 'stable' | 'nightly';
  url: string;
  up: boolean;
  version: string | null;
  /** Share of checks answered over 30 days, 0 to 1. */
  uptime30: number | null;
}

export interface Instance {
  id: string;
  name: string;
  /** The operator's handle on the community site. */
  owner: string | null;
  description: string;
  warning: string;
  /** Base URLs, without a trailing slash. */
  stable?: string;
  nightly?: string;
  channels: ChannelStatus[];
}

interface Listed {
  id: string;
  name: string;
  owner: string | null;
  description: string;
  warning: string;
  stableUrl: string | null;
  nightlyUrl: string | null;
  channels: ChannelStatus[];
}

/** The instances listed on the community site, healthiest first, read in the browser so their status is current. */
export function useInstances(): {
  instances: Instance[] | null;
  failed: boolean;
} {
  const [instances, setInstances] = useState<Instance[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    fetch(`${COMMUNITY_URL}/v1/instances`)
      .then((response) => {
        if (!response.ok) throw new Error(String(response.status));
        return response.json() as Promise<{ instances: Listed[] }>;
      })
      .then(({ instances: listed }) => {
        if (!live) return;
        setInstances(
          listed.map((i) => ({
            id: i.id,
            name: i.name,
            owner: i.owner,
            description: i.description,
            warning: i.warning,
            stable: i.stableUrl ?? undefined,
            nightly: i.nightlyUrl ?? undefined,
            channels: i.channels,
          }))
        );
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, []);
  return { instances, failed };
}
