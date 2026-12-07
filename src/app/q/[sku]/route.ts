import { getSite } from "@/lib/catalog";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ sku: string }> }) {
  const { sku } = await params;
  const row = getDb()
    .prepare("SELECT slug FROM products WHERE json_extract(data, '$.sku') = ?")
    .get(sku) as { slug: string } | undefined;
  const target = row ? `/product/${row.slug}/` : `/poisk/?q=${encodeURIComponent(sku)}`;
  return Response.redirect(new URL(target, getSite().url), 302);
}
