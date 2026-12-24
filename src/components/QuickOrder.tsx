"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

import { ConsentCheckbox, SavedConsentNote } from "@/components/ConsentCheckbox";
import { OrderCelebration } from "@/components/OrderCelebration";
import { CheckIcon, CloseIcon, SpinnerIcon } from "@/components/icons";
import { trackOrder } from "@/lib/analytics";
import { ESTIMATE_NOTE, onRequestLabel } from "@/lib/delivery-quote";
import { formatPrice } from "@/lib/format";
import { forgetOrderRequest, orderBody } from "@/lib/order-request";
import { useBackdropClose } from "@/lib/use-backdrop-close";
import { useAccount, type AccountCustomer } from "@/store/account";

/**
 * Быстрый заказ со страницы товара: имя и телефон, больше ничего.
 *
 * Отдельно от корзины и намеренно короче её. Покупатель, который уже выбрал
 * линзу и хочет её получить, не должен проходить через корзину, выбор
 * способа доставки и поле адреса — на этом пути теряется больше заказов,
 * чем приносит точность данных. Всё остальное менеджер выясняет в звонке,
 * который всё равно будет: онлайн-оплаты на сайте нет.
 *
 * Заявка уходит в тот же /api/order, что и корзина, с пометкой quick —
 * сервер по ней не требует адрес и дописывает в сообщение «уточните
 * доставку». Значит, быстрый заказ так же попадает в админку и в Telegram,
 * а не в отдельный канал, который однажды забудут проверить.
 */

export interface QuickShippingMethod {
  id: string;
  name: string;
  price: number | null;
  freeFrom: number | null;
  onRequest: boolean;
}

interface QuickOrderProps {
  orderEndpoint: string;
  /** Способ получения по умолчанию — из настроек магазина. */
  deliveryId: string;
  pickupId: string | null;
  shipping: QuickShippingMethod[];
  currencySymbol: string;
  item: {
    key: string;
    productId: string;
    slug: string;
    title: string;
    options: string;
    sku: string | null;
    price: number;
  };
  qty: number;
  currency: string;
  phone: string;
  phoneHref: string;
  disabled?: boolean;
}

function digits(value: string): string {
  return value.replace(/\D/g, "");
}

function shippingCost(method: QuickShippingMethod, subtotal: number): number | null {
  if (method.price === null) return null;
  return method.freeFrom != null && subtotal >= method.freeFrom ? 0 : method.price;
}

export function QuickOrder({
  orderEndpoint,
  deliveryId,
  pickupId,
  shipping,
  currencySymbol,
  item,
  qty,
  currency,
  phone,
  phoneHref,
  disabled = false,
}: QuickOrderProps) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [tel, setTel] = useState("");
  const [website, setWebsite] = useState(""); // ловушка для ботов
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<{
    name?: string;
    tel?: string;
    consent?: string;
    address?: string;
  }>({});
  const [fulfillment, setFulfillment] = useState<"delivery" | "pickup">("delivery");
  const [shippingId, setShippingId] = useState(shipping[0]?.id ?? "");
  const [address, setAddress] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "done" | "failed">(
    "idle",
  );
  const [failure, setFailure] = useState("");
  const [celebration, setCelebration] = useState<{ total: number } | null>(null);
  const signedIn = useAccount((state) => state.status === "customer");
  const customer = useAccount((state) => state.customer);
  const loadAccount = useAccount((state) => state.load);
  const [prefilledFor, setPrefilledFor] = useState<typeof customer>(null);
  if (customer && prefilledFor !== customer) {
    setPrefilledFor(customer);
    setName((current) => current || customer.name);
    setTel((current) => current || customer.phone);
    setAddress((current) => current || customer.address);
  }

  const subtotal = item.price * qty;
  const shippingMethod = shipping.find((method) => method.id === shippingId) ?? shipping[0];
  const choosesFulfillment = signedIn && shippingMethod != null;
  const delivers = choosesFulfillment && (fulfillment === "delivery" || !pickupId);
  const deliveryCost = (delivers && shippingMethod ? shippingCost(shippingMethod, subtotal) : 0) ?? 0;
  const orderDeliveryId = !choosesFulfillment
    ? deliveryId
    : delivers && shippingMethod
      ? shippingMethod.id
      : (pickupId ?? deliveryId);

  useEffect(() => {
    void loadAccount();
  }, [loadAccount]);

  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previous;
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (website) return;

    const next: { name?: string; tel?: string; consent?: string; address?: string } = {};
    if (!consent && !signedIn) next.consent = "Без согласия мы не сможем принять заказ";
    if (name.trim().length < 2) next.name = "Как к вам обращаться?";
    const phoneDigits = digits(tel);
    if (phoneDigits.length < 9) next.tel = "Введите номер — перезвоним по нему";
    else if (phoneDigits.length > 13) next.tel = "Слишком длинный номер";
    if (delivers && address.trim().length < 5) next.address = "Укажите адрес: город, улица, дом, квартира";
    setErrors(next);
    if (Object.keys(next).length) return;

    setStatus("sending");
    setFailure("");

    try {
      const response = await fetch(orderEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: orderBody({
          quick: true,
          sellerMode: customer?.sellerMode,
          customer: {
            name: name.trim(),
            phone: tel.trim(),
            phoneDigits,
            comment: "Быстрый заказ со страницы товара",
          },
          consent,
          delivery: { id: orderDeliveryId, address: delivers ? address.trim() : "" },
          items: [
            {
              key: item.key,
              productId: item.productId,
              title: item.title,
              options: item.options,
              sku: item.sku,
              price: item.price,
              qty,
              sum: item.price * qty,
              url: `/product/${item.slug}/`,
            },
          ],
          subtotal,
          total: subtotal + deliveryCost,
          currency,
        }),
      });

      if (!response.ok) {
        if (signedIn) void loadAccount(true);
        const body = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;
        throw new Error(body?.error ?? `сервер ответил ${response.status}`);
      }

      forgetOrderRequest();
      const accepted = (await response.json().catch(() => null)) as {
        id?: number;
      } | null;

      if (delivers && !customer?.address) void loadAccount(true);

      trackOrder({
        id: accepted?.id ?? 0,
        total: subtotal + deliveryCost,
        currency,
        source: "quick",
        items: [
          {
            id: item.sku ?? item.productId,
            name: item.title,
            price: item.price,
            qty,
          },
        ],
      });

      setStatus("done");
      setCelebration({ total: subtotal + deliveryCost });
    } catch (error) {
      setStatus("failed");
      setFailure(
        error instanceof Error ? error.message : "не удалось отправить заявку",
      );
    }
  };

  const close = () => {
    setOpen(false);
    // Форму сбрасываем при закрытии, а не при открытии: иначе человек,
    // случайно промахнувшийся мимо кнопки, теряет уже введённый номер.
    if (status === "done") {
      setName(customer?.name ?? "");
      setTel(customer?.phone ?? "");
      setStatus("idle");
    }
  };
  const backdrop = useBackdropClose(close);

  if (customer?.staff) {
    return (
      <StaffOrder
        orderEndpoint={orderEndpoint}
        deliveryId={pickupId ?? deliveryId}
        item={item}
        qty={qty}
        currency={currency}
        customer={customer}
        disabled={disabled}
      />
    );
  }

  return (
    <>
      {celebration && (
        <OrderCelebration
          total={celebration.total}
          currencySymbol={currencySymbol}
          title="Заявка принята"
          onDone={() => setCelebration(null)}
        />
      )}
      <button
        type="button"
        onClick={() => setOpen(true)}
        disabled={disabled}
        className="btn-accent w-full"
      >
        Купить в один клик
      </button>

      {open &&
        createPortal(
          <div
            className="fixed inset-0 z-[80] flex items-end justify-center bg-brand-900/60 p-0 sm:items-center sm:p-4"
            {...backdrop}
            role="dialog"
            aria-modal="true"
            aria-label="Быстрый заказ"
          >
            <div
              className="w-full max-w-md rounded-t-card bg-white p-5 shadow-pop sm:rounded-card sm:p-6"
            >
              <div className="mb-4 flex items-start justify-between gap-4">
                <div>
                  <h2 className="text-lg font-bold text-brand-900">
                    {status === "done" ? "Заявка принята" : "Быстрый заказ"}
                  </h2>
                  <p className="mt-1 text-sm text-brand-500">
                    {status === "done"
                      ? "Менеджер перезвонит, подтвердит наличие и согласует доставку."
                      : signedIn
                        ? "Проверьте имя и телефон — перезвоним и всё оформим сами."
                        : "Оставьте имя и телефон — перезвоним и всё оформим сами."}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={close}
                  className="-mt-1 -mr-1 rounded-xl p-2 text-brand-400 hover:bg-brand-50"
                  aria-label="Закрыть"
                >
                  <CloseIcon className="h-5 w-5" />
                </button>
              </div>

              {status === "done" ? (
                <div className="flex items-center gap-3 rounded-card bg-green-50 p-4">
                  <CheckIcon className="h-6 w-6 shrink-0 text-green-600" />
                  <p className="text-sm text-green-900">
                    {item.title}
                    {item.options ? ` (${item.options})` : ""} — {qty} шт.
                  </p>
                </div>
              ) : (
                <form onSubmit={submit} noValidate>
                  <p className="mb-4 rounded-card bg-brand-50 p-3 text-sm text-brand-600">
                    {item.title}
                    {item.options ? (
                      <span className="block text-xs text-brand-400">
                        {item.options}
                      </span>
                    ) : null}
                  </p>

                  <div className="space-y-4">
                    <div>
                      <label htmlFor="quick-name" className="label">
                        Имя <span className="text-red-600">*</span>
                      </label>
                      <input
                        id="quick-name"
                        autoComplete="name"
                        value={name}
                        onChange={(event) => setName(event.target.value)}
                        className={`field ${errors.name ? "field-error" : ""}`}
                        placeholder="Иван"
                      />
                      {errors.name && (
                        <p className="mt-1.5 text-xs text-red-600">
                          {errors.name}
                        </p>
                      )}
                    </div>

                    <div>
                      <label htmlFor="quick-phone" className="label">
                        Телефон <span className="text-red-600">*</span>
                      </label>
                      <input
                        id="quick-phone"
                        type="tel"
                        inputMode="tel"
                        autoComplete="tel"
                        value={tel}
                        onChange={(event) => setTel(event.target.value)}
                        className={`field tnum ${errors.tel ? "field-error" : ""}`}
                        placeholder="+375 29 123-45-67"
                      />
                      {errors.tel && (
                        <p className="mt-1.5 text-xs text-red-600">
                          {errors.tel}
                        </p>
                      )}
                    </div>

                    {choosesFulfillment && shippingMethod && (
                      <div className="space-y-3">
                        {pickupId && (
                          <div
                            role="radiogroup"
                            aria-label="Способ получения"
                            className="grid grid-cols-2 gap-1 rounded-xl bg-brand-50 p-1"
                          >
                            {(
                              [
                                ["delivery", "Доставка"],
                                ["pickup", "Самовывоз"],
                              ] as const
                            ).map(([value, label]) => (
                              <button
                                key={value}
                                type="button"
                                role="radio"
                                aria-checked={fulfillment === value}
                                onClick={() => setFulfillment(value)}
                                className={`rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                                  fulfillment === value
                                    ? "bg-white text-brand-900 shadow-sm"
                                    : "text-brand-500 hover:text-brand-700"
                                }`}
                              >
                                {label}
                              </button>
                            ))}
                          </div>
                        )}

                        {delivers && (
                          <>
                            {shipping.length > 1 && (
                              <div className="space-y-1.5">
                                {shipping.map((method) => {
                                  const cost = shippingCost(method, subtotal);
                                  return (
                                    <label
                                      key={method.id}
                                      className="flex cursor-pointer items-center gap-2 text-sm text-brand-700"
                                    >
                                      <input
                                        type="radio"
                                        name="quick-shipping"
                                        checked={shippingMethod.id === method.id}
                                        onChange={() => setShippingId(method.id)}
                                      />
                                      <span className="flex-1">{method.name}</span>
                                      <span className="tnum text-brand-500">
                                        {method.onRequest || cost === null
                                          ? onRequestLabel(cost, currencySymbol)
                                          : cost === 0
                                            ? "бесплатно"
                                            : formatPrice(cost, currencySymbol)}
                                      </span>
                                    </label>
                                  );
                                })}
                              </div>
                            )}

                            {shippingMethod.onRequest && shippingMethod.price !== null && (
                              <p className="text-xs text-brand-500">
                                Доставка {onRequestLabel(shippingMethod.price, currencySymbol)} ({ESTIMATE_NOTE})
                              </p>
                            )}

                            <div>
                              <label htmlFor="quick-address" className="label">
                                Адрес доставки <span className="text-red-600">*</span>
                              </label>
                              <input
                                id="quick-address"
                                autoComplete="street-address"
                                value={address}
                                onChange={(event) => setAddress(event.target.value)}
                                className={`field ${errors.address ? "field-error" : ""}`}
                                placeholder="г. Минск, ул. Притыцкого, 29, кв. 1"
                              />
                              {errors.address ? (
                                <p className="mt-1.5 text-xs text-red-600">{errors.address}</p>
                              ) : (
                                !customer?.address && (
                                  <p className="mt-1.5 text-xs text-brand-400">
                                    Сохраним в профиле — в следующий раз вводить не придётся.
                                  </p>
                                )
                              )}
                            </div>
                          </>
                        )}
                      </div>
                    )}

                    {signedIn ? (
                      <SavedConsentNote />
                    ) : (
                      <ConsentCheckbox
                        id="quick-consent"
                        checked={consent}
                        onChange={setConsent}
                        error={errors.consent}
                      />
                    )}

                    <div className="hidden" aria-hidden="true">
                      <label htmlFor="quick-website">Сайт</label>
                      <input
                        id="quick-website"
                        tabIndex={-1}
                        autoComplete="off"
                        value={website}
                        onChange={(event) => setWebsite(event.target.value)}
                      />
                    </div>
                  </div>

                  {status === "failed" && (
                    <p className="mt-4 rounded-card border border-red-300 bg-red-50 p-3 text-sm text-red-800">
                      Не отправилось: {failure}. Позвоните, пожалуйста, по
                      номеру{" "}
                      <a
                        href={`tel:${phoneHref}`}
                        className="font-semibold underline"
                      >
                        {phone}
                      </a>
                      .
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={status === "sending"}
                    className="btn-primary mt-5 w-full"
                  >
                    {status === "sending" ? (
                      <>
                        <SpinnerIcon className="h-5 w-5 animate-spin" />
                        Отправляем…
                      </>
                    ) : (
                      "Оформить заказ"
                    )}
                  </button>

                  <p className="mt-3 text-center text-xs text-brand-400">
                    Онлайн-оплаты нет. Оплата при получении.
                  </p>
                </form>
              )}
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}

interface StaffOrderProps {
  orderEndpoint: string;
  deliveryId: string;
  item: QuickOrderProps["item"];
  qty: number;
  currency: string;
  customer: AccountCustomer;
  disabled: boolean;
}

function StaffOrder({
  orderEndpoint,
  deliveryId,
  item,
  qty,
  currency,
  customer,
  disabled,
}: StaffOrderProps) {
  const [step, setStep] = useState<"idle" | "confirm" | "sending" | "done" | "failed">("idle");
  const [orderNumber, setOrderNumber] = useState<string | null>(null);
  const [failure, setFailure] = useState("");

  const send = async () => {
    setStep("sending");
    setFailure("");
    try {
      const response = await fetch(orderEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: orderBody({
          quick: true,
          sellerMode: customer?.sellerMode,
          customer: {
            name: customer.name,
            phone: customer.phone,
            phoneDigits: digits(customer.phone),
            comment: "Внутренняя покупка сотрудника",
          },
          delivery: { id: deliveryId, address: "" },
          items: [
            {
              key: item.key,
              productId: item.productId,
              title: item.title,
              options: item.options,
              sku: item.sku,
              price: item.price,
              qty,
              sum: item.price * qty,
              url: `/product/${item.slug}/`,
            },
          ],
          subtotal: item.price * qty,
          currency,
        }),
      });
      const body = (await response.json().catch(() => null)) as {
        number?: string;
        error?: string;
      } | null;
      if (!response.ok) throw new Error(body?.error ?? `сервер ответил ${response.status}`);
      forgetOrderRequest();
      setOrderNumber(body?.number ?? null);
      setStep("done");
    } catch (error) {
      setFailure(error instanceof Error ? error.message : "не удалось отправить");
      setStep("failed");
    }
  };

  if (step === "done") {
    return (
      <div className="flex items-center gap-3 rounded-card bg-green-50 p-3">
        <CheckIcon className="h-5 w-5 shrink-0 text-green-600" />
        <p className="flex-1 text-sm text-green-900">
          Покупка{orderNumber ? ` №${orderNumber}` : ""} оформлена: {qty} шт.
        </p>
        <button
          type="button"
          onClick={() => setStep("idle")}
          className="btn-ghost px-2 py-1 text-xs"
        >
          Ещё
        </button>
      </div>
    );
  }

  if (step === "confirm" || step === "sending") {
    return (
      <div className="flex gap-2">
        <button
          type="button"
          onClick={send}
          disabled={step === "sending"}
          className="btn-primary flex-1"
        >
          {step === "sending" ? (
            <>
              <SpinnerIcon className="h-5 w-5 animate-spin" />
              Оформляем…
            </>
          ) : (
            `Подтвердить: ${qty} шт.`
          )}
        </button>
        <button
          type="button"
          onClick={() => setStep("idle")}
          disabled={step === "sending"}
          className="btn-secondary"
          aria-label="Отмена"
        >
          <CloseIcon className="h-5 w-5" />
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={() => setStep("confirm")}
        disabled={disabled}
        className="btn-accent w-full"
      >
        Купить как сотрудник
      </button>
      {step === "failed" && (
        <p className="rounded-card border border-red-300 bg-red-50 p-3 text-sm text-red-800">
          Не оформилось: {failure}
        </p>
      )}
    </div>
  );
}
