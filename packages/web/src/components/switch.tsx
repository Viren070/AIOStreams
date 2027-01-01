import React from 'react';
import { Switch as BaseSwitch, type SwitchProps } from '@aiostreams/ui/switch';
import { cn } from '@aiostreams/ui/core/styling';
import { haptic } from '@/lib/hosts';

/** A finger's reach around the drawn switch on a phone that folds; in a row it is placed from the row's corner. */
const reach = (side: SwitchProps['side']) =>
  cn(
    "before:absolute before:hidden before:content-[''] [:root:is([data-foldable],[data-side-bar])_&]:before:block",
    side === 'right'
      ? 'before:end-0 before:top-0 before:h-11 before:w-14'
      : 'relative before:-inset-x-1 before:-inset-y-3'
  );

export const Switch = React.forwardRef<HTMLButtonElement, SwitchProps>(
  ({ onValueChange, className, ...props }, ref) => (
    <BaseSwitch
      ref={ref}
      {...props}
      className={cn(reach(props.side), className)}
      onValueChange={(value) => {
        haptic('selection');
        onValueChange?.(value);
      }}
    />
  )
);
