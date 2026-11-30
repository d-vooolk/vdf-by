import Link from "next/link";

import { DashboardTabs } from "@/components/admin/DashboardTabs";
import { DataTable, Empty, formatNumber, Panel } from "@/components/admin/SeoParts";
import { outOfStockDemand, RESTOCK_SOLD_DAYS, type RestockRow, type RestockSort, VIEWS_DAYS } from "@/lib/dashboard";
import { plural } from "@/lib/format";

export const metadata = { title: "Товары без наличия: спрос и дата окончания" };

const SORTS: Array<{ id: RestockSort; label: string }> = [
  { id: "popular", label: "По популярности" },
  { id: "recent", label: "По дате окончания" },
];

function formatSince({ outOfStockSince: since, daysOut: days }: RestockRow) {
  if (!since || days === null) return "—";
  const date = new Date(since).toLocaleDateString("ru-RU", { timeZone: "Europe/Minsk" });
  if (days < 1) return `${date}, сегодня`;
  return `${date}, ${days} ${plural(days, "день", "дня", "дней")} назад`;
}

interface PageProps {
  searchParams: Promise<{ sort?: string }>;
}

export default async function RestockPage({ searchParams }: PageProps) {
  const { sort: sortParam } = await searchParams;
  const sort: RestockSort = sortParam === "recent" ? "recent" : "popular";
  const rows = outOfStockDemand(sort);
  const withDemand = rows.filter((row) => row.score > 0).length;

  return (
    <div className="neon-dash space-y-6">
      <div>
        <DashboardTabs active="overview" />
        <h1 className="text-xl font-semibold text-brand-900">
          Товары без наличия{" "}
          <span className="tnum text-base font-medium text-brand-400">{rows.length}</span>
        </h1>
        <p className="mt-1 text-sm text-brand-500">
          Спрос есть у {formatNumber(withDemand)} {plural(withDemand, "товара", "товаров", "товаров")}. Остаток
          вписывается на странице{" "}
          <Link href="/admin/out-of-stock/" className="text-brand-900 underline">
            «Нет в наличии»
          </Link>
          .
        </p>
      </div>

      <nav className="flex flex-wrap gap-2" aria-label="Сортировка">
        {SORTS.map((option) => (
          <Link
            key={option.id}
            href={option.id === "popular" ? "/admin/restock/" : `/admin/restock/?sort=${option.id}`}
            aria-current={sort === option.id ? "page" : undefined}
            className={`rounded-xl px-4 py-1.5 text-sm font-medium ${
              sort === option.id ? "bg-brand-700 text-white" : "bg-brand-100 text-brand-700"
            }`}
          >
            {option.label}
          </Link>
        ))}
      </nav>

      <Panel
        title={sort === "recent" ? "Сначала закончившиеся последними" : "Сначала самые востребованные"}
        note={`Ждут — в листе ожидания; продано — за ${RESTOCK_SOLD_DAYS} дней; просмотры — за ${VIEWS_DAYS} дней. У товаров, закончившихся до появления этого списка, дата окончания восстановлена по последней продаже, а без продаж — по последней правке`}
      >
        {rows.length ? (
          <DataTable
            headers={["Товар", "Закончился", "Ждут", "Продано", "Просмотры"]}
            rows={rows.map((row) => [
              <Link key={row.id} href={`/admin/products/${row.id}/`} className="text-brand-900 hover:underline">
                {row.title}
              </Link>,
              <span key="since" className="whitespace-nowrap">{formatSince(row)}</span>,
              row.waiting ? <span className="font-semibold text-red-700">{row.waiting}</span> : "—",
              row.sold || "—",
              row.views ? formatNumber(row.views) : "—",
            ])}
          />
        ) : (
          <Empty>Все товары в наличии</Empty>
        )}
      </Panel>
    </div>
  );
}
