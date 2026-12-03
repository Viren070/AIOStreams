import { Outlet } from '@tanstack/react-router';
import { DashboardPage } from '@/app/dashboard/dashboard-page';
import { useBlocklistSnapshot } from './shared';

export function BlocklistLayout() {
  const snapshot = useBlocklistSnapshot().data;
  return (
    <DashboardPage
      description={
        snapshot &&
        `${snapshot.counts.total} entries across ${snapshot.sources.length} sources · ${snapshot.counts.overrides} overrides`
      }
    >
      <Outlet />
    </DashboardPage>
  );
}
