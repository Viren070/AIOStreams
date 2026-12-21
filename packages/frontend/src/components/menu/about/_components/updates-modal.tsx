import React from 'react';
import { Modal } from '@aiostreams/ui/modal';
import { Button } from '@aiostreams/ui/button';

export interface UpdateRow {
  key: string;
  kind: 'template' | 'formatter';
  name: string;
  from: string;
  to: string;
  changelog: React.ReactNode;
  apply: () => void;
  skip: () => void;
  ignore: () => void;
}

interface UpdatesModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  rows: UpdateRow[];
  onDismissAll: () => void;
}

export function UpdatesModal({
  open,
  onOpenChange,
  rows,
  onDismissAll,
}: UpdatesModalProps) {
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title="Updates Available"
      contentClass="max-w-2xl"
    >
      <div className="space-y-4 min-w-0">
        <p className="text-sm text-[--muted]">
          Templates and formatters you&apos;ve applied have new versions
          available.
        </p>
        <div className="space-y-3 max-h-[52vh] overflow-y-auto overflow-x-hidden pr-4 -mr-2">
          {rows.map((row) => (
            <div
              key={row.key}
              className="rounded-lg border border-gray-700 bg-gray-800/50 p-4 space-y-3"
            >
              <div className="flex items-start justify-between gap-3">
                <span className="min-w-0">
                  <span className="block font-semibold text-white">
                    {row.name}
                  </span>
                  <span className="text-xs text-gray-500">
                    {row.kind === 'template' ? 'Template' : 'Formatter'}
                  </span>
                </span>
                <span className="text-xs text-gray-400 whitespace-nowrap flex-shrink-0">
                  v{row.from} <span className="text-gray-600">→</span>{' '}
                  <span className="text-green-400">v{row.to}</span>
                </span>
              </div>
              {row.changelog}
              <div className="flex items-center gap-2 pt-1">
                <Button intent="primary" className="flex-1" onClick={row.apply}>
                  Apply Update
                </Button>
                <Button intent="gray-outline" onClick={row.skip}>
                  Skip this version
                </Button>
              </div>
              <button
                className="text-xs text-gray-600 hover:text-gray-400 transition-colors underline-offset-2 hover:underline"
                onClick={row.ignore}
              >
                Ignore all future updates for this {row.kind}
              </button>
            </div>
          ))}
        </div>
        <div className="flex items-center justify-between pt-2 border-t border-gray-700">
          <button
            className="text-xs text-gray-500 hover:text-gray-300 transition-colors"
            onClick={onDismissAll}
          >
            Dismiss all
          </button>
          <Button intent="gray-outline" onClick={() => onOpenChange(false)}>
            Maybe later
          </Button>
        </div>
      </div>
    </Modal>
  );
}
