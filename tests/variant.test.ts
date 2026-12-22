import { describe, expect, it } from "vitest";

import { priceRange, resolveVariant, variantKey, type VariantProduct } from "@/lib/variant";

const product: VariantProduct = {
  id: "lampa",
  slug: "lampa",
  price: 100,
  oldPrice: 120,
  inStock: true,
  sku: "1",
  images: [],
  optionGroups: [
    {
      id: "cokol",
      name: "Цоколь",
      values: [
        { id: "h7", label: "H7" },
        { id: "h11", label: "H11", price: 140, sku: "2" },
      ],
    },
    {
      id: "temp",
      name: "Температура",
      values: [
        { id: "5000", label: "5000K" },
        { id: "6000", label: "6000K", priceDelta: 10, inStock: false },
      ],
    },
  ],
};

describe("цена варианта", () => {
  it("берёт цену товара, если у значений своей нет", () => {
    expect(resolveVariant(product, { cokol: "h7", temp: "5000" }).price).toBe(100);
  });

  it("берёт цену значения и прибавляет надбавку", () => {
    const variant = resolveVariant(product, { cokol: "h11", temp: "6000" });
    expect(variant.price).toBe(150);
    expect(variant.sku).toBe("2");
    expect(variant.inStock).toBe(false);
  });

  it("не показывает старую цену ниже текущей", () => {
    expect(resolveVariant(product, { cokol: "h7", temp: "5000" }).oldPrice).toBe(120);
    expect(resolveVariant(product, { cokol: "h11", temp: "5000" }).oldPrice).toBeNull();
  });

  it("считает диапазон по всем комбинациям", () => {
    expect(priceRange(product)).toEqual({ min: 100, max: 150, varies: true });
  });

  it("ключ не зависит от порядка выбора", () => {
    expect(variantKey("a", { x: "1", b: "2" })).toBe(variantKey("a", { b: "2", x: "1" }));
  });
});
