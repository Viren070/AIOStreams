const RELEASES = 'https://github.com/Viren070/AIOStreams/releases';

export const releaseUrl = (tag: string) => `${RELEASES}/tag/${tag}`;
const asset = (tag: string, name: string) =>
  `${RELEASES}/download/${tag}/${name}`;

export type Platform =
  | 'windows'
  | 'mac'
  | 'linux'
  | 'android'
  | 'android-tv'
  | 'apple-tv'
  | 'lg'
  | 'samsung'
  | 'browser'
  | 'apple';

export type Category = 'computer' | 'mobile' | 'tv' | 'web';

export interface DownloadFile {
  label: string;
  /** Who it's for. */
  detail?: string;
  href: string;
  /** The Downloader app's code for this file. */
  code?: string;
}

export interface DownloadOption {
  platform: Platform;
  name: string;
  category: Category;
  /** Which app's release it comes from. */
  app?: 'desktop' | 'android' | 'apple' | 'webos' | 'tizen';
  requirement: string;
  files: DownloadFile[];
  notes: string[];
  caveat?: string;
  guide: { label: string; href: string };
  beta?: boolean;
}

export const CATEGORIES: Array<{ id: Category; name: string }> = [
  { id: 'computer', name: 'Computers' },
  { id: 'mobile', name: 'Phones and tablets' },
  { id: 'tv', name: 'TVs' },
  { id: 'web', name: 'Anywhere else' },
];

const desktop = (name: string) => asset('desktop', name);
const android = (name: string) => asset('android', name);
const apple = (name: string) => asset('apple', name);
const webos = (name: string) => asset('webos', name);
const tizen = (name: string) => asset('tizen', name);

export const DOWNLOADS: DownloadOption[] = [
  {
    platform: 'windows',
    name: 'Windows',
    category: 'computer',
    app: 'desktop',
    requirement: 'Windows 10 or 11',
    files: [
      {
        label: 'Installer',
        detail: 'Most PCs',
        href: desktop('aiostreams-desktop-win-x64.exe'),
      },
      {
        label: 'Arm installer',
        detail: 'Snapdragon and other Arm PCs',
        href: desktop('aiostreams-desktop-win-arm64.exe'),
      },
      {
        label: 'Portable',
        detail: 'No install',
        href: desktop('aiostreams-desktop-win-x64.zip'),
      },
      {
        label: 'Arm portable',
        href: desktop('aiostreams-desktop-win-arm64.zip'),
      },
    ],
    notes: [
      'Arm builds are for Snapdragon and other Arm PCs. The portable copy keeps everything in a folder beside it.',
    ],
    guide: { label: 'Desktop app', href: '/apps/desktop' },
  },
  {
    platform: 'mac',
    name: 'macOS',
    category: 'computer',
    app: 'desktop',
    requirement: 'macOS 11 or later',
    files: [
      {
        label: 'Apple silicon',
        detail: 'M1 or later',
        href: desktop('aiostreams-desktop-osx-arm64.pkg'),
      },
      {
        label: 'Intel',
        detail: 'Intel Macs',
        href: desktop('aiostreams-desktop-osx-x64.pkg'),
      },
      {
        label: 'Apple silicon .zip',
        href: desktop('aiostreams-desktop-osx-arm64.zip'),
      },
      {
        label: 'Intel .zip',
        href: desktop('aiostreams-desktop-osx-x64.zip'),
      },
    ],
    notes: [
      'Not signed by Apple yet: the first time, press Open Anyway in System Settings → Privacy & Security.',
    ],
    guide: { label: 'Desktop app', href: '/apps/desktop' },
  },
  {
    platform: 'linux',
    name: 'Linux',
    category: 'computer',
    app: 'desktop',
    requirement: 'Any distribution',
    files: [
      {
        label: 'AppImage',
        detail: 'Most PCs',
        href: desktop('aiostreams-desktop-linux-x64.AppImage'),
      },
      {
        label: 'Arm AppImage',
        href: desktop('aiostreams-desktop-linux-arm64.AppImage'),
      },
      {
        label: '.deb',
        detail: 'Ubuntu 24.04, Debian 13 and later',
        href: desktop('aiostreams-desktop-linux-x64.deb'),
      },
      {
        label: 'Arm .deb',
        href: desktop('aiostreams-desktop-linux-arm64.deb'),
      },
      {
        label: 'Flatpak',
        href: desktop('aiostreams-desktop-linux-x64.flatpak'),
      },
      {
        label: 'Arm Flatpak',
        href: desktop('aiostreams-desktop-linux-arm64.flatpak'),
      },
    ],
    notes: [
      'The AppImage runs on any distribution and updates itself: make it executable, then open it.',
      'Install the .deb with sudo apt install ./ and the file name, and the Flatpak from your software centre or with flatpak install --user.',
    ],
    guide: { label: 'Desktop app', href: '/apps/desktop' },
  },
  {
    platform: 'android',
    name: 'Android',
    category: 'mobile',
    app: 'android',
    requirement: 'Android 7.0 or later, WebView 109 or later',
    files: [
      {
        label: 'arm64-v8a',
        detail: 'Most phones and tablets',
        href: android('aiostreams-android-arm64-v8a.apk'),
        code: '2899297',
      },
      {
        label: 'armeabi-v7a',
        detail: 'Older phones',
        href: android('aiostreams-android-armeabi-v7a.apk'),
        code: '5368982',
      },
      {
        label: 'x86_64',
        detail: 'Emulators',
        href: android('aiostreams-android-x86_64.apk'),
        code: '5765264',
      },
    ],
    notes: [
      'Not sure? Take arm64-v8a. Each has a code for the Downloader app.',
    ],
    guide: { label: 'Android app', href: '/apps/android' },
  },
  {
    platform: 'apple',
    name: 'iPhone and iPad',
    category: 'mobile',
    app: 'apple',
    beta: true,
    requirement: 'iOS or iPadOS 17.4 or later, installed by sideloading',
    files: [{ label: 'Download .ipa', href: apple('aiostreams-ios.ipa') }],
    notes: [
      'Not in the App Store: AltStore, SideStore or Sideloadly signs it with your Apple ID and refreshes it every 7 days.',
    ],
    guide: { label: 'Install steps', href: '/apps/apple#on-an-iphone-or-ipad' },
  },
  {
    platform: 'apple-tv',
    name: 'Apple TV',
    category: 'tv',
    app: 'apple',
    beta: true,
    requirement: 'tvOS 17.4 or later, installed by sideloading',
    files: [{ label: 'Download .ipa', href: apple('aiostreams-tvos.ipa') }],
    notes: [
      'Not in the App Store: atvloadly, or Sideloadly on a Mac, signs it with your Apple ID and refreshes it every 7 days.',
    ],
    guide: { label: 'Install steps', href: '/apps/apple#on-an-apple-tv' },
  },
  {
    platform: 'android-tv',
    name: 'Android TV and Fire TV',
    category: 'tv',
    app: 'android',
    requirement: 'Google TV, Fire TV and the NVIDIA Shield too',
    files: [
      {
        label: 'armeabi-v7a',
        detail: 'Fire TV sticks and most TV boxes',
        href: android('aiostreams-android-armeabi-v7a.apk'),
        code: '5368982',
      },
      {
        label: 'arm64-v8a',
        detail: 'NVIDIA Shield',
        href: android('aiostreams-android-arm64-v8a.apk'),
        code: '2899297',
      },
    ],
    notes: [
      'armeabi-v7a for Fire TV sticks and most TV boxes, arm64-v8a for the NVIDIA Shield.',
      'Type its code into the Downloader app to install without a computer.',
    ],
    caveat: 'May not run smoothly on some older or low-end TVs and sticks.',
    guide: { label: 'Installing on a TV', href: '/apps/android#on-a-tv' },
  },
  {
    platform: 'lg',
    name: 'LG TVs',
    category: 'tv',
    app: 'webos',
    beta: true,
    requirement:
      'webOS 3 or later, with Developer Mode or the Homebrew Channel',
    files: [{ label: 'Download .ipk', href: webos('aiostreams-webos.ipk') }],
    notes: [
      'Installed with webOS Dev Manager, or from the Homebrew Channel, which keeps it updated.',
    ],
    caveat: 'May not run smoothly on some older or low-end TVs.',
    guide: { label: 'Install steps', href: '/apps/smart-tv#lg-tvs' },
  },
  {
    platform: 'samsung',
    name: 'Samsung TVs',
    category: 'tv',
    app: 'tizen',
    beta: true,
    requirement: 'Tizen 4 or later, signed for your TV as it installs',
    files: [{ label: 'Download .tpk', href: tizen('aiostreams-tizen.tpk') }],
    notes: ['Installed with Apps2Samsung or Tizen Studio.'],
    caveat: 'May not run smoothly on some older or low-end TVs.',
    guide: { label: 'Install steps', href: '/apps/smart-tv#samsung-tvs' },
  },
  {
    platform: 'browser',
    name: 'Any browser',
    category: 'web',
    requirement: 'Nothing to install',
    files: [],
    notes: [
      'Press Open in browser under AIOStreams app → Setup, or open web.aiostreams.org. Its WebGPU engine plays HEVC, Dolby Vision and surround sound.',
    ],
    guide: { label: 'Using a browser', href: '/apps#in-a-browser' },
  },
];

export const NIGHTLY = [
  { name: 'Desktop app', href: releaseUrl('desktop-nightly') },
  { name: 'Android app', href: releaseUrl('android-nightly') },
  {
    name: 'iPhone, iPad and Apple TV apps',
    href: releaseUrl('apple-nightly'),
  },
  { name: 'LG TV app', href: releaseUrl('webos-nightly') },
  { name: 'Samsung TV app', href: releaseUrl('tizen-nightly') },
];

export const ALL_RELEASES = RELEASES;
