import { defineConfig } from '@lingui/cli';
import { formatter } from '@lingui/format-po';
import config from './lingui.config';

const po = formatter({ lineNumbers: false });

/**
 * Lingui shows fuzzy entries as translated. Only the loader reads this:
 * extract would empty them in the files.
 */
export default defineConfig({
  ...config,
  format: {
    ...po,
    async parse(content, ctx) {
      const catalog = await po.parse(content, ctx);
      for (const message of Object.values(catalog)) {
        const flags = message.extra?.flags;
        if (Array.isArray(flags) && flags.includes('fuzzy'))
          message.translation = '';
      }
      return catalog;
    },
  },
});
