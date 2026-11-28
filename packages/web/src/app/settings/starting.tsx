import { t } from '@lingui/core/macro';
import { Select } from '@aiostreams/ui/select';
import { Switch } from '@aiostreams/ui/switch';
import {
  settings,
  useSetting,
  FAILOVER_GRACES,
  FAILOVER_STAGGERS,
} from '@/lib/settings';
import { SettingsCard } from './_components/settings-card';
import { seconds } from './_components/common';

export function StartingCard() {
  const [enabled, setEnabled] = useSetting(settings.failover.enabled);
  const [parallel, setParallel] = useSetting(settings.failover.parallel);
  const [stagger, setStagger] = useSetting(settings.failover.stagger);
  const [grace, setGrace] = useSetting(settings.failover.grace);
  const racing = enabled && parallel > 1;
  return (
    <SettingsCard name="starting" title={t`Starting playback`} holds="device">
      <Switch
        side="right"
        label={t`Try the next version when one doesn't start`}
        help={t`A version that stops partway or stalls is opened again once. When that fails too, or a version doesn't load at all, the next one in the list plays from the same point.`}
        value={enabled}
        onValueChange={setEnabled}
      />
      {enabled && (
        <Select
          label={t`Versions starting at once`}
          help={t`When a version is slow to start, the next one starts beside it, and the first to be ready plays. A version from an addon's link counts as ready once the addon has found the file, which can add it to your debrid service.`}
          options={[1, 2, 3].map((n) => ({
            value: String(n),
            label: n === 1 ? t`One at a time` : String(n),
          }))}
          value={String(parallel)}
          onValueChange={(v) => setParallel(Number(v))}
        />
      )}
      {racing && (
        <Select
          label={t`Start the next after`}
          options={FAILOVER_STAGGERS.map((s) => ({
            value: String(s),
            label: seconds(s),
          }))}
          value={String(stagger)}
          onValueChange={(v) => setStagger(Number(v))}
        />
      )}
      {racing && (
        <Select
          label={t`Wait for the one chosen`}
          help={t`How long a later version that is ready waits for an earlier one still starting.`}
          options={FAILOVER_GRACES.map((s) => ({
            value: String(s),
            label: s ? seconds(s) : t`Don't wait`,
          }))}
          value={String(grace)}
          onValueChange={(v) => setGrace(Number(v))}
        />
      )}
    </SettingsCard>
  );
}
