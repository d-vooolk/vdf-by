"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { memo, useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";

import { FrameTypePriceFields } from "@/components/admin/FrameTypePriceFields";
import { FrameTypeStorageField } from "@/components/admin/FrameTypeStorageField";
import { FrameTypeStockField } from "@/components/admin/FrameTypeStockField";
import { startNavigationOverlay } from "@/components/admin/NavigationOverlay";
import { PrintLabelButton } from "@/components/admin/PrintLabelButton";
import { SpinnerIcon } from "@/components/icons";
import type { ProductsView } from "@/lib/admin-prefs";
import type { CurrencyRates } from "@/lib/currency";
import type { FrameTypeValues } from "@/lib/frame-types";

export interface FrameTypeListRow {
  type: string;
  name: string;
  sku: string;
  summary: string;
  values: FrameTypeValues | null;
  storageCode: string;
  storageMixed: boolean;
  productCount: number;
  uniform: boolean;
  stockQty: number | null;
}

interface FrameTypeListProps {
  rows: FrameTypeListRow[];
  categories: Array<{ id: string; name: string }>;
  categoryId: string;
  initialQuery: string;
  initialStockOnly: boolean;
  view: ProductsView;
  currencySymbol: string;
  rates: CurrencyRates;
  title: ReactNode;
  actions: ReactNode;
}

const QUERY_LENGTH = 10;
const PAGE_SIZE = 60;
const CHUNK_SIZE = 30;
const CHUNK_KEEP_MARGIN = 1500;

function listHref(categoryId: string, query: string, stockOnly: boolean): string {
  const params = new URLSearchParams({ category: categoryId });
  if (query) params.set("q", query);
  if (stockOnly) params.set("stock", "1");
  return `/admin/frame-types/?${params}`;
}

function normalizeQuery(value: string): string {
  return value.trim().toUpperCase().slice(0, QUERY_LENGTH);
}

export function FrameTypeList({
  rows,
  categories,
  categoryId,
  initialQuery,
  initialStockOnly,
  view,
  currencySymbol,
  rates,
  title,
  actions,
}: FrameTypeListProps) {
  const router = useRouter();
  const [input, setInput] = useState(initialQuery);
  const [switching, startSwitching] = useTransition();
  const [stockOnly, setStockOnly] = useState(initialStockOnly);
  const [query, setQuery] = useState(normalizeQuery(initialQuery));
  const [searching, startSearching] = useTransition();
  const [filtering, startFiltering] = useTransition();
  const stale = searching || filtering;
  const [limit, setLimit] = useState(PAGE_SIZE);
  const sentinel = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLFormElement>(null);

  const stockRows = useMemo(() => rows.filter((row) => (row.stockQty ?? 0) > 0), [rows]);
  const filtered = stockOnly ? stockRows : rows;

  const shown = useMemo(
    () =>
      query
        ? filtered.filter((row) => row.type.startsWith(query) || row.name.toUpperCase().includes(query))
        : filtered,
    [filtered, query],
  );

  const chunks = useMemo(() => {
    const list: FrameTypeListRow[][] = [];
    for (let start = 0; start < shown.length; start += CHUNK_SIZE) list.push(shown.slice(start, start + CHUNK_SIZE));
    return list;
  }, [shown]);
  const visibleChunks = useMemo(() => chunks.slice(0, Math.ceil(limit / CHUNK_SIZE)), [chunks, limit]);
  const visibleCount = Math.min(limit, shown.length);
  const hasMore = visibleCount < shown.length;

  useEffect(() => {
    const target = sentinel.current;
    if (!target || !hasMore) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setLimit((current) => current + PAGE_SIZE);
      },
      { rootMargin: "600px 0px" },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [hasMore, visibleCount]);

  const search = () => {
    const next = normalizeQuery(input);
    window.history.replaceState(null, "", listHref(categoryId, next, stockOnly));
    startSearching(() => {
      setQuery(next);
      setLimit(PAGE_SIZE);
    });
  };

  const toggleStockOnly = () => {
    const next = !stockOnly;
    window.history.replaceState(null, "", listHref(categoryId, query, next));
    const form = formRef.current;
    if (form && form.getBoundingClientRect().top < 0) form.scrollIntoView({ block: "start", behavior: "instant" });
    startFiltering(() => {
      setStockOnly(next);
      setLimit(PAGE_SIZE);
    });
  };

  const changeCategory = (nextCategoryId: string) => {
    startNavigationOverlay();
    startSwitching(() => router.push(listHref(nextCategoryId, normalizeQuery(input), stockOnly)));
  };

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">{title}</div>
        <button
          type="button"
          onClick={toggleStockOnly}
          aria-pressed={stockOnly}
          disabled={switching}
          className={`${stockOnly ? "btn-primary" : "btn-secondary"} shrink-0 px-3 py-2 text-sm whitespace-nowrap sm:px-4`}
        >
          В наличии
          {filtering ? (
            <SpinnerIcon className="h-4 w-4 animate-spin" />
          ) : (
            <span className="tnum opacity-70">{stockRows.length}</span>
          )}
        </button>
        {actions}
      </div>

      <form
        ref={formRef}
        onSubmit={(event) => {
          event.preventDefault();
          search();
        }}
        className="card flex flex-wrap items-end gap-3 p-4"
      >
        <div className="min-w-0 flex-1 sm:flex-none">
          <label htmlFor="q" className="label">
            Тип или название
          </label>
          <input
            id="q"
            type="search"
            value={input}
            onChange={(event) => setInput(event.target.value)}
            maxLength={QUERY_LENGTH}
            placeholder="110N"
            autoComplete="off"
            className="field tnum w-full py-2 text-sm sm:w-36"
          />
        </div>
        <button type="submit" disabled={searching} className="btn-secondary shrink-0 py-2 text-sm">
          {searching ? <SpinnerIcon className="h-4 w-4 animate-spin" /> : "Найти"}
        </button>
        {categories.length > 1 && (
          <div>
            <label htmlFor="category" className="label">
              Раздел
            </label>
            <select
              id="category"
              value={categoryId}
              onChange={(event) => changeCategory(event.target.value)}
              disabled={switching}
              className="field py-2 text-sm"
            >
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
          </div>
        )}
        {switching && <SpinnerIcon className="mb-2.5 h-5 w-5 animate-spin text-brand-500" />}
      </form>

      {shown.length === 0 ? (
        <p className="card p-10 text-center text-sm text-brand-400">
          {!rows.length
            ? "Типов пока нет — создайте первый."
            : stockOnly && !stockRows.length
              ? "Типов в наличии нет."
              : stockOnly
                ? "Такого типа в наличии нет."
                : "Такого типа нет."}
        </p>
      ) : (
        <div className={`transition-opacity ${stale || switching ? "opacity-60" : ""}`}>
          <FrameTypeRows
            chunks={visibleChunks}
            categoryId={categoryId}
            view={view}
            currencySymbol={currencySymbol}
            rates={rates}
          />
          {hasMore && (
            <div ref={sentinel} className="flex items-center justify-center gap-3 py-6 text-sm text-brand-500">
              <button type="button" onClick={() => setLimit((current) => current + PAGE_SIZE)} className="btn-ghost text-sm">
                Показать ещё · <span className="tnum">{visibleCount} из {shown.length}</span>
              </button>
            </div>
          )}
        </div>
      )}
    </>
  );
}

interface RowSettings {
  categoryId: string;
  view: ProductsView;
  rates: CurrencyRates;
  currencySymbol: string;
}

const FrameTypeRows = memo(function FrameTypeRows({
  chunks,
  ...settings
}: RowSettings & {
  chunks: FrameTypeListRow[][];
}) {
  return (
    <div className="card overflow-hidden">
      {chunks.map((chunk) => (
        <FrameTypeChunk key={chunk[0].type} rows={chunk} {...settings} />
      ))}
    </div>
  );
});

const FrameTypeChunk = memo(function FrameTypeChunk({
  rows,
  ...settings
}: RowSettings & {
  rows: FrameTypeListRow[];
}) {
  const ref = useRef<HTMLUListElement>(null);
  const [placeholderHeight, setPlaceholderHeight] = useState<number | null>(null);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new IntersectionObserver(
      ([entry]) => setPlaceholderHeight(entry.isIntersecting ? null : entry.boundingClientRect.height),
      { rootMargin: `${CHUNK_KEEP_MARGIN}px 0px` },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <ul
      ref={ref}
      className="-mt-px flex flex-col"
      style={placeholderHeight === null ? undefined : { height: placeholderHeight }}
    >
      {placeholderHeight === null &&
        rows.map((row) => <FrameTypeRow key={row.type} row={row} {...settings} />)}
    </ul>
  );
});

const FrameTypeRow = memo(function FrameTypeRow({
  row,
  categoryId,
  view,
  currencySymbol,
  rates,
}: RowSettings & {
  row: FrameTypeListRow;
}) {
  const categoryQuery = `?category=${encodeURIComponent(categoryId)}`;
  const linked =
    view === "wholesale" && Boolean(row.values?.costSource || row.values?.priceSource || row.values?.wholesaleSource);
  return (
    <li
      className={`flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-brand-100 px-4 pt-2.5 hover:bg-brand-50 sm:gap-x-4 sm:pt-3 ${
        linked ? "pb-5 sm:pb-5" : "pb-2.5 sm:pb-3"
      }`}
    >
      <Link
        href={`/admin/frame-types/${row.type}/${categoryQuery}`}
        prefetch={false}
        className="flex min-w-0 flex-1 basis-40 items-baseline gap-x-3 sm:basis-56 sm:gap-x-4"
      >
        <span className="tnum w-14 shrink-0 text-base font-semibold text-brand-900 sm:w-16">{row.type}</span>
        <span className="tnum shrink-0 text-sm whitespace-nowrap text-brand-500 sm:w-24">
          {row.productCount} {row.productCount === 1 ? "товар" : "товаров"}
        </span>
        {view === "standard" && (
          <span className="tnum min-w-0 flex-1 truncate text-xs text-brand-500">{row.summary}</span>
        )}
      </Link>
      {!row.uniform && (
        <span className="badge bg-amber-100 text-amber-900">у товаров разные значения</span>
      )}
      <div className="flex basis-full flex-wrap items-center gap-x-4 gap-y-2 sm:contents">
        {view === "warehouse" && (
          <span
            title="Артикул"
            className="tnum shrink-0 rounded-md bg-brand-100 px-2 py-1 text-xs font-medium text-brand-600 max-sm:hidden"
          >
            {row.sku}
          </span>
        )}
        {view === "wholesale" ? (
          <FrameTypePriceFields
            categoryId={categoryId}
            type={row.type}
            values={row.values}
            currencySymbol={currencySymbol}
            rates={rates}
          />
        ) : (
          <FrameTypeStorageField
            key={row.storageCode}
            categoryId={categoryId}
            type={row.type}
            initial={row.storageCode}
            mixed={row.storageMixed}
          />
        )}
        <FrameTypeStockField
          categoryId={categoryId}
          type={row.type}
          initial={row.stockQty}
          className="sm:order-last"
        />
      </div>
      <PrintLabelButton
        target={{ categoryId, type: row.type }}
        className="h-[2.125rem] px-2 py-0 text-brand-500 hover:text-brand-900"
      />
      <PrintLabelButton
        target={{ categoryId, type: row.type }}
        layout="number"
        className="h-[2.125rem] px-2 py-0 text-brand-500 hover:text-brand-900"
      />
    </li>
  );
});
