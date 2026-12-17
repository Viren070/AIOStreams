import React from 'react';
import { useElementScrollRestoration } from '@tanstack/react-router';
import { navWait } from '@/lib/input';

export function AfterHeader({ children }: React.PropsWithChildren) {
  const saved = useElementScrollRestoration({ getElement: () => window });
  // A page returned to scrolls back as it mounts, which takes its whole height.
  const ready = React.useDeferredValue(true, !!saved?.scrollY);
  return ready ? children : <div ref={navWait} />;
}
