# @aiostreams/ui

AIOStreams' React component kit: a Tailwind 3 preset, a theme stylesheet and components. It ships as TypeScript source, so your bundler compiles it (rsbuild and Vite do this for `node_modules` TypeScript).

## Setup

```sh
pnpm add @aiostreams/ui react react-dom
pnpm add -D tailwindcss@3 postcss postcss-import postcss-nesting autoprefixer @types/node
```

`tailwind.config.ts`:

```ts
import preset from '@aiostreams/ui/tailwind-preset';

export default {
  presets: [preset],
  content: ['./src/**/*.{ts,tsx}', './node_modules/@aiostreams/ui/src/**/*.{ts,tsx}'],
};
```

`postcss.config.mjs`:

```js
export default {
  plugins: {
    'postcss-import': {},
    'tailwindcss/nesting': 'postcss-nesting',
    tailwindcss: {},
    autoprefixer: {},
  },
};
```

Your stylesheet, in this order (the theme uses `@layer base`):

```css
@import 'tailwindcss/base';
@import 'tailwindcss/components';
@import 'tailwindcss/utilities';
@import '@aiostreams/ui/theme.css';
```

Define `process.env.NEXT_PUBLIC_PLATFORM` in your bundler (an empty string is fine).

The form components also need `react-hook-form` and `zod`.

## Use

```tsx
import { Button } from '@aiostreams/ui/button';
import { TextInput } from '@aiostreams/ui/text-input';
```

`@radix-ui/react-select` is pinned to 2.4.1; AIOStreams applies `patches/@radix-ui__react-select@2.4.1.patch` from its repository, and consumers can apply the same patch.
