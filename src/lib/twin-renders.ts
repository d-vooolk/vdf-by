import path from "node:path";

import { carForTitle } from "./car-body";
import { composerLabel, ensureCarFrontPhoto, getGenerationInfo, readCarFrontPhoto } from "./car-photos";
import { getProductCars } from "./cars";
import type { ComposerSettings } from "./composer";
import { bumpCatalogVersion, getDb } from "./db";
import { storeImage } from "./image-store";
import { marketFromTitle } from "./market-flags.mjs";
import { composeInWorker } from "./ml";
import { carImagePrefix } from "./product-split";
import { twinIdsOf } from "./product-twins";
import type { Product } from "./schema";
import { toSlug } from "./slug.mjs";

export interface TwinRenderResult {
  id: string;
  title: string;
  ok: boolean;
  message: string;
}

function placeImage(product: Product, image: string): string[] {
  const prefixes = getProductCars(product.id).map(carImagePrefix);
  const first = product.images[0];
  const firstIsComposed = first ? prefixes.some((prefix) => path.posix.basename(first).startsWith(prefix)) : false;
  const rest = product.images.filter((item) => item !== image);
  return firstIsComposed ? [...rest, image] : [image, ...rest];
}

function addImage(productId: string, image: string): void {
  const db = getDb();
  const row = db.prepare("SELECT data FROM products WHERE id = ?").get(productId) as { data: string } | undefined;
  if (!row) return;
  const product = JSON.parse(row.data) as Product;
  product.images = placeImage(product, image);
  db.prepare("UPDATE products SET data = ?, updated_at = ? WHERE id = ?").run(JSON.stringify(product), Date.now(), productId);
}

async function renderTwin(
  id: string,
  productPhoto: Buffer,
  settings: Omit<ComposerSettings, "market">,
): Promise<TwinRenderResult> {
  const row = getDb().prepare("SELECT category_id, title FROM products WHERE id = ?").get(id) as
    | { category_id: string; title: string }
    | undefined;
  if (!row) return { id, title: id, ok: false, message: "товар не найден" };
  const fail = (message: string) => ({ id, title: row.title, ok: false, message });

  const generationId = carForTitle(getProductCars(id), row.title)?.generationId;
  if (!generationId) return fail("у товара не указана машина");
  const info = getGenerationInfo(generationId);
  if (!info) return fail("поколение не найдено");
  const { photo } = await ensureCarFrontPhoto(generationId);
  if (!photo) return fail("нет фото автомобиля — выберите его в генераторе картинок у этого товара");

  const label = composerLabel(info, new Date().getFullYear());
  const image = await composeInWorker({
    ...settings,
    market: marketFromTitle(row.title),
    product: productPhoto,
    car: await readCarFrontPhoto(photo),
    label,
  });
  const stored = await storeImage({
    source: image,
    folder: `${row.category_id}/${id}`,
    filename: `${toSlug(label) || "product"}.jpg`,
  });
  if (!stored) return fail("не удалось сохранить картинку");
  addImage(id, stored.path);
  return { id, title: row.title, ok: true, message: label };
}

export async function renderForTwins(
  productId: string,
  productPhoto: Buffer,
  settings: Omit<ComposerSettings, "market">,
): Promise<TwinRenderResult[]> {
  const results: TwinRenderResult[] = [];
  for (const id of twinIdsOf(productId)) {
    try {
      results.push(await renderTwin(id, productPhoto, settings));
    } catch (error) {
      results.push({ id, title: id, ok: false, message: (error as Error).message });
    }
  }
  if (results.some((result) => result.ok)) bumpCatalogVersion();
  return results;
}
