"use server";

import { requireAdmin } from "@/lib/auth";
import { carPathsForProduct, fetchCarImages, getProductCars, setProductCars } from "@/lib/cars";
import { categoryPaths, invalidateCatalog } from "@/lib/catalog";
import { getProductRaw, listProducts, nextSku, saveProduct } from "@/lib/product-store";
import { imagesForModel, optionImagesForModel, splitModels } from "@/lib/product-split";
import { linkTwins, twinIdsOf, unlinkTwin, withSharedFields } from "@/lib/product-twins";
import { applyToTwins } from "@/lib/twin-apply";
import { revalidateProduct } from "@/lib/revalidate";
import type { Product } from "@/lib/schema";
import { buildProductSku } from "@/lib/sku";
import { toSlug } from "@/lib/slug.mjs";
import { revalidateProductsById } from "@/lib/stock-revalidate";

import { fail, ok, type FormState } from "./form-state";

export interface SplitPlan {
  key: string;
  title: string;
  slug: string;
}

function revalidateAll(ids: string[], previousCarPaths: string[] = []): void {
  invalidateCatalog();
  revalidateProductsById(ids);
  const first = ids.map(getProductRaw).find(Boolean);
  if (first) revalidateProduct(first.slug, categoryPaths(first.categoryId), { carPaths: previousCarPaths });
}

export async function splitProductAction(productId: string, plans: SplitPlan[]): Promise<FormState> {
  await requireAdmin();

  const source = getProductRaw(productId);
  if (!source) return fail(["Товар не найден"]);
  const cars = getProductCars(productId);
  const models = splitModels(source, cars);
  if (models.length < 2) return fail(["Товар подходит только к одной модели — делить нечего"]);

  const byKey = new Map(models.map((model) => [model.key, model]));
  const cleaned = (Array.isArray(plans) ? plans : []).map((plan) => ({
    key: String(plan?.key ?? ""),
    title: String(plan?.title ?? "").trim(),
    slug: toSlug(String(plan?.slug ?? "")),
  }));
  const keys = new Set(cleaned.map((plan) => plan.key));
  if (cleaned.length !== models.length || keys.size !== models.length || [...keys].some((key) => !byKey.has(key))) {
    return fail(["Список моделей устарел — обновите страницу"]);
  }
  const problems = cleaned.flatMap((plan, index) => [
    ...(plan.title ? [] : [`${byKey.get(plan.key)?.label}: укажите название`]),
    ...(index > 0 && !plan.slug ? [`${byKey.get(plan.key)?.label}: укажите адрес`] : []),
  ]);
  const slugs = cleaned.slice(1).map((plan) => plan.slug);
  if (new Set([source.slug, ...slugs]).size !== slugs.length + 1) problems.push("Адреса товаров должны различаться");
  if (problems.length) return fail(problems);

  const previousCarPaths = carPathsForProduct(productId);
  const [keep, ...rest] = cleaned;

  const kept: Product = {
    ...source,
    title: keep.title,
    images: imagesForModel(source.images, cars, keep.key),
    optionGroups: optionImagesForModel(source.optionGroups, cars, keep.key),
  };
  const keptResult = saveProduct(kept, productId);
  if (!keptResult.ok) return fail(keptResult.problems);
  setProductCars(productId, byKey.get(keep.key)?.generationIds ?? []);

  const created: string[] = [];
  const failures: string[] = [];
  for (const plan of rest) {
    const draft: Product = {
      ...source,
      id: plan.slug,
      slug: plan.slug,
      title: plan.title,
      sku: buildProductSku(nextSku(), source.storageCode) || undefined,
      images: imagesForModel(source.images, cars, plan.key),
      optionGroups: [],
      seoTitle: undefined,
      seoDescription: undefined,
    };
    const twin = withSharedFields(source, draft);
    twin.optionGroups = optionImagesForModel(twin.optionGroups, cars, plan.key);
    const result = saveProduct(twin);
    if (!result.ok) {
      failures.push(`${byKey.get(plan.key)?.label}: ${result.problems.join("; ")}`);
      continue;
    }
    setProductCars(twin.id, byKey.get(plan.key)?.generationIds ?? []);
    created.push(twin.id);
  }

  linkTwins([productId, ...created]);
  await fetchCarImages(cars.map((car) => car.generationId));
  revalidateAll([productId, ...created], previousCarPaths);

  return failures.length ? fail(failures) : ok();
}

export async function linkTwinAction(productId: string, otherId: string): Promise<FormState> {
  await requireAdmin();
  const source = getProductRaw(productId);
  const other = getProductRaw(otherId);
  if (!source || !other) return fail(["Товар не найден"]);
  if (source.id === other.id) return fail(["Нельзя связать товар сам с собой"]);
  if (source.categoryId !== other.categoryId) return fail(["Связывать можно только товары одного раздела"]);

  linkTwins([productId, otherId]);
  const { changed, problems } = applyToTwins(productId);
  revalidateAll([productId, ...changed]);
  return problems.length ? fail(problems) : ok();
}

export async function unlinkTwinAction(productId: string): Promise<FormState> {
  await requireAdmin();
  if (!getProductRaw(productId)) return fail(["Товар не найден"]);
  unlinkTwin(productId);
  return ok();
}

export async function twinCandidatesAction(productId: string): Promise<Array<{ id: string; title: string }>> {
  await requireAdmin();
  const source = getProductRaw(productId);
  if (!source) return [];
  const linked = new Set([productId, ...twinIdsOf(productId)]);
  return listProducts({ categoryId: source.categoryId, limit: 5000 })
    .rows.filter((product) => !linked.has(product.id))
    .map((product) => ({ id: product.id, title: product.title }))
    .sort((a, b) => a.title.localeCompare(b.title, "ru"));
}
