import { toast as sonner } from 'sonner';
import { haptic, type Haptic } from '@/lib/hosts';

const withHaptic =
  <A extends unknown[], R>(kind: Haptic, show: (...args: A) => R) =>
  (...args: A) => {
    haptic(kind);
    return show(...args);
  };

/** Sonner's toast, which plays the device's haptic for an outcome. */
export const toast = Object.assign(
  (...args: Parameters<typeof sonner>) => sonner(...args),
  sonner,
  {
    success: withHaptic('success', sonner.success),
    warning: withHaptic('warning', sonner.warning),
    error: withHaptic('error', sonner.error),
  }
);
