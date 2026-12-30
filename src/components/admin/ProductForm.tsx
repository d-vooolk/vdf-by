"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useState, useTransition } from "react";
import { deleteProductAction, generateSkuAction, saveProductAction } from "@/app/admin/product-actions";
import { FaqTool, RewriteTool, type AiSettings } from "@/components/admin/AiTools";
import { ImportFromUrl, type ImportTarget } from "@/components/admin/ImportFromUrl";
import { ListBackLink } from "@/components/admin/ListBackLink";
import { CarFitmentEditor } from "@/components/admin/CarFitmentEditor";
import { CategoryPicker, type CategoryChoice } from "@/components/admin/CategoryPicker";
import { ComposerDialog } from "@/components/admin/ComposerDialog";
import type { ComposedImage } from "@/components/admin/ImageComposer";
import { ProductTwinsPanel } from "@/components/admin/ProductTwinsPanel";
import type { SplitModel } from "@/lib/product-split";
import type { TwinBrief } from "@/lib/product-twins";
import { cleanFaq, FaqEditor } from "@/components/admin/FaqEditor";
import { ImagePicker, UploadTrackerContext } from "@/components/admin/ImagePicker";
import { MoneyField } from "@/components/admin/MoneyField";
import { OptionGroupsEditor } from "@/components/admin/OptionGroupsEditor";
import { PrintLabelButton } from "@/components/admin/PrintLabelButton";
import { VideoPicker, type VideoBatch } from "@/components/admin/VideoPicker";
import {
  Field,
  NumberInput,
  Problems,
  Section,
  SlugField,
  Suggest,
} from "@/components/admin/form-parts";
import { CheckIcon, CopyIcon, PencilIcon, SpinnerIcon, TrashIcon } from "@/components/icons";
import type { ProductCar } from "@/lib/car-types";
import {
  effectiveDefaults,
  withMissingSpecs,
  withSwitchedDefaults,
  type CategoryWithDefaults,
} from "@/lib/category-defaults";
import { formatPrice, pluralize } from "@/lib/format";
import type { Product } from "@/lib/schema";
import { withSidesFollowingBase } from "@/lib/side-options";
import { carForTitle } from "@/lib/car-body";
import { productSkuBase } from "@/lib/sku";
import { DESCRIPTION_LIMIT, productSnippet, TITLE_LIMIT } from "@/lib/snippet";
import { toSlug } from "@/lib/slug.mjs";
import { optionStockTotal, stockedByQty } from "@/lib/variant";
import { LockedField, SpecsEditor, Margin, UnitPicker } from "./product-form-parts";

/**
 * Карточка товара.
 *
 * Форма отправляет не FormData, а готовый объект товара: внутри опции с
 * вложенными значениями, у каждого своя цена и своя галерея. Разложить такое
 * по плоским полям формы и собрать обратно можно, но это ровно тот код, в
 * котором заводятся ошибки вида «пропала галерея у второго цоколя».
 *
 * Проверяет объект всё равно zod на сервере (src/lib/store.ts) — здесь только
 * подсказки, чтобы не отправлять заведомо неполное.
 */

interface ProductFormProps {
  /** Существующий товар или заготовка нового. */
  product: Product;
  /** Список уже в порядке дерева: родитель, следом его подразделы. */
  categories: Array<CategoryChoice & CategoryWithDefaults & { carFitment: boolean }>;
  /** Бренды, которые уже есть в каталоге — для подсказки в поле бренда. */
  brands: string[];
  /**
   * Машины, к которым товар уже привязан. Живут отдельной таблицей, а не
   * полем товара: связь многие-ко-многим, и по ней строятся страницы
   * подбора.
   */
  cars: ProductCar[];
  /** Пусто при создании: у нового товара ещё нет прежнего кода. */
  previousId?: string;
  /** Готовые ссылки на миниатюры уже выбранных фото. */
  thumbs: Record<string, string>;
  currencySymbol: string;
  siteName: string;
  copiedFrom?: string;
  ai: AiSettings;
  frameType?: { type: string; categoryId: string };
  twins?: TwinBrief[];
  splitModels?: SplitModel[];
}

export function ProductForm({
  product: initial,
  categories,
  brands,
  cars: initialCars,
  previousId,
  thumbs,
  currencySymbol,
  siteName,
  copiedFrom,
  ai,
  frameType,
  twins = [],
  splitModels = [],
}: ProductFormProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const usesDefaults = !previousId && !copiedFrom;
  const [draft, setDraft] = useState<Product>(() => {
    if (frameType) return initial;
    const product = { ...initial, sku: productSkuBase(initial.sku, initial.storageCode) };
    return usesDefaults
      ? withSwitchedDefaults(product, {}, effectiveDefaults(categories, product.categoryId))
      : product;
  });
  const [importedThumbs, setImportedThumbs] = useState<Record<string, string>>({});
  const [cars, setCars] = useState<ProductCar[]>(initialCars);
  const [problems, setProblems] = useState<string[]>([]);
  const [saved, setSaved] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [skuPending, setSkuPending] = useState(false);
  const [uploads, setUploads] = useState(0);
  const [composerOpen, setComposerOpen] = useState(false);
  const [composed, setComposed] = useState<ComposedImage | null>(null);
  const [applyTwins, setApplyTwins] = useState(true);
  const trackUpload = useCallback(
    (delta: number) => setUploads((count) => count + delta),
    [],
  );

  const creating = !previousId;
  const savedStorageCode = initial.storageCode?.trim() ?? "";
  const printStorageButton =
    !creating && savedStorageCode && (draft.storageCode?.trim() ?? "") === savedStorageCode ? (
      <PrintLabelButton
        target={{ productId: initial.id }}
        layout="storage"
        className="border border-brand-200 px-3"
      />
    ) : null;
  const closeComposer = useCallback(() => setComposerOpen(false), []);
  const optionImageCount = draft.optionGroups.reduce(
    (sum, group) => sum + group.values.reduce((count, value) => count + (value.images?.length ?? 0), 0),
    0,
  );
  const clearOptionImages = () =>
    patch({
      optionGroups: draft.optionGroups.map((group) => ({
        ...group,
        values: group.values.map((value) => ({ ...value, images: undefined })),
      })),
    });

  const money = (value: number | null | undefined) =>
    value !== null && value !== undefined && value > 0 ? formatPrice(value, currencySymbol) : "—";

  const [skuEditing, setSkuEditing] = useState(false);
  const [identityTouched, setIdentityTouched] = useState({ slug: false, id: false });
  const [videoBatch, setVideoBatch] = useState<VideoBatch | null>(null);

  const patch = (changes: Partial<Product>) => {
    setDraft((current) => ({ ...current, ...changes }));
    setSaved(false);
  };

  const defaultCurrency = (usesDefaults && effectiveDefaults(categories, draft.categoryId).currency) || "BYN";

  const changeCategory = (categoryId: string) => {
    setDraft((current) => ({
      ...(usesDefaults
        ? withSwitchedDefaults(
            current,
            effectiveDefaults(categories, current.categoryId),
            effectiveDefaults(categories, categoryId),
          )
        : current),
      categoryId,
    }));
    setSaved(false);
  };

  const patchPrices = (changes: Partial<Product>) => {
    setDraft((current) => {
      const next = { ...current, ...changes };
      const [first, ...rest] = current.optionGroups;
      return first
        ? { ...next, optionGroups: [withSidesFollowingBase(first, current, next), ...rest] }
        : next;
    });
    setSaved(false);
  };

  /**
   * Папка для новых фото: по разделу и коду товара. Так в public/img
   * складывается понятная структура, а не свалка из тысячи файлов.
   */
  const folder = `${draft.categoryId || "misc"}/${draft.id || "new"}`;

  const category = categories.find((entry) => entry.id === draft.categoryId);
  const carFitment = category?.carFitment ?? false;
  const categoryName = category?.name ?? draft.categoryId;
  const snippet = productSnippet({
    product: draft,
    categoryName: category?.name,
    currencySymbol,
    siteName,
  });

  const titleIsAuto =
    draft.seoTitle === undefined || draft.seoTitle.trim() === snippet.generatedTitle;
  const descriptionIsAuto =
    draft.seoDescription === undefined ||
    draft.seoDescription.trim() === snippet.generatedDescription;

  const aiProduct = {
    title: draft.title,
    description: draft.description ?? "",
    categoryName: category?.name,
    brand: draft.brand,
    specs: draft.specs,
    options: draft.optionGroups.map(
      (group) => `${group.name}: ${group.values.map((value) => value.label).join(", ")}`,
    ),
    faq: draft.faq ?? [],
  };

  const titleChanges = (title: string): Partial<Product> => ({
    title,
    ...(creating && !identityTouched.slug ? { slug: toSlug(title) } : {}),
    ...(creating && !identityTouched.id ? { id: toSlug(title) } : {}),
  });

  const slugFromTitle = toSlug(draft.title);
  const slugLeftBehind =
    !creating &&
    draft.title.trim() !== initial.title.trim() &&
    draft.slug === initial.slug &&
    slugFromTitle !== "" &&
    slugFromTitle !== draft.slug;

  type ImportSnapshot = Pick<
    Product,
    "title" | "slug" | "id" | "specs" | "description" | "faq" | "images"
  >;
  const importTarget: ImportTarget<ImportSnapshot> = {
    context: {
      categoryName: category?.name,
      brand: draft.brand,
      options: aiProduct.options,
      faq: aiProduct.faq,
    },
    folder,
    snapshot: () => ({
      title: draft.title,
      slug: draft.slug,
      id: draft.id,
      specs: draft.specs,
      description: draft.description,
      faq: draft.faq,
      images: draft.images,
    }),
    restore: (snapshot) => patch(snapshot),
    onTitle: (title) => patch(titleChanges(title)),
    onSpecs: (specs) => {
      setDraft((current) => ({
        ...current,
        specs: usesDefaults
          ? withMissingSpecs(specs, effectiveDefaults(categories, current.categoryId).specs)
          : specs,
      }));
      setSaved(false);
    },
    onDescription: (description) => patch({ description }),
    onImages: (images) => {
      setImportedThumbs((current) => ({
        ...current,
        ...Object.fromEntries(images.map((image) => [image.path, image.thumb])),
      }));
      setDraft((current) => ({
        ...current,
        images: [
          ...current.images,
          ...images.map((image) => image.path).filter((path) => !current.images.includes(path)),
        ],
      }));
      setSaved(false);
    },
    onFaq: (items) => {
      setDraft((current) => ({
        ...current,
        faq: [
          ...(current.faq ?? []).filter((item) => item.q.trim() || item.a.trim()),
          ...items,
        ],
      }));
      setSaved(false);
    },
  };

  const save = () => {
    setProblems([]);
    const payload = clean(draft);
    if (titleIsAuto) payload.seoTitle = undefined;
    if (descriptionIsAuto) payload.seoDescription = undefined;
    startTransition(async () => {
      const result = await saveProductAction(
        payload,
        previousId,
        cars.map((car) => car.generationId),
        twins.length > 0 && applyTwins,
      );
      if (!result.ok) {
        setProblems(result.problems);
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }
      setSaved(true);
      // Наверх — там и сообщение об успехе, и начало карточки. Кнопка
      // «Сохранить» висит внизу, и без этого человек остаётся смотреть на
      // подвал формы, не понимая, сохранилось ли.
      window.scrollTo({ top: 0, behavior: "smooth" });
      if (creating) {
        router.push(`/admin/products/${result.id ?? draft.id}/`);
      } else {
        router.refresh();
      }
    });
  };

  /**
   * Новый артикул — с сервера: свободный номер видно только по всей базе.
   * Не в startTransition: тот же pending выключал бы кнопку «Сохранить».
   */
  const regenerateSku = async () => {
    setSkuPending(true);
    try {
      const result = await generateSkuAction();
      patch({ sku: result.sku });
    } finally {
      setSkuPending(false);
    }
  };

  const remove = () => {
    startTransition(async () => {
      const result = await deleteProductAction(draft.id);
      // Успешное удаление уводит на список и сюда не возвращается.
      if (result && !result.ok) setProblems(result.problems);
    });
  };

  return (
    <UploadTrackerContext.Provider value={trackUpload}>
    <div className="space-y-5 pb-24">
      {/* --------------------------- Шапка --------------------------- */}
      <div className="flex flex-wrap items-center gap-3">
        <ListBackLink
          fallback="/admin/products/"
          sources={["/admin/products/", "/admin/incomplete/", "/admin/out-of-stock/", "/admin/frame-types/*"]}
        >
          ← К списку
        </ListBackLink>
        <h1 className="text-xl font-semibold text-brand-900">
          {copiedFrom
            ? `Копия товара «${copiedFrom}»`
            : creating
              ? "Новый товар"
              : draft.title || "Без названия"}
        </h1>
        {!creating && (
          // Сохранённый адрес, а не из черновика: правка slug'а в форме ещё
          // ничего не создала, и ссылка вела бы на 404.
          <Link
            href={`/product/${initial.slug}/`}
            target="_blank"
            rel="noopener"
            className="text-xs text-brand-400 hover:text-brand-800"
          >
            Открыть на сайте ↗
          </Link>
        )}
        {!creating && (
          <div className="ml-auto flex items-center gap-2">
            <Link
              href={`/admin/products/new/?copy=${encodeURIComponent(initial.id)}`}
              title="Откроется новый товар с данными этого"
              className="btn-secondary py-2 text-sm"
            >
              <CopyIcon className="h-4 w-4" />
              Копировать
            </Link>
            <PrintLabelButton target={{ productId: initial.id }} withText className="py-2 text-sm" />
          </div>
        )}
      </div>

      <Problems items={problems} />

      {saved && (
        <p className="rounded-xl border border-green-300 bg-green-50 px-4 py-3 text-sm text-green-800">
          Сохранено. Страница на сайте уже обновилась.
        </p>
      )}

      <Section
        title="Сгенерировать по ссылке"
        note="Вставьте ссылку на товар с другого сайта: название возьмётся без указания стороны (левое, правое), описание перепишется, характеристики перенесутся, вопросы-ответы составятся по новому описанию. Остальное заполните сами."
      >
        <ImportFromUrl ready={ai.ready} target={importTarget} />
      </Section>

      {/* -------------------------- Основное -------------------------- */}
      <Section title="Основное">
        <div>
          <span className="label">
            Раздел<span className="text-red-600"> *</span>
          </span>
          <CategoryPicker
            categories={categories}
            value={draft.categoryId}
            onChange={changeCategory}
          />
        </div>

        <Field label="Название" required>
          <input
            value={draft.title}
            onChange={(event) => {
              // Адрес и код подставляем сами, пока товар новый и их не трогали
              // руками. У существующего товара менять их нельзя.
              patch(titleChanges(event.target.value));
            }}
            className="field"
            placeholder="Линзы Hella 3R G5 Bi-Xenon"
          />
          <span className="tnum mt-1 block truncate text-xs text-brand-400">/product/{draft.slug || "…"}/</span>
        </Field>

        {slugLeftBehind && (
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            <span className="min-w-0 flex-1">
              Название изменилось, а адрес остался прежним. Если товар теперь другой, например исправлена
              модель машины, обновите и адрес: со старого встанет переадресация.
            </span>
            <button
              type="button"
              onClick={() => patch({ slug: slugFromTitle })}
              className="btn-secondary py-1.5 text-xs"
            >
              Обновить адрес
            </button>
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Бренд"
            hint="Попадает в фильтр каталога. Начните вводить — предложим из уже заведённых"
          >
            <Suggest
              value={draft.brand ?? ""}
              onChange={(brand) => patch({ brand })}
              options={brands}
              placeholder="Hella"
            />
          </Field>
        </div>

        {frameType && (
          <p className="rounded-xl border border-brand-200 bg-brand-50 px-4 py-3 text-sm text-brand-700">
            Себестоимость, цена, оптовая цена, вес, артикул и складской номер задаются в{" "}
            <Link
              href={`/admin/frame-types/${frameType.type}/?category=${encodeURIComponent(frameType.categoryId)}`}
              className="font-medium underline"
            >
              типе рамки {frameType.type}
            </Link>{" "}
            — там они меняются сразу у всех его товаров.
          </p>
        )}

        <div className="grid gap-4 sm:grid-cols-3">
          {frameType ? (
            <LockedField label="Себестоимость" value={money(draft.costPrice)} />
          ) : (
            <MoneyField
              key={defaultCurrency}
              label="Себестоимость"
              defaultCurrency={defaultCurrency}
              value={draft.costPrice ?? null}
              source={draft.costSource ?? null}
              rounding="kopeck"
              currencySymbol={currencySymbol}
              placeholder="не задана"
              onChange={(costPrice, costSource) =>
                patch({ costPrice, costSource: costSource ?? undefined })
              }
            />
          )}

          <UnitPicker value={draft.unit ?? ""} onChange={(unit) => patch({ unit })} />
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
          {frameType ? (
            <LockedField label="Цена розницы" value={money(draft.price > 0 ? draft.price : null)} />
          ) : (
            <MoneyField
              key={defaultCurrency}
              label="Цена розницы"
              defaultCurrency={defaultCurrency}
              value={draft.price > 0 ? draft.price : null}
              source={draft.priceSource ?? null}
              rounding="ruble"
              currencySymbol={currencySymbol}
              onChange={(price, priceSource) =>
                patchPrices({ price: price ?? 0, priceSource: priceSource ?? undefined })
              }
            />
          )}

          <div className="min-w-0 sm:col-span-2">
            <Margin
              kind="retail"
              price={draft.price}
              cost={draft.costPrice ?? null}
              currencySymbol={currencySymbol}
              hasOptions={draft.optionGroups.length > 0}
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
          {frameType ? (
            <LockedField label="Оптовая цена" value={money(draft.wholesalePrice)} />
          ) : (
            <MoneyField
              key={defaultCurrency}
              label="Оптовая цена"
              defaultCurrency={defaultCurrency}
              value={draft.wholesalePrice ?? null}
              source={draft.wholesaleSource ?? null}
              rounding="ruble"
              currencySymbol={currencySymbol}
              placeholder="нет"
              onChange={(wholesalePrice, wholesaleSource) =>
                patchPrices({ wholesalePrice, wholesaleSource: wholesaleSource ?? undefined })
              }
            />
          )}

          <div className="min-w-0 sm:col-span-2">
            <Margin
              kind="wholesale"
              price={draft.wholesalePrice ?? 0}
              cost={draft.costPrice ?? null}
              currencySymbol={currencySymbol}
              hasOptions={draft.optionGroups.length > 0}
            />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {frameType ? (
            <LockedField label="Артикул" value={draft.sku || "—"} />
          ) : (
            <div>
              <span className="label">Основной артикул</span>
              <div className="flex">
                <input
                  value={draft.sku ?? ""}
                  onChange={(event) => patch({ sku: event.target.value })}
                  readOnly={!skuEditing}
                  aria-label="Основной артикул"
                  className="field tnum min-w-0 flex-1 rounded-r-none read-only:bg-brand-50 read-only:text-brand-600"
                  inputMode="numeric"
                />
                <button
                  type="button"
                  onClick={() => setSkuEditing((editing) => !editing)}
                  aria-label={skuEditing ? "Готово" : "Изменить артикул"}
                  title={skuEditing ? "Готово" : "Изменить артикул"}
                  className={`flex w-11 shrink-0 items-center justify-center rounded-r-control border border-l-0 border-brand-200 ${
                    skuEditing ? "bg-brand-700 text-white" : "bg-brand-50 text-brand-500 hover:text-brand-900"
                  }`}
                >
                  {skuEditing ? <CheckIcon className="h-4 w-4" /> : <PencilIcon className="h-4 w-4" />}
                </button>
              </div>

              <button
                type="button"
                onClick={regenerateSku}
                disabled={skuPending}
                className="btn-secondary mt-2 py-1.5 text-xs"
              >
                {skuPending ? (
                  <>
                    <SpinnerIcon className="h-4 w-4 animate-spin" />
                    Генерируем…
                  </>
                ) : draft.sku ? (
                  "Перегенерировать"
                ) : (
                  "Сгенерировать"
                )}
              </button>
            </div>
          )}

          {frameType ? (
            <div className="flex items-end gap-2">
              <div className="min-w-0 flex-1">
                <LockedField label="Складской номер" value={draft.storageCode || "—"} />
              </div>
              {printStorageButton}
            </div>
          ) : (
            <Field label="Складской номер">
              <div className="flex gap-2">
                <input
                  value={draft.storageCode ?? ""}
                  onChange={(event) => patch({ storageCode: event.target.value })}
                  className="field"
                  placeholder="А-12-3"
                />
                {printStorageButton}
              </div>
            </Field>
          )}

          <Field label="Плашка на карточке">
            <input
              value={draft.badge ?? ""}
              onChange={(event) => patch({ badge: event.target.value })}
              placeholder="Хит, Новинка, Распродажа"
              className="field"
            />
          </Field>

          <Field label="Остаток на складе">
            <NumberInput
              integer
              value={optionStockTotal(draft) ?? draft.stockQty ?? null}
              onChange={(stockQty) => patch({ stockQty, inStock: stockedByQty(stockQty) })}
              placeholder="нет в наличии"
              disabled={optionStockTotal(draft) !== null}
              className="field tnum disabled:bg-brand-50 disabled:text-brand-400"
            />
          </Field>

          {frameType ? (
            <LockedField label="Вес, кг" value={draft.weight ? String(draft.weight) : "—"} />
          ) : (
            <Field label="Вес, кг">
              <NumberInput
                value={draft.weight ?? null}
                onChange={(weight) => patch({ weight: weight && weight > 0 ? weight : null })}
                placeholder="не указан"
                className="field tnum"
              />
            </Field>
          )}
        </div>

      </Section>

      {/* --------------------------- Тексты -------------------------- */}
      <Section title="Описание">
        <textarea
          value={draft.description ?? ""}
          onChange={(event) => patch({ description: event.target.value })}
          rows={10}
          aria-label="Описание"
          className="field resize-y"
        />

        <RewriteTool
          settings={ai}
          product={aiProduct}
          onRewrite={(description) => patch({ description })}
        />
      </Section>

      {/* ---------------------------- Фото --------------------------- */}
      <Section
        title="Фото и видео"
      >
        <ImagePicker
          value={draft.images}
          onChange={(images) => patch({ images })}
          folder={folder}
          thumbs={{ ...thumbs, ...importedThumbs }}
          label="Общая галерея"
          removableBackground
          onVideos={(files) => setVideoBatch((current) => ({ id: (current?.id ?? 0) + 1, files }))}
        />

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="btn-secondary"
            onClick={() => {
              setComposed(null);
              setComposerOpen(true);
            }}
          >
            Сделать картинку с автомобилем
          </button>
          {optionImageCount > 0 && (
            <button type="button" className="btn-secondary" onClick={clearOptionImages}>
              <TrashIcon className="h-4 w-4" />
              Очистить фото в опциях ({optionImageCount} фото)
            </button>
          )}
        </div>

        {composerOpen && (
          <ComposerDialog
            initialGenerationId={carForTitle(cars, draft.title)?.generationId}
            productTitle={draft.title}
            productImages={draft.images.map((path) => ({
              path,
              thumb: importedThumbs[path] ?? thumbs[path] ?? "",
            }))}
            folder={folder}
            twins={previousId && twins.length ? { productId: previousId, titles: twins.map((twin) => twin.title) } : undefined}
            onClose={closeComposer}
            onSaved={(image) => {
              setImportedThumbs((current) => ({ ...current, [image.path]: image.thumb }));
              setDraft((current) => ({
                ...current,
                images: current.images.includes(image.path) ? current.images : [...current.images, image.path],
              }));
              setSaved(false);
              setComposed(image);
              setComposerOpen(false);
            }}
          />
        )}

        {composed && !saved && draft.images.includes(composed.path) && (
          <p className="text-sm text-emerald-700" role="status">
            Картинка добавлена в галерею товара. Не забудьте сохранить товар.
            {composed.twins?.map((twin) => (
              <span key={twin.id} className={`block ${twin.ok ? "" : "text-red-700"}`}>
                {twin.title}: {twin.ok ? `добавлена картинка с ${twin.message}` : twin.message}
              </span>
            ))}
          </p>
        )}

        <VideoPicker
          value={draft.videos ?? []}
          onChange={(videos) => patch({ videos })}
          folder={folder}
          incoming={videoBatch}
        />
      </Section>

      {/* ---------------------- Характеристики ----------------------- */}
      <Section title="Характеристики">
        <SpecsEditor
          value={draft.specs}
          onChange={(specs) => patch({ specs })}
        />
      </Section>

      {/* ---------------------------- Опции -------------------------- */}
      <Section
        title="Опции"
      >
        <OptionGroupsEditor
          value={draft.optionGroups}
          onChange={(optionGroups) => {
            const total = optionStockTotal({ optionGroups });
            patch(
              total === null
                ? { optionGroups }
                : { optionGroups, stockQty: total, inStock: stockedByQty(total) },
            );
          }}
          folder={folder}
          thumbs={thumbs}
          currencySymbol={currencySymbol}
          basePrice={draft.price}
          baseWholesale={draft.wholesalePrice ?? null}
          sideBase={{
            price: draft.price,
            oldPrice: draft.oldPrice,
            wholesalePrice: draft.wholesalePrice,
            priceSource: draft.priceSource,
            wholesaleSource: draft.wholesaleSource,
            weight: draft.weight,
            sku: draft.sku,
          }}
        />
      </Section>

      {/* ------------------------ Автомобили ------------------------- */}
      {carFitment ? (
        <Section
          title="Подходит к автомобилям"
          note="Товар появится на страницах подбора этих машин, а на его странице встанут ссылки на них. Необязательно: без привязок товар живёт в каталоге как обычно."
        >
          <CarFitmentEditor
            value={cars}
            onChange={(next) => {
              setCars(next);
              setSaved(false);
            }}
          />
        </Section>
      ) : (
        cars.length > 0 && (
          <Section title="Подходит к автомобилям">
            <p className="text-sm text-brand-500">
              Раздел «{categoryName}» не подбирается по автомобилю. Машины у
              этого товара сохранены —{" "}
              {pluralize(cars.length, "привязка", "привязки", "привязок")}, — но
              на витрине их нет и править их здесь нельзя. Включите у раздела
              подбор по автомобилю, и они вернутся.
            </p>
          </Section>
        )
      )}

      {!creating && carFitment && (
        <Section
          title="Связанные товары"
          note="Одно и то же изделие для разных машин: у каждого товара своя страница и картинка со своей машиной, а цены, склад, коды поставщика и характеристики общие."
        >
          <ProductTwinsPanel productId={initial.id} productSlug={initial.slug} twins={twins} models={splitModels} />
        </Section>
      )}

      {/* ------------------------ Вопросы-ответы --------------------- */}
      <Section
        title="Вопросы и ответы"
      >
        <FaqEditor
          value={draft.faq ?? []}
          onChange={(faq) => patch({ faq })}
          actions={
            <FaqTool
              settings={ai}
              product={aiProduct}
              onGenerate={(items) =>
                patch({
                  faq: [
                    ...(draft.faq ?? []).filter((item) => item.q.trim() || item.a.trim()),
                    ...items,
                  ],
                })
              }
            />
          }
        />
      </Section>

      {/* --------------------------- Поиск --------------------------- */}
      <Section
        title="Поиск и SEO"
      >
        <div>
          <Field
            label="Заголовок для поиска"
            hint={`${snippet.fullTitle.length} / ${TITLE_LIMIT}${titleIsAuto ? " · собран автоматически" : ""}`}
          >
            <input
              value={titleIsAuto ? snippet.generatedTitle : (draft.seoTitle ?? "")}
              onChange={(event) => patch({ seoTitle: event.target.value })}
              className="field"
            />
          </Field>
        </div>

        <div>
          <Field
            label="Описание для поиска"
            hint={`${snippet.description.length} / ${DESCRIPTION_LIMIT}${descriptionIsAuto ? " · собрано автоматически" : ""}`}
          >
            <textarea
              value={
                descriptionIsAuto ? snippet.generatedDescription : (draft.seoDescription ?? "")
              }
              onChange={(event) => patch({ seoDescription: event.target.value })}
              rows={3}
              className="field resize-y"
            />
          </Field>
        </div>

        <div className="rounded-xl border border-brand-100 bg-brand-50/60 p-4">
          <p className="mb-2 text-xs font-medium text-brand-400">
            Так страница может выглядеть в выдаче
            {titleIsAuto && descriptionIsAuto ? " — собрано автоматически" : ""}
          </p>
          <p className="text-xs text-brand-500">
            /product/{draft.slug || "…"}/
          </p>
          <p
            className={`mt-0.5 text-base leading-snug ${
              snippet.fullTitle.length > TITLE_LIMIT ? "text-red-700" : "text-[#1a0dab]"
            }`}
          >
            {snippet.fullTitle}
          </p>
          <p
            className={`mt-1 text-sm ${
              snippet.description.length > DESCRIPTION_LIMIT
                ? "text-red-700"
                : "text-brand-600"
            }`}
          >
            {snippet.description}
          </p>
          {(snippet.fullTitle.length > TITLE_LIMIT ||
            snippet.description.length > DESCRIPTION_LIMIT) && (
            <p className="mt-2 text-xs text-red-700">
              Красным — длиннее, чем покажет поисковик: хвост обрежется.
            </p>
          )}
        </div>
      </Section>

      <details className="card">
        <summary className="cursor-pointer px-4 py-4 text-sm font-bold text-brand-900 sm:px-5">
          Адрес и код
        </summary>
        <div className="grid items-start gap-4 px-4 pb-4 sm:grid-cols-2 sm:px-5 sm:pb-5">
          <SlugField
            label="Адрес (slug)"
            value={draft.slug}
            fromName={slugFromTitle}
            saved={creating ? undefined : initial.slug}
            preview={(slug) => `/product/${slug || "…"}/`}
            onChange={(slug) => {
              setIdentityTouched((current) => ({ ...current, slug: true }));
              patch({ slug: toSlug(slug) });
            }}
          />
          <Field
            label="Код (id)"
            required
            hint={
              creating
                ? "Внутренний, покупателю не виден. Если занят, к нему добавится номер"
                : "Не меняется: по нему товар связан с заказами и корзинами. Созданию других товаров не мешает"
            }
          >
            <input
              value={draft.id}
              onChange={(event) => {
                setIdentityTouched((current) => ({ ...current, id: true }));
                patch({ id: toSlug(event.target.value) });
              }}
              disabled={!creating}
              className="field disabled:bg-brand-50 disabled:text-brand-400"
            />
          </Field>
        </div>
      </details>

      {/* ------------------------ Панель снизу ----------------------- */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-brand-100 bg-white/95 backdrop-blur">
        <div className="container-page flex items-center gap-3 py-3">
          {!creating && (
            <>
              {confirmDelete ? (
                <>
                  <button
                    type="button"
                    onClick={remove}
                    disabled={pending}
                    className="btn-primary bg-red-700 py-2 text-sm hover:bg-red-800"
                  >
                    Да, удалить навсегда
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="btn-ghost py-2 text-sm"
                  >
                    Отмена
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="btn-ghost py-2 text-sm text-red-700 hover:bg-red-50"
                >
                  <TrashIcon className="h-4 w-4" />
                  Удалить
                </button>
              )}
            </>
          )}

          {twins.length > 0 && (
            <label
              className="ml-auto flex cursor-pointer items-center gap-2 text-xs text-brand-700"
              title={`Цены, склад, складской номер, коды поставщика, опции и характеристики перенесутся в: ${twins.map((twin) => twin.title).join(", ")}`}
            >
              <input
                type="checkbox"
                checked={applyTwins}
                onChange={(event) => setApplyTwins(event.target.checked)}
                className="h-4 w-4 rounded border-brand-300 text-brand-700"
              />
              Применить ко всем связанным ({twins.length})
            </label>
          )}

          <button
            type="button"
            onClick={save}
            disabled={pending || uploads > 0}
            className={`btn-primary py-2 text-sm ${twins.length > 0 ? "" : "ml-auto"}`}
          >
            {uploads > 0 ? (
              <>
                <SpinnerIcon className="h-4 w-4 animate-spin" />
                Загружаются фото…
              </>
            ) : pending ? (
              <>
                <SpinnerIcon className="h-4 w-4 animate-spin" />
                Сохраняем…
              </>
            ) : creating ? (
              "Создать товар"
            ) : (
              "Сохранить"
            )}
          </button>
        </div>
      </div>
    </div>
    </UploadTrackerContext.Provider>
  );
}

/* ------------------------------------------------------------------ */

/**
 * Убирает пустые необязательные поля перед отправкой.
 *
 * Схема у нас строгая: пустая строка в seoTitle — это не «не заполнено», а
 * заполненное пустотой, и на странице появился бы пустой тег. Заодно
 * выбрасываем недописанные строки характеристик.
 */
function clean(product: Product): Product {
  const trimmed = (value: string | undefined | null) => {
    const text = (value ?? "").trim();
    return text.length ? text : undefined;
  };

  return {
    ...product,
    title: product.title.trim(),
    brand: trimmed(product.brand),
    unit: trimmed(product.unit),
    sku: trimmed(product.sku),
    badge: trimmed(product.badge),
    description: trimmed(product.description),
    seoTitle: trimmed(product.seoTitle),
    seoDescription: trimmed(product.seoDescription),
    oldPrice: product.oldPrice ? product.oldPrice : null,
    // null и undefined схема принимает одинаково, но в JSON товара лишний
    // ключ со значением null оставлять незачем.
    stockQty: product.stockQty ?? undefined,
    weight: product.weight ?? undefined,
    costPrice: product.costPrice ?? undefined,
    priceSource: product.priceSource ?? undefined,
    wholesaleSource: product.wholesaleSource ?? undefined,
    costSource: product.costSource ?? undefined,
    storageCode: trimmed(product.storageCode),
    featured: product.featured ? true : undefined,
    videos: product.videos?.length ? product.videos : undefined,
    specs: product.specs.filter((spec) => spec.name.trim() && spec.value.trim()),
    faq: cleanFaq(product.faq),
  };
}
