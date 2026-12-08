import { getAdmin } from "@/lib/auth";
import { heicToJpeg } from "@/lib/heic";

export const dynamic = "force-dynamic";

const MAX_BYTES = 20 * 1024 * 1024;

export async function POST(request: Request) {
  if (!(await getAdmin())) {
    return Response.json({ error: "Нужно войти заново" }, { status: 401 });
  }

  const form = await request.formData().catch(() => null);
  const file = form?.get("image");
  if (!(file instanceof File) || !file.size) {
    return Response.json({ error: "Нет фото" }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return Response.json({ error: "Фото больше 20 МБ" }, { status: 400 });
  }

  try {
    const jpeg = await heicToJpeg(Buffer.from(await file.arrayBuffer()));
    return new Response(new Uint8Array(jpeg), {
      headers: { "Content-Type": "image/jpeg", "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("[heic]", error);
    return Response.json({ error: `Не удалось открыть HEIC: ${(error as Error).message}` }, { status: 400 });
  }
}
