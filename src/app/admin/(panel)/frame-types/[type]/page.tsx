import { notFound } from "next/navigation";

import { FrameTypeComposer } from "@/components/admin/FrameTypeComposer";
import { FrameTypeCreator } from "@/components/admin/FrameTypeCreator";
import { FrameTypeForm } from "@/components/admin/FrameTypeForm";
import { FrameTypeInfoForm } from "@/components/admin/FrameTypeInfoForm";
import { FrameTypeProducts } from "@/components/admin/FrameTypeProducts";
import { ListBackLink } from "@/components/admin/ListBackLink";
import { carForTitle } from "@/lib/car-body";
import { getProductCars } from "@/lib/cars";
import { getSite } from "@/lib/catalog";
import { getCategoryRaw } from "@/lib/category-store";
import { formatPrice } from "@/lib/format";
import { isFrameType, normalizeFrameType, splitFrameSku } from "@/lib/frame-sku";
import { specsToText } from "@/lib/spec-text";
import {
  defaultFrameCategory,
  frameCategories,
  frameTypeProductsOutside,
  getFrameType,
  initialFrameValues,
  listFrameTypeSummaries,
  plannedFrameCars,
} from "@/lib/frame-types";

interface PageProps {
  params: Promise<{ type: string }>;
  searchParams: Promise<{ category?: string }>;
}

export async function generateMetadata({ params }: PageProps) {
  const { type } = await params;
  return { title: `Тип рамки ${normalizeFrameType(decodeURIComponent(type))}` };
}

export default async function FrameTypePage({ params, searchParams }: PageProps) {
  const type = normalizeFrameType(decodeURIComponent((await params).type));
  if (!isFrameType(type)) notFound();
  const { category } = await searchParams;
  const categories = frameCategories();
  const categoryId =
    categories.find((entry) => entry.id === category)?.id ?? defaultFrameCategory(categories);
  const group = getFrameType(categoryId, type);
  if (!group) notFound();

  const site = getSite();
  const money = (value: number | null) =>
    value === null || value <= 0 ? "—" : formatPrice(value, site.currencySymbol);

  const rows = group.products.map((product) => ({
    id: product.id,
    title: product.title,
    sku: product.sku,
    price: money(product.price),
    stockQty: product.stockQty,
    cars: getProductCars(product.id),
  }));
  const sampleGenerationId = rows
    .flatMap((row) => row.cars)
    .sort((a, b) => (b.yearFrom ?? 0) - (a.yearFrom ?? 0))[0]?.generationId;
  const generationTitles = Object.fromEntries(
    rows.flatMap((row) => {
      const car = carForTitle(row.cars, row.title);
      return car ? [[car.generationId, row.title]] : [];
    }),
  );
  const sampleNumber =
    group.products
      .map((product) => splitFrameSku(product.sku).number)
      .find(Boolean) ?? "AA4B7";

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <ListBackLink fallback={`/admin/frame-types/?category=${encodeURIComponent(categoryId)}`} sources={["/admin/frame-types/"]}>
          ← Все типы
        </ListBackLink>
        <h1 className="text-xl font-semibold text-brand-900">
          Тип рамки {type}
          {group.name && <span className="font-normal text-brand-500"> · {group.name}</span>}
        </h1>
      </div>

      <FrameTypeInfoForm
        key={`info-${type}-${group.name}-${group.storageCode}-${group.brief}-${specsToText(group.specs)}-${group.titleTemplate}`}
        categoryId={categoryId}
        previousType={type}
        initial={{
          type,
          name: group.name,
          storageCode: group.storageCode,
          brief: group.brief,
          specsText: specsToText(group.specs),
          titleTemplate: group.titleTemplate,
        }}
        sampleNumber={sampleNumber}
        count={group.products.length}
        storageMixed={group.storageMixed}
        takenTypes={listFrameTypeSummaries(categoryId).map((summary) => summary.type)}
      />

      <FrameTypeForm
        key={`${categoryId}-${type}`}
        categoryId={categoryId}
        type={type}
        initial={initialFrameValues(group)}
        count={group.products.length}
        currencySymbol={site.currencySymbol}
        defaultCurrency={getCategoryRaw(categoryId)?.defaults?.currency}
      />

      <FrameTypeComposer
        key={`composer-${type}`}
        categoryId={categoryId}
        type={type}
        products={group.products.map((product) => ({ id: product.id, title: product.title }))}
        sampleGenerationId={sampleGenerationId}
        hasFrameImage={group.hasFrameImage}
        settings={group.composer}
        generationTitles={generationTitles}
      />

      <FrameTypeCreator
        categoryId={categoryId}
        type={type}
        existingGenerationIds={rows.flatMap((row) => row.cars.map((car) => car.generationId))}
        plannedCars={plannedFrameCars(categoryId, type)}
        hasFrameImage={group.hasFrameImage}
      />

      <FrameTypeProducts
        categoryId={categoryId}
        type={type}
        products={rows}
        candidates={frameTypeProductsOutside(categoryId, type)}
      />
    </div>
  );
}
