import { getSite, invalidateCatalog } from "@/lib/catalog";
import { cronAuthorized } from "@/lib/cron-auth";
import { holidayActive, holidayStateChanged } from "@/lib/holiday";
import { revalidateSite } from "@/lib/revalidate";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!cronAuthorized(request)) return Response.json({ error: "forbidden" }, { status: 403 });
  const active = holidayActive(getSite());
  const changed = holidayStateChanged(active);
  if (changed) {
    invalidateCatalog();
    revalidateSite();
  }
  return Response.json({ active, changed });
}
