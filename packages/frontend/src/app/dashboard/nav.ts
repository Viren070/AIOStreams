import type { IconType } from 'react-icons';
import {
  BiBarChartAlt2,
  BiBlock,
  BiBug,
  BiChip,
  BiCloudUpload,
  BiCog,
  BiData,
  BiGlobe,
  BiGridAlt,
  BiGroup,
  BiHistory,
  BiLibrary,
  BiListUl,
  BiPlayCircle,
  BiPulse,
  BiRss,
  BiScan,
  BiServer,
  BiShareAlt,
  BiTask,
  BiTime,
} from 'react-icons/bi';

/** A page's sub-page, at `<page href>/<id>`. */
export interface DashboardSection {
  id: string;
  label: string;
  icon: IconType;
}

export interface DashboardPageInfo {
  href: string;
  title: string;
  description: string;
  icon: IconType;
  sections?: readonly DashboardSection[];
  /** A search key that, without the sidebar, opens a view within the page. */
  drill?: string;
}

export const DASHBOARD_PAGES = {
  overview: {
    href: '/dashboard',
    title: 'Overview',
    description: 'Live overview of this AIOStreams instance.',
    icon: BiGridAlt,
  },
  streams: {
    href: '/dashboard/streams',
    title: 'Streams',
    description:
      'Everything being served through the proxy and the usenet engine.',
    icon: BiPlayCircle,
    sections: [
      { id: 'active', label: 'Active', icon: BiPlayCircle },
      { id: 'history', label: 'History', icon: BiHistory },
      { id: 'bandwidth', label: 'Bandwidth', icon: BiBarChartAlt2 },
      { id: 'bans', label: 'Blocks', icon: BiBlock },
    ],
  },
  analytics: {
    href: '/dashboard/analytics',
    title: 'Analytics',
    description:
      'Usage, requests and addon health. Only anonymized IP prefixes (first 3 octets) are stored.',
    icon: BiBarChartAlt2,
  },
  logs: {
    href: '/dashboard/logs',
    title: 'Logs',
    description: 'Live tail of recent logs.',
    icon: BiListUl,
  },
  reports: {
    href: '/dashboard/reports',
    title: 'Reports',
    description: 'Crashes and problems the apps reported.',
    icon: BiBug,
  },
  users: {
    href: '/dashboard/users',
    title: 'Configurations',
    description: 'Every configuration on this instance.',
    icon: BiGroup,
  },
  community: {
    href: '/dashboard/community',
    title: 'Community',
    description: 'Formatters and templates shared by users of this instance.',
    icon: BiShareAlt,
    sections: [
      { id: 'pending', label: 'Review queue', icon: BiTime },
      { id: 'published', label: 'Published', icon: BiGlobe },
      { id: 'blocks', label: 'Blocks', icon: BiBlock },
    ],
  },
  engine: {
    href: '/dashboard/engine',
    title: 'Engine',
    description:
      'The built-in usenet and torrent engine: what it is doing, its library, and how its providers and swarms perform.',
    icon: BiChip,
    sections: [
      { id: 'status', label: 'Status', icon: BiPulse },
      { id: 'library', label: 'Library', icon: BiLibrary },
      { id: 'activity', label: 'Activity', icon: BiBarChartAlt2 },
      { id: 'providers', label: 'Providers', icon: BiServer },
    ],
  },
  'media-info': {
    href: '/dashboard/media-info',
    title: 'Media info',
    description:
      'The tracks inside played files, probed here or read from other sources, so clients see real audio and subtitle lists.',
    icon: BiScan,
  },
  blocklist: {
    href: '/dashboard/blocklist',
    title: 'Blocklists',
    description:
      'Shared verdicts about dead, defective, fake and mislabeled releases.',
    icon: BiBlock,
    sections: [
      { id: 'sources', label: 'Sources', icon: BiRss },
      { id: 'publishing', label: 'Publishing', icon: BiCloudUpload },
      { id: 'entries', label: 'Entries', icon: BiListUl },
    ],
  },
  system: {
    href: '/dashboard/system',
    title: 'System',
    description: 'CPU, memory and process controls.',
    icon: BiServer,
  },
  tasks: {
    href: '/dashboard/tasks',
    title: 'Tasks',
    description: 'Background and scheduled work. Run manual tasks on demand.',
    icon: BiTask,
  },
  cache: {
    href: '/dashboard/cache',
    title: 'Cache',
    description: 'Cache backends and prefixes.',
    icon: BiData,
  },
  settings: {
    href: '/dashboard/settings',
    title: 'Settings',
    description: 'Runtime configuration for this instance.',
    icon: BiCog,
    drill: 'tab',
  },
} as const satisfies Record<string, DashboardPageInfo>;

export type DashboardPageId = keyof typeof DASHBOARD_PAGES;

export const DASHBOARD_GROUPS: {
  label?: string;
  pages: DashboardPageId[];
}[] = [
  { pages: ['overview'] },
  { label: 'Activity', pages: ['streams', 'analytics', 'logs', 'reports'] },
  { label: 'Users', pages: ['users', 'community'] },
  { label: 'Media', pages: ['engine', 'media-info', 'blocklist'] },
  { label: 'Server', pages: ['system', 'tasks', 'cache', 'settings'] },
];

const PAGE_IDS = Object.keys(DASHBOARD_PAGES) as DashboardPageId[];

/** The page an address is on, sub-pages included. */
export function dashboardPageAt(pathname: string): DashboardPageId {
  const path = pathname.replace(/\/+$/, '');
  return (
    PAGE_IDS.find(
      (id) =>
        id !== 'overview' &&
        (path === DASHBOARD_PAGES[id].href ||
          path.startsWith(`${DASHBOARD_PAGES[id].href}/`))
    ) ?? 'overview'
  );
}
