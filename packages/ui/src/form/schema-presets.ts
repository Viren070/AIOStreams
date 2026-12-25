import { z } from 'zod';

export const schemaPresets = {
  name: z.string().min(2).trim(),
  select: z.string().min(1),
  checkboxGroup: z.array(z.string()),
  multiSelect: z.array(z.string()),
  autocomplete: z.object({ label: z.string(), value: z.string().nullable() }),
  validAddress: z.object({
    label: z.string(),
    value: z.string({ error: 'Invalid address' }),
  }),
  time: z.object({
    hour: z.number().min(0).max(23),
    minute: z.number().min(0).max(59),
  }),
  phone: z.string().min(10, 'Invalid phone number'),
  files: z.array(z.instanceof(File, { error: 'Expected a file' })),
  filesOrEmpty: z
    .array(z.instanceof(File, { error: 'Expected a file' }))
    .min(0),
  dateRangePicker: z.object({ from: z.date(), to: z.date() }),
  datePicker: z.date(),
};
