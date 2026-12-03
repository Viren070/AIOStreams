import React from 'react';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { cn } from '@aiostreams/ui/core/styling';
import type { UsenetWindow } from '../usenet/queries';
import { UsenetActivity, WindowToggle } from '../usenet/usenet-activity';
import { store, stored } from '../storage';
import { AllActivity } from './all-activity';
import { TorrentActivityView } from './torrent-activity';

type EngineView = 'all' | 'usenet' | 'torrent';

const VIEWS: { value: EngineView; label: string }[] = [
  { value: 'all', label: 'Both' },
  { value: 'usenet', label: 'Usenet' },
  { value: 'torrent', label: 'Torrents' },
];

const VIEW_KEY = 'engine.activity.view';

function EngineToggle({
  value,
  onChange,
}: {
  value: EngineView;
  onChange: (view: EngineView) => void;
}) {
  return (
    <div className="flex h-10 w-fit items-center gap-0.5 rounded-md border border-[--border] p-0.5">
      {VIEWS.map((v) => (
        <button
          key={v.value}
          type="button"
          aria-pressed={value === v.value}
          onClick={() => onChange(v.value)}
          className={cn(
            'h-9 rounded px-3 text-sm font-medium transition-colors',
            value === v.value
              ? 'bg-brand/10 text-brand'
              : 'text-[--muted] hover:text-[--foreground]'
          )}
        >
          {v.label}
        </button>
      ))}
    </div>
  );
}

/** What the engines moved: now, and over a window. */
export function ActivityPage() {
  // A link names an engine; otherwise the one last picked here shows.
  const { engine } = useSearch({ from: '/dashboard/engine/activity' });
  const navigate = useNavigate({ from: '/dashboard/engine/activity' });
  const [picked, setPicked] = React.useState<EngineView>(() =>
    stored(
      VIEW_KEY,
      (raw) => VIEWS.find((v) => v.value === raw)?.value ?? 'all'
    )
  );
  const [window, setWindow] = React.useState<UsenetWindow>('24h');
  const view: EngineView = engine ?? picked;
  const setView = (value: EngineView) => {
    setPicked(value);
    store(VIEW_KEY, value);
    navigate({
      search: (s) => ({ ...s, engine: value === 'all' ? undefined : value }),
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <EngineToggle value={view} onChange={setView} />
        <WindowToggle value={window} onChange={setWindow} />
      </div>
      {view === 'usenet' ? (
        <UsenetActivity window={window} />
      ) : view === 'torrent' ? (
        <TorrentActivityView window={window} />
      ) : (
        <AllActivity window={window} />
      )}
    </div>
  );
}
