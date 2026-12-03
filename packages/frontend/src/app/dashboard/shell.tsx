import React from 'react';
import { useLocation, useNavigate, useRouter } from '@tanstack/react-router';
import { BiHeart, BiLogOutCircle, BiSliderAlt } from 'react-icons/bi';
import { useMediaQuery } from '@aiostreams/ui/hooks/media-query';
import { CommandPaletteButton } from '@/components/shared/command-palette/search-button';
import { PHONE_LAYOUT } from '@/components/shell/breakpoints';
import { DonateButton } from '@/components/shell/header';
import { NavList } from '@/components/shell/nav-list';
import { PhoneMenu } from '@/components/shell/phone-menu';
import { Brand, SidebarFooter } from '@/components/shell/sidebar';
import { useDashboardCommandPalette } from '@/context/dashboard-command-palette';
import { useStatus } from '@/context/status';
import {
  DASHBOARD_GROUPS,
  DASHBOARD_PAGES,
  dashboardPageAt,
  type DashboardPageInfo,
} from './nav';

export const PAGE_LIST = '/dashboard/pages';

/** Set on an entry opened from its parent, so Back returns to it. */
const FROM_PARENT = 'dashboardFromParent';

interface DashboardShellValue {
  /** The header's menu or back button, where the layout has one. */
  leading: React.ReactNode;
  /** Their dialogs outlive the drawer that opens them. */
  signOut: () => void;
  donate: () => void;
}

export const DashboardShell = React.createContext<DashboardShellValue>({
  leading: null,
  signOut: () => {},
  donate: () => {},
});

/** Opens a child page so that Back returns to its parent. */
export function useParentNav() {
  const router = useRouter();
  return {
    down: (href: string) => router.history.push(href, { [FROM_PARENT]: true }),
    up: (parent: string) => {
      const state = router.history.location.state as {
        [FROM_PARENT]?: boolean;
      };
      if (state[FROM_PARENT]) router.history.back();
      else router.history.replace(parent);
    },
  };
}

const GROUPS = DASHBOARD_GROUPS.map((group) => ({
  label: group.label,
  items: group.pages.map((id) => {
    const page: DashboardPageInfo = DASHBOARD_PAGES[id];
    const children = page.sections?.map((section) => {
      const href = `${page.href}/${section.id}`;
      return { id: href, title: section.label, href, icon: section.icon };
    });
    return {
      id: page.href,
      title: page.title,
      icon: page.icon,
      // Past the redirect a page's own address makes.
      href: children?.[0].href ?? page.href,
      children,
    };
  }),
}));

const HREFS = new Map(
  GROUPS.flatMap((group) =>
    group.items.flatMap((item) => [
      [item.id, item.href] as const,
      ...(item.children ?? []).map((c) => [c.id, c.href] as const),
    ])
  )
);

export function DashboardNav({ variant }: { variant: 'sidebar' | 'rows' }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { down } = useParentNav();
  const page: DashboardPageInfo = DASHBOARD_PAGES[dashboardPageAt(pathname)];
  const current =
    variant === 'rows'
      ? null
      : page.sections
        ? pathname.replace(/\/+$/, '')
        : page.href;
  return (
    <NavList
      groups={GROUPS}
      current={current}
      variant={variant}
      onOpen={(id) => {
        const href = HREFS.get(id) ?? id;
        if (variant === 'rows') down(href);
        else navigate({ to: href });
      }}
    />
  );
}

export function DashboardBrand() {
  const { status } = useStatus();
  return (
    <Brand
      logo="/logo.png"
      title={status?.settings?.addonName || 'AIOStreams'}
      subtitle="Dashboard"
    />
  );
}

export function DashboardSearch() {
  const { open } = useDashboardCommandPalette();
  return <CommandPaletteButton label="Search dashboard" onOpen={open} />;
}

export function DashboardFooter({ donate = true }: { donate?: boolean }) {
  const navigate = useNavigate();
  const shell = React.useContext(DashboardShell);
  return (
    <SidebarFooter
      items={[
        {
          label: 'Configure',
          icon: BiSliderAlt,
          onClick: (e) =>
            e.ctrlKey || e.metaKey
              ? window.open('/stremio/configure', '_blank')
              : navigate({ to: '/stremio/configure' }),
        },
        ...(donate
          ? [{ label: 'Donate', icon: BiHeart, onClick: shell.donate }]
          : []),
        { label: 'Sign out', icon: BiLogOutCircle, onClick: shell.signOut },
      ]}
    />
  );
}

/** Only a phone shows the page list as a page. */
export function DashboardPageList() {
  const phone = useMediaQuery(PHONE_LAYOUT);
  const navigate = useNavigate();
  const { up } = useParentNav();
  const { donate } = React.useContext(DashboardShell);
  React.useEffect(() => {
    if (!phone) void navigate({ to: '/dashboard', replace: true });
  }, [phone, navigate]);
  if (!phone) return null;
  return (
    <PhoneMenu
      backLabel="Overview"
      onBack={() => up('/dashboard')}
      brand={<DashboardBrand />}
      trailing={
        <DonateButton icon={BiHeart} onClick={donate} className="-mr-2" />
      }
    >
      <div className="flex">
        <DashboardSearch />
      </div>
      <DashboardNav variant="rows" />
      <DashboardFooter donate={false} />
    </PhoneMenu>
  );
}
