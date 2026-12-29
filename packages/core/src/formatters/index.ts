export * from './base.js';
export * from './utils.js';
export {
  validateTemplate,
  type Diagnostic as TemplateDiagnostic,
} from './engine/parser.js';

import { BaseFormatter, FormatterContext } from './base.js';
import { BUILTIN_FORMATTER_DEFINITIONS } from '../utils/formatter-definitions.js';

export function createFormatter(ctx: FormatterContext): BaseFormatter {
  const { formatter } = ctx.userData;

  if (formatter.id === 'custom') {
    const definition =
      (formatter.selectedSaved &&
        formatter.definitions?.saved?.[formatter.selectedSaved]) ||
      formatter.definitions?.custom;
    if (!definition) {
      throw new Error('Definition is required for custom formatter');
    }
    return new BaseFormatter(definition, ctx);
  }

  // A per-formatter override replaces the built-in template while keeping the id.
  const perIdOverride = formatter?.definitions?.overrides?.[formatter.id];
  if (perIdOverride) {
    return new BaseFormatter(perIdOverride, ctx);
  }

  const definition = BUILTIN_FORMATTER_DEFINITIONS[formatter.id];
  if (!definition) {
    throw new Error(`Unknown formatter type: ${formatter.id}`);
  }
  return new BaseFormatter(definition, ctx);
}
