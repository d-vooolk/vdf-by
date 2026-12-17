import { getDb } from "./db";
import { productViewCounts } from "./product-views";
import type { Product } from "./schema";
import { isPairValue, isSidesGroup, sideValues } from "./side-options";
import type { XlsxRow, XlsxSheet } from "./xlsx";

export const GLASS_CATEGORY_ID = "glasses";
const SALES_DAYS = 365;
const DAY_MS = 24 * 60 * 60 * 1000;

export type GlassSide = "L" | "R" | "U";

export interface GlassOrderLine {
  side: GlassSide;
  code: string | null;
  fallback: string;
  stock: number | null;
}

export interface GlassOrderRow {
  id: string;
  title: string;
  also: string[];
  mark: string;
  image: string | null;
  sold: number;
  views: number;
  lines: GlassOrderLine[];
}

interface ProductRow {
  id: string;
  data: string;
  mark: string | null;
  twin: string | null;
}

function soldPieces(): Map<string, number> {
  const sold = new Map<string, number>();
  const orders = getDb()
    .prepare("SELECT items FROM orders WHERE status != 'cancelled' AND created_at >= ?")
    .all(Date.now() - SALES_DAYS * DAY_MS) as Array<{ items: string }>;
  for (const order of orders) {
    let items: Array<{ key?: string; qty?: number; options?: string }>;
    try {
      items = JSON.parse(order.items);
    } catch {
      continue;
    }
    if (!Array.isArray(items)) continue;
    for (const item of items) {
      const [productId, selection = ""] = String(item?.key ?? "").split("|");
      if (!productId) continue;
      const pair = /:para\b/.test(selection) || isPairValue({ id: "", label: String(item?.options ?? "") });
      const qty = Number(item?.qty) || 0;
      sold.set(productId, (sold.get(productId) ?? 0) + qty * (pair ? 2 : 1));
    }
  }
  return sold;
}

function linesOf(product: Product): GlassOrderLine[] {
  const group = product.optionGroups.find(isSidesGroup);
  const sides = group ? sideValues(group) : null;
  const base = product.sku || product.id;
  if (!sides) {
    return [{ side: "U", code: null, fallback: `${base} ${product.title}`, stock: product.stockQty ?? null }];
  }
  return [
    { side: "L", code: sides.left.supplierCode ?? null, fallback: `${base}-L ${product.title} (левое)`, stock: sides.left.stockQty ?? null },
    { side: "R", code: sides.right.supplierCode ?? null, fallback: `${base}-R ${product.title} (правое)`, stock: sides.right.stockQty ?? null },
  ];
}

export function listGlassOrderRows(): GlassOrderRow[] {
  const rows = getDb()
    .prepare(
      `SELECT p.id, p.data,
              (SELECT k.name FROM product_cars pc
                 JOIN car_generations g ON g.id = pc.generation_id
                 JOIN car_models m ON m.id = g.model_id
                 JOIN car_marks k ON k.id = m.mark_id
                WHERE pc.product_id = p.id
                ORDER BY k.name LIMIT 1) AS mark,
              (SELECT group_id FROM product_twins t WHERE t.product_id = p.id) AS twin
         FROM products p
        WHERE p.category_id = ?`,
    )
    .all(GLASS_CATEGORY_ID) as ProductRow[];

  const sold = soldPieces();
  const views = productViewCounts();
  const groups = new Map<string, Array<{ product: Product; mark: string | null; sold: number; views: number }>>();
  for (const row of rows) {
    const product = JSON.parse(row.data) as Product;
    const key = row.twin ?? `product:${row.id}`;
    groups.set(key, [
      ...(groups.get(key) ?? []),
      { product, mark: row.mark, sold: sold.get(row.id) ?? 0, views: views.get(row.id) ?? 0 },
    ]);
  }

  return [...groups.values()]
    .map((members) => {
      const sorted = [...members].sort((a, b) => b.sold - a.sold || b.views - a.views);
      const main = sorted[0];
      return {
        id: main.product.id,
        title: main.product.title,
        also: sorted.slice(1).map((member) => member.product.title),
        mark: main.mark ?? main.product.brand ?? "Другое",
        image: main.product.images[0] ?? null,
        sold: members.reduce((sum, member) => sum + member.sold, 0),
        views: members.reduce((sum, member) => sum + member.views, 0),
        lines: linesOf(main.product),
      };
    })
    .sort((a, b) => b.sold - a.sold || b.views - a.views || a.title.localeCompare(b.title, "ru"));
}

export type GlassSelection = Record<string, Partial<Record<GlassSide, number>>>;

interface SheetBlock {
  mark: string;
  sortKey: string;
  lines: Array<{ code: string; qty: number }>;
}

const SIDE_ORDER: GlassSide[] = ["L", "R", "U"];

export function glassOrderSheet(selection: GlassSelection): XlsxSheet | null {
  const rows = new Map(listGlassOrderRows().map((row) => [row.id, row]));
  const blocks: SheetBlock[] = [];
  for (const [id, sides] of Object.entries(selection)) {
    const row = rows.get(id);
    if (!row || !sides) continue;
    const lines = SIDE_ORDER.flatMap((side) => {
      const qty = Math.floor(Number(sides[side]) || 0);
      const line = row.lines.find((item) => item.side === side);
      return line && qty > 0 ? [{ code: line.code ?? line.fallback, qty }] : [];
    });
    if (lines.length) blocks.push({ mark: row.mark, sortKey: lines[0].code, lines });
  }
  if (!blocks.length) return null;

  const collator = new Intl.Collator("ru", { numeric: true, sensitivity: "base" });
  blocks.sort((a, b) => collator.compare(a.mark, b.mark) || collator.compare(a.sortKey, b.sortKey));

  const sheetRows: XlsxRow[] = [];
  let firstItemRow = 0;
  let lastItemRow = 0;
  blocks.forEach((block, index) => {
    const newMark = index === 0 || blocks[index - 1].mark !== block.mark;
    if (newMark) {
      if (index > 0) sheetRows.push({ cells: [] });
      sheetRows.push({
        cells:
          index === 0
            ? [
                { value: block.mark, style: "bold" },
                { value: "Price/1pc EXW USD", style: "bold" },
                { value: "Quantity", style: "bold" },
                { value: "Sum", style: "bold" },
              ]
            : [{ value: block.mark, style: "bold" }],
      });
    } else {
      sheetRows.push({ cells: [], height: 6 });
    }
    for (const line of block.lines) {
      const number = sheetRows.length + 1;
      firstItemRow ||= number;
      lastItemRow = number;
      sheetRows.push({
        cells: [
          { value: line.code },
          { style: "money" },
          { value: line.qty },
          { formula: `B${number}*C${number}`, style: "money" },
        ],
      });
    }
  });
  sheetRows[0].cells[5] = { formula: `SUM(D${firstItemRow}:D${lastItemRow})`, style: "boldMoney" };

  return { name: "Price request", columns: [34, 20, 11, 12, 4, 14], rows: sheetRows };
}
