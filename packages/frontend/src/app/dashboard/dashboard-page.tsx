import React from 'react';
import { Link, useLocation } from '@tanstack/react-router';
import { motion } from 'motion/react';
import { BiHeart } from 'react-icons/bi';
import { cn } from '@aiostreams/ui/core/styling';
import { useMediaQuery } from '@aiostreams/ui/hooks/media-query';
import { PageWrapper } from '@/components/shared/page-wrapper';
import { PHONE_LAYOUT, WIDE_LAYOUT } from '@/components/shell/breakpoints';
import {
  DonateButton,
  NavIconButton,
  SearchButton,
  ShellHeader,
  TabRow,
  tabClass,
} from '@/components/shell/header';
import { useDashboardCommandPalette } from '@/context/dashboard-command-palette';
import { isSliding } from '@/lib/slide';
import {
  DASHBOARD_PAGES,
  dashboardPageAt,
  type DashboardPageInfo,
} from './nav';
import { DashboardShell } from './shell';

const WIDTH = 'max-w-screen-2xl';

function SectionTabs({
  page,
  pathname,
}: {
  page: DashboardPageInfo;
  pathname: string;
}) {
  return (
    <TabRow label={page.title} current={pathname}>
      {page.sections?.map((section) => {
        const href = `${page.href}/${section.id}`;
        const current = pathname === href;
        return (
          <Link
            key={section.id}
            to={href}
            aria-current={current ? 'page' : undefined}
            className={tabClass(current)}
          >
            {section.label}
          </Link>
        );
      })}
    </TabRow>
  );
}

/**
 * A dashboard page under the header its address names; a page with sections
 * fades between them, with tabs for them where the sidebar is out of sight. A
 * phone's header has no room for actions, so they head the page instead.
 */
export function DashboardPage({
  description,
  actions,
  onBack,
  className,
  children,
}: {
  /** In place of the page's own, such as a live summary. */
  description?: React.ReactNode;
  actions?: React.ReactNode;
  /** Up within the page, for the header's back arrow where there's no sidebar. */
  onBack?: () => void;
  className?: string;
  children: React.ReactNode;
}) {
  const { pathname } = useLocation();
  const page: DashboardPageInfo = DASHBOARD_PAGES[dashboardPageAt(pathname)];
  const { leading, donate } = React.useContext(DashboardShell);
  const { open: openSearch } = useDashboardCommandPalette();
  const wide = useMediaQuery(WIDE_LAYOUT);
  const phone = useMediaQuery(PHONE_LAYOUT);
  const [entrance] = React.useState(() => !isSliding());
  const pageActions = !phone && actions;
  // What the sidebar would offer, where it's out of sight.
  const sidebarStandIns = !wide && (
    <>
      <SearchButton label="Search dashboard" onClick={openSearch} />
      <DonateButton icon={BiHeart} onClick={donate} className="-mr-2" />
    </>
  );
  return (
    <>
      <ShellHeader
        width={WIDTH}
        leading={
          onBack && !wide ? (
            <NavIconButton icon="back" label="Back" onClick={onBack} />
          ) : (
            leading
          )
        }
        title={page.title}
        description={description ?? page.description}
        actions={
          (pageActions || sidebarStandIns) && (
            <>
              {pageActions}
              {sidebarStandIns}
            </>
          )
        }
        below={
          !wide &&
          page.sections && <SectionTabs page={page} pathname={pathname} />
        }
      />
      {/* What a view opened within the page slides, down to the bottom of the
          window, so a short one still covers the one beneath it. */}
      <div
        data-slide-scope
        className={cn(
          'page-container mx-auto w-full flex-1 bg-[--background] px-4 pb-10 pt-6 sm:px-8',
          WIDTH
        )}
      >
        {phone && actions && (
          <div className="mb-4 flex flex-wrap items-center gap-2">
            {actions}
          </div>
        )}
        <PageWrapper
          className={cn('space-y-6', className)}
          {...(entrance ? {} : { initial: false })}
        >
          {page.sections ? (
            <motion.div
              key={pathname}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.18, ease: 'easeOut' }}
            >
              {children}
            </motion.div>
          ) : (
            children
          )}
        </PageWrapper>
      </div>
    </>
  );
}
