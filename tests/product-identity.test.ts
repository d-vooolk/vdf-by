import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth", () => ({ requireAdmin: async () => undefined }));
vi.mock("@/lib/indexnow", () => ({ pingIndexNow: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, set: () => undefined }) }));

import { saveProductAction } from "@/app/admin/product-actions";
import { getDb } from "@/lib/db";
import { getProductRaw } from "@/lib/product-store";
import { findRedirect } from "@/lib/redirects";
import { seedShop } from "./shop";

const GL = "steklo-mercedes-gl";
const ML = "steklo-mercedes-ml";

const glass = (title: string, slug: string, sku: string) => ({
  id: slug,
  slug,
  categoryId: "test",
  title,
  price: 100,
  inStock: true,
  images: [],
  specs: [],
  optionGroups: [],
  sku,
});

beforeEach(() => {
  seedShop();
  getDb().prepare("DELETE FROM redirects").run();
});

describe("адрес и код товара", () => {
  it("после исправления GL на ML можно создать настоящий GL", async () => {
    expect(await saveProductAction(glass("Стекло GL", GL, "A1"))).toMatchObject({ ok: true, id: GL });
    const fixed = { ...getProductRaw(GL)!, title: "Стекло ML", slug: ML };
    expect(await saveProductAction(fixed, GL)).toMatchObject({ ok: true });
    expect(findRedirect(`/product/${GL}/`)).toBe(`/product/${ML}/`);

    expect(await saveProductAction(glass("Стекло GL", GL, "A2"))).toMatchObject({ ok: true, id: `${GL}-2` });
    expect(getProductRaw(`${GL}-2`)).toMatchObject({ slug: GL, title: "Стекло GL" });
    expect(getProductRaw(GL)).toMatchObject({ slug: ML, title: "Стекло ML" });
    expect(findRedirect(`/product/${GL}/`)).toBeNull();
  });

  it("занятый адрес по-прежнему не даёт создать двойника", async () => {
    await saveProductAction(glass("Стекло GL", GL, "A1"));
    const result = await saveProductAction(glass("Стекло GL", GL, "A2"));
    expect(result.ok).toBe(false);
    expect(result.problems.join()).toContain("уже занят");
  });
});
