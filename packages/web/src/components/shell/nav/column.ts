import { createLive } from '@/lib/live-value';

/** The top of the bar column, under the status bar, while there is one: where Back stands. */
export const columnTop = createLive<HTMLElement | null>(null);
