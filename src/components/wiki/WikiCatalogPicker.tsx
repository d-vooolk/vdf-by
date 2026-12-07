"use client";

import { Fragment, useEffect, useState } from "react";

import {
  ChevronDownIcon,
  ChevronRightIcon,
  CheckIcon,
  PlusIcon,
  SearchIcon,
  SpinnerIcon,
} from "@/components/icons";

import { wikiRequest } from "./api";
import type { CatalogCategory, CatalogFrameType, CatalogItem } from "./types";

const MIN_QUERY = 2;

/** Где человек в каталоге: дерево разделов → раздел, у переходных рамок — тип → машины */
type View =
  | { kind: "tree" }
  | { kind: "category"; category: CatalogCategory }
  | { kind: "frameTypes"; category: CatalogCategory }
  | { kind: "frameType"; category: CatalogCategory; type: string };

type Paged = { total: number; items: CatalogItem[] };

/** Список товаров постранично: «Показать ещё» догружает следующую страницу */
function usePaged(path: string | null) {
  const [state, setState] = useState<{
    path: string;
    data: Paged | null;
    error: boolean;
    more: boolean;
  }>({
    path: "",
    data: null,
    error: false,
    more: false,
  });

  useEffect(() => {
    if (!path) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      wikiRequest<Paged>(path)
        .then(
          (data) =>
            !cancelled && setState({ path, data, error: false, more: false }),
        )
        .catch(
          () =>
            !cancelled &&
            setState({ path, data: null, error: true, more: false }),
        );
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [path]);

  const current = path && state.path === path ? state : null;
  const loadMore = () => {
    if (!path || !current?.data) return;
    const offset = current.data.items.length;
    setState({ ...current, more: true });
    wikiRequest<Paged>(`${path}&offset=${offset}`)
      .then((next) =>
        setState((prev) =>
          prev.path === path && prev.data
            ? {
                ...prev,
                more: false,
                data: {
                  total: next.total,
                  items: [...prev.data.items, ...next.items],
                },
              }
            : prev,
        ),
      )
      .catch(() => setState((prev) => ({ ...prev, more: false })));
  };

  return {
    loading: Boolean(path) && !current,
    error: Boolean(current?.error),
    items: current?.data?.items ?? [],
    total: current?.data?.total ?? 0,
    loadingMore: Boolean(current?.more),
    loadMore,
  };
}

function Hint({ children }: { children: React.ReactNode }) {
  return (
    <p className="px-2 py-6 text-center text-sm text-brand-400">{children}</p>
  );
}

function Back({
  label,
  title,
  onClick,
}: {
  label: string;
  title: string;
  onClick: () => void;
}) {
  return (
    <div className="flex items-center gap-2 px-1 pb-1">
      <button
        type="button"
        onClick={onClick}
        className="btn-ghost px-2 py-1 text-sm"
      >
        <ChevronRightIcon className="h-4 w-4 rotate-180" />
        {label}
      </button>
      <span className="truncate text-sm font-medium text-brand-800">
        {title}
      </span>
    </div>
  );
}

export function WikiCatalogPicker({
  attached,
  onPick,
}: {
  attached: Set<string>;
  onPick: (item: CatalogItem) => Promise<void>;
}) {
  const [query, setQuery] = useState("");
  const [view, setView] = useState<View>({ kind: "tree" });
  const [adding, setAdding] = useState<string | null>(null);
  const [categories, setCategories] = useState<CatalogCategory[] | null>(null);
  const [categoriesError, setCategoriesError] = useState(false);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [types, setTypes] = useState<{
    categoryId: string;
    list: CatalogFrameType[];
  } | null>(null);
  const [typeFilter, setTypeFilter] = useState("");

  const needle = query.trim();
  const searching = needle.length >= MIN_QUERY;

  useEffect(() => {
    wikiRequest<{ categories: CatalogCategory[] }>("/catalog/")
      .then((data) => setCategories(data.categories))
      .catch(() => setCategoriesError(true));
  }, []);

  const frameCategoryId =
    view.kind === "frameTypes" || view.kind === "frameType"
      ? view.category.id
      : "";
  useEffect(() => {
    if (!frameCategoryId) return;
    wikiRequest<{ types: CatalogFrameType[] }>(
      `/catalog/?category=${encodeURIComponent(frameCategoryId)}&types=1`,
    )
      .then((data) =>
        setTypes({ categoryId: frameCategoryId, list: data.types }),
      )
      .catch(() => setTypes({ categoryId: frameCategoryId, list: [] }));
  }, [frameCategoryId]);

  const listPath = searching
    ? `/catalog/?q=${encodeURIComponent(needle)}`
    : view.kind === "category"
      ? `/catalog/?category=${encodeURIComponent(view.category.id)}`
      : view.kind === "frameType"
        ? `/catalog/?category=${encodeURIComponent(view.category.id)}&type=${encodeURIComponent(view.type)}`
        : null;
  const list = usePaged(listPath);

  const pick = async (item: CatalogItem) => {
    if (attached.has(item.id) || adding) return;
    setAdding(item.id);
    try {
      await onPick(item);
    } finally {
      setAdding(null);
    }
  };

  const openCategory = (category: CatalogCategory) => {
    setTypeFilter("");
    setView(
      category.frameTypes
        ? { kind: "frameTypes", category }
        : { kind: "category", category },
    );
  };

  const toggle = (id: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const rows = (carTitles: boolean) => {
    if (list.loading) return <Hint>Загрузка…</Hint>;
    if (list.error)
      return <Hint>Не удалось загрузить, попробуйте ещё раз</Hint>;
    if (!list.items.length)
      return <Hint>{searching ? "Ничего не нашлось" : "Здесь пусто"}</Hint>;
    return (
      <>
        {list.items.map((item) => {
          const isAttached = attached.has(item.id);
          return (
            <button
              key={item.id}
              type="button"
              disabled={isAttached}
              onClick={() => void pick(item)}
              className="flex w-full items-center gap-3 rounded-control px-2 py-1.5 text-left text-sm hover:bg-brand-50 disabled:opacity-50"
            >
              {item.image ? (
                <img
                  src={item.image}
                  alt=""
                  loading="lazy"
                  className="photo-bed h-9 w-9 rounded-control object-contain"
                />
              ) : (
                <span className="photo-bed h-9 w-9 rounded-control" />
              )}
              <span className="min-w-0 flex-1">
                <span className="block text-brand-800">
                  {carTitles && item.car ? item.car : item.title}
                </span>
                {(!carTitles && item.category) || item.inStock === false ? (
                  <span className="block text-xs text-brand-400">
                    {!carTitles && item.category}
                    {item.inStock === false &&
                      `${!carTitles && item.category ? " · " : ""}нет в наличии`}
                  </span>
                ) : null}
              </span>
              {isAttached ? (
                <CheckIcon className="h-4 w-4 text-accent-600" />
              ) : adding === item.id ? (
                <SpinnerIcon className="h-4 w-4 animate-spin text-brand-300" />
              ) : (
                <PlusIcon className="h-4 w-4 text-brand-400" />
              )}
            </button>
          );
        })}
        {list.items.length < list.total && (
          <button
            type="button"
            onClick={list.loadMore}
            disabled={list.loadingMore}
            className="btn-secondary mt-1 w-full py-2"
          >
            {list.loadingMore && (
              <SpinnerIcon className="h-4 w-4 animate-spin" />
            )}
            Показать ещё · {list.items.length} из {list.total}
          </button>
        )}
      </>
    );
  };

  const tree = () => {
    if (categoriesError)
      return <Hint>Не удалось загрузить разделы магазина</Hint>;
    if (!categories) return <Hint>Загрузка…</Hint>;
    const childrenOf = (id: string) =>
      categories.filter((c) => c.parentId === id);
    const row = (
      category: CatalogCategory,
      child: boolean,
      hasChildren: boolean,
    ) => (
      <div
        key={category.id}
        className={`flex items-center ${child ? "pl-6" : ""}`}
      >
        {hasChildren ? (
          <button
            type="button"
            onClick={() => toggle(category.id)}
            aria-label={expanded.has(category.id) ? "Свернуть" : "Раскрыть"}
            aria-expanded={expanded.has(category.id)}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control text-brand-400 hover:bg-brand-50"
          >
            {expanded.has(category.id) ? (
              <ChevronDownIcon className="h-4 w-4" />
            ) : (
              <ChevronRightIcon className="h-4 w-4" />
            )}
          </button>
        ) : (
          <span className="w-8 shrink-0" />
        )}
        <button
          type="button"
          onClick={() => openCategory(category)}
          disabled={category.count === 0}
          className="flex flex-1 items-center justify-between gap-2 rounded-control px-2 py-1.5 text-left text-sm text-brand-800 hover:bg-brand-50 disabled:opacity-40"
        >
          <span>{category.name}</span>
          <span className="tnum text-xs text-brand-400">{category.count}</span>
        </button>
      </div>
    );
    return categories
      .filter((c) => !c.parentId)
      .map((root) => {
        const children = childrenOf(root.id);
        return (
          <Fragment key={root.id}>
            {row(root, false, children.length > 0)}
            {expanded.has(root.id) &&
              children.map((child) => row(child, true, false))}
          </Fragment>
        );
      });
  };

  const frameTypes = (category: CatalogCategory) => {
    if (!types || types.categoryId !== category.id)
      return <Hint>Загрузка…</Hint>;
    const filter = typeFilter.trim().toLowerCase();
    const visible = types.list.filter(
      (t) =>
        !filter ||
        t.type.toLowerCase().includes(filter) ||
        t.marks.some((m) => m.toLowerCase().includes(filter)),
    );
    return (
      <>
        <input
          value={typeFilter}
          onChange={(event) => setTypeFilter(event.target.value)}
          placeholder={`Фильтр по типу или марке · типов: ${types.list.length}`}
          className="field mb-1 py-2 text-sm"
        />
        {visible.length === 0 && <Hint>Таких типов нет</Hint>}
        {visible.map((t) => (
          <button
            key={t.type}
            type="button"
            onClick={() =>
              setView({ kind: "frameType", category, type: t.type })
            }
            className="flex w-full items-center gap-3 rounded-control px-2 py-1.5 text-left text-sm hover:bg-brand-50"
          >
            <span className="tnum min-w-12 font-semibold text-brand-900">
              {t.type}
            </span>
            <span className="flex-1 text-xs text-brand-500">
              {t.count} авто · {t.marks.join(", ")}
              {t.count > t.marks.length && "…"}
            </span>
            <ChevronRightIcon className="h-4 w-4 text-brand-300" />
          </button>
        ))}
      </>
    );
  };

  const body = () => {
    if (searching) return rows(false);
    switch (view.kind) {
      case "category":
        return (
          <>
            <Back
              label="Разделы"
              title={view.category.name}
              onClick={() => setView({ kind: "tree" })}
            />
            {rows(false)}
          </>
        );
      case "frameTypes":
        return (
          <>
            <Back
              label="Разделы"
              title={`${view.category.name} · выберите тип`}
              onClick={() => setView({ kind: "tree" })}
            />
            {frameTypes(view.category)}
          </>
        );
      case "frameType":
        return (
          <>
            <Back
              label="Типы"
              title={`Тип ${view.type} · выберите авто`}
              onClick={() =>
                setView({ kind: "frameTypes", category: view.category })
              }
            />
            {rows(true)}
          </>
        );
      default:
        return tree();
    }
  };

  return (
    <div className="space-y-2">
      <div className="relative">
        <SearchIcon className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-brand-300" />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Найти товар: линзы, рамка, стекло…"
          className="field pl-9"
        />
      </div>
      {needle.length === 1 && (
        <p className="text-xs text-brand-400">Ещё хотя бы одна буква</p>
      )}
      <div className="max-h-96 space-y-0.5 overflow-y-auto rounded-control border border-brand-100 p-1">
        {body()}
      </div>
    </div>
  );
}
