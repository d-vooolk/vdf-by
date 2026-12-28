import { describe, expect, it } from "vitest";

import { parseComposerSettings } from "@/lib/composer";
import { resolveMarket } from "@/lib/market-flags.mjs";

describe("флаг на картинке типа рамки", () => {
  it("по умолчанию берётся из названия товара", () => {
    expect(resolveMarket("", "Рамки Kia Optima 2016-2018 USA")).toBe("us");
    expect(resolveMarket("", "Рамки Kia Sportage 2016-2019 Европа")).toBe("eu");
    expect(resolveMarket("", "Рамки Voyah Dream с 2021 тип 9999LBRH")).toBe("");
  });

  it("выбор в типе важнее названия", () => {
    expect(resolveMarket("cn", "Рамки Kia Optima 2016-2018 USA")).toBe("cn");
    expect(resolveMarket("none", "Рамки Kia Optima 2016-2018 USA")).toBe("");
  });

  it("выбор сохраняется, у старых и неверных настроек — по названию", () => {
    expect(parseComposerSettings({ market: "kr" }).market).toBe("kr");
    expect(parseComposerSettings({ market: "none" }).market).toBe("none");
    expect(parseComposerSettings({}).market).toBe("");
    expect(parseComposerSettings({ market: "xx" }).market).toBe("");
  });
});
