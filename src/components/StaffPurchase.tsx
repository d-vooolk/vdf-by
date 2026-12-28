"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { CheckIcon, SpinnerIcon } from "@/components/icons";
import { formatPrice } from "@/lib/format";
import { forgetOrderRequest, orderBody } from "@/lib/order-request";
import { useBackdropClose } from "@/lib/use-backdrop-close";
import { useAccount } from "@/store/account";
import type { CartItem } from "@/store/cart";

const ORDER_ENDPOINT = "/api/order/";

interface StaffPurchaseProps {
  item: Omit<CartItem, "qty">;
  qty: number;
  currencySymbol: string;
  disabled: boolean;
  className: string;
}

export function StaffPurchase({ item, qty, currencySymbol, disabled, className }: StaffPurchaseProps) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} disabled={disabled} className={className}>
        Купить
      </button>
      {open && (
        <StaffPurchaseDialog
          item={item}
          qty={qty}
          currencySymbol={currencySymbol}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

interface StaffPurchaseDialogProps {
  item: Omit<CartItem, "qty">;
  qty: number;
  currencySymbol: string;
  onClose: () => void;
}

function StaffPurchaseDialog({ item, qty, currencySymbol, onClose }: StaffPurchaseDialogProps) {
  const router = useRouter();
  const customer = useAccount((state) => state.customer);
  const loadAccount = useAccount((state) => state.load);
  const [step, setStep] = useState<"confirm" | "sending" | "done">("confirm");
  const [orderNumber, setOrderNumber] = useState("");
  const [failure, setFailure] = useState("");
  const sum = Math.round(item.price * qty * 100) / 100;

  const close = () => {
    if (step === "sending") return;
    onClose();
    if (step === "done") router.refresh();
  };
  const backdrop = useBackdropClose(close);
  const closeRef = useRef(close);

  useEffect(() => {
    closeRef.current = close;
  });

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeRef.current();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previous;
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  const buy = async () => {
    if (!customer) return;
    setStep("sending");
    setFailure("");
    try {
      const response = await fetch(ORDER_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: orderBody({
          quick: true,
          sellerMode: customer.sellerMode,
          customer: {
            name: customer.name,
            phone: customer.phone,
            phoneDigits: customer.phone.replace(/\D/g, ""),
            comment: "Внутренняя покупка сотрудника",
          },
          items: [
            {
              key: item.key,
              productId: item.productId,
              title: item.title,
              options: item.optionLabel,
              sku: item.sku ?? null,
              price: item.price,
              qty,
              sum,
              url: `/product/${item.slug}/`,
            },
          ],
          subtotal: sum,
        }),
      });
      const body = (await response.json().catch(() => null)) as { number?: string; error?: string } | null;
      if (!response.ok) {
        void loadAccount(true);
        throw new Error(body?.error ?? `сервер ответил ${response.status}`);
      }
      forgetOrderRequest();
      setOrderNumber(body?.number ?? "");
      setStep("done");
    } catch (error) {
      setFailure(error instanceof Error ? error.message : "не удалось отправить");
      setStep("confirm");
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-brand-900/60 p-4"
      {...backdrop}
      role="dialog"
      aria-modal="true"
      aria-label="Покупка сотрудника"
    >
      <div className="w-full max-w-sm rounded-card bg-white p-5 shadow-pop">
        {step === "done" ? (
          <>
            <div className="flex items-center gap-3" role="status">
              <CheckIcon className="h-6 w-6 shrink-0 text-green-600" />
              <p className="font-semibold text-brand-900">
                Заказ{orderNumber ? ` №${orderNumber}` : ""} оформлен
              </p>
            </div>
            <button type="button" onClick={close} className="btn-primary mt-5 w-full" autoFocus>
              Готово
            </button>
          </>
        ) : (
          <>
            <p className="text-sm text-brand-500">Вы хотите купить</p>
            <p className="mt-1 font-semibold break-words text-brand-900">«{item.title}»</p>
            {item.optionLabel && <p className="mt-1 text-sm text-brand-500">{item.optionLabel}</p>}
            <p className="tnum mt-3 text-sm text-brand-700">
              {qty} шт. — <span className="font-semibold">{formatPrice(sum, currencySymbol)}</span>
            </p>
            {failure && (
              <p role="alert" className="mt-3 rounded-card border border-red-300 bg-red-50 p-3 text-sm text-red-800">
                Не оформилось: {failure}
              </p>
            )}
            <div className="mt-5 grid grid-cols-2 gap-2">
              <button type="button" onClick={buy} disabled={step === "sending"} className="btn-primary" autoFocus>
                {step === "sending" && <SpinnerIcon className="h-4 w-4 animate-spin" />}
                Купить
              </button>
              <button type="button" onClick={close} disabled={step === "sending"} className="btn-secondary">
                Отмена
              </button>
            </div>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
