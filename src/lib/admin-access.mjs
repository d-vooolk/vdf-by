import crypto from "node:crypto";

import { env } from "./env.mjs";

export const ADMIN_CODE_TTL_MS = 10 * 60 * 1000;

const SETTINGS_KEY = "admin:users";
const ROLES = { owner: "Создатель", manager: "Менеджер" };

export function adminRoleName(role) {
  return role === "owner" ? ROLES.owner : ROLES.manager;
}

function validPerson({ phone, role, name }) {
  return /^375\d{9}$/.test(phone ?? "") && Object.hasOwn(ROLES, role ?? "") && Boolean(name);
}

function initialPeople() {
  return env("ADMIN_USERS", "")
    .split(",")
    .map((entry) => entry.split(":").map((part) => part.trim()))
    .map(([phone, role, name]) => ({ phone, role, name }))
    .filter(validPerson);
}

export function adminPeople(db) {
  const row = db.prepare("SELECT value FROM settings WHERE key = ?").get(SETTINGS_KEY);
  return row ? JSON.parse(row.value).filter(validPerson) : initialPeople();
}

export function findAdminPerson(db, phone) {
  return adminPeople(db).find((person) => person.phone === phone) ?? null;
}

export function saveAdminPeople(db, people) {
  db.prepare(
    `INSERT INTO settings (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
  ).run(SETTINGS_KEY, JSON.stringify(people));
}

export function codeHash(phone, code) {
  return crypto.createHash("sha256").update(`${phone}:${code}`).digest("hex");
}

export function newCode() {
  return String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
}
