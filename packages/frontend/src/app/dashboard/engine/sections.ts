import type { ElementType } from 'react';
import { BiPulse, BiLibrary, BiBarChartAlt2, BiServer } from 'react-icons/bi';

/** The engine dashboard's sections, shared by the layout, router and sidebar. */
export type EngineSectionId = 'status' | 'library' | 'activity' | 'providers';

export const ENGINE_SECTIONS: {
  id: EngineSectionId;
  label: string;
  icon: ElementType;
}[] = [
  { id: 'status', label: 'Status', icon: BiPulse },
  { id: 'library', label: 'Library', icon: BiLibrary },
  { id: 'activity', label: 'Activity', icon: BiBarChartAlt2 },
  { id: 'providers', label: 'Providers', icon: BiServer },
];

export const DEFAULT_ENGINE_SECTION: EngineSectionId = 'status';
