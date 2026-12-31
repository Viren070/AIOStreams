import dgram from 'node:dgram';
import { BlockList } from 'node:net';
import os from 'node:os';
import { config as appConfig, createLogger, serverId } from '@aiostreams/core';
import { serverName } from './routes/jellyfin/system.js';

const logger = createLogger('discovery');

const PORT = 7359;
const QUESTION = 'who is jellyfinserver?';

/** A reply to anyone else could be aimed at a forged sender. */
const LOCAL = new BlockList();
for (const [network, prefix] of [
  ['10.0.0.0', 8],
  ['172.16.0.0', 12],
  ['192.168.0.0', 16],
  ['169.254.0.0', 16],
  ['127.0.0.0', 8],
] as const) {
  LOCAL.addSubnet(network, prefix, 'ipv4');
}

let socket: dgram.Socket | undefined;

const toNumber = (address: string) =>
  address.split('.').reduce((n, part) => n * 256 + Number(part), 0);

function onNetwork(cidr: string, address: string): boolean {
  const [own, bits] = cidr.split('/');
  const size = 2 ** (32 - Number(bits));
  return (
    Math.floor(toNumber(own) / size) === Math.floor(toNumber(address) / size)
  );
}

const isLoopback = (host: string) =>
  host === 'localhost' || host === '[::1]' || host.startsWith('127.');

function addressFor(asker: string): string | null {
  const base = appConfig.bootstrap.baseUrl?.replace(/\/+$/, '');
  // To another device, a loopback BASE_URL names that device.
  if (base && (isLoopback(asker) || !isLoopback(new URL(base).hostname)))
    return `${base}/jellyfin`;
  const own = Object.values(os.networkInterfaces())
    .flat()
    .find(
      (net) => net?.family === 'IPv4' && net.cidr && onNetwork(net.cidr, asker)
    );
  return own
    ? `http://${own.address}:${appConfig.bootstrap.port}/jellyfin`
    : null;
}

export function startDiscovery(): void {
  if (!appConfig.jellyfin.discovery) return;
  const listener = dgram.createSocket({ type: 'udp4', reuseAddr: true });
  listener.on('message', (message, from) => {
    if (!message.toString('utf8').toLowerCase().includes(QUESTION)) return;
    if (!LOCAL.check(from.address, 'ipv4')) return;
    const address = addressFor(from.address);
    if (!address) return;
    const reply = JSON.stringify({
      Address: address,
      Id: serverId(),
      Name: serverName(),
      EndpointAddress: null,
    });
    listener.send(reply, from.port, from.address);
  });
  listener.on('error', (err) => {
    logger.warn(
      { err, port: PORT },
      'could not answer apps looking for servers'
    );
    listener.close();
    socket = undefined;
  });
  listener.bind(PORT, () =>
    logger.info({ port: PORT }, 'answering apps looking for servers')
  );
  socket = listener;
}

export function stopDiscovery(): void {
  socket?.close();
  socket = undefined;
}
