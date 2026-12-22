import crypto from "node:crypto";

import { env } from "./env.mjs";

export const ADMIN_CODE_TTL_MS = 10 * 60 * 1000;

const ROLES = { owner: "Создатель", manager: "Менеджер" };

export function adminRoleName(role) {
  return role === "owner" ? ROLES.owner : ROLES.manager;
}

export function adminPeople() {
  return env("ADMIN_USERS", "")
    .split(",")
    .map((entry) => entry.split(":").map((part) => part.trim()))
    .filter(([phone, role, name]) => /^375\d{9}$/.test(phone ?? "") && Object.hasOwn(ROLES, role ?? "") && name)
    .map(([phone, role, name]) => ({ phone, role, name }));
}

export function findAdminPerson(phone) {
  return adminPeople().find((person) => person.phone === phone) ?? null;
}

export function codeHash(phone, code) {
  return crypto.createHash("sha256").update(`${phone}:${code}`).digest("hex");
}

export function newCode() {
  return String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
}
