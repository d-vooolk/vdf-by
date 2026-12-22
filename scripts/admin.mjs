#!/usr/bin/env node
import path from "node:path";
import { fileURLToPath } from "node:url";

import Database from "better-sqlite3";

import {
  ADMIN_CODE_TTL_MS,
  adminPeople,
  adminRoleName,
  codeHash,
  findAdminPerson,
  newCode,
  saveAdminPeople,
} from "../src/lib/admin-access.mjs";
import { env } from "../src/lib/env.mjs";
import { openDatabase } from "../src/lib/migrations.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const db = openDatabase(Database, env("DATABASE_PATH", path.join(ROOT, "var", "shop.db")));

function finish(text, code = 0) {
  console.log(text);
  db.close();
  process.exit(code);
}

const codeIndex = process.argv.indexOf("--code");
if (codeIndex >= 0) {
  const phone = (process.argv[codeIndex + 1] ?? "").replace(/\D/g, "");
  if (!findAdminPerson(db, phone)) finish("[admin] у этого номера нет доступа", 1);
  const code = newCode();
  const now = Date.now();
  db.prepare(
    `INSERT INTO sms_codes (phone, purpose, code_hash, payload, sent, created_at, expires_at)
     VALUES (?, 'admin', ?, 'null', 1, ?, ?)`,
  ).run(phone, codeHash(phone, code), now, now + ADMIN_CODE_TTL_MS);
  finish(`[admin] код для входа: ${code} (действует 10 минут)`);
}

const ownerIndex = process.argv.indexOf("--owner");
if (ownerIndex >= 0) {
  const phone = (process.argv[ownerIndex + 1] ?? "").replace(/\D/g, "");
  if (!/^375\d{9}$/.test(phone)) finish("[admin] номер нужен полностью: 375291234567", 1);
  const current = adminPeople(db);
  const name = current.find((person) => person.role === "owner")?.name ?? "Создатель";
  const managers = current.filter((person) => person.role !== "owner" && person.phone !== phone);
  saveAdminPeople(db, [{ phone, role: "owner", name }, ...managers]);
  finish(`[admin] номер создателя: +${phone}`);
}

if (process.argv.includes("--close-sessions")) {
  finish(`[admin] закрыто сессий: ${db.prepare("DELETE FROM sessions").run().changes}`);
}

const people = adminPeople(db);
if (!people.length) finish("[admin] доступ не настроен: заполните ADMIN_USERS в .env", 1);
const lastLogin = db.prepare("SELECT last_login_at AS at FROM users WHERE login = ?");
finish(
  people
    .map(({ phone, role, name }) => {
      const at = lastLogin.get(phone)?.at;
      return `  +${phone}  ${name}, ${adminRoleName(role).toLowerCase()}; входил: ${at ? new Date(at).toLocaleString("ru-RU") : "ни разу"}`;
    })
    .join("\n"),
);
