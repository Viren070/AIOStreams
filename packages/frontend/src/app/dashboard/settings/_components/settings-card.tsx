import React from 'react';
import { Card } from '@aiostreams/ui/card';
import { cn } from '@aiostreams/ui/core/styling';
import type { IconType } from 'react-icons';

export function SettingsNavCard({ children }: { children: React.ReactNode }) {
  return <div className="pb-4">{children}</div>;
}

export function SettingsCard({
  title,
  description,
  children,
  className,
}: {
  title?: string;
  description?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <Card
      className={cn(
        'group/settings-card relative page-lg:bg-gray-950/5 dark:page-lg:bg-gray-950/40 rounded-xl transition-colors',
        className
      )}
    >
      {title && (
        <div className="p-0 pb-2 flex flex-col page-lg:flex-row items-start page-lg:items-center gap-0 mx-3 mt-3 space-y-0">
          <span
            className={cn(
              'font-semibold text-[1rem] tracking-wide px-4 py-1 border w-fit rounded-xl flex-none',
              'bg-gray-800/10 dark:bg-gray-800/40 transition-colors duration-300',
              'group-hover/settings-card:bg-brand-500/10 group-hover/settings-card:text-white'
            )}
          >
            {title}
          </span>
          {description && (
            <span className="px-4 py-2 page-lg:py-0 w-fit text-sm text-[--muted]">
              {description}
            </span>
          )}
        </div>
      )}
      <div className={cn(!title && 'pt-4', 'p-4 space-y-4')}>{children}</div>
    </Card>
  );
}

export function SettingsPageHeader({
  title,
  description,
  icon: Icon,
  size = 'lg',
}: {
  title: string;
  description: string;
  icon: IconType;
  /** `lg` is the tab page header; `md` is a slightly smaller in-card variant. */
  size?: 'md' | 'lg';
}) {
  const lg = size === 'lg';
  return (
    <div className="flex items-center gap-3">
      <div className="p-2 rounded-lg bg-gradient-to-br from-brand-500/10 to-purple-500/10 border border-brand-500/15">
        <Icon
          className={cn(
            'text-brand-600 dark:text-brand-400',
            lg ? 'text-2xl' : 'text-xl'
          )}
        />
      </div>
      <div>
        <h3 className={cn('font-semibold', lg ? 'text-xl' : 'text-lg')}>
          {title}
        </h3>
        <p className={cn('text-[--muted]', lg ? 'text-base' : 'text-sm')}>
          {description}
        </p>
      </div>
    </div>
  );
}
