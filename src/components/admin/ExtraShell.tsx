"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { ChevronRightIcon } from "@/components/icons";

import { EXTRA_GROUPS, EXTRA_HREF, type NavLink } from "./admin-nav-items";

export function ExtraShell({
  children,
  counts,
}: {
  children: React.ReactNode;
  counts: Partial<Record<NonNullable<NavLink["badge"]>, number>>;
}) {
  const pathname = usePathname();
  const current = pathname.endsWith("/") ? pathname : `${pathname}/`;
  const isIndex = current === EXTRA_HREF;

  return (
    <div className="grid gap-6 lg:grid-cols-[230px_minmax(0,1fr)] lg:items-start">
      <aside className={`${isIndex ? "" : "hidden"} lg:sticky lg:top-6 lg:block`}>
        <h1 className="mb-4 text-xl font-semibold text-brand-900 lg:hidden">Дополнительно</h1>
        <nav className="space-y-5" aria-label="Дополнительные разделы">
          {EXTRA_GROUPS.map((group) => (
            <div key={group.label}>
              <p className="px-3 pb-1.5 text-[11px] font-bold tracking-[0.1em] text-brand-400 uppercase">
                {group.label}
              </p>
              <div className="grid gap-1.5 lg:gap-0.5">
                {group.links.map((item) => {
                  const active = current.startsWith(item.href);
                  const count = item.badge ? (counts[item.badge] ?? 0) : 0;
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                      className={`flex min-h-12 items-center gap-3 rounded-xl border px-3.5 text-base font-medium transition-colors lg:min-h-10 lg:border-transparent lg:text-sm ${
                        active
                          ? "border-brand-200 bg-white text-brand-900 lg:border-transparent lg:bg-brand-700 lg:text-white"
                          : "border-brand-100 bg-white text-brand-800 hover:bg-brand-50 lg:bg-transparent lg:text-brand-600 lg:hover:bg-brand-100"
                      }`}
                    >
                      <Icon className="h-5 w-5 shrink-0 opacity-70 lg:h-4 lg:w-4" />
                      <span className="flex-1">{item.label}</span>
                      {count > 0 && (
                        <span className={`badge tnum ${active ? "lg:bg-white lg:text-brand-800" : ""} bg-amber-400 text-amber-950`}>
                          {count}
                        </span>
                      )}
                      <ChevronRightIcon className="h-4 w-4 opacity-40 lg:hidden" />
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>
      </aside>

      <div className={`${isIndex ? "hidden lg:block" : ""} min-w-0`}>
        <Link
          href={EXTRA_HREF}
          className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-brand-500 hover:text-brand-900 lg:hidden"
        >
          <ChevronRightIcon className="h-4 w-4 rotate-180" />
          Дополнительно
        </Link>
        {children}
      </div>
    </div>
  );
}
