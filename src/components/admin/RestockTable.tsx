import type { ReactNode } from "react";

import { RestockTitle } from "@/components/admin/RestockTitle";
import { DataTable, formatNumber } from "@/components/admin/SeoParts";
import type { RestockRow } from "@/lib/dashboard";
import { plural } from "@/lib/format";

function formatSince({ outOfStockSince: since, daysOut: days }: RestockRow) {
  if (!since || days === null) return "—";
  const date = new Date(since).toLocaleDateString("ru-RU", { timeZone: "Europe/Minsk" });
  if (days < 1) return `${date}, сегодня`;
  return `${date}, ${days} ${plural(days, "день", "дня", "дней")} назад`;
}

export function RestockTable({ rows, withSince = false }: { rows: RestockRow[]; withSince?: boolean }) {
  const cells = (row: RestockRow): ReactNode[] => [
    <RestockTitle key={row.key} id={row.id} title={row.title} option={row.option} />,
    ...(withSince ? [<span key="since" className="whitespace-nowrap">{formatSince(row)}</span>] : []),
    row.waiting ? <span className="font-semibold text-red-700">{row.waiting}</span> : "—",
    row.sold || "—",
    row.views ? formatNumber(row.views) : "—",
  ];

  return (
    <>
      <ul className="divide-y divide-brand-50 sm:hidden">
        {rows.map((row) => (
          <li key={row.key} className="px-4 py-2.5 text-sm">
            <RestockTitle id={row.id} title={row.title} option={row.option} />
            <p className="tnum mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-brand-500">
              {withSince && <span>{formatSince(row)}</span>}
              {row.waiting > 0 && <span className="font-semibold text-red-700">ждут {row.waiting}</span>}
              {row.sold > 0 && <span>продано {row.sold}</span>}
              {row.views > 0 && <span>просмотры {formatNumber(row.views)}</span>}
            </p>
          </li>
        ))}
      </ul>
      <div className="hidden sm:block">
        <DataTable
          headers={["Товар", ...(withSince ? ["Закончился"] : []), "Ждут", "Продано", "Просмотры"]}
          rows={rows.map(cells)}
        />
      </div>
    </>
  );
}
