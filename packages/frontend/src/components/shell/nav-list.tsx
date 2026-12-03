import React from 'react';
import type { IconType } from 'react-icons';
import { AnimatePresence, motion } from 'motion/react';
import { BiChevronDown, BiChevronRight } from 'react-icons/bi';
import { cn } from '@aiostreams/ui/core/styling';
import { Popover } from '@aiostreams/ui/popover';
import { fades, rowIcon, sidebarRow, useRail } from './sidebar';

interface NavLink {
  id: string;
  title: string;
  /** Opens in a new tab on a modified click. */
  href?: string;
  icon?: IconType;
}

export interface NavItem extends NavLink {
  icon: IconType;
  /** Shows a dot, described by this text. */
  mark?: string;
  /** Sub-pages, which only the sidebar lists; the item then just folds them. */
  children?: NavLink[];
}

export interface NavGroup {
  label?: string;
  items: NavItem[];
}

const opensElsewhere = (e: React.MouseEvent) =>
  e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0;

const groupLabel =
  'text-[11px] font-semibold uppercase tracking-wider text-[--muted]';

function NavRow({
  link,
  current,
  onOpen,
  className,
  children,
}: {
  link: NavLink;
  current: boolean;
  onOpen: (id: string) => void;
  className: string;
  children: React.ReactNode;
}) {
  const shared = {
    'aria-current': current ? ('page' as const) : undefined,
    className,
  };
  return link.href ? (
    <a
      href={link.href}
      onClick={(e) => {
        if (opensElsewhere(e)) return;
        e.preventDefault();
        onOpen(link.id);
      }}
      {...shared}
    >
      {children}
    </a>
  ) : (
    <button type="button" onClick={() => onOpen(link.id)} {...shared}>
      {children}
    </button>
  );
}

/** Its line runs down the icon column's centre, its names under the item's. */
function SubList({
  links,
  current,
  onOpen,
}: {
  links: NavLink[];
  current: string | null;
  onOpen: (id: string) => void;
}) {
  return (
    <motion.ul
      initial={{ height: 0, opacity: 0 }}
      animate={{ height: 'auto', opacity: 1 }}
      exit={{ height: 0, opacity: 0 }}
      transition={{ duration: 0.18, ease: 'easeOut' }}
      className="ml-[22px] overflow-hidden border-l border-[--border]"
    >
      {links.map((link) => {
        const active = link.id === current;
        return (
          <li key={link.id} className="relative pt-0.5">
            {active && (
              <motion.span
                layoutId="nav-sub-bar"
                transition={{ type: 'spring', stiffness: 500, damping: 40 }}
                className="pointer-events-none absolute -left-[1.5px] bottom-0.5 top-1 w-[2px] rounded-full bg-brand-400"
              />
            )}
            <NavRow
              link={link}
              current={active}
              onOpen={onOpen}
              className={cn(
                'block w-full truncate py-1 pl-[21px] pr-3 text-left text-sm transition-colors focus-visible:text-white focus-visible:outline-none',
                active ? 'text-white' : 'text-[--muted] hover:text-white'
              )}
            >
              {link.title}
            </NavRow>
          </li>
        );
      })}
    </motion.ul>
  );
}

/**
 * On a touch screen, which can't hover the rail open, a page with sub-pages
 * lists them in a menu beside it. Shut rather than removed outside the rail,
 * so folding doesn't remount its row.
 */
function Flyout({
  item,
  enabled,
  current,
  onOpen,
  trigger,
}: {
  item: NavItem;
  enabled: boolean;
  current: string | null;
  onOpen: (id: string) => void;
  trigger: React.ReactElement;
}) {
  const [open, setOpen] = React.useState(false);
  return (
    <Popover
      open={enabled && open}
      onOpenChange={(next) => setOpen(enabled && next)}
      trigger={trigger}
      side="right"
      align="start"
      sideOffset={12}
      className="w-52 rounded-xl p-1.5"
    >
      <p className={cn('px-2.5 pb-1 pt-1.5', groupLabel)}>{item.title}</p>
      {item.children!.map((link) => {
        const active = link.id === current;
        const Icon = link.icon;
        return (
          <NavRow
            key={link.id}
            link={link}
            current={active}
            onOpen={(id) => {
              setOpen(false);
              onOpen(id);
            }}
            className={cn(
              'flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-sm transition-colors hover:bg-[--subtle] focus-visible:bg-[--subtle] focus-visible:outline-none',
              active ? 'bg-[--subtle] text-white' : 'text-gray-300'
            )}
          >
            {Icon && (
              <Icon
                className={cn(
                  'h-4 w-4 shrink-0',
                  active ? 'text-brand-300' : 'text-[--muted]'
                )}
              />
            )}
            {link.title}
          </NavRow>
        );
      })}
    </Popover>
  );
}

/** The rail shrinks it down to a divider. */
function SidebarGroupLabel({ label, rail }: { label: string; rail: boolean }) {
  return (
    <div
      className={cn(
        'relative flex items-center overflow-hidden px-3 transition-[height] duration-200 ease-out',
        rail ? 'h-px' : 'h-4'
      )}
    >
      <p className={cn('truncate', groupLabel, fades(rail))}>{label}</p>
      <span
        className={cn(
          'absolute inset-x-1.5 top-0 h-px bg-[--border] transition-opacity duration-150',
          !rail && 'opacity-0'
        )}
      />
    </div>
  );
}

function Item({
  item,
  sidebar,
  rail,
  current,
  folded,
  onFold,
  onOpen,
}: {
  item: NavItem;
  sidebar: boolean;
  rail: boolean;
  current: string | null;
  /** Set by hand; else an item holding the current page is unfolded. */
  folded: boolean | undefined;
  onFold: (folded: boolean) => void;
  onOpen: (id: string) => void;
}) {
  const Icon = item.icon;
  const children = sidebar ? item.children : undefined;
  const holdsCurrent = !!children?.some((c) => c.id === current);
  const here = item.id === current;
  const open = !!children && !rail && !(folded ?? !holdsCurrent);
  const className = cn(
    sidebar
      ? cn(
          sidebarRow,
          'relative hover:bg-[--subtle] focus-visible:bg-[--subtle]'
        )
      : 'flex w-full items-center gap-3 px-4 py-3 text-left text-base transition-colors hover:bg-[--subtle] focus-visible:bg-[--subtle] focus-visible:outline-none',
    here || (rail && holdsCurrent)
      ? 'bg-[--subtle] text-white'
      : holdsCurrent
        ? 'text-white'
        : 'text-gray-300'
  );
  const content = (
    <>
      <Icon
        className={cn(
          sidebar ? rowIcon : 'h-4 w-4 shrink-0',
          here || holdsCurrent ? 'text-brand-300' : 'text-[--muted]'
        )}
      />
      <span className={cn('min-w-0 flex-1 truncate', fades(rail))}>
        {item.title}
      </span>
      {item.mark && (
        <span
          role="img"
          aria-label={item.mark}
          title={item.mark}
          className={cn(
            'h-1.5 w-1.5 shrink-0 rounded-full bg-brand-400',
            rail && 'absolute left-7 top-1.5'
          )}
        />
      )}
      {children && (
        <BiChevronDown
          className={cn(
            'h-3.5 w-3.5 shrink-0 text-[--muted] transition-[transform,opacity] duration-150',
            !open && '-rotate-90',
            rail && 'opacity-0'
          )}
        />
      )}
      {!sidebar && (
        <BiChevronRight className="h-4 w-4 shrink-0 text-[--muted]" />
      )}
    </>
  );
  return (
    <li>
      {children ? (
        <Flyout
          item={item}
          enabled={rail}
          current={current}
          onOpen={onOpen}
          trigger={
            <button
              type="button"
              // The menu marks its own trigger in the rail.
              {...(!rail && {
                'aria-expanded': open,
                onClick: () => onFold(open),
              })}
              className={className}
            >
              {content}
            </button>
          }
        />
      ) : (
        <NavRow
          link={item}
          current={here}
          onOpen={onOpen}
          className={className}
        >
          {content}
        </NavRow>
      )}
      <AnimatePresence initial={false}>
        {open && (
          <SubList links={children!} current={current} onOpen={onOpen} />
        )}
      </AnimatePresence>
    </li>
  );
}

/** A sidebar's page list, or a phone's list of pages as rows. */
export function NavList({
  groups,
  current,
  onOpen,
  variant,
}: {
  groups: NavGroup[];
  current: string | null;
  onOpen: (id: string) => void;
  variant: 'sidebar' | 'rows';
}) {
  const sidebar = variant === 'sidebar';
  const rail = useRail() && sidebar;
  const [folded, setFolded] = React.useState<Record<string, boolean>>({});
  return (
    <nav
      className={cn(
        'flex flex-col transition-[gap] duration-200 ease-out',
        rail ? 'gap-2' : 'gap-5'
      )}
    >
      {groups.map((group, index) => {
        if (!group.items.length) return null;
        return (
          <div
            key={group.label ?? index}
            className={rail ? 'space-y-2' : 'space-y-1'}
          >
            {group.label &&
              (sidebar ? (
                <SidebarGroupLabel label={group.label} rail={rail} />
              ) : (
                <p className={cn('px-3', groupLabel)}>{group.label}</p>
              ))}
            <ul
              className={cn(
                !sidebar &&
                  'divide-y divide-[--border] overflow-hidden rounded-xl border border-[--border] bg-gray-950/50'
              )}
            >
              {group.items.map((item) => (
                <Item
                  key={item.id}
                  item={item}
                  sidebar={sidebar}
                  rail={rail}
                  current={current}
                  folded={folded[item.id]}
                  onFold={(value) =>
                    setFolded((f) => ({ ...f, [item.id]: value }))
                  }
                  onOpen={onOpen}
                />
              ))}
            </ul>
          </div>
        );
      })}
    </nav>
  );
}
