import { t } from '@lingui/core/macro';
import { Switch } from '@aiostreams/ui/switch';
import { settings, useSetting } from '@/lib/settings';
import { SettingsCard } from './_components/settings-card';

export function StartingCard() {
  const [enabled, setEnabled] = useSetting(settings.failover.enabled);
  return (
    <SettingsCard name="starting" title={t`Starting playback`} holds="device">
      <Switch
        side="right"
        label={t`Try the next version when one doesn't start`}
        help={t`A version that stops partway or stalls is opened again once. When that fails too, or a version doesn't load at all, the next one in the list plays from the same point.`}
        value={enabled}
        onValueChange={setEnabled}
      />
    </SettingsCard>
  );
}
