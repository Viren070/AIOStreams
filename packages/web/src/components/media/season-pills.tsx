import type React from 'react';
import {
  BiCheck,
  BiCircle,
  BiSolidCheckCircle,
  BiSolidMinusCircle,
} from 'react-icons/bi';
import { Button } from '@aiostreams/ui/button';
import { PillRow } from '@/components/pill-row';
import { tab } from '@/lib/input';
import { seasonLabel } from '@/lib/format';
import type { BaseItemDto } from '@/lib/jellyfin/types';
import type { SeasonMark } from '@/features/downloads/choose-episodes';
import { ItemMenu } from './item-menu';

export function SeasonPills({
  seasons,
  selected,
  onSelect,
  onPress = onSelect,
  mark,
}: {
  seasons: BaseItemDto[];
  selected: string | undefined;
  onSelect: (id: string) => void;
  /** A click, where focus alone selects. */
  onPress?: (id: string) => void;
  mark?: (id: string) => SeasonMark;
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
            rightIcon={
              mark ? (
                MARK_ICONS[mark(s.Id!)]
              ) : s.UserData?.Played ? (
                <BiCheck />
              ) : undefined
            }
            iconSpacing="0.25rem"
            {...tab(s.Id === selected, () => onSelect(s.Id!))}
            onClick={() => onPress(s.Id!)}
          >
            {seasonLabel(s)}
          </Button>
        </ItemMenu>
      ))}
    </PillRow>
  );
}

const MARK_ICONS: Record<SeasonMark, React.ReactNode> = {
  all: <BiSolidCheckCircle className="text-brand-500" />,
  some: <BiSolidMinusCircle className="text-brand-500" />,
  none: <BiCircle className="opacity-70" />,
};
