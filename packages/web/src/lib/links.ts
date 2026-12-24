import { currentHost } from './hosts';

const listeners = new Set<(url: string) => void>();

export function onUnopenedLink(listener: (url: string) => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export function openLink(url: string): void {
  if (currentHost().noBrowser) listeners.forEach((listener) => listener(url));
  else window.open(url, '_blank', 'noopener');
}
