import type React from 'react';
import { NavIconButton } from './header';
import { useVersion } from './sidebar';

/** A phone's list of pages, as a screen of its own. */
export function PhoneMenu({
  backLabel,
  onBack,
  brand,
  trailing,
  children,
}: {
  backLabel: string;
  onBack: () => void;
  brand: React.ReactNode;
  trailing?: React.ReactNode;
  children: React.ReactNode;
}) {
  const version = useVersion();
  return (
    <div className="space-y-6 px-4 pb-10">
      <div className="sticky top-0 z-10 -mx-4 flex items-center gap-1 bg-gray-950/85 px-4 pb-2 pt-[max(1rem,env(safe-area-inset-top))] backdrop-blur">
        <NavIconButton icon="back" label={backLabel} onClick={onBack} />
        <div className="min-w-0 flex-1">{brand}</div>
        {trailing}
      </div>
      {children}
      {version && <p className="px-3 text-[11px] text-[--muted]">{version}</p>}
    </div>
  );
}
