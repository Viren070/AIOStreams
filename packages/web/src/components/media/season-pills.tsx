import { BiCheck } from 'react-icons/bi';
import { Button } from '@aiostreams/ui/button';
import { PillRow } from '@/components/pill-row';
import { tab } from '@/lib/input';
import { seasonTitle } from '@/lib/media-labels';
import type { BaseItemDto } from '@/lib/jellyfin/types';
import { ItemMenu } from './item-menu';

export function SeasonPills({
  seasons,
  selected,
  onSelect,
}: {
  seasons: BaseItemDto[];
  selected: string | undefined;
  onSelect: (id: string) => void;
}) {
  return (
    <PillRow
      data-ui="season-pills"
      selected={seasons.findIndex((s) => s.Id === selected)}
    >
      {seasons.map((s) => (
        <ItemMenu key={s.Id} item={s} onPage>
          <Button
            data-ui="season-pill"
            data-selected={s.Id === selected || undefined}
            size="sm"
            intent={s.Id === selected ? 'white' : 'gray-subtle'}
            className="rounded-full"
            rightIcon={s.UserData?.Played ? <BiCheck /> : undefined}
            iconSpacing="0.25rem"
            {...tab(s.Id === selected, () => onSelect(s.Id!))}
            onClick={() => onSelect(s.Id!)}
          >
            {seasonTitle(s)}
          </Button>
        </ItemMenu>
      ))}
    </PillRow>
  );
}
