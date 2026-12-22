import { beforeEach, expect, it, vi } from "vitest";

import { forgetOrderRequest, orderBody, parseRequestId } from "@/lib/order-request";

const idOf = (payload: Record<string, unknown>) => (JSON.parse(orderBody(payload)) as { requestId: string }).requestId;

beforeEach(() => {
  const store = new Map<string, string>();
  vi.stubGlobal("sessionStorage", {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, value),
    removeItem: (key: string) => store.delete(key),
  });
  forgetOrderRequest();
});

it("номер запроса сохраняется при повторе и меняется после успеха или правки", () => {
  const first = idOf({ qty: 1 });
  expect(parseRequestId(first)).toBe(first);
  expect(idOf({ qty: 1 })).toBe(first);
  expect(idOf({ qty: 2 })).not.toBe(first);
  const again = idOf({ qty: 1 });
  forgetOrderRequest();
  expect(idOf({ qty: 1 })).not.toBe(again);
});

it("чужой формат номера запроса отбрасывается", () => {
  expect(parseRequestId("x")).toBeNull();
  expect(parseRequestId(5)).toBeNull();
});
