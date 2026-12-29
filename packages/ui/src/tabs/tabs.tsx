import * as TabsPrimitive from '@radix-ui/react-tabs';
import { cva } from 'class-variance-authority';
import { useReducedMotion } from 'motion/react';
import * as React from 'react';
import { cn, ComponentAnatomy, defineStyleAnatomy } from '../core/styling';

/* -------------------------------------------------------------------------------------------------
 * Anatomy
 * -----------------------------------------------------------------------------------------------*/

export const TabsAnatomy = defineStyleAnatomy({
  root: cva(['UI-Tabs__root']),
  list: cva([
    'UI-Tabs__list',
    'inline-flex h-12 items-center justify-center w-full',
  ]),
  trigger: cva([
    'UI-Tabs__trigger appearance-none shadow-none',
    'inline-flex h-full items-center justify-center whitespace-nowrap px-3 py-1.5 text-sm text-[--muted] font-medium ring-offset-[--background]',
    // Not `transition-all`: the outline would fade from the text colour to transparent on focus.
    'transition focus-visible:outline-none focus-visible:ring-1 ring-offset-1 ring-offset-[--background] focus-visible:ring-white/40',
    'disabled:pointer-events-none disabled:opacity-50',
    'border-transparent border-b-2 -mb-px',
    'data-[state=active]:border-[--brand] data-[state=active]:text-[--foreground]',
  ]),
  content: cva([
    'UI-Tabs__content',
    'ring-offset-[--background]',
    'focus-visible:outline-none focus-visible:ring-1 ring-offset-1 ring-offset-[--background] focus-visible:ring-white/40',
  ]),
});

/* -------------------------------------------------------------------------------------------------
 * Tabs
 * -----------------------------------------------------------------------------------------------*/

/** How the active tab is marked, which decides what slides between tabs. */
export type TabsVariant = 'underline' | 'pill';

/** Within its list, so the list scrolling between moves doesn't throw a slide off. */
interface Spot {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface TabsContextValue extends ComponentAnatomy<typeof TabsAnatomy> {
  lastSpot?: React.RefObject<Spot | null>;
  variant?: TabsVariant;
  indicatorClass?: string;
}

const __TabsAnatomyContext = React.createContext<TabsContextValue>({});

const SLIDE = { duration: 250, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1)' };

function spotOf(el: HTMLElement): Spot {
  const box = el.getBoundingClientRect();
  const list = el.closest('[role=tablist]');
  const at = list?.getBoundingClientRect();
  return {
    x: box.left - (at?.left ?? 0) + (list?.scrollLeft ?? 0),
    y: box.top - (at?.top ?? 0) + (list?.scrollTop ?? 0),
    width: box.width,
    height: box.height,
  };
}

/** Apart from the classes, so the marker moving renders only the triggers. */
const __TabsMarkedContext = React.createContext<string | undefined>(undefined);

export type TabsProps = React.ComponentPropsWithoutRef<
  typeof TabsPrimitive.Root
> &
  ComponentAnatomy<typeof TabsAnatomy> & {
    variant?: TabsVariant;
    /**
     * Appearance of the sliding marker. Needed because callers style the
     * active state through `triggerClass`, which this cannot read.
     */
    indicatorClass?: string;
    /**
     * Off, the marker is the static active style. Needed inside anything that
     * moves on reflow, such as a centred modal, or the slide replays each time.
     */
    animated?: boolean;
    /** The tab the sliding marker is on when it isn't the active one. */
    marked?: string;
  };

export const Tabs = React.forwardRef<HTMLDivElement, TabsProps>(
  (props, ref) => {
    const {
      className,
      listClass,
      triggerClass,
      contentClass,
      variant = 'underline',
      indicatorClass,
      animated = true,
      marked,
      value: valueProp,
      defaultValue,
      onValueChange,
      ...rest
    } = props;

    // Tracked here rather than read from each trigger's data-state, so only
    // the active trigger renders the marker.
    const [uncontrolledTab, setUncontrolledTab] = React.useState(defaultValue);
    const activeTab = valueProp !== undefined ? valueProp : uncontrolledTab;

    const handleValueChange = React.useCallback(
      (val: string) => {
        if (valueProp === undefined) setUncontrolledTab(val);
        onValueChange?.(val);
      },
      [onValueChange, valueProp]
    );

    const spot = React.useRef<Spot | null>(null);
    const lastSpot = animated ? spot : undefined;

    const anatomy = React.useMemo(
      () => ({
        listClass,
        triggerClass,
        contentClass,
        lastSpot,
        variant,
        indicatorClass,
      }),
      [listClass, triggerClass, contentClass, lastSpot, variant, indicatorClass]
    );

    return (
      <__TabsAnatomyContext.Provider value={anatomy}>
        <__TabsMarkedContext.Provider value={marked ?? activeTab}>
          <TabsPrimitive.Root
            ref={ref}
            value={valueProp}
            defaultValue={defaultValue}
            onValueChange={handleValueChange}
            className={cn(TabsAnatomy.root(), className)}
            {...rest}
          />
        </__TabsMarkedContext.Provider>
      </__TabsAnatomyContext.Provider>
    );
  }
);

Tabs.displayName = 'Tabs';

/* -------------------------------------------------------------------------------------------------
 * TabsList
 * -----------------------------------------------------------------------------------------------*/

export type TabsListProps = React.ComponentPropsWithoutRef<
  typeof TabsPrimitive.List
>;

export const TabsList = React.forwardRef<HTMLDivElement, TabsListProps>(
  (props, ref) => {
    const { className, ...rest } = props;

    const { listClass } = React.useContext(__TabsAnatomyContext);

    return (
      <TabsPrimitive.List
        ref={ref}
        className={cn(TabsAnatomy.list(), listClass, className)}
        {...rest}
      />
    );
  }
);

TabsList.displayName = 'TabsList';

/* -------------------------------------------------------------------------------------------------
 * TabsTrigger
 * -----------------------------------------------------------------------------------------------*/

export type TabsTriggerProps = React.ComponentPropsWithoutRef<
  typeof TabsPrimitive.Trigger
>;

export const TabsTrigger = React.forwardRef<
  HTMLButtonElement,
  TabsTriggerProps
>((props, ref) => {
  const { className, children, ...rest } = props;

  const { triggerClass, lastSpot, variant, indicatorClass } =
    React.useContext(__TabsAnatomyContext);
  const markedTab = React.useContext(__TabsMarkedContext);
  const reducedMotion = useReducedMotion();

  const isMarked = markedTab === rest.value;
  const animated = !reducedMotion && !!lastSpot;
  const marker = React.useRef<HTMLSpanElement>(null);
  const showsMarker = animated && isMarked;

  React.useLayoutEffect(() => {
    const el = marker.current;
    if (!showsMarker || !el || !lastSpot) return;
    const to = spotOf(el);
    if (!to.width || !to.height) return;
    const from = lastSpot.current;
    lastSpot.current = to;
    if (!from) return;
    const [dx, dy] = [from.x - to.x, from.y - to.y];
    const [sx, sy] = [from.width / to.width, from.height / to.height];
    if (!dx && !dy && sx === 1 && sy === 1) return;
    el.animate(
      [
        { transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})` },
        { transform: 'none' },
      ],
      SLIDE
    );
  }, [showsMarker, lastSpot]);

  // The static active style has to give way, or it would show at the
  // destination before the marker arrives. `cn` is tailwind-merge, so this
  // beats whatever the caller set in `triggerClass`.
  const suppressStatic = animated
    ? variant === 'pill'
      ? 'data-[state=active]:bg-transparent'
      : 'data-[state=active]:border-transparent'
    : '';

  return (
    <TabsPrimitive.Trigger
      ref={ref}
      className={cn(
        TabsAnatomy.trigger(),
        triggerClass,
        className,
        suppressStatic,
        animated && 'relative z-0'
      )}
      {...rest}
    >
      {children}
      {showsMarker && (
        <span
          ref={marker}
          className={cn(
            'origin-top-left',
            variant === 'pill'
              ? 'absolute inset-0 -z-10 rounded-[inherit] bg-[--subtle]'
              : 'absolute bottom-0 start-0 end-0 h-0.5 bg-[--brand]',
            indicatorClass
          )}
        />
      )}
    </TabsPrimitive.Trigger>
  );
});

TabsTrigger.displayName = 'TabsTrigger';

/* -------------------------------------------------------------------------------------------------
 * TabsContent
 * -----------------------------------------------------------------------------------------------*/

export type TabsContentProps = React.ComponentPropsWithoutRef<
  typeof TabsPrimitive.Content
>;

export const TabsContent = React.forwardRef<HTMLDivElement, TabsContentProps>(
  (props, ref) => {
    const { className, ...rest } = props;

    const { contentClass } = React.useContext(__TabsAnatomyContext);

    return (
      <TabsPrimitive.Content
        ref={ref}
        className={cn(TabsAnatomy.content(), contentClass, className)}
        {...rest}
      />
    );
  }
);

TabsContent.displayName = 'TabsContent';
