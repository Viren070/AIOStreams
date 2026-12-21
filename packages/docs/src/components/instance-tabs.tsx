'use client';

import { Tabs, Tab } from 'fumadocs-ui/components/tabs';
import { Callout } from 'fumadocs-ui/components/callout';
import {
  COMMUNITY_URL,
  useInstances,
  type ChannelStatus,
} from '@/lib/instances';

function status(channel: ChannelStatus | undefined): string {
  if (!channel) return 'Not checked yet';
  const parts = [channel.up ? 'Up' : 'Down'];
  if (channel.version) parts.push(`v${channel.version}`);
  if (channel.uptime30 !== null)
    parts.push(`${Math.floor(channel.uptime30 * 1000) / 10}% over 30 days`);
  return parts.join(' · ');
}

export function InstanceTabs() {
  const { instances, failed } = useInstances();
  const listLink = (
    <p>
      Run a public instance?{' '}
      <a href={`${COMMUNITY_URL}/me/instances`}>
        List it on the community site
      </a>
      .
    </p>
  );
  if (failed) {
    return (
      <Callout type="warning">
        The community site didn&apos;t answer. Its{' '}
        <a href={`${COMMUNITY_URL}/instances`}>instances page</a> has the same
        list.
      </Callout>
    );
  }
  if (!instances) {
    return <p>Loading the instances listed on the community site...</p>;
  }
  if (!instances.length) {
    return (
      <>
        <p>No instances are listed yet.</p>
        {listLink}
      </>
    );
  }
  return (
    <>
      <Tabs items={instances.map((i) => i.name)}>
        {instances.map((instance) => {
          const link = (base: string) => `${base}/stremio/configure`;
          const label = (base: string) => base.replace('https://', '');
          const rows = (['stable', 'nightly'] as const).flatMap((channel) => {
            const base = instance[channel];
            if (!base) return [];
            return [
              {
                channel,
                base,
                check: instance.channels.find((c) => c.channel === channel),
              },
            ];
          });

          return (
            <Tab key={instance.id} value={instance.name}>
              <h3 className="mt-0 flex items-center gap-2">
                {instance.name} AIOStreams
              </h3>

              {instance.owner && (
                <p>
                  Hosted by{' '}
                  <a href={`${COMMUNITY_URL}/u/${instance.owner}`}>
                    @{instance.owner}
                  </a>
                  .
                </p>
              )}

              {instance.description && (
                <p className="whitespace-pre-line">{instance.description}</p>
              )}

              {instance.warning && (
                <Callout type="warning">{instance.warning}</Callout>
              )}

              <table>
                <thead>
                  <tr>
                    <th>Channel</th>
                    <th>URL</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(({ channel, base, check }) => (
                    <tr key={channel}>
                      <td className="capitalize">{channel}</td>
                      <td>
                        <a href={link(base)}>{label(base)}</a>
                      </td>
                      <td>{status(check)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <p>
                <a href={`${COMMUNITY_URL}/instances/${instance.id}`}>
                  Its history and likes on the community site
                </a>
              </p>
            </Tab>
          );
        })}
      </Tabs>
      {listLink}
    </>
  );
}
