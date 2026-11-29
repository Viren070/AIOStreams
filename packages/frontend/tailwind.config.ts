import type { Config } from 'tailwindcss';
import plugin from 'tailwindcss/plugin';
import preset from '@aiostreams/ui/tailwind-preset';

/**
 * The screen sizes less a page's gutters, so a page beside a sidebar lays out
 * for the room it has. Measured on the `.page-container` around it.
 */
const PAGE_WIDTHS = {
  sm: '576px',
  md: '704px',
  lg: '960px',
  xl: '1216px',
  '2xl': '1472px',
};

const config: Config = {
  presets: [preset],
  content: ['./src/**/*.{ts,tsx,mdx}', '../ui/src/**/*.{ts,tsx}'],
  plugins: [
    plugin(({ addUtilities, addVariant }) => {
      addUtilities({
        '.page-container': {
          'container-type': 'inline-size',
          'container-name': 'page',
        },
      });
      for (const [name, width] of Object.entries(PAGE_WIDTHS)) {
        addVariant(`page-${name}`, `@container page (min-width: ${width})`);
      }
    }),
  ],
};
export default config;
