import { notFound } from "next/navigation";

import { ProductForm } from "@/components/admin/ProductForm";
import { getProductCars, isCarFitmentCategory } from "@/lib/cars";
import { homeModelKey, splitModels } from "@/lib/product-split";
import { listTwins } from "@/lib/product-twins";
import { getSite } from "@/lib/catalog";
import { thumbsFor, withCategoryThumbs } from "@/lib/admin-thumbs";
import { aiConfigured, DEFAULT_PROMPTS, getPrompts } from "@/lib/ai";
import { hasLinkedOptions, relinkValues } from "@/lib/currency";
import { isFrameCategory } from "@/lib/frame-category";
import { frameMembershipOf } from "@/lib/frame-membership";
import { currentRates } from "@/lib/linked-prices";
import { allProductImages } from "@/lib/variant";
import { listCategoriesBrief } from "@/lib/category-store";
import { getProductRaw, listBrands } from "@/lib/product-store";

interface PageProps {
  params: Promise<{ id: string }>;
}

export async function generateMetadata({ params }: PageProps) {
  const { id } = await params;
  const product = getProductRaw(id);
  return { title: product?.title ?? "Товар" };
}

export default async function EditProductPage({ params }: PageProps) {
  const { id } = await params;
  const product = getProductRaw(id);
  if (!product) notFound();

  const site = getSite();
  const linked =
    product.priceSource || product.wholesaleSource || product.costSource || hasLinkedOptions(product);
  const current = linked ? relinkValues(product, await currentRates()) : product;
  const membership = frameMembershipOf(product.id);
  const frameType =
    membership && membership.categoryId === product.categoryId && isFrameCategory(membership.categoryId)
      ? membership
      : undefined;

  const cars = getProductCars(product.id);
  const models = isCarFitmentCategory(product.categoryId) ? splitModels(product, cars) : [];
  const home = homeModelKey(product.images, cars);
  const orderedModels = [...models].sort((a, b) => Number(b.key === home) - Number(a.key === home));

  return (
    <ProductForm
      key={product.id}
      product={current}
      previousId={product.id}
      categories={withCategoryThumbs(listCategoriesBrief())}
      brands={listBrands()}
      cars={cars}
      // Ссылки на миниатюры считаем на сервере: и общая галерея, и галереи
      // опций — иначе форме пришлось бы угадывать их по имени файла.
      thumbs={thumbsFor(allProductImages(product))}
      currencySymbol={site.currencySymbol}
      siteName={site.name}
      ai={{ ready: aiConfigured(), prompts: getPrompts(), defaults: DEFAULT_PROMPTS }}
      frameType={frameType}
      twins={listTwins(product.id)}
      splitModels={orderedModels}
    />
  );
}
