import React from 'react';

/** Content clear of a landscape phone's notch on the right; a drawer keeps it clear of a bar column itself. */
export const GUTTER =
  'ps-4 pe-[max(1rem,env(safe-area-inset-right))] side-bar:pe-4';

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
