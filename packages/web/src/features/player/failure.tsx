import { Trans } from '@lingui/react/macro';
import React from 'react';
import { BiArrowBack } from 'react-icons/bi';
import { Button } from '@aiostreams/ui/button';
import { useAction } from '@/lib/input';

/** In place of a video that can't play: why, Back, and at most one way on. */
export function PlayerFailure({
  message,
  action,
  onBack,
}: {
  message: string;
  action?: { label: string; icon: React.ReactElement; run(): void };
  onBack(): void;
}) {
  useAction('back', onBack);
  return (
    <div
      data-ui="player-error"
      className="fixed inset-0 z-20 flex items-center justify-center bg-black/90 p-6"
    >
      <div className="max-w-md space-y-4 text-center">
        <p className="text-lg font-semibold [overflow-wrap:anywhere]">
          {message}
        </p>
        <div className="flex flex-col justify-center gap-2 sm:flex-row">
          <Button
            intent={action ? 'gray-outline' : 'white'}
            className="rounded-full"
            leftIcon={<BiArrowBack className="rtl:-scale-x-100" />}
            autoFocus={!action}
            onClick={onBack}
          >
            <Trans>Back</Trans>
          </Button>
          {action && (
            <Button
              intent="white"
              className="rounded-full"
              leftIcon={action.icon}
              autoFocus
              onClick={action.run}
            >
              {action.label}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
