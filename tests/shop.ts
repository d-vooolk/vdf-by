import fs from "node:fs";

import { invalidateCatalog } from "@/lib/catalog";
import { createCustomerSession } from "@/lib/customers";
import { bumpCatalogVersion, getDb } from "@/lib/db";
import type { Product } from "@/lib/schema";

export const LAMP = "test-lampa";
export const GLASS = "test-steklo";
export const GLASS_RIGHT = `${GLASS}|storona:pravoe`;
export const GLASS_LEFT = `${GLASS}|storona:levoe`;
export const GLASS_PAIR = `${GLASS}|storona:para`;

function saveProduct(product: Partial<Product> & { id: string; price: number }): void {
  const full = {
    slug: product.id,
    categoryId: "test",
    title: product.id,
    brand: "",
    oldPrice: null,
    inStock: true,
    images: [],
    description: "",
    specs: [],
    faq: [],
    optionGroups: [],
    sku: product.id,
    weight: 1,
    ...product,
  };
  getDb()
    .prepare(
      `INSERT OR REPLACE INTO products (id, slug, category_id, title, price, in_stock, data, updated_at)
       VALUES (?, ?, 'test', ?, ?, 1, ?, ?)`,
    )
    .run(full.id, full.slug, full.title, full.price, JSON.stringify(full), Date.now());
}

export function seedShop(): void {
  const db = getDb();
  for (const table of ["orders", "product_twins", "products", "customer_sessions", "customers", "rate_hits"]) {
    db.prepare(`DELETE FROM ${table}`).run();
  }
  db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('site', ?)").run(
    fs.readFileSync("data/site.json", "utf8"),
  );
  const columns = db.prepare("PRAGMA table_info(categories)").all() as Array<{
    name: string;
    notnull: number;
    dflt_value: string | null;
    type: string;
  }>;
  const required = columns.filter((column) => column.notnull && column.dflt_value === null && column.name !== "id");
  const known: Record<string, unknown> = {
    slug: "test",
    name: "Тест",
    data: JSON.stringify({ id: "test", slug: "test", name: "Тест" }),
  };
  db.prepare(
    `INSERT OR IGNORE INTO categories (id${required.map((column) => `, ${column.name}`).join("")})
     VALUES ('test'${required.map(() => ", ?").join("")})`,
  ).run(...required.map((column) => known[column.name] ?? (column.type === "TEXT" ? "" : 0)));

  saveProduct({ id: LAMP, price: 100, wholesalePrice: 70, costPrice: 50, stockQty: 5 });
  saveProduct({
    id: GLASS,
    price: 150,
    stockQty: 5,
    optionGroups: [
      {
        id: "storona",
        name: "Сторона",
        values: [
          { id: "pravoe", label: "Правое", price: 150, stockQty: 3 },
          { id: "levoe", label: "Левое", price: 150, stockQty: 2 },
          { id: "para", label: "Пара", price: 280, stockQty: 2 },
        ],
      },
    ],
  });
  bumpCatalogVersion();
  invalidateCatalog();
}

export function addCustomer(phone: string, flags: { staff?: boolean; seller?: boolean; wholesale?: boolean }): {
  id: number;
  token: string;
} {
  const now = Date.now();
  const result = getDb()
    .prepare(
      `INSERT INTO customers (phone, name, consent_at, created_at, staff, seller, wholesale_status)
       VALUES (?, 'Тест Тестов', ?, ?, ?, ?, ?)`,
    )
    .run(phone, now, now, flags.staff ? 1 : 0, flags.seller ? 1 : 0, flags.wholesale ? "approved" : "none");
  const id = Number(result.lastInsertRowid);
  return { id, token: createCustomerSession(id).token };
}

export function stockOf(productId: string, value?: string): number | null | undefined {
  const row = getDb().prepare("SELECT data FROM products WHERE id = ?").get(productId) as { data: string };
  const product = JSON.parse(row.data) as Product;
  return value ? product.optionGroups[0].values.find((entry) => entry.id === value)?.stockQty : product.stockQty;
}
