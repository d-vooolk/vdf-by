import type { Order } from "./order-types";
import { escapeTelegram } from "./telegram";

export type OrderMessageData = Pick<
  Order,
  | "number"
  | "items"
  | "currency"
  | "subtotal"
  | "deliveryName"
  | "deliveryCost"
  | "total"
  | "name"
  | "phone"
  | "phoneDigits"
  | "email"
  | "address"
  | "comment"
  | "notes"
  | "referer"
>;

function money(value: number, currency: string): string {
  return `${value.toFixed(2)} ${currency}`;
}

export function orderMessage(order: OrderMessageData): string {
  const lines = [
    `<b>🚗 Заказ №${order.number} с сайта</b>`,
    "",
    ...order.items.map(
      (item) =>
        `• ${escapeTelegram(item.title)}${item.options ? ` — <i>${escapeTelegram(item.options)}</i>` : ""}\n` +
        `   ${item.qty} шт. × ${money(item.price, order.currency)} = <b>${money(item.sum, order.currency)}</b>` +
        (item.sku ? `\n   арт. ${escapeTelegram(item.sku)}` : ""),
    ),
    "",
    `Товары: ${money(order.subtotal, order.currency)}`,
    `${escapeTelegram(order.deliveryName || "Доставка")}: ${
      order.deliveryCost === 0
        ? "бесплатно"
        : money(order.deliveryCost, order.currency)
    }`,
    `<b>Итого: ${money(order.total, order.currency)}</b>`,
    "",
    `<b>Клиент:</b> ${escapeTelegram(order.name)}`,
    `<b>Телефон:</b> <a href="tel:+${order.phoneDigits}">${escapeTelegram(order.phone)}</a>`,
  ];

  if (order.email) lines.push(`<b>Email:</b> ${escapeTelegram(order.email)}`);
  if (order.address) lines.push(`<b>Адрес:</b> ${escapeTelegram(order.address)}`);
  if (order.comment) {
    lines.push(`<b>Комментарий:</b> ${escapeTelegram(order.comment)}`);
  }
  if (order.notes.length) {
    lines.push(
      "",
      "⚠️ <b>Проверьте:</b>",
      ...order.notes.map((note) => `• ${escapeTelegram(note)}`),
    );
  }
  if (order.referer) lines.push("", `<i>Страница: ${escapeTelegram(order.referer)}</i>`);

  return lines.join("\n");
}
