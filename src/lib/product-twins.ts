import crypto from "node:crypto";

import { bumpCatalogVersion, getDb } from "./db";
import type { OptionGroup, OptionValue, Product } from "./schema";
import { buildProductSku, productSkuBase } from "./sku";
import { applyOptionStock } from "./variant";

export interface TwinBrief {
  id: string;
  title: string;
  slug: string;
  cars: string;
}

const SHARED_FIELDS = [
  "brand",
  "price",
  "oldPrice",
  "priceSource",
  "wholesalePrice",
  "wholesaleSource",
  "costPrice",
  "costSource",
  "weight",
  "unit",
  "badge",
  "specs",
  "videos",
  "stockQty",
  "inStock",
] as const satisfies ReadonlyArray<keyof Product>;

export function twinGroupOf(productId: string): string | null {
  const row = getDb().prepare("SELECT group_id FROM product_twins WHERE product_id = ?").get(productId) as
    | { group_id: string }
    | undefined;
  return row?.group_id ?? null;
}

export function twinIdsOf(productId: string): string[] {
  const group = twinGroupOf(productId);
  if (!group) return [];
  return (
    getDb()
      .prepare("SELECT product_id FROM product_twins WHERE group_id = ? AND product_id != ? ORDER BY product_id")
      .all(group, productId) as Array<{ product_id: string }>
  ).map((row) => row.product_id);
}

export function listTwins(productId: string): TwinBrief[] {
  const ids = twinIdsOf(productId);
  if (!ids.length) return [];
  const rows = getDb()
    .prepare(
      `SELECT p.id, p.title, p.slug,
              (SELECT group_concat(DISTINCT k.name || ' ' || m.name || ' ' || g.name)
                 FROM product_cars pc
                 JOIN car_generations g ON g.id = pc.generation_id
                 JOIN car_models m ON m.id = g.model_id
                 JOIN car_marks k ON k.id = m.mark_id
                WHERE pc.product_id = p.id) AS cars
         FROM products p
        WHERE p.id IN (${ids.map(() => "?").join(",")})
        ORDER BY p.title`,
    )
    .all(...ids) as Array<{ id: string; title: string; slug: string; cars: string | null }>;
  return rows.map((row) => ({ ...row, cars: (row.cars ?? "").replaceAll(",", ", ") }));
}

export function linkTwins(productIds: string[]): void {
  const ids = [...new Set(productIds)];
  if (ids.length < 2) return;
  const db = getDb();
  const existing = ids.map(twinGroupOf).find((group): group is string => Boolean(group));
  const group = existing ?? crypto.randomUUID();
  const write = db.prepare(
    `INSERT INTO product_twins (product_id, group_id) VALUES (?, ?)
     ON CONFLICT(product_id) DO UPDATE SET group_id = excluded.group_id`,
  );
  const merge = db.prepare("UPDATE product_twins SET group_id = ? WHERE group_id = ?");
  db.transaction(() => {
    for (const id of ids) {
      const previous = twinGroupOf(id);
      if (previous && previous !== group) merge.run(group, previous);
      write.run(id, group);
    }
  })();
}

export function unlinkTwin(productId: string): void {
  const db = getDb();
  const group = twinGroupOf(productId);
  if (!group) return;
  db.transaction(() => {
    db.prepare("DELETE FROM product_twins WHERE product_id = ?").run(productId);
    const { n } = db.prepare("SELECT COUNT(*) AS n FROM product_twins WHERE group_id = ?").get(group) as { n: number };
    if (n < 2) db.prepare("DELETE FROM product_twins WHERE group_id = ?").run(group);
  })();
}

function rebasedSku(sku: string | undefined, fromBase: string | undefined, toBase: string | undefined): string | undefined {
  if (!sku || !fromBase || !toBase || !sku.startsWith(fromBase)) return undefined;
  return toBase + sku.slice(fromBase.length);
}

function mergedValue(value: OptionValue, own: OptionValue | undefined, source: Product, target: Product): OptionValue {
  const next: OptionValue = { ...value };
  const sku = own?.sku ?? rebasedSku(value.sku, source.sku, target.sku);
  if (sku) next.sku = sku;
  else delete next.sku;
  return next;
}

function mergedGroups(source: Product, target: Product): OptionGroup[] {
  return source.optionGroups.map((group) => {
    const own = target.optionGroups.find((item) => item.id === group.id);
    return {
      ...group,
      values: group.values.map((value) =>
        mergedValue(value, own?.values.find((item) => item.id === value.id), source, target),
      ),
    };
  });
}

export function withSharedFields(source: Product, target: Product): Product {
  const next: Record<string, unknown> = { ...target };
  for (const field of SHARED_FIELDS) {
    if (source[field] === undefined) delete next[field];
    else next[field] = source[field];
  }
  const storageCode = source.storageCode;
  const sku = buildProductSku(productSkuBase(target.sku, target.storageCode), storageCode);
  if (storageCode) next.storageCode = storageCode;
  else delete next.storageCode;
  if (sku) next.sku = sku;
  const result = next as Product;
  result.optionGroups = mergedGroups(source, result);
  return result;
}

function stockOf(group: OptionGroup | undefined, valueId: string): OptionValue | undefined {
  return group?.values.find((value) => value.id === valueId);
}

function withStockOf(source: Product, target: Product): Product {
  const next: Product = {
    ...target,
    inStock: source.inStock,
    optionGroups: target.optionGroups.map((group) => {
      const from = source.optionGroups.find((item) => item.id === group.id);
      return {
        ...group,
        values: group.values.map((value) => {
          const match = stockOf(from, value.id);
          const copy: OptionValue = { ...value };
          if (match?.stockQty === undefined) delete copy.stockQty;
          else copy.stockQty = match.stockQty;
          if (match?.inStock === undefined) delete copy.inStock;
          else copy.inStock = match.inStock;
          return copy;
        }),
      };
    }),
  };
  if (source.stockQty === undefined || source.stockQty === null) delete next.stockQty;
  else next.stockQty = source.stockQty;
  return applyOptionStock(next);
}

export function syncTwinStock(sourceId: string): string[] {
  const twins = twinIdsOf(sourceId);
  if (!twins.length) return [];
  const db = getDb();
  const read = db.prepare("SELECT data FROM products WHERE id = ?");
  const sourceRow = read.get(sourceId) as { data: string } | undefined;
  if (!sourceRow) return [];
  const source = JSON.parse(sourceRow.data) as Product;
  const write = db.prepare("UPDATE products SET in_stock = ?, data = ?, updated_at = ? WHERE id = ?");
  const now = Date.now();
  const changed: string[] = [];
  db.transaction(() => {
    for (const id of twins) {
      const row = read.get(id) as { data: string } | undefined;
      if (!row) continue;
      const product = withStockOf(source, JSON.parse(row.data) as Product);
      const data = JSON.stringify(product);
      if (data === row.data) continue;
      write.run(product.inStock ? 1 : 0, data, now, id);
      changed.push(id);
    }
  })();
  if (changed.length) bumpCatalogVersion();
  return changed;
}
