import { Outlet } from '@tanstack/react-router';
import { formatSpeed } from '@aiostreams/ui/core/format';
import { DashboardPage } from '@/app/dashboard/dashboard-page';
import { AnimatedNumber } from '@/components/shared/animated-number';
import { useLiveStreams, liveFrameMs } from './queries';
import { GenerateProxyLinkModal } from './_components/generate-link-modal';

export function StreamsLayout() {
  // Keeps the summary live on every section; the shared EventSource is
  // refcounted, so the Active page doesn't open a second one.
  const live = useLiveStreams();
  const summary = live.data?.summary;
  const frameMs = liveFrameMs(live.data);

  return (
    <DashboardPage
      description={
        summary && (
          <>
            {summary.streaming} streaming · {summary.paused + summary.idle}{' '}
            paused ·{' '}
            <AnimatedNumber
              value={summary.totalBytesPerSec}
              format={formatSpeed}
              durationSec={frameMs / 1000}
            />
          </>
        )
      }
      actions={<GenerateProxyLinkModal />}
    >
      <Outlet />
    </DashboardPage>
  );
}
