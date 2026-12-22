import { beforeEach, describe, expect, it } from "vitest";

import { invalidateCatalog } from "@/lib/catalog";
import { getDb } from "@/lib/db";
import { createOrder, deleteOrder, setOrderStatus, updateOrderItems, type NewOrder } from "@/lib/orders";
import { linkTwins } from "./twins";
import { GLASS, GLASS_LEFT, GLASS_PAIR, GLASS_RIGHT, LAMP, seedShop, stockOf } from "./shop";

function order(key: string, qty: number): NewOrder {
  return {
    name: "Тест",
    phone: "+375291234567",
    phoneDigits: "375291234567",
    email: "",
    consentAt: 1,
    comment: "",
    deliveryId: "pickup",
    deliveryName: "Самовывоз",
    address: "",
    deliveryCost: 0,
    subtotal: 100 * qty,
    total: 100 * qty,
    currency: "BYN",
    items: [{ key, title: key, options: "", sku: null, qty, price: 100, sum: 100 * qty, url: "" }],
    notes: [],
    ip: "",
    referer: "",
  };
}

beforeEach(seedShop);

describe("остатки", () => {
  it("заказ списывает, отмена возвращает, восстановление списывает снова", () => {
    const { id } = createOrder(order(LAMP, 2));
    expect(stockOf(LAMP)).toBe(3);
    setOrderStatus(id, "cancelled");
    expect(stockOf(LAMP)).toBe(5);
    setOrderStatus(id, "cancelled");
    expect(stockOf(LAMP)).toBe(5);
    setOrderStatus(id, "new");
    expect(stockOf(LAMP)).toBe(3);
  });

  it("удаление возвращает товар один раз", () => {
    const active = createOrder(order(LAMP, 2));
    deleteOrder(active.id);
    expect(stockOf(LAMP)).toBe(5);
    const cancelled = createOrder(order(LAMP, 2));
    setOrderStatus(cancelled.id, "cancelled");
    deleteOrder(cancelled.id);
    expect(stockOf(LAMP)).toBe(5);
  });

  it("пара списывает обе стороны", () => {
    createOrder(order(GLASS_PAIR, 1));
    expect(stockOf(GLASS, "pravoe")).toBe(2);
    expect(stockOf(GLASS, "levoe")).toBe(1);
    expect(stockOf(GLASS, "para")).toBe(1);
  });

  it("проданная сторона делает пару недоступной", () => {
    createOrder(order(GLASS_LEFT, 2));
    expect(stockOf(GLASS, "para")).toBe(0);
    expect(stockOf(GLASS, "pravoe")).toBe(3);
  });

  it("правка заказа пересчитывает остаток и не даёт взять лишнее", () => {
    const { id } = createOrder(order(LAMP, 2));
    invalidateCatalog();
    expect(updateOrderItems(id, [{ key: LAMP, qty: 5 }]).ok).toBe(true);
    expect(stockOf(LAMP)).toBe(0);
    invalidateCatalog();
    expect(updateOrderItems(id, [{ key: LAMP, qty: 6 }]).ok).toBe(false);
    expect(stockOf(LAMP)).toBe(0);
  });

  it("связанные товары делят один склад", () => {
    const twin = linkTwins(GLASS);
    createOrder(order(GLASS_RIGHT, 1));
    expect(stockOf(GLASS, "pravoe")).toBe(2);
    expect(stockOf(twin, "pravoe")).toBe(2);
  });

  it("повтор с тем же номером запроса не создаёт второй заказ", () => {
    const requestId = "a".repeat(32);
    const first = createOrder({ ...order(LAMP, 1), requestId });
    const second = createOrder({ ...order(LAMP, 1), requestId });
    expect(second).toMatchObject({ id: first.id, number: first.number, repeated: true });
    expect(stockOf(LAMP)).toBe(4);
    expect(getDb().prepare("SELECT COUNT(*) AS n FROM orders").get()).toEqual({ n: 1 });
  });
});
