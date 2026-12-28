import React from 'react';

export function Section({
  ref,
  name,
  title,
  action,
  children,
}: {
  ref?: React.Ref<HTMLElement>;
  name: string;
  /** Left out when the first row carries it. */
  title?: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section ref={ref} data-ui="section" data-name={name} className="space-y-4">
      {title && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 data-ui="section-title" className="text-xl font-semibold">
            {title}
          </h2>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}
