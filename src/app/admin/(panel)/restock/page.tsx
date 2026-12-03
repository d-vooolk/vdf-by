import Link from "next/link";

import { DashboardTabs } from "@/components/admin/DashboardTabs";
import { RestockTitle } from "@/components/admin/RestockTitle";
import { DataTable, Empty, formatNumber, Panel } from "@/components/admin/SeoParts";
import { listCategoriesBrief } from "@/lib/category-store";
import { outOfStockDemand, RESTOCK_SOLD_DAYS, type RestockRow, type RestockSort, VIEWS_DAYS } from "@/lib/dashboard";
import { frameCategories } from "@/lib/frame-category";
import { plural } from "@/lib/format";

export const metadata = { title: "Товары без наличия: спрос и дата окончания" };

type RestockView = "list" | "categories";

const SORTS: Array<{ id: RestockSort; label: string }> = [
  { id: "popular", label: "По популярности" },
  { id: "recent", label: "По дате окончания" },
];

const VIEWS: Array<{ id: RestockView; label: string }> = [
  { id: "list", label: "Списком" },
  { id: "categories", label: "По категориям" },
];

const PER_PAGE = 100;

const NOTE = `Если закончились обе стороны — товар одной строкой без пометки; если только одна сторона или другая опция с остатком — отдельная строка с пометкой стороны; продажи пары засчитываются обеим сторонам, лист ожидания и просмотры — общие на товар. Ждут — в листе ожидания; продано — за ${RESTOCK_SOLD_DAYS} дней; просмотры — за ${VIEWS_DAYS} дней. Дата окончания стороны — по последней продаже этой стороны или пары. У товаров, закончившихся до появления этого списка, дата окончания восстановлена по последней продаже, а без продаж — по последней правке`;

function restockHref(sort: RestockSort, view: RestockView, page = 1) {
  const params = new URLSearchParams();
  if (sort !== "popular") params.set("sort", sort);
  if (view !== "list") params.set("view", view);
  if (page > 1) params.set("page", String(page));
  const search = params.toString();
  return `/admin/restock/${search ? `?${search}` : ""}`;
}

function formatSince({ outOfStockSince: since, daysOut: days }: RestockRow) {
  if (!since || days === null) return "—";
  const date = new Date(since).toLocaleDateString("ru-RU", { timeZone: "Europe/Minsk" });
  if (days < 1) return `${date}, сегодня`;
  return `${date}, ${days} ${plural(days, "день", "дня", "дней")} назад`;
}

function RestockTable({ rows }: { rows: RestockRow[] }) {
  return (
    <>
      <ul className="divide-y divide-brand-50 sm:hidden">
        {rows.map((row) => (
          <li key={row.key} className="px-4 py-2.5 text-sm">
            <RestockTitle id={row.id} title={row.title} option={row.option} />
            <p className="tnum mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-brand-500">
              <span>{formatSince(row)}</span>
              {row.waiting > 0 && <span className="font-semibold text-red-700">ждут {row.waiting}</span>}
              {row.sold > 0 && <span>продано {row.sold}</span>}
              {row.views > 0 && <span>просмотры {formatNumber(row.views)}</span>}
            </p>
          </li>
        ))}
      </ul>
      <div className="hidden sm:block">
        <RestockDataTable rows={rows} />
      </div>
    </>
  );
}

function RestockDataTable({ rows }: { rows: RestockRow[] }) {
  return (
    <DataTable
      headers={["Товар", "Закончился", "Ждут", "Продано", "Просмотры"]}
      rows={rows.map((row) => [
        <RestockTitle key={row.key} id={row.id} title={row.title} option={row.option} />,
        <span key="since" className="whitespace-nowrap">{formatSince(row)}</span>,
        row.waiting ? <span className="font-semibold text-red-700">{row.waiting}</span> : "—",
        row.sold || "—",
        row.views ? formatNumber(row.views) : "—",
      ])}
    />
  );
}

interface CategoryGroup {
  id: string;
  name: string;
  frames: boolean;
  rows: RestockRow[];
}

function groupByCategory(rows: RestockRow[]): CategoryGroup[] {
  const categories = listCategoriesBrief();
  const names = new Map(categories.map((category) => [category.id, category.name]));
  const frameIds = new Set(frameCategories().map((category) => category.id));
  const order = new Map(categories.map((category, index) => [category.id, index]));
  const groups = new Map<string, CategoryGroup>();

  for (const row of rows) {
    let group = groups.get(row.categoryId);
    if (!group) {
      const category = categories.find((item) => item.id === row.categoryId);
      const parent = category?.parentId ? names.get(category.parentId) : undefined;
      group = {
        id: row.categoryId,
        name: category ? (parent ? `${parent} / ${category.name}` : category.name) : "Без раздела",
        frames: frameIds.has(row.categoryId),
        rows: [],
      };
      groups.set(row.categoryId, group);
    }
    group.rows.push(row);
  }

  const position = (group: CategoryGroup) => (group.frames ? categories.length : 0) + (order.get(group.id) ?? categories.length);
  return [...groups.values()].sort((a, b) => position(a) - position(b));
}

function Switch<T extends string>({
  label,
  options,
  active,
  href,
}: {
  label: string;
  options: Array<{ id: T; label: string }>;
  active: T;
  href: (id: T) => string;
}) {
  return (
    <nav className="flex flex-wrap gap-2" aria-label={label}>
      {options.map((option) => (
        <Link
          key={option.id}
          href={href(option.id)}
          aria-current={active === option.id ? "page" : undefined}
          className={`rounded-xl px-4 py-1.5 text-sm font-medium ${
            active === option.id ? "bg-brand-700 text-white" : "bg-brand-100 text-brand-700"
          }`}
        >
          {option.label}
        </Link>
      ))}
    </nav>
  );
}

interface PageProps {
  searchParams: Promise<{ sort?: string; view?: string; page?: string }>;
}

export default async function RestockPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const sort: RestockSort = params.sort === "recent" ? "recent" : "popular";
  const view: RestockView = params.view === "categories" ? "categories" : "list";
  const rows = outOfStockDemand(sort);
  const withDemand = rows.filter((row) => row.score > 0).length;
  const pages = Math.max(1, Math.ceil(rows.length / PER_PAGE));
  const page = Math.min(pages, Math.max(1, Math.floor(Number(params.page)) || 1));
  const pageRows = rows.slice((page - 1) * PER_PAGE, page * PER_PAGE);
  const sortTitle = sort === "recent" ? "Сначала закончившиеся последними" : "Сначала самые востребованные";

  return (
    <div className="neon-dash space-y-6">
      <div>
        <DashboardTabs active="overview" />
        <h1 className="text-xl font-semibold text-brand-900">
          Товары без наличия{" "}
          <span className="tnum text-base font-medium text-brand-400">{rows.length}</span>
        </h1>
        <p className="mt-1 text-sm text-brand-500">
          Спрос есть у {formatNumber(withDemand)} {plural(withDemand, "позиции", "позиций", "позиций")}. Остаток
          вписывается на странице{" "}
          <Link href="/admin/out-of-stock/" className="text-brand-900 underline">
            «Нет в наличии»
          </Link>
          .
        </p>
      </div>

      <div className="flex flex-wrap gap-x-6 gap-y-2">
        <Switch label="Сортировка" options={SORTS} active={sort} href={(id) => restockHref(id, view)} />
        <Switch label="Вид" options={VIEWS} active={view} href={(id) => restockHref(sort, id)} />
      </div>

      {!rows.length ? (
        <Panel title={sortTitle}>
          <Empty>Все товары в наличии</Empty>
        </Panel>
      ) : view === "categories" ? (
        <div className="space-y-3">
          <p className="text-xs text-brand-400">
            {sortTitle} внутри каждого раздела. {NOTE}
          </p>
          {groupByCategory(rows).map((group) => {
            const demand = group.rows.filter((row) => row.score > 0).length;
            return (
              <details key={group.id} open={!group.frames} className="group card overflow-hidden">
                <summary className="flex cursor-pointer list-none items-baseline gap-2 px-4 py-3 select-none hover:bg-brand-50">
                  <span className="inline-block text-brand-400 transition-transform group-open:rotate-90">›</span>
                  <span className="text-sm font-bold text-brand-900">{group.name}</span>
                  <span className="tnum text-sm text-brand-400">{group.rows.length}</span>
                  {demand > 0 && <span className="text-xs text-brand-400">со спросом {formatNumber(demand)}</span>}
                </summary>
                <div className="border-t border-brand-100">
                  <RestockTable rows={group.rows} />
                </div>
              </details>
            );
          })}
        </div>
      ) : (
        <>
          <Panel title={sortTitle} note={NOTE}>
            <RestockTable rows={pageRows} />
          </Panel>

          {pages > 1 && (
            <nav className="flex items-center justify-center gap-2" aria-label="Страницы">
              {page > 1 && (
                <Link href={restockHref(sort, view, page - 1)} className="btn-secondary py-2 text-sm">
                  ← Назад
                </Link>
              )}
              <span className="tnum text-sm text-brand-400">
                {page} из {pages}
              </span>
              {page < pages && (
                <Link href={restockHref(sort, view, page + 1)} className="btn-secondary py-2 text-sm">
                  Вперёд →
                </Link>
              )}
            </nav>
          )}
        </>
      )}
    </div>
  );
}
