import { beforeEach, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth", () => ({ requireAdmin: async () => undefined }));
vi.mock("@/lib/indexnow", () => ({ pingIndexNow: vi.fn() }));
vi.mock("@/lib/frame-category", () => ({
  isFrameCategory: (id: string) => id === "test",
  frameCategories: () => [{ id: "test", name: "Тест" }],
}));

import { copyFrameTypeAction, saveFrameTypeInfoAction } from "@/app/admin/frame-type-actions";
import { getDb } from "@/lib/db";
import { setFrameMembership } from "@/lib/frame-membership";
import { LAMP, seedShop } from "./shop";

const names = () => getDb().prepare("SELECT type, name FROM frame_types ORDER BY type").all();

beforeEach(async () => {
  seedShop();
  getDb().prepare("DELETE FROM frame_types").run();
  await saveFrameTypeInfoAction("test", null, { type: "110N", name: "Первый" });
  await saveFrameTypeInfoAction("test", null, { type: "200", name: "Второй" });
});

const UNCHANGED = [
  { type: "110N", name: "Первый" },
  { type: "200", name: "Второй" },
];

it.each(["110N", "110n", " 110N "])("не создаёт второй тип с номером «%s»", async (type) => {
  const result = await saveFrameTypeInfoAction("test", null, { type, name: "Дубль" });
  expect(result.ok).toBe(false);
  expect(result.problems.join()).toContain("Тип 110N уже есть");
  expect(names()).toEqual(UNCHANGED);
});

it("не копирует и не переименовывает тип в занятый номер", async () => {
  expect((await copyFrameTypeAction("test", "200", { type: "110n", name: "Копия" })).ok).toBe(false);
  expect((await saveFrameTypeInfoAction("test", "200", { type: "110n", name: "Второй" })).ok).toBe(false);
  expect(names()).toEqual(UNCHANGED);
});

it("номер занят и у типа, который известен только по товарам", async () => {
  setFrameMembership(LAMP, { categoryId: "test", type: "300" });
  expect((await saveFrameTypeInfoAction("test", null, { type: "300", name: "Дубль" })).ok).toBe(false);
  expect(names()).toEqual(UNCHANGED);
});

it("ведущие нули не делают номер новым", async () => {
  await saveFrameTypeInfoAction("test", null, { type: "039", name: "Третий" });
  const short = await saveFrameTypeInfoAction("test", null, { type: "39", name: "Дубль" });
  expect(short.ok).toBe(false);
  expect(short.problems.join()).toContain("Тип 039 уже есть");
  expect((await saveFrameTypeInfoAction("test", null, { type: "0200", name: "Дубль" })).ok).toBe(false);
  expect((await copyFrameTypeAction("test", "200", { type: "39", name: "Копия" })).ok).toBe(false);
  expect((await saveFrameTypeInfoAction("test", "200", { type: "39", name: "Второй" })).ok).toBe(false);
  expect((await saveFrameTypeInfoAction("test", null, { type: "390", name: "Другой" })).ok).toBe(true);
  expect((await saveFrameTypeInfoAction("test", null, { type: "39N", name: "Буква" })).ok).toBe(true);
});

it("у самого типа ведущий ноль можно убрать", async () => {
  await saveFrameTypeInfoAction("test", null, { type: "039", name: "Третий" });
  expect((await saveFrameTypeInfoAction("test", "039", { type: "39", name: "Третий" })).ok).toBe(true);
  expect(names()).toContainEqual({ type: "39", name: "Третий" });
});
