import { z } from 'zod';
import type { RuntimeConfigSection } from '../types.js';

export const engineSchema = {
  path: {
    schema: z.string().min(1),
    default: 'aiostreams-engine',
    label: 'Engine program',
    description:
      'The program that streams torrents and usenet releases. Leave it as **aiostreams-engine** to use the one on the PATH, which the Docker image includes.',
    env: 'ENGINE_PATH',
    requiresRestart: false,
    secret: false,
    ui: { hidden: true },
  },
} as const satisfies RuntimeConfigSection;
