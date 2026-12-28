import { beforeEach, expect, it, vi } from "vitest";

const { revalidatePath } = vi.hoisted(() => ({ revalidatePath: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath }));
vi.mock("@/lib/auth", () => ({ requireAdmin: async () => undefined }));
vi.mock("@/lib/indexnow", () => ({ pingIndexNow: vi.fn() }));
vi.mock("@/lib/frame-category", () => ({
  isFrameCategory: (id: string) => id === "test",
  frameCategories: () => [{ id: "test", name: "Тест" }],
}));

import { deleteFrameTypeProductAction } from "@/app/admin/frame-type-actions";
import { getDb } from "@/lib/db";
import { frameMembers, setFrameMembership } from "@/lib/frame-membership";
import { GLASS, LAMP, seedShop } from "./shop";

const exists = (id: string) => Boolean(getDb().prepare("SELECT 1 FROM products WHERE id = ?").get(id));
const typeSaved = (type: string) =>
  Boolean(getDb().prepare("SELECT 1 FROM frame_types WHERE category_id = 'test' AND type = ?").get(type));

beforeEach(() => {
  seedShop();
  getDb().prepare("DELETE FROM frame_types").run();
  revalidatePath.mockReset();
  setFrameMembership(LAMP, { categoryId: "test", type: "9999LBRH" });
});

it("удаляет карточку с сайта вместе с удалением из типа, а сам тип оставляет", async () => {
  expect((await deleteFrameTypeProductAction("test", "9999LBRH", LAMP)).ok).toBe(true);
  expect(exists(LAMP)).toBe(false);
  expect(exists(GLASS)).toBe(true);
  expect(frameMembers("test", "9999LBRH")).toEqual([]);
  expect(typeSaved("9999LBRH")).toBe(true);
  expect(revalidatePath).toHaveBeenCalledWith(`/product/${LAMP}`);
});

it("не удаляет карточку, которая уже в другом типе или без типа", async () => {
  expect((await deleteFrameTypeProductAction("test", "110", LAMP)).ok).toBe(false);
  expect((await deleteFrameTypeProductAction("test", "9999LBRH", GLASS)).ok).toBe(false);
  expect(exists(LAMP)).toBe(true);
  expect(exists(GLASS)).toBe(true);
});
