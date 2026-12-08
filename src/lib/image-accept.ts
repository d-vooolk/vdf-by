export const IMAGE_ACCEPT = "image/jpeg,image/png,image/webp,image/avif,image/heic,image/heif,.heic,.heif";

const HEIC_NAME = /\.(heic|heif|hif)$/i;

export function isHeicFile(file: File): boolean {
  return HEIC_NAME.test(file.name) || /^image\/hei[cf]/i.test(file.type);
}

export async function browserReadableImage(file: File): Promise<Blob> {
  if (!isHeicFile(file)) return file;
  const form = new FormData();
  form.set("image", file, file.name);
  const response = await fetch("/admin/api/composer/heic/", { method: "POST", body: form });
  if (!response.ok) {
    const data = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error ?? `Не удалось открыть HEIC (ошибка ${response.status})`);
  }
  return response.blob();
}
