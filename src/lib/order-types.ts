/**
 * Типы заказа и список статусов.
 *
 * Модуль намеренно без обращений к базе: его импортируют и серверные страницы,
 * и клиентские компоненты админки (переключатель статуса, цветная метка). Если
 * бы статусы лежали рядом с запросами, вместе с ними в браузерный бандл уехал
 * бы драйвер SQLite — сборка на этом и падает.
 *
 * Тот же приём, что с картинками: image-types.ts против images.ts.
 */

import type { WholesaleTier } from "./wholesale-tiers";

export const ORDER_STATUSES = [
  { id: "new", name: "Новый" },
  { id: "called", name: "Созвонились" },
  { id: "ready", name: "Готов к выдаче" },
  { id: "shipped", name: "Отправлен" },
  { id: "done", name: "Выполнен" },
  { id: "cancelled", name: "Отменён" },
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number]["id"];

export const CUSTOMER_STATUS_NAMES: Record<OrderStatus, string> = {
  new: "Принят в работу",
  called: "Принят в работу",
  ready: "Готов к выдаче",
  shipped: "Отправлен",
  done: "Выполнен",
  cancelled: "Отменён",
};

export function isOrderStatus(value: string): value is OrderStatus {
  return ORDER_STATUSES.some((status) => status.id === value);
}

const STAFF_ORDER_STATUSES: readonly OrderStatus[] = ["new", "done"];

export function orderStatusesFor(staff: boolean): Array<(typeof ORDER_STATUSES)[number]> {
  return staff ? ORDER_STATUSES.filter((status) => STAFF_ORDER_STATUSES.includes(status.id)) : [...ORDER_STATUSES];
}

export function allowsOrderStatus(staff: boolean, status: OrderStatus): boolean {
  return !staff || STAFF_ORDER_STATUSES.includes(status);
}

export interface OrderItem {
  key: string;
  title: string;
  options: string;
  sku: string | null;
  qty: number;
  price: number;
  sum: number;
  url: string;
}

export interface Order {
  id: number;
  number: string;
  createdAt: number;
  status: OrderStatus;
  name: string;
  phone: string;
  phoneDigits: string;
  email: string;
  consentAt: number | null;
  comment: string;
  deliveryId: string;
  deliveryName: string;
  address: string;
  deliveryCost: number;
  subtotal: number;
  total: number;
  totalManual: boolean;
  currency: string;
  items: OrderItem[];
  /** Расхождения с прайсом, замеченные при приёме заявки. */
  notes: string[];
  ip: string;
  referer: string;
  telegramSent: boolean;
  adminNote: string;
  staff: boolean;
  wholesale: boolean;
  wholesaleTier: WholesaleTier;
  editedAt: number | null;
  reviewSmsAt: number | null;
  readySmsAt: number | null;
  rsAt: number | null;
  doneAt: number | null;
}
