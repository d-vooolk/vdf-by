"use server";

import { carPathsForProduct } from "@/lib/cars";
import { categoryPaths, invalidateCatalog } from "@/lib/catalog";
import { revalidateProduct, revalidateSite } from "@/lib/revalidate";
import { deleteProducts, getProductRaw } from "@/lib/product-store";
import {
  addToFrameType,
  getFrameType,
  initialFrameValues,
  applyFrameType,
  copyFrameType,
  deleteFrameType,
  isFrameCategory,
  deleteFrameTypeProduct,
  saveFrameTypeInfo,
  setFrameTypeStock,
  setFrameTypeStorageCode,
  setPlannedFrameCars,
  validFrameTypeInfo,
  validFrameTypeValues,
  type FrameTypeResult,
} from "@/lib/frame-types";
import { isFrameType } from "@/lib/frame-sku";
import { frameMembers } from "@/lib/frame-membership";
import { requireAdmin } from "@/lib/auth";
import { revalidateProductsById } from "@/lib/stock-revalidate";
import { relinkValues } from "@/lib/currency";
import { currentRates } from "@/lib/linked-prices";
import { fail, type FormState, ok } from "./form-state";

export async function applyFrameTypeAction(
  categoryId: string,
  type: string,
  input: unknown,
): Promise<FormState & { updated?: number }> {
  await requireAdmin();
  if (!isFrameType(type)) return fail(["Номер рамки указан неверно"]);
  if (!isFrameCategory(categoryId)) return fail(["Раздел рамок не найден"]);
  const values = validFrameTypeValues(input);
  if (typeof values === "string") return fail([values]);
  const linked = values.priceSource || values.costSource || values.wholesaleSource;
  const priced = linked ? relinkValues(values, await currentRates()) : values;
  const updated = applyFrameType(categoryId, type, priced);
  invalidateCatalog();
  revalidateSite();
  return { ...ok(), updated };
}

function finishFrameChange(result: FrameTypeResult): FormState {
  if (!result.ok) return fail(result.problems);
  invalidateCatalog();
  revalidateProductsById(result.productIds);
  return ok();
}

export async function saveFrameTypeInfoAction(
  categoryId: string,
  previousType: string | null,
  input: unknown,
): Promise<FormState & { type?: string }> {
  await requireAdmin();
  const info = validFrameTypeInfo(input);
  if (typeof info === "string") return fail([info]);
  const state = finishFrameChange(saveFrameTypeInfo(categoryId, previousType, info));
  return state.ok ? { ...state, type: info.type } : state;
}

export async function copyFrameTypeAction(
  categoryId: string,
  sourceType: string,
  input: unknown,
): Promise<FormState & { type?: string }> {
  await requireAdmin();
  const info = validFrameTypeInfo(input);
  if (typeof info === "string") return fail([info]);
  const state = finishFrameChange(copyFrameType(categoryId, sourceType, info));
  return state.ok ? { ...state, type: info.type } : state;
}

export async function setPlannedFrameCarsAction(
  categoryId: string,
  type: string,
  generationIds: string[],
): Promise<FormState> {
  await requireAdmin();
  const result = setPlannedFrameCars(categoryId, type, generationIds.map(String).slice(0, 2000));
  return result.ok ? ok() : fail(result.problems);
}

interface ProductPages {
  slug: string;
  paths: string[];
  carPaths: string[];
}

function productPages(ids: string[]): ProductPages[] {
  return ids
    .map((id) => getProductRaw(id))
    .filter((product): product is NonNullable<typeof product> => Boolean(product))
    .map((product) => ({
      slug: product.slug,
      paths: categoryPaths(product.categoryId),
      carPaths: carPathsForProduct(product.id),
    }));
}

function revalidateDeleted(pages: ProductPages[]): void {
  invalidateCatalog();
  for (const { slug, paths, carPaths } of pages) revalidateProduct(slug, paths, { carPaths });
}

export async function deleteFrameTypeAction(
  categoryId: string,
  type: string,
  withProducts = false,
): Promise<FormState> {
  await requireAdmin();
  if (!withProducts) return finishFrameChange(deleteFrameType(categoryId, type));

  const ids = frameMembers(categoryId, type);
  const pages = productPages(ids);
  const result = deleteFrameType(categoryId, type);
  if (!result.ok) return fail(result.problems);
  deleteProducts(ids);
  revalidateDeleted(pages);
  return ok();
}

export async function addToFrameTypeAction(
  categoryId: string,
  type: string,
  productId: string,
): Promise<FormState> {
  await requireAdmin();
  return finishFrameChange(addToFrameType(categoryId, type, productId));
}

export async function deleteFrameTypeProductAction(
  categoryId: string,
  type: string,
  productId: string,
): Promise<FormState> {
  await requireAdmin();
  const pages = productPages([productId]);
  const result = deleteFrameTypeProduct(categoryId, type, productId);
  if (!result.ok) return fail(result.problems);
  revalidateDeleted(pages);
  return ok();
}

export async function setFrameTypeStockAction(
  categoryId: string,
  type: string,
  stockQty: number | null,
): Promise<FormState> {
  await requireAdmin();
  if (stockQty !== null && (!Number.isInteger(stockQty) || stockQty < 0)) {
    return fail(["Количество — целое число не меньше нуля"]);
  }
  return finishFrameChange(setFrameTypeStock(categoryId, type, stockQty));
}

export type FrameTypePriceField = "costPrice" | "price" | "wholesalePrice";

export async function saveFrameTypePricesAction(
  categoryId: string,
  type: string,
  amounts: Partial<Record<FrameTypePriceField, number | null>>,
): Promise<FormState> {
  await requireAdmin();
  if (!isFrameCategory(categoryId)) return fail(["Раздел рамок не найден"]);
  const group = getFrameType(categoryId, type);
  if (!group) return fail([`Типа ${type} нет`]);
  const values = { ...initialFrameValues(group) };
  const sourceOf = { costPrice: "costSource", price: "priceSource", wholesalePrice: "wholesaleSource" } as const;
  for (const field of Object.keys(sourceOf) as FrameTypePriceField[]) {
    if (!(field in amounts)) continue;
    const amount = amounts[field];
    if (amount !== null && (typeof amount !== "number" || !Number.isFinite(amount) || amount < 0)) {
      return fail(["Цена — число не меньше нуля"]);
    }
    const source = values[sourceOf[field]];
    if (amount === null) {
      values[field] = null;
      values[sourceOf[field]] = null;
    } else if (source) {
      values[sourceOf[field]] = { ...source, amount };
    } else {
      values[field] = amount;
    }
  }
  const checked = validFrameTypeValues(values);
  if (typeof checked === "string") return fail([checked]);
  const linked = checked.priceSource || checked.costSource || checked.wholesaleSource;
  const priced = linked ? relinkValues(checked, await currentRates()) : checked;
  applyFrameType(categoryId, type, priced);
  invalidateCatalog();
  revalidateSite();
  return ok();
}

export async function setFrameTypeStorageCodeAction(
  categoryId: string,
  type: string,
  storageCode: string,
): Promise<FormState> {
  await requireAdmin();
  if (typeof storageCode !== "string") return fail(["Складской номер указан неверно"]);
  return finishFrameChange(setFrameTypeStorageCode(categoryId, type, storageCode));
}
