import type { Config } from 'tailwindcss';
import plugin from 'tailwindcss/plugin';
import preset from '@aiostreams/ui/tailwind-preset';

const config: Config = {
  presets: [preset],
  content: ['./src/**/*.{ts,tsx}', '../ui/src/**/*.{ts,tsx}'],
  plugins: [
    // WebKitGTK ignores `focus({ focusVisible: true })` and synthetic gamepad
    // navigation doesn't trigger native `:focus-visible`. Mirror both
    // `focus-visible` and `group-focus-visible` when `html[data-key-focus]` is set.
    plugin(({ addVariant, matchVariant }) => {
      addVariant('focus-visible', [
        '&:focus-visible',
        'html[data-key-focus] &:focus',
      ]);
      matchVariant(
        'group-focus-visible',
        (_, { modifier }) =>
          modifier
            ? [
                `:merge(.group\\/${modifier}):focus-visible &`,
                `html[data-key-focus] :merge(.group\\/${modifier}):focus &`,
              ]
            : [
                ':merge(.group):focus-visible &',
                'html[data-key-focus] :merge(.group):focus &',
              ],
        { values: { DEFAULT: '' } }
      );
    }),
  ],
};
export default config;
