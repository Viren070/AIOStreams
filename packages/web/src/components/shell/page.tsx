import React from 'react';
import { cn } from '@aiostreams/ui/core/styling';
import { FilterBar } from '@/components/filter-bar';

/** Every page's top, which keeps titles in one place between pages. */
export const PAGE_TOP =
  'pt-[calc(1.5rem+env(safe-area-inset-top))] lg:pt-[calc(2.5rem+env(safe-area-inset-top))]';

/** The padded column a page renders into; what follows its title sits as close on every page. */
export function PageBody({ children }: { children: React.ReactNode }) {
  return (
    <div
      data-ui="page-body"
      className={cn(
        'relative z-[1] space-y-8 px-4 pb-16 lg:ps-0 lg:pe-10 [&>[data-ui=page-header]+*]:!mt-6 [&>[data-ui=page-title]+*]:!mt-6',
        PAGE_TOP
      )}
    >
      {children}
    </div>
  );
}

export function PageHeader({
  title,
  beside,
  bar,
}: {
  title: React.ReactNode;
  beside?: React.ReactNode;
  bar?: React.ReactNode;
}) {
  return (
    <div data-ui="page-header" data-nav-top className="flex flex-col gap-4">
      <div className="fold-lead flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h1 data-ui="page-title" className="min-w-0 text-3xl font-bold">
          {title}
        </h1>
        {beside}
      </div>
      {bar && <FilterBar>{bar}</FilterBar>}
    </div>
  );
}

/** The window's height less the phone nav bar, which pages are padded for. */
export const FILL_WINDOW =
  'min-h-[calc(100dvh-var(--nav-bar)-var(--mini-bar,0px))]';

/** The window less the bars around the page, for a page whose parts scroll on their own. */
export const FIT_WINDOW =
  'h-[calc(100dvh-var(--nav-bar)-var(--mini-bar,0px)-var(--top-bar,0px))]';

export function PageMessage({ children }: { children: React.ReactNode }) {
  return (
    <div
      data-ui="page-message"
      className={cn(
        'relative z-[1] flex flex-col justify-center px-4 py-10 lg:ps-0 lg:pe-10',
        FILL_WINDOW
      )}
    >
      {children}
    </div>
  );
}
