import { crmKeyMatches } from "@/lib/integration-key";
import { catalogResponse } from "@/lib/wiki-catalog";

export const dynamic = "force-dynamic";

export function GET(request: Request) {
  if (!crmKeyMatches(request.headers.get("x-integration-key") ?? "")) {
    return Response.json({ error: "forbidden" }, { status: 401 });
  }
  return catalogResponse(new URL(request.url).searchParams, { prices: true });
}
