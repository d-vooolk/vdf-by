import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth", () => ({ requireAdmin: async () => undefined }));
vi.mock("@/lib/indexnow", () => ({ pingIndexNow: vi.fn() }));
vi.mock("@/lib/rates", () => ({
  getUsdRate: async () => ({ rate: 3.27, date: "2026-12-30" }),
  getRubRate: async () => ({ rate: 0.0358, date: "2026-12-30" }),
}));

import { overwriteCategoryDefaultAction } from "@/app/admin/category-actions";
import { effectiveDefaults, withMissingSpecs, withSwitchedDefaults } from "@/lib/category-defaults";
import { getCategoryRaw, listCategoriesBrief, saveCategory } from "@/lib/category-store";
import { getDb } from "@/lib/db";
import { getProductRaw } from "@/lib/product-store";
import type { Product } from "@/lib/schema";
import { GLASS, LAMP, seedShop } from "./shop";

const blank = { brand: "", specs: [], optionGroups: [], images: [] } as unknown as Product;

beforeEach(() => {
  seedShop();
  getDb().prepare("DELETE FROM categories WHERE id <> 'test'").run();
  saveCategory({ id: "test", slug: "test", name: "Тест" }, "test");
});

describe("подстановка в новый товар", () => {
  const hella = { brand: "Hella", unit: "шт.", weight: 2, specs: [{ name: "Цоколь", value: "H7" }] };

  it("заполняет пустое, а при смене раздела меняет только нетронутое", () => {
    const filled = withSwitchedDefaults(blank, {}, hella);
    expect(filled).toMatchObject(hella);
    const edited = { ...filled, weight: 5, specs: [...filled.specs, { name: "Цвет", value: "Белый" }] };
    const moved = withSwitchedDefaults(edited, hella, { brand: "Osram" });
    expect(moved).toMatchObject({ brand: "Osram", weight: 5, specs: [{ name: "Цвет", value: "Белый" }] });
    expect(moved.unit).toBeUndefined();
  });

  it("характеристики товара важнее заготовки", () => {
    expect(
      withMissingSpecs([{ name: "цоколь", value: "H4" }], [...hella.specs, { name: "Цвет", value: "" }]),
    ).toEqual([{ name: "цоколь", value: "H4" }, { name: "Цвет", value: "" }]);
  });

  it("подраздел берёт у родителя то, чего не задал сам", () => {
    const categories = [
      { id: "a", parentId: null, defaults: { brand: "Hella", weight: 2 } },
      { id: "b", parentId: "a", defaults: { brand: "Osram" } },
    ];
    expect(effectiveDefaults(categories, "b")).toEqual({ brand: "Osram", weight: 2 });
    expect(effectiveDefaults(categories, "")).toEqual({});
  });
});

describe("переписать у всех", () => {
  it("меняет одно поле у всех товаров и сохраняет настройку", async () => {
    const before = getProductRaw(LAMP)!;
    const result = await overwriteCategoryDefaultAction("test", "brand", " Hella ");
    expect(result).toMatchObject({ ok: true, updated: 2 });
    expect(getProductRaw(LAMP)).toEqual({ ...before, brand: "Hella" });
    expect(getProductRaw(GLASS)?.brand).toBe("Hella");
    expect(listCategoriesBrief()[0].defaults).toEqual({ brand: "Hella" });
  });

  it("вес сторон и пары следует за весом товара", async () => {
    await overwriteCategoryDefaultAction("test", "weight", 3);
    const glass = getProductRaw(GLASS)!;
    expect(glass.weight).toBe(3);
    expect(glass.optionGroups[0].values.map((value) => value.weight)).toEqual([3, 3, 6]);
  });

  it("характеристики обновляет по названию, остальные не трогает", async () => {
    await overwriteCategoryDefaultAction("test", "specs", [{ name: "Цоколь", value: "H7" }, { name: "Цвет", value: "Белый" }]);
    await overwriteCategoryDefaultAction("test", "specs", [{ name: "цоколь", value: "H4" }, { name: "Пусто", value: "" }]);
    expect(getProductRaw(LAMP)?.specs).toEqual([{ name: "Цоколь", value: "H4" }, { name: "Цвет", value: "Белый" }]);
  });

  it.each(["USD", "RUB"])("привязка к %s и возврат в рубли не меняют цены", async (currency) => {
    const before = getProductRaw(LAMP)!;
    await overwriteCategoryDefaultAction("test", "currency", currency);
    const linked = getProductRaw(LAMP)!;
    expect(linked.priceSource?.currency).toBe(currency);
    expect(linked.costSource?.currency).toBe(currency);
    expect([linked.price, linked.wholesalePrice, linked.costPrice]).toEqual([100, 70, 50]);
    const glass = getProductRaw(GLASS)!;
    expect(glass.optionGroups[0].values.map((value) => value.price)).toEqual([150, 150, 300]);
    expect(glass.optionGroups[0].values[2].priceSource?.currency).toBe(currency);
    await overwriteCategoryDefaultAction("test", "currency", "BYN");
    expect(getProductRaw(LAMP)).toEqual(before);
  });

  it("пустое и неизвестное поле отклоняет", async () => {
    expect((await overwriteCategoryDefaultAction("test", "brand", " ")).ok).toBe(false);
    expect((await overwriteCategoryDefaultAction("test", "price" as "brand", "1")).ok).toBe(false);
    expect(getCategoryRaw("test")?.defaults).toBeUndefined();
  });
});
