import { getDb } from "./db";
import type { Site } from "./schema";

const SHOP_TIME_ZONE = "Europe/Minsk";
const STATE_KEY = "holiday:active";

export function holidayActive(site: Pick<Site, "holiday">, now = Date.now()): boolean {
  const { mode, from, to } = site.holiday;
  if (mode === "on") return true;
  if (mode !== "auto") return false;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: SHOP_TIME_ZONE }).format(now).slice(5);
  return from <= to ? today >= from && today <= to : today >= from || today <= to;
}

export function holidayStateChanged(active: boolean): boolean {
  const db = getDb();
  const row = db.prepare("SELECT value FROM settings WHERE key = ?").get(STATE_KEY) as { value: string } | undefined;
  const next = active ? "1" : "0";
  if (row?.value === next) return false;
  db.prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(
    STATE_KEY,
    next,
  );
  return true;
}
