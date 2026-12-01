import { getDb } from "./db";
import { sourceLabel, UNKNOWN_SOURCE_LABEL } from "./order-source";
import type { OrderItem } from "./order-types";
import { productViewCounts } from "./product-views";
import type { OptionValue, Product } from "./schema";
import { sideValues } from "./side-options";
import { countedOptionGroupIndex, stockedByQty } from "./variant";

const DAY_MS = 24 * 60 * 60 * 1000;

export interface CheckStats {
  orders: number;
  average: number;
  previousAverage: number;
  wholesaleOrders: number;
  wholesaleRevenueShare: number;
}

interface CheckRow {
  created_at: number;
  total: number;
  wholesale: number;
}

export function checkStats(days = 30): CheckStats {
  const now = Date.now();
  const rows = getDb()
    .prepare(
      "SELECT created_at, total, wholesale FROM orders WHERE created_at >= ? AND staff = 0 AND status != 'cancelled'",
    )
    .all(now - 2 * days * DAY_MS) as CheckRow[];
  const since = now - days * DAY_MS;
  const current = rows.filter((row) => row.created_at >= since);
  const previous = rows.filter((row) => row.created_at < since);
  const sum = (list: CheckRow[]) => list.reduce((total, row) => total + row.total, 0);
  const average = (list: CheckRow[]) => (list.length ? sum(list) / list.length : 0);
  const wholesale = current.filter((row) => row.wholesale === 1);
  const revenue = sum(current);

  return {
    orders: current.length,
    average: average(current),
    previousAverage: average(previous),
    wholesaleOrders: wholesale.length,
    wholesaleRevenueShare: revenue ? sum(wholesale) / revenue : 0,
  };
}

function optionKeys(itemKey: string): string[] {
  const [productId, ...options] = itemKey.split("|");
  if (!productId) return [];
  return [productId, ...options.map((option) => `${productId}|${option.slice(option.indexOf(":") + 1)}`)];
}

function soldQuantities(days: number): Map<string, number> {
  const rows = getDb()
    .prepare("SELECT items FROM orders WHERE created_at >= ? AND staff = 0 AND status != 'cancelled'")
    .all(Date.now() - days * DAY_MS) as Array<{ items: string }>;
  const sold = new Map<string, number>();
  for (const row of rows) {
    for (const item of JSON.parse(row.items) as OrderItem[]) {
      for (const key of optionKeys(item.key)) sold.set(key, (sold.get(key) ?? 0) + item.qty);
    }
  }
  return sold;
}

function lastOptionSales(): Map<string, number> {
  const rows = getDb()
    .prepare("SELECT created_at, items FROM orders WHERE status != 'cancelled' ORDER BY created_at")
    .all() as Array<{ created_at: number; items: string }>;
  const last = new Map<string, number>();
  for (const row of rows) {
    for (const item of JSON.parse(row.items) as OrderItem[]) {
      for (const key of optionKeys(item.key).slice(1)) last.set(key, row.created_at);
    }
  }
  return last;
}

interface ProductBrief {
  id: string;
  title: string;
  price: number;
}

function productsByStock(inStock: boolean): ProductBrief[] {
  return getDb()
    .prepare("SELECT id, title, price FROM products WHERE in_stock = ?")
    .all(inStock ? 1 : 0) as ProductBrief[];
}

export interface RestockRow extends ProductBrief {
  key: string;
  option: string | null;
  waiting: number;
  sold: number;
  views: number;
  score: number;
  categoryId: string;
  outOfStockSince: number | null;
  daysOut: number | null;
}

export const RESTOCK_SOLD_DAYS = 90;
export const VIEWS_DAYS = 30;

export type RestockSort = "popular" | "recent";

const bySince = (a: RestockRow, b: RestockRow) => (b.outOfStockSince ?? 0) - (a.outOfStockSince ?? 0);

export function outOfStockDemand(sort: RestockSort): RestockRow[] {
  const waiting = new Map(
    (
      getDb()
        .prepare("SELECT product_id AS id, SUM(qty) AS qty FROM waitlist WHERE status = 'waiting' AND product_id IS NOT NULL GROUP BY product_id")
        .all() as Array<{ id: string; qty: number }>
    ).map((row) => [row.id, row.qty]),
  );
  const sold = soldQuantities(RESTOCK_SOLD_DAYS);
  const views = productViewCounts(VIEWS_DAYS);
  const products = getDb()
    .prepare("SELECT id, title, price, in_stock AS inStock, category_id AS categoryId, out_of_stock_since AS since, data FROM products")
    .all() as Array<ProductBrief & { inStock: number; categoryId: string; since: number | null; data: string }>;

  const now = Date.now();
  let lastSales: Map<string, number> | null = null;
  const rows: RestockRow[] = [];
  const push = (product: (typeof products)[number], option: OptionValue | null, soldQty: number, since: number | null) => {
    const row = {
      id: product.id,
      title: product.title,
      price: product.price,
      categoryId: product.categoryId,
      key: option ? `${product.id}|${option.id}` : product.id,
      option: option?.label ?? null,
      waiting: waiting.get(product.id) ?? 0,
      sold: soldQty,
      views: views.get(product.id) ?? 0,
      outOfStockSince: since,
      daysOut: since ? Math.floor((now - since) / DAY_MS) : null,
    };
    rows.push({ ...row, score: row.waiting * 20 + row.sold * 5 + row.views });
  };

  for (const product of products) {
    const optionGroups = (JSON.parse(product.data) as Partial<Product>).optionGroups ?? [];
    const index = countedOptionGroupIndex({ optionGroups });
    if (index === -1) {
      if (!product.inStock) push(product, null, sold.get(product.id) ?? 0, product.since);
      continue;
    }
    const group = optionGroups[index];
    const pair = sideValues(group)?.pair;
    const emptyValues = group.values.filter((value) => value !== pair && !stockedByQty(value.stockQty));
    if (emptyValues.length === 0) continue;
    if (emptyValues.length === group.values.length - (pair ? 1 : 0)) {
      push(product, null, sold.get(product.id) ?? 0, product.since);
      continue;
    }
    const pairSold = pair ? (sold.get(`${product.id}|${pair.id}`) ?? 0) : 0;
    for (const value of emptyValues) {
      const key = `${product.id}|${value.id}`;
      let since = product.inStock ? null : product.since;
      if (since === null) {
        lastSales ??= lastOptionSales();
        const lastSale = Math.max(lastSales.get(key) ?? 0, pair ? (lastSales.get(`${product.id}|${pair.id}`) ?? 0) : 0);
        since = lastSale || null;
      }
      push(product, value, (sold.get(key) ?? 0) + pairSold, since);
    }
  }

  return rows.sort(sort === "recent" ? bySince : (a, b) => b.score - a.score || bySince(a, b));
}

export function restockCandidates(limit = 10): RestockRow[] {
  return outOfStockDemand("popular")
    .filter((row) => row.score > 0)
    .slice(0, limit);
}

export interface ViewedRow extends ProductBrief {
  views: number;
}

export interface ViewedNotBought {
  rows: ViewedRow[];
  viewsPerOrder: number | null;
}

export function viewedNotBought(limit = 10): ViewedNotBought {
  const views = productViewCounts(VIEWS_DAYS);
  const sold = soldQuantities(VIEWS_DAYS);
  const orders = (
    getDb()
      .prepare("SELECT COUNT(*) AS n FROM orders WHERE created_at >= ? AND staff = 0 AND status != 'cancelled'")
      .get(Date.now() - VIEWS_DAYS * DAY_MS) as { n: number }
  ).n;
  const totalViews = [...views.values()].reduce((sum, value) => sum + value, 0);

  const rows = productsByStock(true)
    .filter((product) => !sold.has(product.id))
    .map((product) => ({ ...product, views: views.get(product.id) ?? 0 }))
    .filter((row) => row.views > 0)
    .sort((a, b) => b.views - a.views)
    .slice(0, limit);

  return { rows, viewsPerOrder: orders ? totalViews / orders : null };
}

export interface ServiceStats {
  week: number;
  previousWeek: number;
  open: number;
}

export function serviceStats(): ServiceStats {
  const now = Date.now();
  const row = getDb()
    .prepare(
      `SELECT SUM(created_at >= ?) AS week,
              SUM(created_at >= ? AND created_at < ?) AS previousWeek,
              SUM(done = 0) AS open
         FROM service_requests`,
    )
    .get(now - 7 * DAY_MS, now - 14 * DAY_MS, now - 7 * DAY_MS) as { week: number | null; previousWeek: number | null; open: number | null };
  return { week: row.week ?? 0, previousWeek: row.previousWeek ?? 0, open: row.open ?? 0 };
}

export interface SourceRow {
  name: string;
  orders: number;
  revenue: number;
}

export interface SourceStats {
  rows: SourceRow[];
  unknown: SourceRow | null;
  trackedSince: number | null;
}

export function orderSources(days = 30): SourceStats {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT source, COUNT(*) AS orders, SUM(CASE WHEN status != 'cancelled' THEN total ELSE 0 END) AS revenue
         FROM orders WHERE created_at >= ? AND staff = 0 GROUP BY source`,
    )
    .all(Date.now() - days * DAY_MS) as Array<{ source: string | null; orders: number; revenue: number }>;
  const merged = new Map<string, SourceRow>();
  for (const row of rows) {
    const name = sourceLabel(row.source);
    const entry = merged.get(name) ?? { name, orders: 0, revenue: 0 };
    entry.orders += row.orders;
    entry.revenue += row.revenue;
    merged.set(name, entry);
  }
  const first = db.prepare("SELECT MIN(created_at) AS at FROM orders WHERE source IS NOT NULL").get() as { at: number | null };

  const unknown = merged.get(UNKNOWN_SOURCE_LABEL) ?? null;
  merged.delete(UNKNOWN_SOURCE_LABEL);

  return {
    rows: [...merged.values()].sort((a, b) => b.orders - a.orders || b.revenue - a.revenue),
    unknown,
    trackedSince: first.at,
  };
}
