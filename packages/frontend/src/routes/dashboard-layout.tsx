import { Outlet, useLocation } from '@tanstack/react-router';
import { useDisclosure } from '@aiostreams/ui/hooks/disclosure';
import { useMediaQuery } from '@aiostreams/ui/hooks/media-query';
import {
  ConfirmationDialog,
  useConfirmationDialog,
} from '@aiostreams/ui/shared/confirmation-dialog';
import { DonationModal } from '@aiostreams/ui/shared/donation-modal';
import { useSession } from '@/context/session';
import { dashboardPageAt } from '@/app/dashboard/nav';
import {
  DashboardBrand,
  DashboardFooter,
  DashboardNav,
  DashboardShell,
  PAGE_LIST,
  useParentNav,
} from '@/app/dashboard/shell';
import { PHONE_LAYOUT, WIDE_LAYOUT } from '@/components/shell/breakpoints';
import { NavIconButton } from '@/components/shell/header';
import { ShellSidebar } from '@/components/shell/sidebar';
import {
  DashboardCommandPaletteProvider,
  useDashboardCommandPalette,
} from '@/context/dashboard-command-palette';
import { DashboardCommandPalette } from '@/components/shared/command-palette';

export function DashboardLayout() {
  return (
    <DashboardCommandPaletteProvider>
      <DashboardFrame />
      <DashboardCommandPalette />
    </DashboardCommandPaletteProvider>
  );
}

function DashboardFrame() {
  // session is guaranteed by the route's beforeLoad — no loading gate needed
  const { signOut } = useSession();
  const { open: openSearch } = useDashboardCommandPalette();
  const { pathname } = useLocation();
  const page = dashboardPageAt(pathname);
  const wide = useMediaQuery(WIDE_LAYOUT);
  const phone = useMediaQuery(PHONE_LAYOUT);
  const drawer = useDisclosure(false);
  const donation = useDisclosure(false);
  const { down, up } = useParentNav();

  const confirmSignOut = useConfirmationDialog({
    title: 'Sign Out',
    description: 'Are you sure you want to sign out?',
    onConfirm: async () => {
      await signOut();
      window.location.href = '/login';
    },
  });
  const openSignOut = confirmSignOut.open;

  const leading = wide ? null : !phone || page === 'overview' ? (
    <NavIconButton
      icon="menu"
      label="All pages"
      onClick={phone ? () => down(PAGE_LIST) : drawer.open}
    />
  ) : (
    <NavIconButton icon="back" label="Back" onClick={() => up(PAGE_LIST)} />
  );
  return (
    <DashboardShell.Provider
      value={{ leading, signOut: openSignOut, donate: donation.open }}
    >
      <div className="flex min-h-screen">
        {!phone && (
          <ShellSidebar
            drawer={
              wide
                ? undefined
                : {
                    open: drawer.isOpen,
                    onOpenChange: (open) =>
                      open ? drawer.open() : drawer.close(),
                  }
            }
            brand={<DashboardBrand />}
            search={{ label: 'Search dashboard', onOpen: openSearch }}
            footer={<DashboardFooter />}
          >
            <DashboardNav variant="sidebar" />
          </ShellSidebar>
        )}
        <main className="flex min-w-0 flex-1 flex-col">
          <Outlet />
        </main>
      </div>
      <ConfirmationDialog {...confirmSignOut} />
      <DonationModal open={donation.isOpen} onOpenChange={donation.toggle} />
    </DashboardShell.Provider>
  );
}
