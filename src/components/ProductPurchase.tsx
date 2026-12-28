"use client";

import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import { AddToCartButton } from "@/components/AddToCartButton";
import { ContactButtons } from "@/components/ContactButtons";
import {
  CheckIcon,
  ChevronRightIcon,
  CloseIcon,
  MinusIcon,
  PlusIcon,
  ShieldIcon,
  TruckIcon,
} from "@/components/icons";
import { ImagePlaceholder, Picture } from "@/components/Picture";
import { QuickOrder, type QuickShippingMethod } from "@/components/QuickOrder";
import { ServiceOffer } from "@/components/ServiceOffer";
import { trackGoal } from "@/lib/analytics";
import type { Channel } from "@/lib/contacts";
import { formatPrice } from "@/lib/format";
import { pickUrl, type ImageMap } from "@/lib/image-types";
import type { Product } from "@/lib/schema";
import {
  defaultSelection,
  hasPrice,
  PRICE_ON_REQUEST,
  resolveVariant,
  selectionFromQuery,
  variantQuery,
  variantStockQty,
  type Selection,
  type VariantProduct,
} from "@/lib/variant";
import { useAccount, useStaffPrices, useStockVisible, useWholesalePrice } from "@/store/account";
import {
  lineLimit,
  NO_MORE_STOCK,
  stockLimited,
  useCart,
  useHydrated,
} from "@/store/cart";

/**
 * Галерея, выбор опций и кнопка заказа.
 *
 * Клиентский компонент, но при сборке он рендерится и на сервере — в HTML
 * попадает вариант по умолчанию со своей ценой и фотографиями. Краулер и
 * пользователь с медленным интернетом видят готовую страницу сразу, а
 * JavaScript нужен только для переключения опций.
 *
 * Логика выбора живёт в lib/variant.ts, здесь только отображение.
 */

export type PurchaseProduct = VariantProduct &
  Pick<Product, "title" | "unit" | "stockQty" | "videos">;

const SWIPE_CLOSE_PX = 90;

function shortUnit(unit: string | undefined): string {
  return (unit ?? "").trim().replace(/^комплект/i, "комп").replace(/^шт\.$/i, "шт");
}
const SLIDE_GAP_PX = 24;
const SLIDE_COMMIT_SHARE = 0.25;
const SLIDE_FLICK_SPEED = 0.4;
const SLIDE_FALLBACK_MS = 600;

interface ProductPurchaseProps {
  product: PurchaseProduct;
  /** Записи манифеста только для фото этого товара — не весь манифест. */
  images: ImageMap;
  currencySymbol: string;
  currency: string;
  deliveryNote: string;
  warranty: string;
  /** Куда уходит быстрый заказ и каким способом получения он помечается. */
  orderEndpoint: string;
  quickDeliveryId: string;
  quickPickupId: string | null;
  quickShipping: QuickShippingMethod[];
  phone: string;
  phoneHref: string;
  /** Telegram, Viber, WhatsApp — уже с готовым текстом вопроса по товару. */
  messengers: Channel[];
  fitCheck: Channel[] | null;
  workshop: { href: string; anchor: string } | null;
}

/**
 * Следующая позиция в галерее по кругу.
 *
 * Вынесена из компонента, потому что вызывается и из кнопок, и из
 * обработчика клавиш: будь она внутри, попала бы в зависимости эффекта и
 * заставляла бы его переподписываться на каждый рендер.
 */
function shift(
  current: { key: string; index: number },
  galleryKey: string,
  count: number,
  delta: number,
): { key: string; index: number } {
  // Набор фотографий мог смениться (переключили цоколь) — тогда считаем от
  // первого кадра, а не от позиции в прежней галерее.
  const at =
    current.key === galleryKey
      ? Math.max(0, Math.min(current.index, count - 1))
      : 0;
  return { key: galleryKey, index: (at + delta + count) % count };
}

/* ------------------------------------------------------------------ */

/**
 * Строка параметров адреса — как внешний источник данных.
 *
 * Через useSyncExternalStore, а не через эффект с setState: при сборке
 * адресной строки не существует, и серверный снимок здесь пустой. React
 * отрисует страницу ровно так, как она лежит в HTML, сверит снимок сразу
 * после гидратации и перерисует, только если в адресе действительно что-то
 * было. Ни расхождения разметки, ни лишнего прохода на обычном заходе.
 */
function subscribeToUrl(onChange: () => void): () => void {
  // Наши собственные replaceState события не рождают, и это к лучшему:
  // выбор опции и так живёт в состоянии. Слушаем только кнопки браузера.
  window.addEventListener("popstate", onChange);
  return () => window.removeEventListener("popstate", onChange);
}

const readUrlSearch = () => window.location.search;
const readEmptySearch = () => "";

function useUrlSearch(): string {
  return useSyncExternalStore(
    subscribeToUrl,
    readUrlSearch,
    readEmptySearch,
  );
}

export function ProductPurchase({
  product,
  images,
  currencySymbol,
  currency,
  deliveryNote,
  warranty,
  orderEndpoint,
  quickDeliveryId,
  quickPickupId,
  quickShipping,
  phone,
  phoneHref,
  messengers,
  fitCheck,
  workshop,
}: ProductPurchaseProps) {
  /*
   * Выбранный вариант. Пока по опциям не щёлкали — он берётся из адреса
   * страницы: /product/…/?cokol=h7 открывает сразу этот цоколь.
   *
   * Такие адреса стоят в разметке товара (по одному предложению на каждую
   * комбинацию) и по ним приходят из выдачи, значит, они обязаны работать.
   */
  const search = useUrlSearch();
  const [chosen, setChosen] = useState<Selection | null>(null);
  const selection: Selection = chosen ?? {
    ...defaultSelection(product),
    ...selectionFromQuery(product, search),
  };

  const [qty, setQty] = useState(1);
  const [lightbox, setLightbox] = useState(false);

  const choose = (groupId: string, valueId: string) => {
    const next = { ...selection, [groupId]: valueId };
    setChosen(next);
    // Адрес обновляем без новой записи в истории: «назад» должен уводить со
    // страницы товара, а не отматывать переключения цоколя по одному.
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}${variantQuery(product, next)}`,
    );
  };

  const variant = resolveVariant(product, selection);
  const shownStockQty = variantStockQty(product, variant);
  const priced = hasPrice(variant.price);
  const wholesale = useWholesalePrice(variant.key);
  const signedIn = useAccount((state) => state.status === "customer");
  const staff = useStaffPrices();
  const stockVisible = useStockVisible();

  /*
   * Сколько этого варианта уже лежит в корзине.
   *
   * От этого зависит, показывать ли выбор количества слева от кнопки. Пока
   * товара в корзине нет, поле нужно: оно говорит, сколько штук положить.
   * Как только он там оказался, кнопка сама превращается в счётчик — и два
   * поля ввода количества подряд начинают спорить друг с другом: в одном
   * «1», в другом «3», и непонятно, какое из них настоящее.
   */
  const inCart = useCart(
    (state) => state.items.find((line) => line.key === variant.key)?.qty ?? 0,
  );
  const hydrated = useHydrated();
  const maxQty = Math.max(1, lineLimit({ stock: shownStockQty }));
  const orderQty = Math.min(qty, maxQty);
  const [noMoreShown, setNoMoreShown] = useState(false);
  const qtyAtStock = stockLimited({ stock: shownStockQty }, orderQty);
  const noMore = noMoreShown && qtyAtStock;
  const increaseQty = () => {
    if (qtyAtStock) setNoMoreShown(true);
    else setQty(Math.min(maxQty, orderQty + 1));
  };
  const choosingQty = staff || !hydrated || inCart === 0;
  const gallery = variant.images;

  // Активное фото сбрасывается, когда сменился набор фотографий: после
  // переключения цоколя «третье фото» прежней галереи ничего не значит.
  const galleryKey = gallery.join("|");
  const [active, setActive] = useState({ key: galleryKey, index: 0 });
  const index =
    active.key === galleryKey
      ? Math.max(0, Math.min(active.index, gallery.length - 1))
      : 0;
  const setIndex = (next: number) => setActive({ key: galleryKey, index: next });

  const videos = product.videos ?? [];
  const [videoIndex, setVideoIndex] = useState<number | null>(null);
  const activeVideo = videoIndex === null ? null : (videos[videoIndex] ?? null);
  const showImage = (position: number) => {
    setVideoIndex(null);
    setIndex(position);
  };

  const mainPath = gallery[index];
  const mainEntry = images[mainPath] ?? null;
  const unitLabel = priced ? shortUnit(product.unit) : "";
  const altText = `${product.title}${variant.label ? `, ${variant.label}` : ""}`;

  /**
   * Листание по кругу: с последнего фото вперёд — на первое.
   *
   * Через функцию-обновитель, а не через вычисленный выше index: тогда
   * текущая позиция не нужна ни здесь, ни в списке зависимостей эффекта с
   * обработчиком клавиш — иначе он переподписывался бы на каждое нажатие
   * стрелки.
   */
  const count = gallery.length;
  const step = (delta: number) => {
    if (count < 2) return;
    setActive((current) => shift(current, galleryKey, count, delta));
  };

  /*
   * Пока фото открыто на весь экран, страница под ним не прокручивается.
   *
   * Без этого колесо мыши и пролистывание пальцем уезжали в страницу за
   * фоном: на телефоне свайп по фото листал каталог, а закрыв окно, человек
   * оказывался совсем не там, где был.
   *
   * Отступ справа компенсирует исчезнувшую полосу прокрутки — иначе вся
   * страница дёргается вправо на её ширину в момент открытия.
   */
  useEffect(() => {
    if (!lightbox) return;
    const previousOverflow = document.body.style.overflow;
    const previousPadding = document.body.style.paddingRight;
    const scrollbar = window.innerWidth - document.documentElement.clientWidth;
    document.body.style.overflow = "hidden";
    document.body.style.paddingRight = scrollbar > 0 ? `${scrollbar}px` : previousPadding;
    return () => {
      document.body.style.overflow = previousOverflow;
      document.body.style.paddingRight = previousPadding;
    };
  }, [lightbox]);

  const [slideX, setSlideX] = useState(0);
  const [sliding, setSliding] = useState(false);
  const pendingStep = useRef(0);

  const slideDistance = () => window.innerWidth + SLIDE_GAP_PX;
  const finishSlide = () => {
    const direction = pendingStep.current;
    pendingStep.current = 0;
    setSliding(false);
    setSlideX(0);
    if (direction) step(direction);
  };  const slide = (direction: number) => {
    if (count < 2 || pendingStep.current) return;
    if (!direction) {
      setSliding(true);
      setSlideX(0);
      return;
    }
    pendingStep.current = direction;
    setSliding(true);
    setSlideX(-direction * slideDistance());
    window.setTimeout(() => {
      if (pendingStep.current === direction) finishSlide();
    }, SLIDE_FALLBACK_MS);
  };
  const slideRef = useRef(slide);
  useEffect(() => {
    slideRef.current = slide;
  });

  // Escape закрывает фото на весь экран, стрелки листают галерею — на
  // полноэкранном просмотре это первое, что пробует человек с клавиатурой.
  useEffect(() => {
    if (!lightbox) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setLightbox(false);
      if (count < 2) return;
      if (event.key === "ArrowRight") slideRef.current(1);
      if (event.key === "ArrowLeft") slideRef.current(-1);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [lightbox, galleryKey, count]);

  // Свайп по фото на телефоне. Порог в 40 пикселей отсекает дрожание
  // пальца при обычном нажатии, чтобы оно не пролистывало галерею.
  const touchStart = useRef<{ x: number; y: number; time: number; vertical: boolean | null } | null>(null);
  const [dragY, setDragY] = useState(0);


  const cartItem = {
    key: variant.key,
    productId: product.id,
    slug: product.slug,
    title: product.title,
    optionLabel: variant.label,
    options: variant.selected.map((entry) => ({
      groupName: entry.groupName,
      label: entry.value.label,
    })),
    price: variant.price,
    unit: product.unit,
    sku: variant.sku,
    imageUrl: pickUrl(mainEntry, 200),
    stock: shownStockQty,
  };

  const orderRow = useRef<HTMLDivElement>(null);
  const optionsBlock = useRef<HTMLDivElement>(null);
  const [orderRowVisible, setOrderRowVisible] = useState(true);
  useEffect(() => {
    const node = orderRow.current;
    if (!node) return;
    const observer = new IntersectionObserver(([entry]) => setOrderRowVisible(entry.isIntersecting));
    observer.observe(node);
    return () => observer.disconnect();
  }, [priced]);
  const awaitingChoice = product.optionGroups.length > 0 && chosen === null && !search;
  const showBuyBar = priced && variant.inStock && !orderRowVisible && !lightbox;
  const onTouchStart = (event: React.TouchEvent) => {
    if (pendingStep.current) return;
    touchStart.current = {
      x: event.touches[0].clientX,
      y: event.touches[0].clientY,
      time: event.timeStamp,
      vertical: null,
    };
    setSliding(false);
  };
  const onTouchMove = (event: React.TouchEvent) => {
    const start = touchStart.current;
    if (!start) return;
    const dx = event.touches[0].clientX - start.x;
    const dy = event.touches[0].clientY - start.y;
    if (start.vertical === null && Math.hypot(dx, dy) > 10) start.vertical = Math.abs(dy) > Math.abs(dx);
    if (start.vertical) setDragY(Math.max(0, dy));
    else if (start.vertical === false) setSlideX(count < 2 ? dx / 3 : dx);
  };
  const onTouchEnd = (event: React.TouchEvent) => {
    const start = touchStart.current;
    touchStart.current = null;
    if (!start) return;
    if (start.vertical) {
      const dy = event.changedTouches[0].clientY - start.y;
      setDragY(0);
      if (dy > SWIPE_CLOSE_PX) setLightbox(false);
      return;
    }
    const dx = event.changedTouches[0].clientX - start.x;
    const velocity = dx / Math.max(1, event.timeStamp - start.time);
    const far = Math.abs(dx) > window.innerWidth * SLIDE_COMMIT_SHARE;
    const flick = Math.abs(velocity) > SLIDE_FLICK_SPEED && Math.abs(dx) > 20;
    slide(count > 1 && (far || flick) ? (dx < 0 ? 1 : -1) : 0);
  };

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,0.9fr)_minmax(360px,1fr)] lg:gap-10">
      {/* ---------------------------- Галерея ---------------------------- */}
      <div>
        {/* Ни серой подложки, ни рамки, ни внутреннего отступа: вместе они
            читались как паспарту вокруг снимка, а не как фото товара. */}
        {activeVideo ? (
          <div className="relative aspect-square w-full overflow-hidden rounded-card bg-brand-900">
            <video
              key={activeVideo.src}
              src={`/video/${activeVideo.src}`}
              poster={activeVideo.poster ? `/video/${activeVideo.poster}` : undefined}
              controls
              autoPlay
              playsInline
              preload="metadata"
              className="h-full w-full object-contain"
            />
          </div>
        ) : (
        <button
          type="button"
          onClick={() => mainEntry && setLightbox(true)}
          className="relative block aspect-square w-full cursor-zoom-in overflow-hidden rounded-card bg-white"
          aria-label="Открыть фото на весь экран"
        >
          <Picture
            entry={mainEntry}
            alt={altText}
            sizes="(max-width: 1024px) 100vw, 480px"
            priority
            className="h-full w-full object-contain"
          />
          {!variant.inStock && (
            <span className="badge absolute top-4 left-4 bg-brand-800 text-white">
              Нет в наличии
            </span>
          )}
        </button>
        )}

        {gallery.length + videos.length > 1 && (
          <div
            className="mt-3 grid grid-cols-5 gap-2 sm:grid-cols-7"
            role="tablist"
            aria-label="Фотографии товара"
          >
            {gallery.map((path, position) => (
              <button
                key={path}
                type="button"
                role="tab"
                aria-selected={videoIndex === null && position === index}
                aria-label={`Фото ${position + 1} из ${gallery.length}`}
                onClick={() => showImage(position)}
                // У миниатюр рамка остаётся: она здесь не украшение, а
                // единственный признак того, какая из них выбрана.
                className={`aspect-square overflow-hidden rounded-lg border-2 bg-white transition-colors ${
                  videoIndex === null && position === index
                    ? "border-brand-600"
                    : "border-brand-100 hover:border-brand-300"
                }`}
              >
                {images[path] ? (
                  <Picture
                    entry={images[path]}
                    alt={`${altText} — фото ${position + 1}`}
                    sizes="90px"
                    className="h-full w-full object-contain"
                  />
                ) : (
                  <ImagePlaceholder className="h-full w-full" />
                )}
              </button>
            ))}
            {videos.map((video, position) => (
              <button
                key={video.src}
                type="button"
                role="tab"
                aria-selected={videoIndex === position}
                aria-label={`Видео ${position + 1} из ${videos.length}`}
                onClick={() => setVideoIndex(position)}
                className={`relative aspect-square overflow-hidden rounded-lg border-2 bg-brand-900 transition-colors ${
                  videoIndex === position
                    ? "border-brand-600"
                    : "border-brand-100 hover:border-brand-300"
                }`}
              >
                {video.poster && (
                  <img
                    src={`/video/${video.poster}`}
                    alt={`${product.title} — видео ${position + 1}`}
                    loading="lazy"
                    className="h-full w-full object-cover opacity-80"
                  />
                )}
                <span className="absolute inset-0 flex items-center justify-center">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white/90 pl-0.5 text-xs text-brand-900">
                    ▶
                  </span>
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* ------------------------ Цена и опции -------------------------- */}
      <div>
        <div className="mb-5 flex flex-wrap items-baseline gap-3">
          {priced && wholesale ? (
            <>
              <span className="tnum text-3xl font-semibold text-green-800">
                {formatPrice(wholesale, currencySymbol)}
                {unitLabel && <span className="ml-1 text-lg font-normal text-brand-400">/ {unitLabel}</span>}
              </span>
              <span className="tnum text-lg text-brand-300 line-through">
                {formatPrice(variant.price, currencySymbol)}
              </span>
            </>
          ) : priced ? (
            <span className="tnum text-3xl font-semibold text-brand-900">
              {formatPrice(variant.price, currencySymbol)}
              {unitLabel && <span className="ml-1 text-lg font-normal text-brand-400">/ {unitLabel}</span>}
            </span>
          ) : (
            <>
              <span className="text-2xl font-semibold text-brand-900">
                {PRICE_ON_REQUEST}
              </span>
              <span className="w-full text-sm text-brand-500">
                Позвоните или напишите в мессенджер — назовём цену и срок поставки.
              </span>
            </>
          )}
          {priced && !wholesale && variant.oldPrice && (
            <>
              <span className="tnum text-lg text-brand-300 line-through">
                {formatPrice(variant.oldPrice, currencySymbol)}
              </span>
              <span className="badge bg-red-50 text-red-700">
                выгода {formatPrice(variant.oldPrice - variant.price, currencySymbol)}
              </span>
            </>
          )}
          {variant.sku && (
            <span className="w-full text-sm text-brand-500">
              Артикул: <span className="tnum font-medium text-brand-700">{variant.sku}</span>
            </span>
          )}
        </div>

        <p className="mb-6 flex items-center gap-2 text-sm font-medium">
          {variant.inStock ? (
            <>
              <CheckIcon className="h-4 w-4 text-green-600" />
              <span className="tnum text-green-700">
                {shownStockQty && stockVisible
                  ? `В наличии: ${shownStockQty} шт., отправим сегодня`
                  : "В наличии, отправим сегодня"}
              </span>
            </>
          ) : (
            <>
              <CloseIcon className="h-4 w-4 text-brand-400" />
              <span className="text-brand-500">
                Этого варианта нет — напишите нам, подскажем аналог
              </span>
            </>
          )}
        </p>

        {/* Наборы опций: цоколь, сторона, цветовая температура. */}
        <div ref={optionsBlock} className="scroll-mt-24">
        {product.optionGroups.map((group) => {
          const selectedId = selection[group.id];
          return (
            <fieldset key={group.id} className="mb-6">
              <legend className="label">
                {group.name}
                <span className="ml-1.5 font-normal text-brand-400">
                  {group.values.find((value) => value.id === selectedId)?.label}
                </span>
              </legend>
              <div className="flex flex-wrap gap-2">
                {group.values.map((value) => {
                  const selected = value.id === selectedId;
                  const outOfStock = value.inStock === false;
                  return (
                    <button
                      key={value.id}
                      type="button"
                      onClick={() => choose(group.id, value.id)}
                      aria-pressed={selected}
                      title={outOfStock ? "Нет в наличии" : undefined}
                      className={`rounded-xl border px-4 py-2.5 text-sm font-medium transition-colors ${
                        selected
                          ? "border-brand-600 bg-brand-50 text-brand-800 ring-1 ring-brand-600"
                          : "border-brand-200 bg-white text-brand-800 hover:border-brand-300"
                      } ${outOfStock ? "text-brand-300 line-through" : ""}`}
                    >
                      {value.label}
                    </button>
                  );
                })}
              </div>
              {group.hint && (
                <p className="mt-2 text-xs text-brand-400">{group.hint}</p>
              )}
            </fieldset>
          );
        })}
        </div>

        {/* --------------------------- Заказ ---------------------------- */}
        {!priced && phone && (
          <a href={phoneHref} className="btn-primary mb-6 w-full">
            Узнать цену: {phone}
          </a>
        )}

        {priced && (
          <>
            <div ref={orderRow} className="mb-4 flex gap-3">
              {choosingQty && (
                <div className="flex items-center rounded-xl border border-brand-200">
                  <button
                    type="button"
                    onClick={() => setQty(Math.max(1, orderQty - 1))}
                    disabled={orderQty <= 1}
                    className="p-3 text-brand-500 hover:text-brand-900 disabled:opacity-40"
                    aria-label="Уменьшить количество"
                  >
                    <MinusIcon className="h-4 w-4" />
                  </button>
                  <span
                    className="tnum w-10 text-center text-sm font-semibold"
                    aria-live="polite"
                    aria-label={`Количество: ${orderQty}`}
                  >
                    {orderQty}
                  </span>
                  <button
                    type="button"
                    onClick={increaseQty}
                    disabled={!qtyAtStock && orderQty >= maxQty}
                    aria-disabled={qtyAtStock}
                    className={`p-3 text-brand-500 hover:text-brand-900 disabled:opacity-40 ${
                      qtyAtStock ? "opacity-40" : ""
                    }`}
                    aria-label="Увеличить количество"
                  >
                    <PlusIcon className="h-4 w-4" />
                  </button>
                </div>
              )}
    
              <AddToCartButton
                className="btn-primary flex-1"
                disabled={!variant.inStock}
                qty={orderQty}
                item={cartItem}
                currencySymbol={currencySymbol}
              />
            </div>
            {noMore && (
              <p role="status" className="-mt-2 mb-4 text-sm font-medium text-amber-700">
                {NO_MORE_STOCK}
              </p>
            )}
    
            {signedIn && !staff && (
              <div className="mb-6">
                <QuickOrder
                  orderEndpoint={orderEndpoint}
                  deliveryId={quickDeliveryId}
                  pickupId={quickPickupId}
                  shipping={quickShipping}
                  currencySymbol={currencySymbol}
                  disabled={!variant.inStock}
                  qty={orderQty}
                  currency={currency}
                  phone={phone}
                  phoneHref={phoneHref}
                  item={{
                    key: variant.key,
                    productId: product.id,
                    slug: product.slug,
                    title: product.title,
                    options: variant.label,
                    sku: variant.sku,
                    price: wholesale ?? variant.price,
                  }}
                />
              </div>
            )}
          </>
        )}

        <ServiceOffer productId={product.id} productTitle={product.title} workshop={workshop} />

        {fitCheck?.length ? (
          <div className="mb-6 rounded-card border border-brand-200 p-4">
            <p className="text-sm font-semibold text-brand-900">Подойдёт ли на вашу машину?</p>
            <p className="mt-1 mb-3 text-sm text-brand-600">
              Пришлите VIN или фото фары с наклейкой на корпусе — проверим совместимость до заказа.
            </p>
            <ContactButtons
              channels={fitCheck}
              size={34}
              onSelect={(channel) => trackGoal("fit_check", { channel: channel.id, product: product.slug })}
            />
          </div>
        ) : (
          messengers.length > 0 && (
            <div className="mb-6 flex flex-wrap items-center gap-3 rounded-card border border-brand-100 p-4">
              <span className="text-sm text-brand-600">
                Спросить о товаре в мессенджере:
              </span>
              <ContactButtons
                channels={messengers}
                size={34}
                onSelect={(channel) => trackGoal("product_messenger", { channel: channel.id, product: product.slug })}
              />
            </div>
          )
        )}

        <ul className="space-y-3 rounded-card bg-brand-50 p-4 text-sm text-brand-600">
          <li className="flex gap-2.5">
            <TruckIcon className="mt-0.5 h-4 w-4 shrink-0 text-brand-700" />
            <span>{deliveryNote}</span>
          </li>
          {warranty && (
            <li className="flex gap-2.5">
              <ShieldIcon className="mt-0.5 h-4 w-4 shrink-0 text-brand-700" />
              <span>{warranty}</span>
            </li>
          )}
          <li className="flex gap-2.5">
            <CheckIcon className="mt-0.5 h-4 w-4 shrink-0 text-brand-700" />
            <span>Оплата при получении — никаких предоплат.</span>
          </li>
        </ul>
      </div>

      {showBuyBar && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-brand-100 bg-white/95 py-2 pr-16 pl-3 pb-[calc(0.5rem+env(safe-area-inset-bottom))] shadow-[0_-4px_16px_rgb(0_0_0/0.06)] backdrop-blur lg:hidden">
          <div className="flex items-center gap-3">
            <div className="min-w-0 shrink-0">
              <p className="tnum text-lg leading-tight font-semibold text-brand-900">
                {formatPrice(wholesale ?? variant.price, currencySymbol)}
              </p>
              {variant.label && !awaitingChoice && (
                <p className="max-w-[9rem] truncate text-xs text-brand-500">{variant.label}</p>
              )}
            </div>
            {awaitingChoice ? (
              <button
                type="button"
                onClick={() => optionsBlock.current?.scrollIntoView({ behavior: "smooth", block: "start" })}
                className="btn-primary flex-1 py-2.5 text-sm"
              >
                Выбрать вариант
              </button>
            ) : (
              <AddToCartButton className="btn-primary flex-1 py-2.5 text-sm" qty={orderQty} item={cartItem} currencySymbol={currencySymbol} />
            )}
          </div>
        </div>
      )}

      {/* -------------------------- Лайтбокс --------------------------- */}
      {/*
        Полноэкранное фото с листанием галереи: стрелками по бокам, клавишами
        и свайпом. Раньше здесь открывалось одно фото без выхода к
        остальным — чтобы посмотреть вторую сторону линзы, приходилось
        закрывать окно, тыкать в миниатюру и открывать заново.
      */}
      {lightbox && mainEntry && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-brand-900/90 p-4"
          style={dragY ? { backgroundColor: `rgb(26 43 32 / ${Math.max(0.2, 0.9 - dragY / 500)})` } : undefined}
          onClick={() => setLightbox(false)}
          role="dialog"
          aria-modal="true"
          aria-label={altText}
        >
          <button
            type="button"
            onClick={() => setLightbox(false)}
            className="absolute top-4 right-4 z-10 rounded-xl bg-white/10 p-2.5 text-white hover:bg-white/20"
            aria-label="Закрыть"
          >
            <CloseIcon className="h-6 w-6" />
          </button>

          {gallery.length > 1 && (
            <>
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  slide(-1);
                }}
                className="absolute left-2 z-10 rounded-full bg-white/10 p-3 text-white hover:bg-white/20 sm:left-6"
                aria-label="Предыдущее фото"
              >
                <ChevronRightIcon className="h-6 w-6 rotate-180" />
              </button>
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  slide(1);
                }}
                className="absolute right-2 z-10 rounded-full bg-white/10 p-3 text-white hover:bg-white/20 sm:right-6"
                aria-label="Следующее фото"
              >
                <ChevronRightIcon className="h-6 w-6" />
              </button>
              <p className="tnum absolute bottom-5 left-1/2 -translate-x-1/2 rounded-full bg-white/10 px-3 py-1 text-sm text-white">
                {index + 1} / {gallery.length}
              </p>
            </>
          )}

          {/* Клик по самой картинке не закрывает окно: на ней листают. */}
          <div
            onClick={(event) => event.stopPropagation()}
            onTouchStart={onTouchStart}
            onTouchMove={onTouchMove}
            onTouchEnd={onTouchEnd}
            onTouchCancel={() => {
              touchStart.current = null;
              setDragY(0);
              slide(0);
            }}
            style={{
              transform: dragY ? `translateY(${dragY}px) scale(${Math.max(0.85, 1 - dragY / 1500)})` : undefined,
              transition: dragY ? "none" : "transform 0.2s ease",
            }}
            className="absolute inset-0 touch-none overflow-hidden"
          >
            <div
              onTransitionEnd={(event) => {
                if (event.target === event.currentTarget) finishSlide();
              }}
              style={{
                transform: `translate3d(${slideX}px, 0, 0)`,
                transition: sliding ? "transform 0.34s cubic-bezier(0.2, 0.8, 0.2, 1)" : "none",
              }}
              className="absolute inset-0"
            >
              {(count > 1 ? [-1, 0, 1] : [0]).map((offset) => {
                const entry = images[gallery[(index + offset + count) % count]] ?? null;
                return (
                  <div
                    key={offset}
                    className="absolute inset-y-0 flex w-full items-center justify-center p-4"
                    style={{ left: `calc(${offset * 100}% + ${offset * SLIDE_GAP_PX}px)` }}
                  >
                    {entry && (
                      <Picture
                        entry={entry}
                        alt={altText}
                        sizes="100vw"
                        priority
                        className="max-h-[85vh] max-w-full object-contain select-none"
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
