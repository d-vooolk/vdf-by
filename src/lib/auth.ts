import crypto from "node:crypto";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";

import { adminPeople, findAdminPerson, saveAdminPeople, type AdminPerson, type AdminRole } from "./admin-access.mjs";
import { excludeFromAnalytics, SIGNED_IN_COOKIE } from "./customer-auth";
import { canSendCode, checkCode, issueCode, markCodeSent, markCodeUsed } from "./customers";
import { getSite } from "./catalog";
import { getDb } from "./db";
import { isLimited, recordHit } from "./rate-limit";
import { getSmsSettings, renderTemplate, sendSms, SmsError, smsConfigured } from "./sms";

const COOKIE = "vdf_admin";
const SESSION_DAYS = 30;
const SESSION_MS = SESSION_DAYS * 24 * 60 * 60 * 1000;

export interface AdminUser {
  id: number;
  phone: string;
  name: string;
  role: AdminRole;
}

export function hasAdmin(): boolean {
  return adminPeople(getDb()).length > 0;
}

const ATTEMPT_WINDOW_MS = 15 * 60 * 1000;
const IP_ATTEMPT_LIMIT = 30;
const NO_ACCESS = "У этого номера нет доступа в админку";
const TOO_MANY = "Слишком много попыток. Подождите 15 минут.";

const ipKey = (ip: string) => `admin-login-ip:${ip}`;

function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export type LoginResult = { ok: true } | { ok: false; error: string };

export type SentCode = { ok: true } | { ok: false; known: boolean; error: string };

export async function sendAdminCode(phone: string, ip: string): Promise<SentCode> {
  if (isLimited(ipKey(ip), IP_ATTEMPT_LIMIT, ATTEMPT_WINDOW_MS)) return { ok: false, known: false, error: TOO_MANY };
  recordHit(ipKey(ip));
  if (!findAdminPerson(getDb(), phone)) return { ok: false, known: false, error: NO_ACCESS };

  const allowed = canSendCode(phone, ip, "admin");
  if (!allowed.ok) return { ok: false, known: true, error: allowed.error };

  const { id, code } = issueCode(phone, "admin", ip);
  if (!smsConfigured() && process.env.NODE_ENV !== "production") {
    console.log(`[admin] SMS не настроены, код для ${phone}: ${code}`);
    markCodeSent(id, null);
    return { ok: true };
  }
  try {
    await sendSms(phone, renderTemplate(getSmsSettings().codeTemplate, { code, siteName: getSite().name }));
    markCodeSent(id, null);
    return { ok: true };
  } catch (error) {
    const message = error instanceof SmsError ? error.message : "ошибка отправки";
    markCodeSent(id, message);
    console.error(`[admin] SMS с кодом не ушло: ${message}`);
    return { ok: false, known: true, error: "Не удалось отправить SMS. Попробуйте ещё раз через минуту" };
  }
}

function closeForeignSessions(): void {
  const db = getDb();
  const allowed = new Set(adminPeople(db).map((person) => person.phone));
  for (const user of db.prepare("SELECT id, login FROM users").all() as Array<{ id: number; login: string }>) {
    if (allowed.has(user.login)) continue;
    db.prepare("DELETE FROM sessions WHERE user_id = ?").run(user.id);
    db.prepare("DELETE FROM users WHERE id = ?").run(user.id);
  }
}

export function listAdmins(): AdminPerson[] {
  return adminPeople(getDb());
}

export function saveManagers(managers: Array<Pick<AdminPerson, "phone" | "name">>): void {
  const db = getDb();
  db.transaction(() => {
    const owners = adminPeople(db).filter((person) => person.role === "owner");
    saveAdminPeople(db, [...owners, ...managers.map(({ phone, name }) => ({ phone, name, role: "manager" as const }))]);
    closeForeignSessions();
  })();
}

function touchUser(person: AdminPerson): number {
  const now = Date.now();
  const row = getDb()
    .prepare(
      `INSERT INTO users (login, password_hash, created_at, last_login_at) VALUES (?, '', ?, ?)
       ON CONFLICT(login) DO UPDATE SET last_login_at = excluded.last_login_at
       RETURNING id`,
    )
    .get(person.phone, now, now) as { id: number };
  return row.id;
}

export async function loginWithCode(
  phone: string,
  code: string,
  userAgent: string,
  ip: string,
): Promise<LoginResult> {
  if (isLimited(ipKey(ip), IP_ATTEMPT_LIMIT, ATTEMPT_WINDOW_MS)) return { ok: false, error: TOO_MANY };
  const person = findAdminPerson(getDb(), phone);
  if (!person) {
    recordHit(ipKey(ip));
    return { ok: false, error: NO_ACCESS };
  }
  const checked = checkCode(phone, code, "admin");
  if (!checked.ok) {
    recordHit(ipKey(ip));
    return checked;
  }
  markCodeUsed(checked.id);
  closeForeignSessions();
  const userId = touchUser(person);

  const token = crypto.randomBytes(32).toString("base64url");
  const expiresAt = Date.now() + SESSION_MS;

  const db = getDb();
  db.prepare(
    `INSERT INTO sessions (token_hash, user_id, created_at, expires_at, user_agent)
     VALUES (?, ?, ?, ?, ?)`,
  ).run(hashToken(token), userId, Date.now(), expiresAt, userAgent.slice(0, 300));

  // Заодно подчищаем протухшие сессии — отдельная задача по расписанию ради
  // одной строчки не нужна.
  db.prepare("DELETE FROM sessions WHERE expires_at < ?").run(Date.now());

  const store = await cookies();
  store.set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: new Date(expiresAt),
  });
  store.set(SIGNED_IN_COOKIE, "1", {
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: new Date(expiresAt),
  });
  await excludeFromAnalytics();

  return { ok: true };
}

export async function logout(): Promise<void> {
  const store = await cookies();
  const token = store.get(COOKIE)?.value;
  if (token) {
    getDb().prepare("DELETE FROM sessions WHERE token_hash = ?").run(
      hashToken(token),
    );
  }
  store.delete(COOKIE);
}

/**
 * Текущий администратор или null.
 *
 * Обёрнуто в react cache: за один рендер страницы функцию дёргают и layout, и
 * сама страница, и каждое действие — запрос к базе при этом ровно один.
 */
export const getAdmin = cache(async (): Promise<AdminUser | null> => {
  const store = await cookies();
  const token = store.get(COOKIE)?.value;
  if (!token) return null;

  const row = getDb()
    .prepare(
      `SELECT u.id, u.login, s.expires_at
         FROM sessions s JOIN users u ON u.id = s.user_id
        WHERE s.token_hash = ?`,
    )
    .get(hashToken(token)) as
    | { id: number; login: string; expires_at: number }
    | undefined;

  if (!row) return null;

  if (row.expires_at < Date.now()) {
    getDb().prepare("DELETE FROM sessions WHERE token_hash = ?").run(
      hashToken(token),
    );
    return null;
  }

  const person = findAdminPerson(getDb(), row.login);
  return person ? { id: row.id, ...person } : null;
});

/**
 * Обязательная проверка перед любым действием админки.
 *
 * Проверка в proxy.ts не заменяет эту: Server Actions и route handlers —
 * это обычные POST-адреса, до них можно достучаться в обход интерфейса.
 * Поэтому каждое действие вызывает requireAdmin() у себя внутри.
 */
export async function requireAdmin(): Promise<AdminUser> {
  const admin = await getAdmin();
  if (!admin) redirect("/admin/login/");
  return admin;
}
