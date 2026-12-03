import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";

import { FrameTypeList, type FrameTypeListRow } from "@/components/admin/FrameTypeList";
import { ProductsViewSwitch } from "@/components/admin/ProductsViewSwitch";
import { PlusIcon } from "@/components/icons";
import { FRAME_TYPES_VIEW_COOKIE, parseProductsView } from "@/lib/admin-prefs";
import { formatNumber } from "@/components/admin/SeoParts";
import { getSite } from "@/lib/catalog";
import { currentRates } from "@/lib/linked-prices";
import { buildFrameSku } from "@/lib/frame-sku";
import {
  defaultFrameCategory,
  frameCategories,
  listFrameTypeSummaries,
  type FrameTypeValues,
} from "@/lib/frame-types";

export const metadata: Metadata = { title: "Типы рамок" };

interface PageProps {
  searchParams: Promise<{ category?: string; q?: string; stock?: string }>;
}

export default async function FrameTypesPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const view = parseProductsView((await cookies()).get(FRAME_TYPES_VIEW_COOKIE)?.value);
  const categories = frameCategories();
  const categoryId =
    categories.find((category) => category.id === params.category)?.id ??
    defaultFrameCategory(categories);
  const query = (params.q ?? "").trim().toUpperCase().slice(0, 10);
  const site = getSite();
  const amount = (value: number | null) => (value === null ? "—" : formatNumber(value, value % 1 ? 2 : 0));
  const describe = (values: FrameTypeValues) =>
    `С: ${amount(values.costPrice)}, Р: ${amount(values.price)}, О: ${amount(values.wholesalePrice)}`;

  const summaries = categoryId ? listFrameTypeSummaries(categoryId) : [];
  const rows: FrameTypeListRow[] = summaries.map((summary) => ({
    type: summary.type,
    name: summary.name,
    sku: buildFrameSku({ number: "номер", storage: summary.storageCode, type: summary.type }),
    summary: summary.saved ? describe(summary.saved) : "цены для типа не заданы",
    values: summary.saved,
    storageCode: summary.storageCode,
    storageMixed: summary.storageMixed,
    productCount: summary.productCount,
    uniform: summary.uniform,
    stockQty: summary.stockQty,
  }));
  const categoryQuery = `?category=${encodeURIComponent(categoryId)}`;

  const rates = view === "wholesale" ? await currentRates() : { RUB: null, USD: null };
  const title = (
    <h1 className="text-xl font-semibold text-brand-900">
      Типы рамок <span className="tnum text-base font-medium text-brand-400">{summaries.length}</span>
    </h1>
  );
  const actions = (
    <div className="flex w-full items-center gap-2 sm:w-auto sm:gap-3">
      <ProductsViewSwitch view={view} scope="frame-types" />
      {categoryId && (
        <Link
          href={`/admin/frame-types/new/${categoryQuery}`}
          aria-label="Новый тип"
          className="btn-primary shrink-0 px-3 py-2 text-sm whitespace-nowrap sm:px-5"
        >
          <PlusIcon className="h-4 w-4" />
          <span className="max-sm:hidden">Новый тип</span>
        </Link>
      )}
    </div>
  );

  return (
    <div className="space-y-5">
      {!categoryId ? (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <div className="min-w-0 flex-1">{title}</div>
            {actions}
          </div>
          <p className="card p-10 text-center text-sm text-brand-400">
            Нет раздела рамок: нужен раздел без подразделов с подбором по машинам и словом «рамки» в
            названии.
          </p>
        </>
      ) : (
        <FrameTypeList
          rows={rows}
          categories={categories}
          categoryId={categoryId}
          initialQuery={query}
          initialStockOnly={params.stock === "1"}
          view={view}
          currencySymbol={site.currencySymbol}
          rates={rates}
          title={title}
          actions={actions}
        />
      )}
    </div>
  );
}
