import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import type { ProductCar } from "./car-types";
import { parseComposerSettings, type ComposerSettings } from "./composer";
import type { MoneySource } from "./currency";
import { bumpCatalogVersion, FRAME_IMAGE_DIR, getDb } from "./db";
import { getCategoryRaw } from "./category-store";
import { frameCategories, isFrameCategory, type FrameCategory } from "./frame-category";
import {
  buildFrameSku,
  findSameFrameType,
  isFrameType,
  normalizeFrameType,
  splitFrameSku,
  takenFrameTypeMessage,
} from "./frame-sku";
import { moneySourceSchema, type Product, type Spec } from "./schema";
import {
  ensureFrameMembership,
  frameMembershipsIn,
  renameFrameMembers,
  setFrameMembership,
} from "./frame-membership";
import { setGroupStock } from "./shared-stock";
import { productSkuBase } from "./sku";
import { deleteProducts, nextSku } from "./product-store";
import { stockedByQty, type StockPositions } from "./variant";

export interface FrameTypeValues {
  costPrice: number | null;
  price: number | null;
  wholesalePrice: number | null;
  weight: number | null;
  stockQty: number | null;
  inStock: boolean;
  priceSource: MoneySource | null;
  costSource: MoneySource | null;
  wholesaleSource: MoneySource | null;
}

export interface FrameTypeProduct {
  id: string;
  slug: string;
  title: string;
  sku: string;
  price: number;
  costPrice: number | null;
  wholesalePrice: number | null;
  weight: number | null;
  stockQty: number | null;
  inStock: boolean;
  priceSource: MoneySource | null;
  costSource: MoneySource | null;
  wholesaleSource: MoneySource | null;
  storageCode: string;
}

export interface FrameTypeGroup {
  type: string;
  name: string;
  storageCode: string;
  storageMixed: boolean;
  brief: string;
  specs: Spec[];
  titleTemplate: string;
  saved: FrameTypeValues | null;
  products: FrameTypeProduct[];
  uniform: boolean;
  hasFrameImage: boolean;
  composer: ComposerSettings | null;
}

export interface FrameTypeInfo {
  type: string;
  name: string;
  storageCode: string;
  brief: string;
  specs: Spec[];
  titleTemplate: string;
}

export const DEFAULT_TITLE_TEMPLATE = "Рамки для замены линз в фарах {марка} {модель} {кузов} {годы}";

export type FrameTypeResult = { ok: true; productIds: string[] } | { ok: false; problems: string[] };

export { frameCategories, isFrameCategory };

interface TypeRow {
  type: string;
  name: string;
  storage_code: string | null;
  brief: string;
  specs: string;
  title_template: string;
  cost_price: number | null;
  price: number | null;
  wholesale_price: number | null;
  weight: number | null;
  stock_qty: number | null;
  in_stock: number;
  price_source: string | null;
  cost_source: string | null;
  wholesale_source: string | null;
  has_frame_image: number;
  composer: string | null;
}

const TYPE_COLUMNS = `type, name, storage_code, brief, specs, title_template, cost_price, price, wholesale_price, weight, stock_qty, in_stock,
  price_source, cost_source, wholesale_source, frame_image_file IS NOT NULL AS has_frame_image, composer`;

const EMPTY_VALUES: FrameTypeValues = {
  costPrice: null,
  price: null,
  wholesalePrice: null,
  weight: null,
  stockQty: null,
  inStock: false,
  priceSource: null,
  costSource: null,
  wholesaleSource: null,
};

function parseSource(raw: string | null): MoneySource | null {
  return raw ? (JSON.parse(raw) as MoneySource) : null;
}

function toValues(row: TypeRow): FrameTypeValues {
  return {
    costPrice: row.cost_price,
    price: row.price,
    wholesalePrice: row.wholesale_price,
    weight: row.weight,
    stockQty: row.stock_qty,
    inStock: stockedByQty(row.stock_qty),
    priceSource: parseSource(row.price_source),
    costSource: parseSource(row.cost_source),
    wholesaleSource: parseSource(row.wholesale_source),
  };
}

function productValues(product: FrameTypeProduct): FrameTypeValues {
  return {
    costPrice: product.costPrice,
    price: product.price > 0 ? product.price : null,
    wholesalePrice: product.wholesalePrice,
    weight: product.weight,
    stockQty: product.stockQty,
    inStock: product.inStock,
    priceSource: product.priceSource,
    costSource: product.costSource,
    wholesaleSource: product.wholesaleSource,
  };
}

function sameValues(a: FrameTypeValues, b: FrameTypeValues): boolean {
  return (
    a.costPrice === b.costPrice &&
    a.price === b.price &&
    a.wholesalePrice === b.wholesalePrice &&
    a.weight === b.weight &&
    a.stockQty === b.stockQty &&
    a.inStock === b.inStock &&
    JSON.stringify([a.priceSource, a.costSource, a.wholesaleSource]) ===
      JSON.stringify([b.priceSource, b.costSource, b.wholesaleSource])
  );
}

function parseSpecs(raw: string): Spec[] {
  try {
    const list = JSON.parse(raw) as unknown;
    return Array.isArray(list) ? cleanSpecs(list) : [];
  } catch {
    return [];
  }
}

function cleanSpecs(list: unknown[]): Spec[] {
  return list
    .map((item) => item as Record<string, unknown>)
    .map((item) => ({
      name: String(item?.name ?? "").trim().slice(0, 100),
      value: String(item?.value ?? "").trim().slice(0, 300),
    }))
    .filter((spec) => spec.name && spec.value)
    .slice(0, 40);
}

function commonValue(products: FrameTypeProduct[], read: (product: FrameTypeProduct) => string): string {
  const values = new Set(products.map(read));
  return values.size === 1 ? [...values][0] : "";
}

function mostCommon<T>(items: T[]): T {
  const counts = new Map<string, { item: T; count: number }>();
  for (const item of items) {
    const key = JSON.stringify(item);
    const entry = counts.get(key) ?? { item, count: 0 };
    entry.count += 1;
    counts.set(key, entry);
  }
  return [...counts.values()].sort((a, b) => b.count - a.count)[0].item;
}

function prevailingValues(products: FrameTypeProduct[]): FrameTypeValues {
  const values = products.map(productValues);
  const pick = <K extends keyof FrameTypeValues>(key: K) => mostCommon(values.map((value) => value[key]));
  const stockQty = pick("stockQty");
  return {
    costPrice: pick("costPrice"),
    price: pick("price"),
    wholesalePrice: pick("wholesalePrice"),
    weight: pick("weight"),
    stockQty,
    inStock: stockedByQty(stockQty),
    priceSource: pick("priceSource"),
    costSource: pick("costSource"),
    wholesaleSource: pick("wholesaleSource"),
  };
}

export function initialFrameValues(group: FrameTypeGroup | null | undefined): FrameTypeValues {
  if (group?.saved) return group.saved;
  return group?.products.length ? prevailingValues(group.products) : EMPTY_VALUES;
}

const PRODUCT_COLUMNS = `p.id, p.slug, p.title, p.price, p.in_stock,
  json_extract(p.data, '$.sku', '$.costPrice', '$.wholesalePrice', '$.stockQty',
    '$.priceSource', '$.costSource', '$.wholesaleSource', '$.storageCode', '$.weight') AS fields`;

interface ProductRow {
  id: string;
  slug: string;
  title: string;
  price: number;
  in_stock: number;
  fields: string;
  type?: string;
}

type ProductFields = [
  string | null,
  number | null,
  number | null,
  number | null,
  MoneySource | null,
  MoneySource | null,
  MoneySource | null,
  string | null,
  number | null,
];

const titleOrder = new Intl.Collator("ru");
const typeOrder = new Intl.Collator("ru", { numeric: true });

function toProduct(row: ProductRow): FrameTypeProduct {
  const [sku, costPrice, wholesalePrice, stockQty, priceSource, costSource, wholesaleSource, storageCode, weight] =
    JSON.parse(row.fields) as ProductFields;
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    sku: sku ?? "",
    price: row.price,
    costPrice,
    wholesalePrice,
    stockQty,
    inStock: row.in_stock === 1,
    priceSource,
    costSource,
    wholesaleSource,
    storageCode: storageCode ?? "",
    weight,
  };
}

function categoryProducts(categoryId: string): FrameTypeProduct[] {
  const rows = getDb()
    .prepare(`SELECT ${PRODUCT_COLUMNS} FROM products p WHERE p.category_id = ?`)
    .all(categoryId) as ProductRow[];
  return rows.map(toProduct);
}

function memberRows(categoryId: string, type?: string): ProductRow[] {
  ensureFrameMembership();
  return getDb()
    .prepare(
      `SELECT ${PRODUCT_COLUMNS}, f.type
         FROM frame_type_products f
         JOIN products p ON p.id = f.product_id AND p.category_id = f.category_id
        WHERE f.category_id = ?${type === undefined ? "" : " AND f.type = ?"}`,
    )
    .all(...(type === undefined ? [categoryId] : [categoryId, type])) as ProductRow[];
}

function buildGroup(type: string, row: TypeRow | undefined, products: FrameTypeProduct[]): FrameTypeGroup {
  const first = products[0] ? productValues(products[0]) : null;
  return {
    type,
    name: row?.name ?? "",
    storageCode: row?.storage_code ?? commonValue(products, (product) => product.storageCode),
    storageMixed: new Set(products.map((product) => product.storageCode)).size > 1,
    brief: row?.brief ?? "",
    specs: row ? parseSpecs(row.specs) : [],
    titleTemplate: row?.title_template || DEFAULT_TITLE_TEMPLATE,
    saved: row ? toValues(row) : null,
    products: products.sort((a, b) => titleOrder.compare(a.title, b.title)),
    uniform: !first || products.every((product) => sameValues(productValues(product), first)),
    hasFrameImage: row?.has_frame_image === 1,
    composer: row?.composer ? parseComposerSettings(JSON.parse(row.composer)) : null,
  };
}

function typeRows(categoryId: string): TypeRow[] {
  return getDb()
    .prepare(`SELECT ${TYPE_COLUMNS} FROM frame_types WHERE category_id = ?`)
    .all(categoryId) as TypeRow[];
}

function typeRow(categoryId: string, type: string): TypeRow | undefined {
  return getDb()
    .prepare(`SELECT ${TYPE_COLUMNS} FROM frame_types WHERE category_id = ? AND type = ?`)
    .get(categoryId, type) as TypeRow | undefined;
}

export interface FrameTypeSummary {
  type: string;
  name: string;
  storageCode: string;
  storageMixed: boolean;
  saved: FrameTypeValues | null;
  productCount: number;
  uniform: boolean;
  stockQty: number | null;
}

interface MemberStatsRow {
  type: string;
  products: number;
  storages: number;
  storage: string;
  variants: number;
}

interface MemberStockRow {
  type: string;
  qty: number | null;
}

const MEMBER_JOIN = `FROM frame_type_products f
  JOIN products p ON p.id = f.product_id AND p.category_id = f.category_id
 WHERE f.category_id = ?`;

function memberStats(categoryId: string): Map<string, MemberStatsRow> {
  ensureFrameMembership();
  const rows = getDb()
    .prepare(
      `SELECT f.type,
              count(*) AS products,
              count(DISTINCT coalesce(json_extract(p.data, '$.storageCode'), '')) AS storages,
              max(coalesce(json_extract(p.data, '$.storageCode'), '')) AS storage,
              count(DISTINCT json_array(
                json_extract(p.data, '$.costPrice'),
                CASE WHEN p.price > 0 THEN p.price END,
                json_extract(p.data, '$.wholesalePrice'),
                json_extract(p.data, '$.stockQty'),
                p.in_stock,
                json_extract(p.data, '$.priceSource'),
                json_extract(p.data, '$.costSource'),
                json_extract(p.data, '$.wholesaleSource'),
                json_extract(p.data, '$.weight')
              )) AS variants
         ${MEMBER_JOIN}
        GROUP BY f.type`,
    )
    .all(categoryId) as MemberStatsRow[];
  return new Map(rows.map((row) => [row.type, row]));
}

function prevailingStock(categoryId: string): Map<string, number | null> {
  const rows = getDb()
    .prepare(
      `SELECT f.type, json_extract(p.data, '$.stockQty') AS qty
         ${MEMBER_JOIN}
        GROUP BY f.type, qty
        ORDER BY f.type, count(*) DESC`,
    )
    .all(categoryId) as MemberStockRow[];
  const stock = new Map<string, number | null>();
  for (const row of rows) if (!stock.has(row.type)) stock.set(row.type, row.qty);
  return stock;
}

export function listFrameTypeSummaries(categoryId: string): FrameTypeSummary[] {
  if (!isFrameCategory(categoryId)) return [];
  const saved = new Map(typeRows(categoryId).map((row) => [row.type, row]));
  const stats = memberStats(categoryId);
  const stock = prevailingStock(categoryId);
  const types = new Set([...saved.keys(), ...stats.keys()]);

  return [...types]
    .sort((a, b) => typeOrder.compare(a, b))
    .map((type) => {
      const row = saved.get(type);
      const member = stats.get(type);
      const values = row ? toValues(row) : null;
      const productCount = member?.products ?? 0;
      return {
        type,
        name: row?.name ?? "",
        storageCode: row?.storage_code ?? (member?.storages === 1 ? member.storage : ""),
        storageMixed: (member?.storages ?? 0) > 1,
        saved: values,
        productCount,
        uniform: (member?.variants ?? 0) <= 1,
        stockQty: values ? values.stockQty : (stock.get(type) ?? null),
      };
    });
}


export function frameTypeStockByCategory(): Map<string, StockPositions> {
  return new Map(
    frameCategories().map((category) => {
      const summaries = listFrameTypeSummaries(category.id);
      return [
        category.id,
        {
          total: summaries.length,
          inStock: summaries.filter((summary) => stockedByQty(summary.stockQty)).length,
        },
      ];
    }),
  );
}

export function getFrameType(categoryId: string, type: string): FrameTypeGroup | null {
  if (!isFrameCategory(categoryId)) return null;
  const row = typeRow(categoryId, type);
  const products = memberRows(categoryId, type).map(toProduct);
  return row || products.length ? buildGroup(type, row, products) : null;
}

export function frameTypeProductsOutside(
  categoryId: string,
  type: string,
): Array<{ id: string; title: string; sku: string; currentType: string }> {
  if (!isFrameCategory(categoryId)) return [];
  const memberships = frameMembershipsIn(categoryId);
  return categoryProducts(categoryId)
    .filter((product) => memberships.get(product.id) !== type)
    .map((product) => ({
      id: product.id,
      title: product.title,
      sku: product.sku,
      currentType: memberships.get(product.id) ?? "",
    }))
    .sort((a, b) => titleOrder.compare(a.title, b.title));
}

export function validFrameTypeValues(input: unknown): FrameTypeValues | string {
  const value = (input ?? {}) as Record<string, unknown>;
  const money = (raw: unknown, name: string): number | null | string => {
    if (raw === null || raw === undefined || raw === "") return null;
    const number = Number(raw);
    return Number.isFinite(number) && number >= 0 ? number : `${name}: нужно число не меньше нуля`;
  };
  const costPrice = money(value.costPrice, "Себестоимость");
  const price = money(value.price, "Цена");
  const wholesalePrice = money(value.wholesalePrice, "Оптовая цена");
  const weightRaw = value.weight;
  const weight =
    weightRaw === null || weightRaw === undefined || weightRaw === "" || Number(weightRaw) === 0
      ? null
      : Number.isFinite(Number(weightRaw)) && Number(weightRaw) > 0
        ? Number(weightRaw)
        : "Вес: нужно число больше нуля";
  const stockRaw = value.stockQty;
  const stockQty =
    stockRaw === null || stockRaw === undefined || stockRaw === ""
      ? null
      : Number.isInteger(Number(stockRaw)) && Number(stockRaw) >= 0
        ? Number(stockRaw)
        : "Остаток: нужно целое число не меньше нуля";
  for (const item of [costPrice, price, wholesalePrice, weight, stockQty]) {
    if (typeof item === "string") return item;
  }
  const source = (raw: unknown): MoneySource | null | string => {
    if (raw === null || raw === undefined) return null;
    const parsed = moneySourceSchema.safeParse(raw);
    return parsed.success ? parsed.data : "Сумма в валюте указана неверно";
  };
  const priceSource = source(value.priceSource);
  const costSource = source(value.costSource);
  const wholesaleSource = source(value.wholesaleSource);
  for (const item of [priceSource, costSource, wholesaleSource]) {
    if (typeof item === "string") return item;
  }
  return {
    costPrice: costPrice as number | null,
    price: price as number | null,
    wholesalePrice: wholesalePrice as number | null,
    weight: weight as number | null,
    stockQty: stockQty as number | null,
    inStock: stockedByQty(stockQty as number | null),
    priceSource: priceSource as MoneySource | null,
    costSource: costSource as MoneySource | null,
    wholesaleSource: wholesaleSource as MoneySource | null,
  };
}

export function validFrameTypeInfo(input: unknown): FrameTypeInfo | string {
  const value = (input ?? {}) as Record<string, unknown>;
  const type = normalizeFrameType(String(value.type ?? ""));
  const name = String(value.name ?? "").trim().slice(0, 200);
  const storageCode = String(value.storageCode ?? "").trim().slice(0, 60);
  const brief = String(value.brief ?? "").trim().slice(0, 4000);
  const specs = Array.isArray(value.specs) ? cleanSpecs(value.specs) : [];
  const titleTemplate = String(value.titleTemplate ?? "").trim().slice(0, 200);
  if (!isFrameType(type)) {
    return "Номер рамки: начинается с цифры, дальше цифры и латинские буквы, до 10 знаков — например 110 или 110N";
  }
  if (titleTemplate && !titleTemplate.includes("{")) {
    return "Шаблон названия: вставьте хотя бы одну подстановку, например {марка} {модель}";
  }
  return { type, name, storageCode, brief, specs, titleTemplate: titleTemplate || DEFAULT_TITLE_TEMPLATE };
}

function writeValues(product: Product, values: FrameTypeValues): Product {
  const next: Product = {
    ...product,
    price: values.price ?? 0,
    inStock: stockedByQty(values.stockQty),
  };
  for (const key of ["priceSource", "costSource", "wholesaleSource"] as const) {
    const source = values[key];
    if (source) next[key] = source;
    else delete next[key];
  }
  if (values.costPrice === null) delete next.costPrice;
  else next.costPrice = values.costPrice;
  if (values.wholesalePrice === null) delete next.wholesalePrice;
  else next.wholesalePrice = values.wholesalePrice;
  if (values.weight === null) delete next.weight;
  else next.weight = values.weight;
  if (values.stockQty === null) delete next.stockQty;
  else next.stockQty = values.stockQty;
  return next;
}

export function applyToProduct(productId: string, values: FrameTypeValues): void {
  const db = getDb();
  const row = db.prepare("SELECT data FROM products WHERE id = ?").get(productId) as
    | { data: string }
    | undefined;
  if (!row) return;
  const next = writeValues(JSON.parse(row.data) as Product, values);
  db.prepare(
    "UPDATE products SET price = ?, in_stock = ?, data = ?, updated_at = ? WHERE id = ?",
  ).run(next.price, next.inStock ? 1 : 0, JSON.stringify(next), Date.now(), productId);
}

function upsertValues(categoryId: string, type: string, values: FrameTypeValues): void {
  getDb()
    .prepare(
      `INSERT INTO frame_types
         (category_id, type, cost_price, price, wholesale_price, weight, stock_qty, in_stock,
          price_source, cost_source, wholesale_source, updated_at)
       VALUES (@categoryId, @type, @costPrice, @price, @wholesalePrice, @weight, @stockQty, @inStock,
          @priceSource, @costSource, @wholesaleSource, @now)
       ON CONFLICT(category_id, type) DO UPDATE SET
         cost_price = excluded.cost_price, price = excluded.price,
         wholesale_price = excluded.wholesale_price, weight = excluded.weight, stock_qty = excluded.stock_qty,
         in_stock = excluded.in_stock, price_source = excluded.price_source,
         cost_source = excluded.cost_source, wholesale_source = excluded.wholesale_source,
         updated_at = excluded.updated_at`,
    )
    .run({
      categoryId,
      type,
      ...values,
      inStock: values.inStock ? 1 : 0,
      priceSource: values.priceSource ? JSON.stringify(values.priceSource) : null,
      costSource: values.costSource ? JSON.stringify(values.costSource) : null,
      wholesaleSource: values.wholesaleSource ? JSON.stringify(values.wholesaleSource) : null,
      now: Date.now(),
    });
}

function ensureTypeRow(categoryId: string, type: string): boolean {
  if (typeRow(categoryId, type)) return false;
  const group = getFrameType(categoryId, type);
  upsertValues(categoryId, type, initialFrameValues(group));
  return true;
}

export function applyFrameType(
  categoryId: string,
  type: string,
  values: FrameTypeValues,
): number {
  const db = getDb();
  const products = getFrameType(categoryId, type)?.products ?? [];

  db.transaction(() => {
    ensureTypeRow(categoryId, type);
    upsertValues(categoryId, type, values);
    for (const product of products) applyToProduct(product.id, values);
  })();

  bumpCatalogVersion();
  return products.length;
}

function takenSkus(exceptIds: Set<string>): Set<string> {
  const rows = getDb()
    .prepare("SELECT id, json_extract(data, '$.sku') AS sku FROM products")
    .all() as Array<{ id: string; sku: string | null }>;
  return new Set(
    rows.filter((row) => row.sku && !exceptIds.has(row.id)).map((row) => row.sku as string),
  );
}

function freshNumber(taken: Set<string>): string {
  let candidate = nextSku();
  while (taken.has(candidate)) candidate = nextSku();
  return candidate;
}

export function newFrameSku(storage: string, type: string): string {
  const taken = takenSkus(new Set());
  let sku = buildFrameSku({ number: freshNumber(taken), storage, type });
  while (taken.has(sku)) sku = buildFrameSku({ number: freshNumber(taken), storage, type });
  return sku;
}

function ownNumber(sku: string, taken: Set<string>): string {
  const { number } = splitFrameSku(sku);
  return /^[0-9A-ZА-ЯЁ]+$/.test(number) ? number : freshNumber(taken);
}

export function rememberVdfArticle(productId: string, sku: string): void {
  if (!sku.trim()) return;
  getDb()
    .prepare("INSERT OR IGNORE INTO vdf_articles (product_id, article) VALUES (?, ?)")
    .run(productId, sku.trim());
}

function writeIdentity(productId: string, sku: string, storageCode?: string): void {
  const db = getDb();
  const row = db.prepare("SELECT data FROM products WHERE id = ?").get(productId) as
    | { data: string }
    | undefined;
  if (!row) return;
  const product = JSON.parse(row.data) as Product;
  const codeChanges = storageCode !== undefined && (product.storageCode ?? "") !== storageCode;
  if (product.sku === sku && !codeChanges) return;
  if (product.sku !== sku) rememberVdfArticle(productId, product.sku ?? "");
  product.sku = sku;
  if (storageCode === "") delete product.storageCode;
  else if (storageCode !== undefined) product.storageCode = storageCode;
  db.prepare("UPDATE products SET data = ?, updated_at = ? WHERE id = ?").run(
    JSON.stringify(product),
    Date.now(),
    productId,
  );
}

function plannedSkus(
  products: Array<{ id: string; sku: string; storageCode: string }>,
  storageCode: string | undefined,
  type: string,
): Map<string, string> {
  const ids = new Set(products.map((product) => product.id));
  const taken = takenSkus(ids);
  const planned = new Map<string, string>();
  const used = new Set<string>();
  for (const product of products) {
    const storage = storageCode ?? product.storageCode;
    let sku = buildFrameSku({
      number: ownNumber(productSkuBase(product.sku, product.storageCode), taken),
      storage,
      type,
    });
    while (taken.has(sku) || used.has(sku)) {
      sku = buildFrameSku({ number: freshNumber(taken), storage, type });
    }
    used.add(sku);
    planned.set(product.id, sku);
  }
  return planned;
}

function allFrameTypes(categoryId: string): string[] {
  const rows = getDb()
    .prepare(
      `SELECT type FROM frame_types WHERE category_id = @categoryId
       UNION SELECT type FROM frame_type_products WHERE category_id = @categoryId`,
    )
    .all({ categoryId }) as Array<{ type: string }>;
  return rows.map((row) => row.type);
}

export function saveFrameTypeInfo(
  categoryId: string,
  previousType: string | null,
  info: FrameTypeInfo,
): FrameTypeResult {
  if (!isFrameCategory(categoryId)) return { ok: false, problems: ["Раздел рамок не найден"] };
  const db = getDb();
  const current = previousType ? getFrameType(categoryId, previousType) : null;
  if (previousType && !current) return { ok: false, problems: [`Типа ${previousType} нет`] };
  const taken = info.type === previousType ? null : findSameFrameType(info.type, allFrameTypes(categoryId), previousType);
  if (taken) return { ok: false, problems: [`${takenFrameTypeMessage(info.type, taken)}. Выберите другой номер`] };

  const products = current?.products ?? [];
  const keepMixedCodes = info.storageCode === "" && Boolean(current?.storageMixed);
  const storageCode = keepMixedCodes ? undefined : info.storageCode;
  const planned = plannedSkus(products, storageCode, info.type);

  db.transaction(() => {
    if (previousType) ensureTypeRow(categoryId, previousType);
    else {
      upsertValues(categoryId, info.type, {
        ...EMPTY_VALUES,
        weight: getCategoryRaw(categoryId)?.defaults?.weight ?? null,
      });
    }
    db.prepare(
      `UPDATE frame_types SET type = ?, name = ?, storage_code = ?, brief = ?, specs = ?,
              title_template = ?, updated_at = ?
        WHERE category_id = ? AND type = ?`,
    ).run(
      info.type,
      info.name,
      storageCode ?? null,
      info.brief,
      JSON.stringify(info.specs),
      info.titleTemplate === DEFAULT_TITLE_TEMPLATE ? "" : info.titleTemplate,
      Date.now(),
      categoryId,
      previousType ?? info.type,
    );
    if (previousType && previousType !== info.type) {
      renameFrameMembers(categoryId, previousType, info.type);
      db.prepare("UPDATE frame_type_cars SET type = ? WHERE category_id = ? AND type = ?").run(
        info.type,
        categoryId,
        previousType,
      );
    }
    for (const [productId, sku] of planned) writeIdentity(productId, sku, storageCode);
  })();

  bumpCatalogVersion();
  return { ok: true, productIds: [...planned.keys()] };
}

export function deleteFrameType(categoryId: string, type: string): FrameTypeResult {
  const group = getFrameType(categoryId, type);
  if (!group) return { ok: false, problems: [`Типа ${type} нет`] };
  const db = getDb();
  db.transaction(() => {
    db.prepare("DELETE FROM frame_type_products WHERE category_id = ? AND type = ?").run(categoryId, type);
    db.prepare("DELETE FROM frame_type_cars WHERE category_id = ? AND type = ?").run(categoryId, type);
    db.prepare("DELETE FROM frame_types WHERE category_id = ? AND type = ?").run(categoryId, type);
  })();
  bumpCatalogVersion();
  return { ok: true, productIds: group.products.map((product) => product.id) };
}

export function copyFrameType(
  categoryId: string,
  sourceType: string,
  info: FrameTypeInfo,
): FrameTypeResult {
  if (!isFrameCategory(categoryId)) return { ok: false, problems: ["Раздел рамок не найден"] };
  const source = getFrameType(categoryId, sourceType);
  if (!source) return { ok: false, problems: [`Типа ${sourceType} нет`] };
  const taken = findSameFrameType(info.type, allFrameTypes(categoryId), null);
  if (taken) return { ok: false, problems: [`${takenFrameTypeMessage(info.type, taken)}. Выберите другой номер`] };
  if (info.name.toLowerCase() === source.name.trim().toLowerCase()) {
    return {
      ok: false,
      problems: [
        source.name
          ? `Измените название типа: у копии оно должно отличаться от «${source.name}»`
          : "Задайте название типа: у копии оно должно отличаться от исходного",
      ],
    };
  }

  const db = getDb();
  db.transaction(() => {
    ensureTypeRow(categoryId, sourceType);
    db.prepare(
      `INSERT INTO frame_types
         (category_id, type, name, storage_code, brief, specs, title_template,
          cost_price, price, wholesale_price, weight, stock_qty, in_stock,
          price_source, cost_source, wholesale_source, frame_image_file, composer, updated_at)
       SELECT category_id, @type, @name, @storageCode, @brief, @specs, @titleTemplate,
              cost_price, price, wholesale_price, weight, stock_qty, in_stock,
              price_source, cost_source, wholesale_source, frame_image_file, composer, @now
         FROM frame_types
        WHERE category_id = @categoryId AND type = @sourceType`,
    ).run({
      categoryId,
      sourceType,
      type: info.type,
      name: info.name,
      storageCode: info.storageCode,
      brief: info.brief,
      specs: JSON.stringify(info.specs),
      titleTemplate: info.titleTemplate === DEFAULT_TITLE_TEMPLATE ? "" : info.titleTemplate,
      now: Date.now(),
    });
    db.prepare(
      `INSERT OR IGNORE INTO frame_type_cars (category_id, type, generation_id)
       SELECT @categoryId, @type, pc.generation_id
         FROM product_cars pc
         JOIN frame_type_products f ON f.product_id = pc.product_id
        WHERE f.category_id = @categoryId AND f.type = @sourceType
       UNION
       SELECT @categoryId, @type, generation_id
         FROM frame_type_cars
        WHERE category_id = @categoryId AND type = @sourceType`,
    ).run({ categoryId, sourceType, type: info.type });
  })();

  bumpCatalogVersion();
  return { ok: true, productIds: [] };
}

export function plannedFrameCars(categoryId: string, type: string): ProductCar[] {
  return getDb()
    .prepare(
      `SELECT k.slug AS markSlug, k.name AS markName,
              m.slug AS modelSlug, m.name AS modelName,
              g.id   AS generationId, g.slug AS generationSlug,
              g.name AS generationName,
              g.year_from AS yearFrom, g.year_to AS yearTo
         FROM frame_type_cars fc
         JOIN car_generations g ON g.id = fc.generation_id
         JOIN car_models      m ON m.id = g.model_id
         JOIN car_marks       k ON k.id = m.mark_id
        WHERE fc.category_id = ? AND fc.type = ?
        ORDER BY k.name, m.name, g.year_from DESC`,
    )
    .all(categoryId, type) as ProductCar[];
}

export function setPlannedFrameCars(categoryId: string, type: string, generationIds: string[]): FrameTypeResult {
  if (!getFrameType(categoryId, type)) return { ok: false, problems: [`Типа ${type} нет`] };
  const db = getDb();
  const insert = db.prepare(
    `INSERT OR IGNORE INTO frame_type_cars (category_id, type, generation_id)
     SELECT ?, ?, id FROM car_generations WHERE id = ?`,
  );
  db.transaction(() => {
    db.prepare("DELETE FROM frame_type_cars WHERE category_id = ? AND type = ?").run(categoryId, type);
    for (const generationId of new Set(generationIds)) insert.run(categoryId, type, generationId);
  })();
  return { ok: true, productIds: [] };
}

function productInCategory(
  categoryId: string,
  productId: string,
): { id: string; sku: string; storageCode: string } | null {
  const row = getDb()
    .prepare(
      `SELECT json_extract(data, '$.sku') AS sku, json_extract(data, '$.storageCode') AS storageCode
         FROM products WHERE id = ? AND category_id = ?`,
    )
    .get(productId, categoryId) as { sku: string | null; storageCode: string | null } | undefined;
  return row ? { id: productId, sku: row.sku ?? "", storageCode: row.storageCode ?? "" } : null;
}

export function addToFrameType(categoryId: string, type: string, productId: string): FrameTypeResult {
  const group = getFrameType(categoryId, type);
  if (!group) return { ok: false, problems: [`Типа ${type} нет`] };
  const product = productInCategory(categoryId, productId);
  if (!product) return { ok: false, problems: ["Товар не найден в разделе рамок"] };

  const planned = plannedSkus([product], group.storageCode || undefined, type);

  const db = getDb();
  db.transaction(() => {
    ensureTypeRow(categoryId, type);
    setFrameMembership(productId, { categoryId, type });
    writeIdentity(productId, planned.get(productId) ?? "", group.storageCode || undefined);
    const row = typeRow(categoryId, type);
    if (row) applyToProduct(productId, toValues(row));
  })();

  bumpCatalogVersion();
  return { ok: true, productIds: [productId] };
}

export function deleteFrameTypeProduct(categoryId: string, type: string, productId: string): FrameTypeResult {
  if (frameMembershipsIn(categoryId).get(productId) !== type) {
    return { ok: false, problems: [`Карточки уже нет в типе ${type} — обновите страницу`] };
  }
  getDb().transaction(() => {
    ensureTypeRow(categoryId, type);
    deleteProducts([productId]);
  })();
  return { ok: true, productIds: [productId] };
}

export function setFrameTypeStock(
  categoryId: string,
  type: string,
  stockQty: number | null,
): FrameTypeResult {
  if (!getFrameType(categoryId, type)) return { ok: false, problems: [`Типа ${type} нет`] };
  ensureTypeRow(categoryId, type);
  const productIds = setGroupStock({ categoryId, type, stockQty }, stockQty);
  bumpCatalogVersion();
  return { ok: true, productIds };
}

export function setFrameTypeStorageCode(
  categoryId: string,
  type: string,
  code: string,
): FrameTypeResult {
  if (!isFrameCategory(categoryId)) return { ok: false, problems: ["Раздел рамок не найден"] };
  const group = getFrameType(categoryId, type);
  if (!group) return { ok: false, problems: [`Типа ${type} нет`] };
  const trimmed = code.trim().slice(0, 60);
  const storageCode = trimmed === "" && group.storageMixed ? undefined : trimmed;
  const planned = plannedSkus(group.products, storageCode, group.type);
  const db = getDb();
  db.transaction(() => {
    ensureTypeRow(categoryId, group.type);
    db.prepare(
      "UPDATE frame_types SET storage_code = ?, updated_at = ? WHERE category_id = ? AND type = ?",
    ).run(storageCode ?? null, Date.now(), categoryId, group.type);
    for (const [productId, sku] of planned) writeIdentity(productId, sku, storageCode);
  })();
  bumpCatalogVersion();
  return { ok: true, productIds: [...planned.keys()] };
}

export function readFrameImage(categoryId: string, type: string): Buffer | null {
  const row = getDb()
    .prepare("SELECT frame_image_file AS file FROM frame_types WHERE category_id = ? AND type = ?")
    .get(categoryId, type) as { file: string | null } | undefined;
  if (!row?.file) return null;
  const file = path.join(FRAME_IMAGE_DIR, path.basename(row.file));
  return fs.existsSync(file) ? fs.readFileSync(file) : null;
}

function storeFrameImage(image: Buffer): string {
  const name = `${crypto.createHash("sha256").update(image).digest("hex")}.img`;
  const file = path.join(FRAME_IMAGE_DIR, name);
  if (!fs.existsSync(file)) {
    fs.mkdirSync(FRAME_IMAGE_DIR, { recursive: true });
    fs.writeFileSync(file, image);
  }
  return name;
}

export function saveFrameComposer(
  categoryId: string,
  type: string,
  image: Buffer,
  settings: ComposerSettings,
): void {
  ensureTypeRow(categoryId, type);
  getDb()
    .prepare(
      `UPDATE frame_types SET frame_image_file = ?, composer = ?, updated_at = ?
        WHERE category_id = ? AND type = ?`,
    )
    .run(storeFrameImage(image), JSON.stringify(settings), Date.now(), categoryId, type);
}

export function frameComposerSettings(categoryId: string, type: string): ComposerSettings | null {
  const raw = typeRow(categoryId, type)?.composer;
  return raw ? parseComposerSettings(JSON.parse(raw)) : null;
}

export function defaultFrameCategory(categories: FrameCategory[]): string {
  return categories[0]?.id ?? "";
}
