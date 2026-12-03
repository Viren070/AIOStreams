import { Outlet } from '@tanstack/react-router';
import { DashboardPage } from '@/app/dashboard/dashboard-page';

export function CommunityLayout() {
  return (
    <DashboardPage>
      <Outlet />
    </DashboardPage>
  );
}
