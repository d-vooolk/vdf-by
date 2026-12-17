import { getAdmin } from "@/lib/auth";
import { glassOrderSheet, type GlassSelection } from "@/lib/glass-order";
import { buildXlsx } from "@/lib/xlsx";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!(await getAdmin())) return Response.json({ error: "Нужно войти заново" }, { status: 401 });

  let selection: GlassSelection;
  try {
    const body = (await request.json()) as { items?: GlassSelection };
    selection = body.items && typeof body.items === "object" ? body.items : {};
  } catch {
    return Response.json({ error: "Не удалось прочитать запрос" }, { status: 400 });
  }

  const sheet = glassOrderSheet(selection);
  if (!sheet) return Response.json({ error: "Не выбрано ни одного стекла" }, { status: 400 });

  const date = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Minsk" });
  const filename = `Запрос цен ${date}.xlsx`;
  return new Response(new Uint8Array(buildXlsx(sheet)), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="price-request-${date}.xlsx"; filename*=UTF-8''${encodeURIComponent(filename)}`,
      "Cache-Control": "no-store",
    },
  });
}
