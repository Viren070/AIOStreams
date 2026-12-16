import { Link } from '@tanstack/react-router';
import { Card } from '@aiostreams/ui/card';
import {
  DASHBOARD_GROUPS,
  DASHBOARD_PAGES,
  type DashboardPageInfo,
} from '@/app/dashboard/nav';

const CHIP_CLASS =
  'relative rounded-md border border-[--border] bg-white/[0.03] px-2 py-1 ' +
  'text-[11px] font-medium text-[--muted] transition-colors ' +
  'hover:border-white/20 hover:text-[--foreground]';

const LINKED: DashboardPageInfo[] = DASHBOARD_GROUPS.flatMap((group) =>
  group.pages.filter((id) => id !== 'overview')
).map((id) => DASHBOARD_PAGES[id]);

/** Every other dashboard page, with its sub-pages. */
export function SectionLinks() {
  return (
    <div>
      <h3 className="mb-3 text-sm font-semibold">Sections</h3>
      <div className="grid grid-cols-1 gap-3 page-sm:grid-cols-2 page-lg:grid-cols-4">
        {LINKED.map((page) => {
          const Icon = page.icon;
          return (
            <Card
              key={page.href}
              className="group relative p-4 transition-colors hover:border-white/[0.16] hover:bg-white/[0.03]"
            >
              <Link
                to={page.href}
                className="flex items-center gap-2 font-medium before:absolute before:inset-0 before:rounded-xl before:content-[''] focus-visible:outline-none"
              >
                <Icon className="text-[--muted] transition-colors group-hover:text-[--foreground]" />
                {page.title}
              </Link>
              {page.sections ? (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {page.sections.map((s) => {
                    const href: string = `${page.href}/${s.id}`;
                    return (
                      <Link key={s.id} to={href} className={CHIP_CLASS}>
                        {s.label}
                      </Link>
                    );
                  })}
                </div>
              ) : (
                <p className="mt-2 line-clamp-2 text-xs text-[--muted]">
                  {page.description}
                </p>
              )}
            </Card>
          );
        })}
      </div>
    </div>
  );
}
