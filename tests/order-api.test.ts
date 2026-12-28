import { beforeEach, describe, expect, it, vi } from "vitest";

const jar = new Map<string, string>();

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
    set: (name: string, value: string) => jar.set(name, value),
    delete: (name: string) => jar.delete(name),
  }),
}));

import { POST } from "@/app/api/order/route";
import { getSite } from "@/lib/catalog";
import { getDb } from "@/lib/db";
import { resendOrders } from "@/lib/order-notify";
import { getOrder } from "@/lib/orders";
import { saveSite } from "@/lib/site-store";
import { saveTelegramSettings } from "@/lib/telegram";
import { addCustomer, LAMP, seedShop, stockOf } from "./shop";

const telegram = vi.fn<typeof fetch>();

function telegramWorks(works: boolean): void {
  telegram.mockImplementation(async () =>
    works ? Response.json({ ok: true, result: {} }) : Response.json({ ok: false, error_code: 500, description: "сбой" }),
  );
}

async function send(extra: Record<string, unknown> = {}, qty = 1) {
  const response = await POST(
    new Request("https://vdf.by/api/order/", {
      method: "POST",
      body: JSON.stringify({
        customer: { name: "Тест", phone: "+375 29 123-45-67", phoneDigits: "375291234567" },
        consent: true,
        delivery: { id: "pickup" },
        items: [{ key: LAMP, title: "Лампа", qty, price: 1 }],
        ...extra,
      }),
    }),
  );
  const body = (await response.json()) as { id: number; number: string; total: number; error?: string };
  return { status: response.status, body, order: body.id ? getOrder(body.id) : null };
}

const orderCount = () => (getDb().prepare("SELECT COUNT(*) AS n FROM orders").get() as { n: number }).n;

beforeEach(() => {
  seedShop();
  jar.clear();
  telegram.mockReset();
  telegramWorks(true);
  vi.stubGlobal("fetch", telegram);
  saveTelegramSettings({ enabled: true, token: "1:test", chatId: "1" });
});

describe("цены в заказе", () => {
  it("гость платит розницу, цена из запроса не учитывается", async () => {
    const { order } = await send();
    expect(order).toMatchObject({ total: 100, staff: false, wholesale: false, telegramSent: true });
  });

  it("оптовик платит опт", async () => {
    jar.set("vdf_customer", addCustomer("375290000001", { wholesale: true }).token);
    expect((await send()).order).toMatchObject({ total: 70, wholesale: true, staff: false });
  });

  it("больше остатка заказать нельзя", async () => {
    expect((await send({}, 6)).status).toBe(400);
    expect(stockOf(LAMP)).toBe(5);
  });
});

describe("доставка с ценой по согласованию", () => {
  const delivery = { id: "belarus", city: "Брест", address: "ул. Советская 10" };
  const setCountryDelivery = (priceEstimate?: number) => {
    const site = structuredClone(getSite());
    const country = site.delivery.methods.find((method) => method.id === "belarus")!;
    Object.assign(country, { priceOnRequest: true, priceEstimate });
    expect(saveSite(site).ok).toBe(true);
  };

  it("примерная стоимость входит в заказ с пометкой для менеджера", async () => {
    setCountryDelivery(25);
    const { order } = await send({ delivery, total: 125 });
    expect(order).toMatchObject({ deliveryCost: 25, total: 125 });
    expect(order?.notes).toContainEqual(expect.stringContaining("25 р. предварительно"));
  });

  it("без примерной стоимости доставка в сумму не входит", async () => {
    setCountryDelivery();
    const { order } = await send({ delivery, total: 100 });
    expect(order).toMatchObject({ deliveryCost: 0, total: 100 });
    expect(order?.notes).toContainEqual(expect.stringContaining("стоимость согласовать"));
  });
});

describe("режим продавца", () => {
  beforeEach(() => jar.set("vdf_customer", addCustomer("375290000002", { staff: true, seller: true }).token));

  it("показанный режим важнее cookie из другой вкладки", async () => {
    jar.set("vdf_mode", "retail");
    expect((await send({ sellerMode: "staff" })).order).toMatchObject({ staff: true, total: 70 });
    jar.set("vdf_mode", "staff");
    expect((await send({ sellerMode: "retail" })).order).toMatchObject({ staff: false, total: 100 });
    expect((await send({ sellerMode: "wholesale" })).order).toMatchObject({ staff: false, wholesale: true, total: 70 });
  });

  it("без режима в запросе действует cookie", async () => {
    jar.set("vdf_mode", "retail");
    expect((await send()).order).toMatchObject({ staff: false, total: 100 });
  });

  it("покупка сотрудника без способа доставки оформляется самовывозом", async () => {
    const quick = { quick: true, delivery: undefined };
    const staff = await send({ ...quick, sellerMode: "staff" });
    expect(staff.status).toBe(200);
    expect(staff.order).toMatchObject({ staff: true, deliveryId: "pickup", total: 70 });
    expect((await send({ ...quick, sellerMode: "retail" })).status).toBe(400);
  });

  it("заказ сотрудника не уходит в Telegram", async () => {
    await send({ sellerMode: "staff" });
    expect(telegram).not.toHaveBeenCalled();
  });
});

it("обычный покупатель не может назваться сотрудником", async () => {
  jar.set("vdf_customer", addCustomer("375290000003", {}).token);
  expect((await send({ sellerMode: "staff" })).order).toMatchObject({ staff: false, total: 100 });
});

describe("повторная отправка", () => {
  const requestId = "0123456789abcdef".repeat(2);

  it("возвращает тот же заказ, даже если товар уже закончился", async () => {
    const first = await send({ requestId }, 5);
    const second = await send({ requestId }, 5);
    expect(second.status).toBe(200);
    expect(second.body.number).toBe(first.body.number);
    expect(orderCount()).toBe(1);
    expect(stockOf(LAMP)).toBe(0);
    expect(telegram).toHaveBeenCalledTimes(1);
  });

  it("два одновременных запроса дают один заказ", async () => {
    const [first, second] = await Promise.all([send({ requestId }), send({ requestId })]);
    expect(first.body.number).toBe(second.body.number);
    expect(orderCount()).toBe(1);
    expect(telegram).toHaveBeenCalledTimes(1);
  });

  it("разные запросы дают разные заказы", async () => {
    await send({ requestId });
    await send({ requestId: "f".repeat(32) });
    expect(orderCount()).toBe(2);
  });
});

describe("досылка в Telegram", () => {
  const age = (id: number, ms: number) =>
    getDb().prepare("UPDATE orders SET created_at = ? WHERE id = ?").run(Date.now() - ms, id);

  it("досылает заказ один раз, когда Telegram ожил", async () => {
    telegramWorks(false);
    const { body, order } = await send();
    expect(order?.telegramSent).toBe(false);
    expect((await resendOrders()).failed).toBe(0);
    age(body.id, 5 * 60_000);
    expect(await resendOrders()).toMatchObject({ sent: 0, failed: 1 });
    telegramWorks(true);
    expect(await resendOrders()).toMatchObject({ sent: 1, failed: 0 });
    expect(getOrder(body.id)?.telegramSent).toBe(true);
    expect(await resendOrders()).toMatchObject({ sent: 0, failed: 0 });
  });

  it("не трогает старые, обработанные и заказы сотрудников", async () => {
    telegramWorks(false);
    const old = await send();
    const done = await send();
    const staff = await send();
    age(old.body.id, 72 * 3_600_000);
    age(done.body.id, 5 * 60_000);
    age(staff.body.id, 5 * 60_000);
    getDb().prepare("UPDATE orders SET status = 'done' WHERE id = ?").run(done.body.id);
    getDb().prepare("UPDATE orders SET staff = 1 WHERE id = ?").run(staff.body.id);
    telegramWorks(true);
    expect(await resendOrders()).toMatchObject({ sent: 0, failed: 0 });
  });
});
