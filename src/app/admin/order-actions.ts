"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { invalidateCatalog } from "@/lib/catalog";
import { allowsOrderStatus, isOrderStatus } from "@/lib/order-types";
import { syncCrm } from "@/lib/crm-sync";
import { findOrderVariants, type OrderVariantOption } from "@/lib/order-catalog";
import {
  deleteOrder,
  getOrder,
  markReadyNotified,
  markReviewRequested,
  setOrderNote,
  setOrderRs,
  setOrderStatus,
  setOrderTotal,
  updateOrderItems,
  type OrderLineInput,
} from "@/lib/orders";
import { REVIEW_PAGE_PATH } from "@/lib/review-links";

import { getSite } from "@/lib/catalog";
import {
  getSmsSettings,
  renderTemplate,
  sendSms,
  smsConfigured,
} from "@/lib/sms";
import { normalizePhone } from "@/lib/phone";
import { productsSharingStock } from "@/lib/shared-stock";
import { requireAdmin } from "@/lib/auth";
import { revalidateProductsById } from "@/lib/stock-revalidate";
import { fail, type FormState, ok } from "./form-state";

/* ------------------------------------------------------------------ */
/* Заказы                                                              */
/* ------------------------------------------------------------------ */

export async function setOrderStatusAction(
  id: number,
  status: string,
): Promise<FormState> {
  await requireAdmin();
  if (!isOrderStatus(status)) return fail(["Неизвестный статус"]);
  const order = getOrder(Number(id));
  if (order && !allowsOrderStatus(order.staff, status)) {
    return fail(["У заказов сотрудников только статусы «Новый» и «Выполнен»"]);
  }

  const moved = setOrderStatus(id, status);
  if (moved.length) {
    invalidateCatalog();
    revalidateProductsById(moved.flatMap(({ productId }) => productsSharingStock(productId)));
  }
  after(syncCrm);
  revalidatePath("/admin", "layout");
  return ok();
}

export async function setOrdersStatusAction(
  ids: number[],
  status: string,
): Promise<FormState> {
  await requireAdmin();
  if (!isOrderStatus(status)) return fail(["Неизвестный статус"]);
  if (!Array.isArray(ids)) return fail(["Не выбраны заказы"]);
  const orderIds = [...new Set(ids.map(Number).filter((id) => Number.isInteger(id) && id > 0))].slice(0, 500);
  if (!orderIds.length) return fail(["Не выбраны заказы"]);
  if (orderIds.some((id) => !allowsOrderStatus(getOrder(id)?.staff ?? false, status))) {
    return fail(["У заказов сотрудников только статусы «Новый» и «Выполнен»"]);
  }

  const moved = orderIds.flatMap((id) => setOrderStatus(id, status));
  if (moved.length) {
    invalidateCatalog();
    revalidateProductsById([...new Set(moved.flatMap(({ productId }) => productsSharingStock(productId)))]);
  }
  after(syncCrm);
  revalidatePath("/admin", "layout");
  return ok();
}

export async function setOrderNoteAction(
  id: number,
  note: string,
): Promise<FormState> {
  await requireAdmin();
  setOrderNote(id, String(note ?? "").trim());
  return ok();
}

export async function setOrderRsAction(id: number, date: string | null): Promise<FormState> {
  await requireAdmin();
  let at: number | null = null;
  if (date !== null) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(date));
    if (!match) return fail(["Укажите дату поступления"]);
    const [year, month, day] = match.slice(1).map(Number);
    const today = new Date();
    const isToday = year === today.getFullYear() && month === today.getMonth() + 1 && day === today.getDate();
    at = isToday ? today.getTime() : new Date(year, month - 1, day, 12).getTime();
    if (Number.isNaN(at) || at > Date.now() + 24 * 60 * 60 * 1000) return fail(["Некорректная дата"]);
  }
  if (!setOrderRs(Number(id), at)) return fail(["Заказ не найден"]);
  revalidatePath(`/admin/orders/${id}`);
  revalidatePath("/admin/accounting");
  return ok();
}

export async function setOrderTotalAction(id: number, total: number | null): Promise<FormState> {
  await requireAdmin();
  const result = setOrderTotal(Number(id), total === null ? null : Number(total));
  if (!result.ok) return fail(result.problems);
  after(syncCrm);
  revalidatePath("/admin", "layout");
  return ok();
}

export async function updateOrderItemsAction(
  id: number,
  lines: OrderLineInput[],
): Promise<FormState> {
  await requireAdmin();
  if (!Array.isArray(lines)) return fail(["Пустой состав заказа"]);
  const result = updateOrderItems(
    Number(id),
    lines.slice(0, 100).map((line) => ({
      key: String(line?.key ?? ""),
      qty: Number(line?.qty),
      wholesale: typeof line?.wholesale === "boolean" ? line.wholesale : undefined,
    })),
  );
  if (!result.ok) return fail(result.problems);
  if (result.changed.length) {
    invalidateCatalog();
    revalidateProductsById(
      result.changed.flatMap(({ productId }) => productsSharingStock(productId)),
    );
  }
  after(syncCrm);
  revalidatePath("/admin", "layout");
  return ok();
}

export async function searchOrderVariantsAction(
  orderId: number,
  query: string,
): Promise<OrderVariantOption[]> {
  await requireAdmin();
  const order = getOrder(Number(orderId));
  if (!order) return [];
  return findOrderVariants(String(query ?? "").slice(0, 100), {
    staff: order.staff,
    wholesale: order.wholesale,
    wholesaleTier: order.wholesaleTier,
  });
}

export async function requestReviewAction(orderId: number): Promise<FormState> {
  await requireAdmin();
  const order = getOrder(Number(orderId));
  if (!order) return fail(["Заказ не найден"]);
  if (order.status !== "done") return fail(["Отзыв просим только после выполнения заказа"]);
  if (order.reviewSmsAt) return fail(["Просьбу об отзыве по этому заказу уже отправляли"]);
  if (!smsConfigured()) return fail(["SMS не настроены: Настройки → SMS"]);
  const phone = normalizePhone(order.phoneDigits);
  if (!phone) return fail(["У заказа не белорусский номер — SMS не отправить"]);

  const site = getSite();
  try {
    await sendSms(
      phone,
      renderTemplate(getSmsSettings().reviewTemplate, {
        name: order.name.split(" ")[0] || order.name,
        siteName: site.name,
        link: `${site.url.replace(/\/$/, "")}${REVIEW_PAGE_PATH}`,
      }),
    );
  } catch (error) {
    return fail([(error as Error).message]);
  }
  markReviewRequested(order.id);
  revalidatePath(`/admin/orders/${order.id}`);
  return ok();
}

export async function notifyOrderReadyAction(orderId: number): Promise<FormState> {
  await requireAdmin();
  const order = getOrder(Number(orderId));
  if (!order) return fail(["Заказ не найден"]);
  if (order.status !== "ready") return fail(["Заказ не в статусе «Готов к выдаче»"]);
  if (order.readySmsAt) return fail(["SMS о готовности по этому заказу уже отправляли"]);
  if (!smsConfigured()) return fail(["SMS не настроены: Настройки → SMS"]);
  const phone = normalizePhone(order.phoneDigits);
  if (!phone) return fail(["У заказа не белорусский номер — SMS не отправить"]);

  try {
    await sendSms(
      phone,
      renderTemplate(getSmsSettings().readyTemplate, {
        name: order.name.split(" ")[0] || order.name,
        number: String(order.id),
        siteName: getSite().name,
      }),
    );
  } catch (error) {
    return fail([(error as Error).message]);
  }
  markReadyNotified(order.id);
  revalidatePath(`/admin/orders/${order.id}`);
  return ok();
}

export async function deleteOrderAction(id: number): Promise<FormState> {
  await requireAdmin();
  const returned = deleteOrder(id);
  if (returned.length) {
    invalidateCatalog();
    revalidateProductsById(returned.flatMap(({ productId }) => productsSharingStock(productId)));
  }
  after(syncCrm);
  revalidatePath("/admin", "layout");
  redirect("/admin/orders/");
}
