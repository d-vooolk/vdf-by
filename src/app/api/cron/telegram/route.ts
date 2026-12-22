import { cronAuthorized } from "@/lib/cron-auth";
import { resendOrders } from "@/lib/order-notify";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!cronAuthorized(request)) return Response.json({ error: "forbidden" }, { status: 403 });
  const report = await resendOrders();
  return Response.json(report, { status: report.failed ? 502 : 200 });
}
