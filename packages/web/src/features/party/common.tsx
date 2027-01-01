import React from 'react';

/** The drawer itself stands clear of a landscape phone's notch. */
export const GUTTER = 'px-4';

export function Section({
  title,
  children,
  name,
}: {
  title?: string;
  children: React.ReactNode;
  name: string;
}) {
  return (
    <section
      data-ui="party-section"
      data-name={name}
      className="space-y-3 py-4"
    >
      {title && (
        <h3 className="text-xs font-semibold uppercase tracking-wider text-[--muted]">
          {title}
        </h3>
      )}
      {children}
    </section>
  );
}
