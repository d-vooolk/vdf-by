import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { sendServiceRequestsToCrm } from "@/lib/crm-sync";
import { getDb } from "@/lib/db";
import { createServiceRequest, listServiceRequests } from "@/lib/service";

const create = () =>
  createServiceRequest({
    name: "Иван",
    phone: "+375291234567",
    car: "BMW G30",
    comment: "Когда можно?",
    productId: "steklo",
    productTitle: "Стекло фары",
    productUrl: "/product/steklo/",
    ip: "127.0.0.1",
  });

beforeEach(() => {
  getDb().prepare("DELETE FROM service_requests").run();
  vi.stubEnv("CRM_URL", "http://crm.test/");
  vi.stubEnv("CRM_INTEGRATION_KEY", "key");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("отправляет заявку в CRM один раз даже при одновременных запусках", async () => {
  const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(
    async () => new Response("{}", { status: 201 }),
  );
  vi.stubGlobal("fetch", fetchMock);
  const id = create();
  await Promise.all([sendServiceRequestsToCrm(), sendServiceRequestsToCrm()]);

  expect(fetchMock).toHaveBeenCalledTimes(1);
  const [url, init] = fetchMock.mock.calls[0];
  expect(url).toBe("http://crm.test/api/integrations/vdf/leads");
  expect(JSON.parse(String(init.body))).toEqual({
    requestId: id,
    name: "Иван",
    phone: "+375291234567",
    message: "Товар: Стекло фары\nАвто: BMW G30\nКомментарий: Когда можно?",
    page: "https://vdf.by/product/steklo/",
  });
  expect(listServiceRequests()[0].crmPending).toBe(false);
});

it("оставляет заявку в очереди, если CRM не ответила, и досылает позже", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 502 })));
  create();
  expect(await sendServiceRequestsToCrm()).toEqual({ sent: 0, failed: 1 });
  expect(listServiceRequests()[0].crmPending).toBe(true);

  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 201 })));
  expect(await sendServiceRequestsToCrm()).toEqual({ sent: 1, failed: 0 });
  expect(listServiceRequests()[0].crmPending).toBe(false);
});
