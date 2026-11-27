import { Outlet, useLocation, useNavigate } from '@tanstack/react-router';
import { motion } from 'motion/react';
import { PageWrapper } from '@/components/shared/page-wrapper';
import { SectionNavSelect } from '@/components/shared/section-nav-select';
import {
  ENGINE_SECTIONS,
  DEFAULT_ENGINE_SECTION,
  type EngineSectionId,
} from './sections';

/**
 * Shared shell for the engine dashboard: the heading, the mobile section
 * selector, and an `<Outlet/>` for the active section's child route. Desktop
 * navigation lives in the dashboard sidebar, where the "Engine" item expands
 * into these sections. The active section is the last path segment
 * (`/dashboard/engine/<section>`), so it stays deep-linkable.
 */
export function EngineLayout() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const current: EngineSectionId =
    ENGINE_SECTIONS.find((s) => pathname === `/dashboard/engine/${s.id}`)?.id ??
    DEFAULT_ENGINE_SECTION;

  return (
    <PageWrapper className="p-4 sm:p-8 space-y-6">
      <div>
        <h2>Engine</h2>
        <p className="text-[--muted]">
          The built-in usenet and torrent engine: what it is doing, its library,
          and how its providers and swarms perform.
        </p>
      </div>

      <SectionNavSelect
        sections={ENGINE_SECTIONS}
        value={current}
        onChange={(section) => navigate({ to: `/dashboard/engine/${section}` })}
      />

      <div className="min-w-0">
        {/* Re-key the fade by route so each section transitions in on navigate. */}
        <motion.div
          key={pathname}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18, ease: 'easeOut' }}
        >
          <Outlet />
        </motion.div>
      </div>
    </PageWrapper>
  );
}
