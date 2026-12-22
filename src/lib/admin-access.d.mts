export type AdminRole = "owner" | "manager";

export interface AdminPerson {
  phone: string;
  role: AdminRole;
  name: string;
}

export const ADMIN_CODE_TTL_MS: number;
export function adminRoleName(role: AdminRole): string;
export function adminPeople(): AdminPerson[];
export function findAdminPerson(phone: string): AdminPerson | null;
export function codeHash(phone: string, code: string): string;
export function newCode(): string;
