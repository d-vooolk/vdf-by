import Link from "next/link";

const TABS = [
  { href: "/admin/seo/", label: "Обзор", id: "overview" },
  { href: "/admin/seo/keywords/", label: "Ключевые фразы", id: "keywords" },
  { href: "/admin/seo/ai/", label: "AI-SEO", id: "ai" },
] as const;

export type SeoTab = (typeof TABS)[number]["id"];

export function SeoTabs({ active }: { active: SeoTab }) {
  return (
    <nav className="mt-3 flex gap-1 overflow-x-auto rounded-xl bg-brand-100 p-1 sm:w-fit" aria-label="Разделы SEO">
      {TABS.map((tab) => (
        <Link
          key={tab.id}
          href={tab.href}
          aria-current={active === tab.id ? "page" : undefined}
          className={`flex-1 rounded-lg px-3 py-1.5 text-center text-sm font-medium whitespace-nowrap sm:flex-none ${
            active === tab.id ? "bg-brand-700 text-white" : "text-brand-600 hover:bg-white/60"
          }`}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
