import Link from "next/link";

import { EXTRA_GROUPS } from "@/components/admin/admin-nav-items";

export const metadata = { title: "Дополнительно" };

export default function ExtraPage() {
  return (
    <div className="space-y-5">
      <h1 className="text-xl font-semibold text-brand-900">Дополнительно</h1>
      {EXTRA_GROUPS.map((group) => (
        <section key={group.label} className="space-y-2">
          <h2 className="text-[11px] font-bold tracking-[0.1em] text-brand-400 uppercase">{group.label}</h2>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {group.links.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className="card flex items-center gap-3 p-4 text-sm font-medium text-brand-900 transition-shadow hover:shadow-md"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-100 text-brand-700">
                    <Icon className="h-5 w-5" />
                  </span>
                  {item.label}
                </Link>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
