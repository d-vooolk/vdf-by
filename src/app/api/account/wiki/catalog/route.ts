import { forbidden, wikiCustomer } from "@/lib/crm-wiki";
import { catalogResponse } from "@/lib/wiki-catalog";

export const dynamic = "force-dynamic";

/** Каталог для выбора товара в вики: поиск, разделы, типы рамок — как в CRM, только без цен */
export async function GET(request: Request) {
  if (!(await wikiCustomer())) return forbidden();
  return catalogResponse(new URL(request.url).searchParams, { prices: false });
}
