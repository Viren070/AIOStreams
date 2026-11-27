import React from 'react';
import { toast } from 'sonner';
import { BiPowerOff } from 'react-icons/bi';
import { PageWrapper } from '@/components/shared/page-wrapper';
import { Card } from '@aiostreams/ui/card';
import { Button } from '@aiostreams/ui/button';
import { Alert } from '@aiostreams/ui/alert';
import { cn } from '@aiostreams/ui/core/styling';
import {
  DashboardErrorCard,
  DashboardLoading,
} from '@/components/shared/dashboard-query-boundary';
import {
  AreaChart,
  DonutChart,
  LineChart,
  type Series,
} from '@aiostreams/ui/charts';
import { api } from '@/lib/api';
import {
  ConfirmationDialog,
  useConfirmationDialog,
} from '@aiostreams/ui/shared/confirmation-dialog';
import {
  useSystemStream,
  type MetricsSample,
  type SystemMetrics,
} from './use-system';
import { formatBytes, formatDuration } from '@aiostreams/ui/core/format';

function Gauge({
  label,
  pct,
  detail,
}: {
  label: string;
  pct: number;
  detail: string;
}) {
  const color = pct > 90 ? '#ef4444' : pct > 70 ? '#f59e0b' : 'var(--brand)';
  return (
    <Card className="p-4 flex flex-col items-center">
      <span className="text-xs uppercase tracking-wide text-[--muted] mb-2">
        {label}
      </span>
      <DonutChart
        height={150}
        data={[
          { name: label, value: pct, color },
          { name: 'free', value: 100 - pct, color: 'var(--subtle)' },
        ]}
        centerValue={`${Math.round(pct)}%`}
      />
      <span className="text-xs text-[--muted] mt-2">{detail}</span>
    </Card>
  );
}

const fmtClock = (ts: number) => {
  const d = new Date(ts);
  return [d.getHours(), d.getMinutes(), d.getSeconds()]
    .map((n) => String(n).padStart(2, '0'))
    .join(':');
};

/**
 * The parts that add up to the server's RSS, then the engine's.
 */
const MEMORY_PARTS = [
  { key: 'heapUsed', label: 'Heap used', color: 'var(--brand)' },
  { key: 'heapSlack', label: 'Heap slack', color: '#06b6d4' },
  { key: 'external', label: 'External', color: '#a855f7' },
  { key: 'other', label: 'Other', color: '#64748b' },
  { key: 'engine', label: 'Engine', color: '#f59e0b' },
] as const;

function memoryParts(
  memory: MetricsSample['memory'],
  engine: MetricsSample['engine']
) {
  return {
    heapUsed: memory.heapUsed,
    heapSlack: Math.max(0, memory.heapTotal - memory.heapUsed),
    external: memory.external,
    other: Math.max(0, memory.rss - memory.heapTotal - memory.external),
    engine: engine?.rss ?? 0,
  };
}

type MemoryScope = 'system' | 'process';

/**
 * Process scope stacks the four parts so the stack height is RSS; system scope
 * is a single series of host memory in use.
 */
function buildMemoryChart(
  history: MetricsSample[],
  scope: MemoryScope
): { data: Array<Record<string, number | string>>; series: Series[] } {
  if (scope === 'system') {
    return {
      data: history.map((s) => ({
        t: fmtClock(s.ts),
        used: s.memory.used,
      })),
      series: [{ key: 'used', label: 'Used' }],
    };
  }
  return {
    data: history.map((s) => ({
      t: fmtClock(s.ts),
      ...memoryParts(s.memory, s.engine),
    })),
    series: MEMORY_PARTS.filter(
      (p) => p.key !== 'engine' || history.some((s) => s.engine)
    ).map((p) => ({
      key: p.key,
      label: p.label,
      color: p.color,
    })),
  };
}

function MemoryUsage({
  memory,
  engine,
  history,
}: {
  memory: SystemMetrics['memory'];
  engine: SystemMetrics['engine'];
  history: MetricsSample[];
}) {
  const [scope, setScope] = React.useState<MemoryScope>('process');
  const chart = buildMemoryChart(history, scope);
  const current = memoryParts(memory, engine);
  const processes = memory.rss + (engine?.rss ?? 0);
  const rows =
    scope === 'process'
      ? MEMORY_PARTS.filter((p) => p.key !== 'engine' || engine).map((p) => ({
          label: p.label,
          color: p.color,
          value: current[p.key],
        }))
      : [
          { label: 'Used', color: 'var(--brand)', value: memory.used },
          { label: 'Free', color: '#64748b', value: memory.free },
          { label: 'Server', color: '#a855f7', value: memory.rss },
          ...(engine
            ? [{ label: 'Engine', color: '#f59e0b', value: engine.rss }]
            : []),
        ];

  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex items-baseline gap-3">
          <h3 className="text-sm font-semibold">Memory usage</h3>
          <span className="text-sm">
            <span className="text-xs text-[--muted] mr-1">
              {scope === 'process' ? 'RSS' : 'Used'}
            </span>
            <span className="font-medium">
              {formatBytes(scope === 'process' ? processes : memory.used)}
            </span>
            {scope === 'system' && (
              <span className="text-xs text-[--muted]">
                {' / '}
                {formatBytes(memory.total)}
              </span>
            )}
          </span>
        </div>
        <Segmented
          value={scope}
          onChange={setScope}
          options={[
            { value: 'system', label: 'System' },
            { value: 'process', label: 'Process' },
          ]}
        />
      </div>
      <AreaChart
        data={chart.data}
        xKey="t"
        series={chart.series}
        height={200}
        stacked={scope === 'process'}
        hideLegend
        valueFormatter={formatBytes}
        yTickFormatter={formatBytes}
      />
      <div
        className={cn(
          'grid grid-cols-2 gap-4 mt-4 text-sm',
          rows.length > 4 ? 'md:grid-cols-5' : 'md:grid-cols-4'
        )}
      >
        {rows.map((r) => (
          <div key={r.label}>
            <div className="text-xs text-[--muted] flex items-center gap-1.5">
              <span
                className="inline-block w-2 h-2 rounded-full shrink-0"
                style={{ background: r.color }}
              />
              {r.label}
            </div>
            <div className="font-medium">{formatBytes(r.value)}</div>
          </div>
        ))}
      </div>
    </Card>
  );
}

type CpuScope = 'system' | 'process';
type CpuView = 'average' | 'per-core';

/** Small two-button segmented toggle. Avoids pulling in a new UI primitive. */
function Segmented<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T;
  onChange: (v: T) => void;
  options: Array<{
    value: T;
    label: string;
    disabled?: boolean;
    title?: string;
  }>;
}) {
  return (
    <div className="inline-flex rounded-md border border-[--border] bg-white/[0.018] p-0.5 text-xs">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => !o.disabled && onChange(o.value)}
          disabled={o.disabled}
          title={o.title}
          className={cn(
            'px-2.5 py-1 rounded-[5px] transition-colors',
            value === o.value
              ? 'bg-[--paper] text-[--foreground] shadow-sm'
              : 'text-[--muted] hover:text-[--foreground]',
            o.disabled && 'opacity-40 cursor-not-allowed hover:text-[--muted]'
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

interface CpuChartData {
  data: Array<Record<string, number | string>>;
  series: Series[];
}

/**
 * Build the chart-friendly data + series declarations from the rolling CPU
 * history. `system + average` collapses to a single line; `process` shows
 * the server, the engine and their total; `system + per-core` shows one line
 * per core; `process + per-core` is meaningless (each process is a single
 * aggregate) so we fall back to average.
 */
function buildCpuChart(
  history: MetricsSample[],
  scope: CpuScope,
  view: CpuView
): CpuChartData {
  if (scope === 'process') {
    if (!history.some((s) => s.engine)) {
      return {
        data: history.map((s) => ({
          t: fmtClock(s.ts),
          server: s.cpu.process,
        })),
        series: [{ key: 'server', label: 'Server' }],
      };
    }
    return {
      data: history.map((s) => ({
        t: fmtClock(s.ts),
        server: s.cpu.process,
        engine: s.engine?.cpu ?? 0,
        total: s.cpu.process + (s.engine?.cpu ?? 0),
      })),
      series: [
        { key: 'server', label: 'Server' },
        { key: 'engine', label: 'Engine' },
        { key: 'total', label: 'Total' },
      ],
    };
  }
  if (view === 'average') {
    return {
      data: history.map((s) => ({ t: fmtClock(s.ts), total: s.cpu.total })),
      series: [{ key: 'total', label: 'System' }],
    };
  }
  // system + per-core
  const cores = history.at(-1)?.cpu.perCore.length ?? 0;
  return {
    data: history.map((s) => {
      const row: Record<string, number | string> = { t: fmtClock(s.ts) };
      for (let i = 0; i < cores; i++) row[`c${i}`] = s.cpu.perCore[i] ?? 0;
      return row;
    }),
    series: Array.from({ length: cores }, (_, i) => ({
      key: `c${i}`,
      label: `Core ${i}`,
    })),
  };
}

export function SystemPage() {
  const {
    metrics: m,
    connected,
    history,
    windowMs,
    error,
    retry,
  } = useSystemStream();
  const [cpuScope, setCpuScope] = React.useState<CpuScope>('system');
  const [cpuView, setCpuView] = React.useState<CpuView>('average');
  const [stopping, setStopping] = React.useState(false);
  const stopConfirm = useConfirmationDialog({
    title: 'Stop AIOStreams',
    description:
      'This halts the AIOStreams process only (never the host). It stays down until something starts it again.',
    actionText: 'Stop',
    actionIntent: 'alert-subtle',
    onConfirm: () => {
      setStopping(true);
      api('POST /dashboard/system/stop', { body: { confirm: 'STOP' } })
        .then(() => {
          toast.success(
            'Process stopping — it stays down until something starts it again.'
          );
        })
        .catch((e: any) => {
          toast.error(e?.message ?? 'Failed to stop');
        })
        .finally(() => setStopping(false));
    },
  });

  if (!m) {
    if (error)
      return (
        <PageWrapper className="p-4 sm:p-8">
          <DashboardErrorCard
            title="Failed to load system metrics"
            message={error}
            onRetry={retry}
          />
        </PageWrapper>
      );
    return (
      <PageWrapper className="p-4 sm:p-8">
        <DashboardLoading />
      </PageWrapper>
    );
  }

  const memPct = (m.memory.used / m.memory.total) * 100;
  const diskPct = m.disk ? (m.disk.used / m.disk.total) * 100 : 0;
  const chart = buildCpuChart(history, cpuScope, cpuView);
  const currentCpu =
    cpuScope === 'process'
      ? (m.cpu.process ?? 0) + (m.engine?.cpu ?? 0)
      : m.cpu.total;

  return (
    <PageWrapper className="p-4 sm:p-8 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2>System</h2>
          <p className="text-[--muted]">
            <span
              className={`inline-block w-2 h-2 rounded-full align-middle ${
                connected ? 'bg-emerald-500' : 'bg-[--muted]'
              }`}
            />{' '}
            <span className="text-xs">
              {connected ? 'live' : 'reconnecting'}
            </span>
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            intent="alert-outline"
            size="sm"
            disabled={!m.lifecycleEnabled || stopping}
            loading={stopping}
            leftIcon={<BiPowerOff />}
            onClick={stopConfirm.open}
          >
            STOP
          </Button>
          <ConfirmationDialog {...stopConfirm} />
        </div>
      </div>

      {!m.lifecycleEnabled && (
        <Alert
          intent="info"
          description="Stop is disabled. Set SYSTEM_LIFECYCLE_ENABLED=true to enable process lifecycle controls."
        />
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <Gauge
          label="CPU"
          pct={m.cpu.total}
          detail={`${m.cpu.cores} cores${m.cpu.loadavg ? ` · load ${m.cpu.loadavg[0].toFixed(2)}` : ''}`}
        />
        <Gauge
          label="Memory"
          pct={memPct}
          detail={`${formatBytes(m.memory.used)} / ${formatBytes(m.memory.total)}`}
        />
        <Gauge
          label="Disk (data)"
          pct={diskPct}
          detail={
            m.disk
              ? `${formatBytes(m.disk.used)} / ${formatBytes(m.disk.total)}`
              : 'unavailable'
          }
        />
      </div>

      <Card className="p-4">
        <div className="flex items-start sm:items-center justify-between flex-col sm:flex-row gap-2 mb-3">
          <div>
            <h3 className="text-sm font-semibold">CPU utilisation</h3>
            <p className="text-xs text-[--muted]">
              Last {Math.round(windowMs / 60000)} minutes · live · now{' '}
              <span className="text-[--foreground] tabular-nums">
                {currentCpu}%
              </span>
            </p>
          </div>
          <div className="flex gap-2">
            <Segmented
              value={cpuScope}
              onChange={(v) => {
                setCpuScope(v);
                // process CPU has no per-core variant; auto-collapse to average.
                if (v === 'process' && cpuView === 'per-core')
                  setCpuView('average');
              }}
              options={[
                { value: 'system', label: 'System' },
                { value: 'process', label: 'Process' },
              ]}
            />
            <Segmented
              value={cpuView}
              onChange={setCpuView}
              options={[
                { value: 'average', label: 'Average' },
                {
                  value: 'per-core',
                  label: 'Per-core',
                  disabled: cpuScope === 'process',
                  title:
                    cpuScope === 'process'
                      ? 'Process CPU is reported as a single aggregate — per-core is only available for system scope.'
                      : undefined,
                },
              ]}
            />
          </div>
        </div>
        <LineChart
          data={chart.data}
          xKey="t"
          series={chart.series}
          height={220}
          hideLegend={chart.series.length === 1}
          valueFormatter={(v) => `${v}%`}
        />
      </Card>

      <MemoryUsage memory={m.memory} engine={m.engine} history={history} />

      <Card className="p-4">
        <h3 className="text-sm font-semibold mb-3">Process</h3>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
          {[
            ['Uptime', formatDuration(m.process.uptimeSec)],
            ['Node', m.process.nodeVersion],
            ['PID', String(m.process.pid)],
            ['Platform', m.process.platform],
          ].map(([k, v]) => (
            <div key={k}>
              <div className="text-xs text-[--muted]">{k}</div>
              <div className="font-medium break-all">{v}</div>
            </div>
          ))}
        </div>
      </Card>
    </PageWrapper>
  );
}
