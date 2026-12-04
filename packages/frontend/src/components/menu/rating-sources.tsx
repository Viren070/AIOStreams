import type { UserData } from '@aiostreams/core';
import { FiPlus, FiTrash2 } from 'react-icons/fi';
import { useUserData } from '@/context/userData';
import { SettingsCard } from '../shared/settings-card';
import { Button, IconButton } from '@aiostreams/ui/button';
import { TextInput } from '@aiostreams/ui/text-input';

type RatingSource = NonNullable<UserData['customRatingSources']>[number];

const MAX_SOURCES = 5;

export function RatingSources() {
  const { userData, setUserData } = useUserData();
  const sources = userData.customRatingSources ?? [];
  const update = (next: RatingSource[]) =>
    setUserData((prev) => ({ ...prev, customRatingSources: next }));
  const edit = (index: number, patch: Partial<RatingSource>) =>
    update(sources.map((s, i) => (i === index ? { ...s, ...patch } : s)));

  return (
    <SettingsCard
      id="customRatingSources"
      title="Custom Rating Sources"
      description={
        <span>
          Your own rating services, shown next to the other ratings in the app.
          The URL takes <code>{'{type}'}</code> (movie or series),{' '}
          <code>{'{imdb_id}'}</code>, <code>{'{tmdb_id}'}</code>,{' '}
          <code>{'{title}'}</code> and <code>{'{year}'}</code>; a title without
          a value for one is skipped. It must answer{' '}
          <code>{'{"value": 7.6, "scale": 10}'}</code> (scale defaults to 10);
          anything else means no rating. Results are cached for 6 hours, misses
          for 10 minutes. The badge&apos;s <code>data-source</code> is the name
          as a slug (<code>Filmweb PL</code> → <code>filmweb-pl</code>), for
          Custom CSS.
        </span>
      }
    >
      {sources.map((source, index) => (
        <div
          key={index}
          className="flex flex-col gap-2 md:flex-row md:items-end"
        >
          <TextInput
            label="Name"
            value={source.name}
            placeholder="Filmweb"
            onValueChange={(name) => edit(index, { name })}
          />
          <TextInput
            label="URL"
            value={source.url}
            placeholder="http://ratings.local/rating/{type}/{imdb_id}?title={title}&year={year}"
            onValueChange={(url) => edit(index, { url })}
          />
          <TextInput
            label="Icon (optional)"
            value={source.icon ?? ''}
            placeholder="https://… or data:image/…"
            onValueChange={(icon) => edit(index, { icon })}
          />
          <IconButton
            size="sm"
            intent="alert-subtle"
            aria-label="Remove rating source"
            icon={<FiTrash2 />}
            onClick={() => update(sources.filter((_, i) => i !== index))}
          />
        </div>
      ))}
      <Button
        size="sm"
        intent="white"
        rounded
        leftIcon={<FiPlus />}
        disabled={sources.length >= MAX_SOURCES}
        onClick={() => update([...sources, { name: '', url: '' }])}
      >
        Add rating source
      </Button>
    </SettingsCard>
  );
}
