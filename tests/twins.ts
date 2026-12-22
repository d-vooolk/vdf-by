import { invalidateCatalog } from "@/lib/catalog";
import { bumpCatalogVersion, getDb } from "@/lib/db";

export function linkTwins(productId: string): string {
  const db = getDb();
  const twin = `${productId}-twin`;
  const row = db.prepare("SELECT data FROM products WHERE id = ?").get(productId) as { data: string };
  const data = { ...(JSON.parse(row.data) as object), id: twin, slug: twin };
  db.prepare(
    `INSERT INTO products (id, slug, category_id, title, price, in_stock, data, updated_at)
     SELECT ?, ?, category_id, title, price, in_stock, ?, updated_at FROM products WHERE id = ?`,
  ).run(twin, twin, JSON.stringify(data), productId);
  for (const id of [productId, twin]) {
    db.prepare("INSERT INTO product_twins (product_id, group_id) VALUES (?, 'test')").run(id);
  }
  bumpCatalogVersion();
  invalidateCatalog();
  return twin;
}
