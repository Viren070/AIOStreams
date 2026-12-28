import React from 'react';
import { useElementScrollRestoration } from '@tanstack/react-router';
import { navWait } from '@/lib/input';

export function AfterHeader({
  loading,
  children,
}: React.PropsWithChildren<{ loading: boolean }>) {
  const saved = useElementScrollRestoration({ getElement: () => window });
  // A page returned to scrolls back as it mounts, which takes its whole height.
  const ready = React.useDeferredValue(true, !!saved?.scrollY);
  return ready && !loading ? children : <div ref={navWait} />;
}
