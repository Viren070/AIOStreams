import React from 'react';
import { Switch as BaseSwitch, type SwitchProps } from '@aiostreams/ui/switch';
import { haptic } from '@/lib/hosts';

export const Switch = React.forwardRef<HTMLButtonElement, SwitchProps>(
  ({ onValueChange, ...props }, ref) => (
    <BaseSwitch
      ref={ref}
      {...props}
      onValueChange={(value) => {
        haptic('selection');
        onValueChange?.(value);
      }}
    />
  )
);
