"use server";

import { setServiceRequestDone } from "@/lib/service";
import { getSite } from "@/lib/catalog";
import {
  customerOrders,
  deleteCustomer,
  editCustomer,
  getCustomerById,
  setCustomerNote,
  setCustomerSeller,
  setCustomerStaff,
  setWholesaleStatus,
  setWholesaleTier,
  type CustomerOrder,
} from "@/lib/customers";
import { toWholesaleTier, type WholesaleTier } from "@/lib/wholesale-tiers";
import {
  getSmsSettings,
  renderTemplate,
  sendSms,
  smsConfigured,
} from "@/lib/sms";
import { requireAdmin } from "@/lib/auth";
import { normalizePhone } from "@/lib/phone";
import { fail, type FormState, ok } from "./form-state";

export async function setWholesaleStatusAction(
  customerId: number,
  status: "approved" | "rejected" | "none",
  tier?: WholesaleTier,
): Promise<FormState> {
  await requireAdmin();
  const customer = getCustomerById(customerId);
  if (!customer) return fail(["Покупатель не найден"]);
  const chosenTier = status === "approved" ? toWholesaleTier(tier) : undefined;
  if (customer.staff || !setWholesaleStatus(customerId, status, chosenTier)) {
    return fail(["Сотрудник не может быть оптовиком — сначала снимите роль сотрудника"]);
  }
  if (status === "approved" && customer.wholesaleStatus !== "approved" && smsConfigured()) {
    try {
      await sendSms(
        customer.phone,
        renderTemplate(getSmsSettings().approvedTemplate, {
          name: customer.name,
          siteName: getSite().name,
        }),
      );
    } catch (error) {
      console.error("[customers] SMS об опте не ушло:", (error as Error).message);
    }
  }
  return ok();
}

export async function setWholesaleTierAction(
  customerId: number,
  tier: WholesaleTier,
): Promise<FormState> {
  await requireAdmin();
  const customer = getCustomerById(customerId);
  if (!customer) return fail(["Покупатель не найден"]);
  if (customer.staff || !setWholesaleTier(customerId, toWholesaleTier(tier))) {
    return fail(["Сотруднику тип опта не назначается"]);
  }
  return ok();
}

export async function setServiceRequestDoneAction(id: number, done: boolean): Promise<FormState> {
  await requireAdmin();
  setServiceRequestDone(Number(id), done === true);
  return ok();
}

export async function setCustomerStaffAction(customerId: number, staff: boolean): Promise<FormState> {
  await requireAdmin();
  if (!getCustomerById(customerId)) return fail(["Покупатель не найден"]);
  setCustomerStaff(customerId, staff === true);
  return ok();
}

export async function setCustomerSellerAction(customerId: number, seller: boolean): Promise<FormState> {
  await requireAdmin();
  if (!getCustomerById(customerId)) return fail(["Покупатель не найден"]);
  setCustomerSeller(customerId, seller === true);
  return ok();
}

export async function setCustomerNoteAction(customerId: number, note: string): Promise<FormState> {
  await requireAdmin();
  setCustomerNote(customerId, typeof note === "string" ? note : "");
  return ok();
}

export async function deleteCustomerAction(customerId: number): Promise<FormState> {
  await requireAdmin();
  deleteCustomer(customerId);
  return ok();
}

export async function editCustomerAction(
  customerId: number,
  changes: { name: string; phone: string; address: string },
): Promise<FormState> {
  await requireAdmin();
  const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
  const name = text(changes?.name);
  const address = text(changes?.address);
  const phone = normalizePhone(text(changes?.phone));
  if (!name) return fail(["Укажите наименование"]);
  if (!phone) return fail(["Телефон в формате +375 XX XXX-XX-XX"]);
  const result = editCustomer(customerId, { name, phone, address });
  return result.ok ? ok() : fail([result.error]);
}

export type CustomerRole = "retail" | "wholesale" | "plus20" | "rejected" | "staff" | "seller";

const CUSTOMER_ROLES: readonly CustomerRole[] = ["retail", "wholesale", "plus20", "rejected", "staff", "seller"];

export async function setCustomerRoleAction(customerId: number, role: CustomerRole): Promise<FormState> {
  await requireAdmin();
  if (!CUSTOMER_ROLES.includes(role)) return fail(["Неизвестный статус"]);
  const customer = getCustomerById(customerId);
  if (!customer) return fail(["Покупатель не найден"]);

  if (role === "seller") {
    setCustomerSeller(customerId, true);
    return ok();
  }
  if (role === "staff") {
    setCustomerStaff(customerId, true);
    setCustomerSeller(customerId, false);
    return ok();
  }
  if (customer.staff) setCustomerStaff(customerId, false);
  if (role === "retail") {
    setWholesaleStatus(customerId, "none");
    return ok();
  }
  if (role === "rejected") {
    setWholesaleStatus(customerId, "rejected");
    return ok();
  }
  const tier: WholesaleTier = role === "plus20" ? "plus20" : "base";
  if (customer.wholesaleStatus === "approved" && !customer.staff) {
    setWholesaleTier(customerId, tier);
    return ok();
  }
  return setWholesaleStatusAction(customerId, "approved", tier);
}

export async function customerOrdersAction(customerId: number): Promise<CustomerOrder[]> {
  await requireAdmin();
  const customer = getCustomerById(Number(customerId));
  return customer ? customerOrders(customer) : [];
}
