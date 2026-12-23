import { beforeAll, describe, expect, it } from "vitest";

import { nearestCarPage } from "@/lib/car-fallback";
import { bumpCatalogVersion, getDb } from "@/lib/db";
import { invalidateCatalog } from "@/lib/catalog";

import { GLASS, seedShop } from "./shop";

function insert(table: string, row: Record<string, unknown>): void {
  const columns = getDb().prepare(`PRAGMA table_info(${table})`).all() as Array<{
    name: string;
    type: string;
    notnull: number;
    dflt_value: string | null;
  }>;
  const full = Object.fromEntries(
    columns
      .filter((column) => column.name in row || (column.notnull && column.dflt_value === null))
      .map((column) => [column.name, row[column.name] ?? (column.type === "TEXT" ? "" : 0)]),
  );
  const names = Object.keys(full);
  getDb()
    .prepare(`INSERT INTO ${table} (${names.join(", ")}) VALUES (${names.map(() => "?").join(", ")})`)
    .run(...Object.values(full));
}

describe("ближайшая страница автомобиля вместо 404", () => {
  beforeAll(() => {
    seedShop();
    const db = getDb();
    db.prepare("UPDATE categories SET data = json_set(data, '$.carFitment', json('true')) WHERE id = 'test'").run();
    insert("car_marks", { id: "NISSAN", slug: "nissan", name: "Nissan" });
    for (const [id, slug] of [["QASHQAI", "qashqai"], ["ROGUE", "rogue"]]) {
      insert("car_models", { id, mark_id: "NISSAN", slug, name: slug });
    }
    for (const [id, slug, model] of [["Q2", "ii", "QASHQAI"], ["Q3", "iii", "QASHQAI"], ["R2", "ii", "ROGUE"]]) {
      insert("car_generations", { id, model_id: model, slug, name: slug });
    }
    insert("product_cars", { product_id: GLASS, generation_id: "Q2" });
    bumpCatalogVersion();
    invalidateCatalog();
  });

  it("поколение без товаров ведёт на модель", () => {
    expect(nearestCarPage({ mark: "nissan", model: "qashqai", generation: "iii" })).toBe("/podbor/nissan/qashqai/");
  });

  it("модель без товаров ведёт на марку", () => {
    expect(nearestCarPage({ mark: "nissan", model: "rogue" })).toBe("/podbor/nissan/");
    expect(nearestCarPage({ mark: "nissan", model: "rogue", generation: "ii" })).toBe("/podbor/nissan/");
  });

  it("выдуманный адрес остаётся 404", () => {
    expect(nearestCarPage({ mark: "nissan", model: "qashqai", generation: "xx" })).toBeNull();
    expect(nearestCarPage({ mark: "nissan", model: "xx" })).toBeNull();
    expect(nearestCarPage({ mark: "xx", model: "qashqai" })).toBeNull();
  });
});
