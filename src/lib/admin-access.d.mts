import type { Database } from "better-sqlite3";

export type AdminRole = "owner" | "manager";

export interface AdminPerson {
  phone: string;
  role: AdminRole;
  name: string;
}

export const ADMIN_CODE_TTL_MS: number;
export function adminRoleName(role: AdminRole): string;
export function adminPeople(db: Database): AdminPerson[];
export function findAdminPerson(db: Database, phone: string): AdminPerson | null;
export function saveAdminPeople(db: Database, people: AdminPerson[]): void;
export function codeHash(phone: string, code: string): string;
export function newCode(): string;
