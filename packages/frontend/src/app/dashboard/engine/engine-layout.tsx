import { Outlet } from '@tanstack/react-router';
import { DashboardPage } from '@/app/dashboard/dashboard-page';

export function EngineLayout() {
  return (
    <DashboardPage>
      <Outlet />
    </DashboardPage>
  );
}
