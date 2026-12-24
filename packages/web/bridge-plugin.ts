import { readFileSync } from 'node:fs';
import type { RsbuildPlugin } from '@rsbuild/core';
import ts from 'typescript';

/**
 * `src/bridge` as `bridge.js`, which the apps run ahead of their own script, in one function with it, to call
 * `aiostreamsBridge.start`. Compiled on its own, it may import types only.
 */
export const pluginBridge = (): RsbuildPlugin => ({
  name: 'aiostreams:bridge',
  setup(api) {
    api.processAssets({ stage: 'additional' }, ({ compilation, sources }) => {
      const source = readFileSync(
        new URL('./src/bridge/index.ts', import.meta.url),
        'utf8'
      );
      const { outputText } = ts.transpileModule(source, {
        compilerOptions: {
          target: ts.ScriptTarget.ES2017,
          module: ts.ModuleKind.CommonJS,
        },
      });
      compilation.emitAsset(
        'bridge.js',
        new sources.RawSource(
          `var aiostreamsBridge = (function (exports) {\n${outputText}\nreturn exports;\n})({});\n`
        )
      );
    });
  },
});
