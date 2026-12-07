import { cookies } from "next/headers";
import Link from "next/link";

import { OrderBoard, type BoardOrder, type ClosedTotals } from "@/components/admin/OrderBoard";
import { OrdersViewSwitch } from "@/components/admin/OrdersViewSwitch";
import { MoneyStatusBadge } from "@/components/admin/MoneyStatusBadge";
import { OrderBulk, OrderCheckbox } from "@/components/admin/OrderBulk";
import { OrderStatusBadge } from "@/components/admin/OrderStatusBadge";
import { moneyStatuses } from "@/lib/accounting";
import { getSite } from "@/lib/catalog";
import { formatPrice } from "@/lib/format";
import { ORDERS_VIEW_COOKIE, parseOrdersView } from "@/lib/admin-prefs";
import { OrderStatusIcon } from "@/components/admin/OrderStatusIcon";
import { orderStatusesFor, type Order, type OrderStatus } from "@/lib/order-types";
import { listOrders, orderStatusCounts } from "@/lib/orders";
import { smsConfigured } from "@/lib/sms";

export const metadata = { title: "Заказы" };

const PER_PAGE = 40;
const BOARD_COLUMN_LIMIT = 200;
const BOARD_DONE_LIMIT = 60;

function boardOrder(order: Order): BoardOrder {
  return {
    id: order.id,
    number: order.number,
    status: order.status,
    name: order.name,
    phone: order.phone,
    total: order.total,
    createdAt: order.createdAt,
    itemsCount: order.items.length,
    deliveryName: order.deliveryName,
    needsCheck: order.notes.length > 0,
    notSent: !order.telegramSent && !order.staff,
    readySmsSent: order.readySmsAt !== null,
  };
}

function loadBoard(staff: boolean, query: string): { orders: BoardOrder[]; closedTotals: ClosedTotals } {
  const closed = (id: string) => id === "done" || id === "cancelled";
  const orders = orderStatusesFor(staff).flatMap((entry) =>
    listOrders({
      status: entry.id,
      query,
      staff,
      limit: closed(entry.id) ? BOARD_DONE_LIMIT : BOARD_COLUMN_LIMIT,
    }).rows.map(boardOrder),
  );
  const closedTotals = {
    done: listOrders({ status: "done", query, staff, limit: 0 }).total,
    cancelled: listOrders({ status: "cancelled", query, staff, limit: 0 }).total,
  };
  return { orders, closedTotals };
}

const STATUS_TONES: Record<OrderStatus, string> = {
  new: "neon-amber",
  called: "neon-violet",
  ready: "neon-cyan",
  shipped: "neon-sky",
  done: "neon-lime",
  cancelled: "neon-pink",
};

interface PageProps {
  searchParams: Promise<{ kind?: string; status?: string; q?: string; page?: string }>;
}

export default async function OrdersPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const page = Math.max(1, Number(params.page) || 1);
  const query = params.q ?? "";
  const status = params.status ?? (query ? "" : "new");
  const staff = params.kind === "staff";
  const view = parseOrdersView((await cookies()).get(ORDERS_VIEW_COOKIE)?.value);
  const board = view === "board" ? loadBoard(staff, query) : null;

  const site = getSite();
  const counts = orderStatusCounts(staff);
  const newCounts = {
    regular: orderStatusCounts(false).new ?? 0,
    staff: orderStatusCounts(true).new ?? 0,
  };
  const { rows, total } = listOrders({
    status: status || undefined,
    query,
    staff,
    limit: PER_PAGE,
    offset: (page - 1) * PER_PAGE,
  });

  const pages = Math.max(1, Math.ceil(total / PER_PAGE));
  const money = moneyStatuses(staff ? rows.map((order) => order.id) : []);

  const kindTab = (kind: "regular" | "staff", label: string) => {
    const active = staff === (kind === "staff");
    const count = newCounts[kind];
    return (
      <Link
        key={kind}
        href={`/admin/orders/${kind === "staff" ? "?kind=staff" : ""}`}
        aria-current={active ? "page" : undefined}
        className={`flex items-center gap-2 rounded-xl px-4 py-1.5 text-sm font-medium ${
          active ? "bg-brand-700 text-white" : "bg-brand-100 text-brand-700"
        }`}
      >
        {label}
        {count > 0 && (
          <span
            className={`badge tnum ${active ? "bg-white text-brand-800" : "bg-amber-400 text-amber-950"}`}
            title="Новые заказы"
          >
            {count}
          </span>
        )}
      </Link>
    );
  };

  const statuses = orderStatusesFor(staff);
  const tileSpan = (index: number) =>
    statuses.length === 2 ? "col-span-3" : statuses.length === 5 && index >= 3 ? "col-span-3" : "col-span-2";

  const tab = (id: OrderStatus, label: string, index: number, count?: number) => {
    const active = status === id;
    const search = new URLSearchParams();
    if (staff) search.set("kind", "staff");
    search.set("status", id);

    return (
      <Link
        key={id}
        href={`/admin/orders/?${search}`}
        aria-current={active ? "page" : undefined}
        className={`neon-tab ${STATUS_TONES[id]} ${active ? "is-active" : ""} ${tileSpan(index)}`}
      >
        <span className="flex items-center justify-between gap-2">
          <span className="neon-icon">
            <OrderStatusIcon status={id} />
          </span>
          <span className="tnum text-lg leading-none font-extrabold text-brand-900 sm:hidden">{count ?? 0}</span>
        </span>
        <span className="status-tile-label">{label}</span>
        {count !== undefined && count > 0 && <span className="tnum text-xs opacity-70 max-sm:hidden">{count}</span>}
      </Link>
    );
  };

  const orderList = (
    <div className="card divide-y divide-brand-100 overflow-hidden">
      {rows.map((order) => (
        <div key={order.id} className="flex items-center gap-3 pl-4 hover:bg-brand-50">
          {staff && <OrderCheckbox id={order.id} />}
          <Link
            href={`/admin/orders/${order.id}/`}
            prefetch={false}
            className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1 py-3 pr-4"
          >
            <span className="tnum w-16 shrink-0 text-xs text-brand-300">
              №{order.number}
            </span>
            {!(staff && order.status === "new") && <OrderStatusBadge status={order.status} />}

            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-brand-900">
                {order.name}{" "}
                <span className="tnum font-normal text-brand-400">
                  {order.phone}
                </span>
              </span>
              <span className="block truncate text-xs text-brand-400">
                {formatDate(order.createdAt)} · {order.items.length} поз. ·{" "}
                {order.deliveryName || "доставка не указана"}
              </span>
            </span>

            {staff && (order.status === "done" || money.get(order.id) !== "awaiting") && (
              <MoneyStatusBadge status={money.get(order.id) ?? "awaiting"} />
            )}
            {order.notes.length > 0 && !staff && (
              <span
                className="badge order-status order-status-new"
                title={order.notes.join("; ")}
              >
                проверить
              </span>
            )}
            {!order.telegramSent && !order.staff && (
              <span
                className="badge bg-brand-100 text-brand-500"
                title="Не ушёл в Telegram — заказ сохранён только здесь"
              >
                не отправлен
              </span>
            )}

            <span className="tnum shrink-0 text-sm font-semibold text-brand-900">
              {formatPrice(order.total, site.currencySymbol)}
            </span>
          </Link>
        </div>
      ))}
    </div>
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold text-brand-900">
          Заказы{" "}
          {!board && <span className="tnum text-base font-medium text-brand-400">{total}</span>}
        </h1>
        <OrdersViewSwitch view={view} />
      </div>

      <nav className="flex flex-wrap gap-2" aria-label="Вид заказов">
        {kindTab("regular", "Обычные заказы")}
        {kindTab("staff", "Заказы сотрудников")}
      </nav>

      {!board && (
        <div className="status-tiles grid grid-cols-6 gap-2 sm:flex sm:flex-wrap">
          {statuses.map((entry, index) => tab(entry.id, entry.name, index, counts[entry.id]))}
        </div>
      )}

      {!staff && (
        <form method="get" className="flex flex-wrap gap-2">
          <input
            name="q"
            type="search"
            defaultValue={query}
            placeholder="Телефон, имя или адрес — по всем заказам"
            className="field max-w-72 py-2 text-sm"
          />
          <button type="submit" className="btn-secondary py-2 text-sm">
            Найти
          </button>
          {query && (
            <Link href={pageLink(1, staff, "", "")} className="btn-ghost py-2 text-sm">
              Сбросить
            </Link>
          )}
        </form>
      )}

      {board ? (
        <OrderBoard orders={board.orders} closedTotals={board.closedTotals} staff={staff} currencySymbol={site.currencySymbol} smsReady={smsConfigured()} />
      ) : rows.length === 0 ? (
        <p className="card p-10 text-center text-sm text-brand-400">
          {query || status ? "Ничего не нашлось." : staff ? "Заказов сотрудников пока нет." : "Заказов пока нет."}
        </p>
      ) : staff ? (
        <OrderBulk ids={rows.map((order) => order.id)}>{orderList}</OrderBulk>
      ) : (
        orderList
      )}

      {!board && pages > 1 && (
        <nav className="flex items-center justify-center gap-2" aria-label="Страницы">
          {page > 1 && (
            <Link
              href={pageLink(page - 1, staff, status, query)}
              className="btn-secondary py-2 text-sm"
            >
              ← Назад
            </Link>
          )}
          <span className="tnum text-sm text-brand-400">
            {page} из {pages}
          </span>
          {page < pages && (
            <Link
              href={pageLink(page + 1, staff, status, query)}
              className="btn-secondary py-2 text-sm"
            >
              Вперёд →
            </Link>
          )}
        </nav>
      )}
    </div>
  );
}

function pageLink(page: number, staff: boolean, status: string, query: string): string {
  const search = new URLSearchParams();
  if (staff) search.set("kind", "staff");
  if (status) search.set("status", status);
  if (query) search.set("q", query);
  if (page > 1) search.set("page", String(page));
  const text = search.toString();
  return `/admin/orders/${text ? `?${text}` : ""}`;
}

/** Дата в привычном виде. Часовой пояс — сервера, он же минский. */
function formatDate(timestamp: number): string {
  return new Date(timestamp).toLocaleString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}
