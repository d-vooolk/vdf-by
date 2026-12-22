"use server";

import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { loginWithCode, logout, sendAdminCode } from "@/lib/auth";
import { clientIp } from "@/lib/client-ip";
import { normalizePhone } from "@/lib/phone";

export interface LoginState {
  step: "phone" | "code";
  phone: string;
  problem: string;
}

export async function loginAction(_previous: LoginState, formData: FormData): Promise<LoginState> {
  const intent = String(formData.get("intent") ?? "");
  const typed = String(formData.get("phone") ?? "").trim();
  if (intent === "change") return { step: "phone", phone: typed, problem: "" };

  const phone = normalizePhone(typed);
  if (!phone) return { step: "phone", phone: typed, problem: "Введите номер полностью: +375 29 123-45-67" };

  const requestHeaders = await headers();
  const ip = clientIp(requestHeaders);

  if (intent !== "enter") {
    const sent = await sendAdminCode(phone, ip);
    if (sent.ok) return { step: "code", phone, problem: "" };
    return sent.known ? { step: "code", phone, problem: sent.error } : { step: "phone", phone: typed, problem: sent.error };
  }

  const code = String(formData.get("code") ?? "").replace(/\D/g, "");
  if (code.length !== 6) return { step: "code", phone, problem: "Введите шесть цифр из SMS" };
  const result = await loginWithCode(phone, code, requestHeaders.get("user-agent") ?? "", ip);
  if (!result.ok) return { step: "code", phone, problem: result.error };

  const next = String(formData.get("next") ?? "");
  redirect(/^\/admin(\/|$)/.test(next) ? next : "/admin/");
}

export async function logoutAction(): Promise<void> {
  await logout();
  redirect("/admin/login/");
}
