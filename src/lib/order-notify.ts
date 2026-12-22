import { orderMessage } from "./order-message";
import { listUnsentOrders, markTelegramSent } from "./orders";
import { sendTelegram, telegramConfigured } from "./telegram";

const RETRY_AFTER_MS = 60 * 1000;
const RETRY_FOR_MS = 48 * 60 * 60 * 1000;

export interface ResendReport {
  configured: boolean;
  sent: number;
  failed: number;
  error: string | null;
}

async function resend(): Promise<ResendReport> {
  const report: ResendReport = { configured: telegramConfigured(), sent: 0, failed: 0, error: null };
  if (!report.configured) return report;
  const now = Date.now();
  for (const order of listUnsentOrders(now - RETRY_FOR_MS, now - RETRY_AFTER_MS)) {
    const result = await sendTelegram(orderMessage(order));
    if (result.ok) {
      markTelegramSent(order.id);
      report.sent += 1;
    } else {
      report.failed += 1;
      report.error = result.reason ?? null;
    }
  }
  return report;
}

let running: Promise<ResendReport> | null = null;

export function resendOrders(): Promise<ResendReport> {
  running ??= resend().finally(() => {
    running = null;
  });
  return running;
}
