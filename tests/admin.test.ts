import { beforeEach, describe, expect, it, vi } from "vitest";

const jar = new Map<string, string>();

vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-real-ip": "10.0.0.1", "user-agent": "test" }),
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
    set: (name: string, value: string) => jar.set(name, value),
    delete: (name: string) => jar.delete(name),
  }),
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`redirect:${url}`);
  },
}));
vi.mock("next/server", () => ({ after: vi.fn() }));

import { addLedgerEntryAction, deleteLedgerEntryAction, updateLedgerEntryAction } from "@/app/admin/accounting-actions";
import { loginAction, type LoginState } from "@/app/admin/auth-actions";
import { saveManagersAction } from "@/app/admin/settings-actions";
import { cashMonth } from "@/lib/accounting";
import { getAdmin } from "@/lib/auth";
import { verifyCode } from "@/lib/customers";
import { getDb } from "@/lib/db";
import { createDebt, listDebts, payDebt } from "@/lib/debts";
import { saveSmsSettings } from "@/lib/sms";
import { addCustomer, seedShop } from "./shop";

const OWNER = "375290000101";
const MANAGER = "375330000102";
const STRANGER = "375290000103";
const START: LoginState = { step: "phone", phone: "", problem: "" };

let messages: Array<{ phone: string; code: string }> = [];

function form(values: Record<string, string>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(values)) data.set(name, value);
  return data;
}

const requestCode = (phone: string) => loginAction(START, form({ intent: "send", phone }));

const enter = (phone: string, code: string, next = "") =>
  loginAction({ step: "code", phone, problem: "" }, form({ intent: "enter", phone, code, next }));

async function signIn(phone: string): Promise<void> {
  getDb().prepare("DELETE FROM sms_codes").run();
  await requestCode(phone);
  await expect(enter(phone, messages.at(-1)?.code ?? "")).rejects.toThrow("redirect:/admin/");
}

beforeEach(() => {
  seedShop();
  jar.clear();
  messages = [];
  process.env.ADMIN_USERS = `${OWNER}:owner:Хозяин, ${MANAGER}:manager:Менеджер`;
  const db = getDb();
  for (const table of ["sessions", "users", "sms_codes", "debt_payments", "debts", "ledger_writeoffs"]) {
    db.prepare(`DELETE FROM ${table}`).run();
  }
  db.prepare("DELETE FROM settings WHERE key = 'admin:users'").run();
  saveSmsSettings({ enabled: true, token: "test" });
  vi.stubGlobal("fetch", async (url: string) => {
    const query = new URL(url).searchParams;
    messages.push({ phone: query.get("phone") ?? "", code: /\d{6}/.exec(query.get("message") ?? "")?.[0] ?? "" });
    return Response.json({ sms_id: 1 });
  });
});

describe("вход по номеру", () => {
  it("пускает по коду из SMS и помнит роль", async () => {
    expect(await requestCode("+375 29 000-01-01")).toEqual({ step: "code", phone: OWNER, problem: "" });
    expect(messages).toHaveLength(1);
    await expect(enter(OWNER, messages[0].code, "/admin/orders/")).rejects.toThrow("redirect:/admin/orders/");
    expect(await getAdmin()).toMatchObject({ phone: OWNER, role: "owner", name: "Хозяин" });
  });

  it("чужому номеру код не отправляет", async () => {
    expect((await requestCode(STRANGER)).problem).toContain("нет доступа");
    expect((await enter(STRANGER, "123456")).problem).toContain("нет доступа");
    expect(messages).toHaveLength(0);
  });

  it("если SMS не ушла или код уже отправлен, поле для кода всё равно открывается", async () => {
    vi.stubGlobal("fetch", async () => Response.json({ error: "нет денег" }));
    expect(await requestCode(OWNER)).toMatchObject({ step: "code", problem: expect.stringContaining("Не удалось") });
    expect(await requestCode(OWNER)).toMatchObject({ step: "code", problem: expect.stringContaining("Повторить") });
  });

  it("код одноразовый и не подбирается", async () => {
    await requestCode(OWNER);
    const { code } = messages[0];
    const wrong = code === "000000" ? "111111" : "000000";
    for (let attempt = 0; attempt < 5; attempt += 1) expect((await enter(OWNER, wrong)).problem).toContain("Неверный");
    expect((await enter(OWNER, code)).problem).toContain("Слишком много");

    await signIn(OWNER);
    expect((await enter(OWNER, messages.at(-1)?.code ?? "")).problem).toContain("ещё раз");
  });

  it("код с витрины не открывает админку, а код админки — кабинет", async () => {
    addCustomer(OWNER, {});
    await requestCode(OWNER);
    const { code } = messages[0];
    expect(verifyCode(OWNER, code).ok).toBe(false);
    getDb().prepare("UPDATE sms_codes SET purpose = 'login'").run();
    expect((await enter(OWNER, code)).problem).toContain("ещё раз");
  });

  it("не уводит на чужой адрес", async () => {
    await requestCode(OWNER);
    await expect(enter(OWNER, messages[0].code, "/admin.evil.com")).rejects.toThrow(/redirect:\/admin\/$/);
  });
});

describe("старые сессии", () => {
  async function passwordSession(): Promise<void> {
    const { createHash } = await import("node:crypto");
    const db = getDb();
    const user = db
      .prepare("INSERT INTO users (login, password_hash, created_at) VALUES ('admin', 'scrypt$old', 1)")
      .run();
    db.prepare("INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, 1, ?)").run(
      createHash("sha256").update("old").digest("hex"),
      user.lastInsertRowid,
      Date.now() + 1e9,
    );
  }

  it("вход по паролю больше не действует и удаляется после первого входа по номеру", async () => {
    await passwordSession();
    jar.set("vdf_admin", "old");
    expect(await getAdmin()).toBeNull();
    await signIn(MANAGER);
    expect(getDb().prepare("SELECT login FROM users").all()).toEqual([{ login: MANAGER }]);
    expect(getDb().prepare("SELECT COUNT(*) AS n FROM sessions").get()).toEqual({ n: 1 });
  });

  it("убранный из списка номер теряет доступ сразу", async () => {
    await signIn(MANAGER);
    expect(await getAdmin()).not.toBeNull();
    process.env.ADMIN_USERS = `${OWNER}:owner:Хозяин`;
    expect(await getAdmin()).toBeNull();
  });
});

describe("список доступа", () => {
  const NEWCOMER = "+375 44 000-01-04";

  it("создатель добавляет менеджера, и тот входит", async () => {
    await signIn(OWNER);
    expect((await saveManagersAction([{ name: "Новый", phone: NEWCOMER }])).ok).toBe(true);
    await signIn("375440000104");
    expect(await getAdmin()).toMatchObject({ name: "Новый", role: "manager" });
  });

  it("убранный менеджер сразу теряет вход, создатель остаётся", async () => {
    await signIn(MANAGER);
    const managerToken = jar.get("vdf_admin") ?? "";
    await signIn(OWNER);
    const ownerToken = jar.get("vdf_admin") ?? "";
    expect((await saveManagersAction([])).ok).toBe(true);
    jar.set("vdf_admin", managerToken);
    expect(await getAdmin()).toBeNull();
    jar.set("vdf_admin", ownerToken);
    expect(await getAdmin()).toMatchObject({ role: "owner" });
  });

  it("менеджер список не меняет", async () => {
    await signIn(MANAGER);
    expect((await saveManagersAction([{ name: "Свой", phone: NEWCOMER }])).problems[0]).toContain("только создатель");
    expect((await requestCode(NEWCOMER)).problem).toContain("нет доступа");
  });

  it("роль из запроса не учитывается, повторы и неполные номера отклоняются", async () => {
    await signIn(OWNER);
    expect((await saveManagersAction([{ name: "А", phone: OWNER }])).ok).toBe(false);
    expect((await saveManagersAction([{ name: "А", phone: "123" }])).ok).toBe(false);
    expect((await saveManagersAction([{ name: "А", phone: NEWCOMER, role: "owner" }])).ok).toBe(true);
    await signIn("375440000104");
    expect(await getAdmin()).toMatchObject({ role: "manager" });
  });
});

describe("расходы в бухгалтерии", () => {
  const today = new Date();
  const date = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  const month = () => cashMonth(today.getFullYear(), today.getMonth() + 1);
  const entry = (kind: "in" | "out", amount: number) => ({ kind, date, description: "Тест", category: "Тест", amount });
  const change = { date, description: "Тест", category: "Тест", amount: 1 };

  it("менеджер добавляет, но не меняет и не удаляет расход", async () => {
    await signIn(MANAGER);
    expect((await addLedgerEntryAction(entry("out", 50))).ok).toBe(true);
    const [expense] = month().expenses;
    expect(expense.person).toBe("Менеджер");
    expect((await updateLedgerEntryAction(expense.id, change)).problems[0]).toContain("только создатель");
    expect((await deleteLedgerEntryAction(expense.id)).problems[0]).toContain("только создатель");
    expect(month().expenseTotal).toBe(50);
  });

  it("создатель меняет и удаляет расход", async () => {
    await signIn(OWNER);
    await addLedgerEntryAction(entry("out", 50));
    const [expense] = month().expenses;
    expect((await updateLedgerEntryAction(expense.id, { ...change, amount: 40 })).ok).toBe(true);
    expect(month().expenseTotal).toBe(40);
    expect((await deleteLedgerEntryAction(expense.id)).ok).toBe(true);
    expect(month().expenses).toHaveLength(0);
  });

  it("приход менеджер правит как раньше", async () => {
    await signIn(MANAGER);
    await addLedgerEntryAction(entry("in", 50));
    const [income] = month().income;
    if (income.source !== "entry") throw new Error("ожидалась запись");
    expect((await updateLedgerEntryAction(income.entry.id, { ...change, amount: 60 })).ok).toBe(true);
    expect((await deleteLedgerEntryAction(income.entry.id)).ok).toBe(true);
  });

  it("менеджер не удаляет расход через связанный приход по долгу", async () => {
    createDebt({ description: "Долг", amount: 100, currency: "USD", direction: "owed_to_us", category: "" });
    expect(payDebt(listDebts(false)[0].id, { amount: 100, currency: "USD", rate: 3 }, "Хозяин")).toEqual([]);
    const [income] = month().income;
    if (income.source !== "entry") throw new Error("ожидалась запись");
    expect(month().expenses).toHaveLength(1);
    await signIn(MANAGER);
    expect((await deleteLedgerEntryAction(income.entry.id)).problems[0]).toContain("только создатель");
    expect(month().expenses).toHaveLength(1);
    await signIn(OWNER);
    expect((await deleteLedgerEntryAction(income.entry.id)).ok).toBe(true);
    expect(month().expenses).toHaveLength(0);
  });
});
