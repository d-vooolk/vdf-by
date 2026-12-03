import Link from "next/link";

import { ChartIcon, HomeIcon, SearchIcon } from "@/components/icons";
import { isLiteMode } from "@/lib/lite-mode";

const TABS = [
  { href: "/admin/", label: "Общая", id: "overview", tone: "neon-cyan", icon: HomeIcon },
  { href: "/admin/traffic/", label: "Посещаемость", id: "traffic", tone: "neon-lime", icon: ChartIcon },
  { href: "/admin/seo/", label: "SEO", id: "seo", tone: "neon-violet", icon: SearchIcon },
] as const;

export type DashboardTab = (typeof TABS)[number]["id"];

export function DashboardTabs({ active }: { active: DashboardTab }) {
  const tabs = isLiteMode() ? TABS.filter((tab) => tab.id === "seo") : TABS;
  return (
    <nav className="-m-1 mb-4 flex gap-2 overflow-x-auto p-1" aria-label="Разделы сводки">
      {tabs.map((tab) => {
        const current = active === tab.id;
        const Icon = tab.icon;
        return (
          <Link
            key={tab.id}
            href={tab.href}
            aria-current={current ? "page" : undefined}
            className={`neon-tab ${tab.tone} ${current ? "is-active" : ""}`}
          >
            <span className="neon-icon">
              <Icon />
            </span>
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
