import { crmWiki, forbidden, wikiCustomer, wikiErrorResponse } from "@/lib/crm-wiki";

export const dynamic = "force-dynamic";

export async function GET() {
  const customer = await wikiCustomer();
  if (!customer) return forbidden();
  try {
    const [entries, sections, stats] = await Promise.all([
      crmWiki<unknown[]>("/entries", customer),
      crmWiki<unknown[]>("/sections", customer),
      // Счётчик заполненных карточек — не обязателен: без него вики всё равно открывается
      crmWiki<{ filledCards: number; pending: number }>("/stats", customer).catch(() => null),
    ]);
    return Response.json({ entries, sections, stats });
  } catch (error) {
    return wikiErrorResponse(error);
  }
}
