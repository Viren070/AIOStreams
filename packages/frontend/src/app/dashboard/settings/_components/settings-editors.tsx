import React from 'react';
import { ArrInstancesEditor } from './arr-instances-editor';
import { QueueRulesEditor } from './queue-rules-editor';
import { ConnectPanel } from './connect-panel';
import { PlexTunerSetup } from '@/components/shared/plex-setup';
import { useStatus } from '@/context/status';

function PlexTunerPanel() {
  // `bootstrap.baseUrl` is not a settings key; the status response carries it.
  const { status } = useStatus();
  const baseUrl = status?.settings?.baseUrl || window.location.origin;
  return <PlexTunerSetup baseUrl={baseUrl} />;
}

/**
 * Bespoke editors for settings the generic schema renderer cannot express:
 * a list of credentialed objects, say, which has its own endpoint so secrets
 * never round-trip through the form. A tab declares them by key in
 * `TAB_MANIFEST`; they render as their own panels after the schema cards,
 * outside the settings form, and save themselves.
 *
 * The key is the config key the editor owns. That key is marked
 * `ui: { hidden: true }` in the schema, so it is absent from the generic
 * settings payload and can only be written through its own route.
 */
export const SETTINGS_EDITORS: Record<string, React.ComponentType> = {
  'arr.instances': ArrInstancesEditor,
  'arr.queueCleanup.rules': QueueRulesEditor,
  // Not a setting at all: mount recipes built from the live config, which is
  // the step users get wrong far more often than any of the toggles.
  'shares.connect': ConnectPanel,
  'plex.tunerSetup': PlexTunerPanel,
  // `usenet.providers` is deliberately absent: the provider editor keeps its
  // own page.
};

/** One editor by key, for a card slot that places it itself. */
export function editorFor(key: string): React.ComponentType | undefined {
  return SETTINGS_EDITORS[key];
}

export function editorsFor(keys: string[] | undefined): React.ComponentType[] {
  return (keys ?? [])
    .map((k) => SETTINGS_EDITORS[k])
    .filter((c): c is React.ComponentType => !!c);
}
