import plugin from 'tailwindcss/plugin';
import type { Config } from 'tailwindcss';
import preset from '@aiostreams/ui/tailwind-preset';

/** Set on the root by `lib/fold.ts` and the bottom bar. */
const poses = plugin(({ addVariant }) => {
  addVariant('foldable', ':root[data-foldable] &');
  addVariant('fold-book', ":root[data-fold='vertical'] &");
  addVariant('fold-laptop', ":root[data-fold='horizontal'] &");
  addVariant('side-bar', ':root[data-side-bar] &');
});

const config: Config = {
  presets: [preset],
  content: ['./src/**/*.{ts,tsx}', '../ui/src/**/*.{ts,tsx}'],
  plugins: [poses],
};
export default config;
