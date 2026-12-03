"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import {
  deleteOrderAction,
  notifyOrderReadyAction,
  requestReviewAction,
  setOrderNoteAction,
  setOrderStatusAction,
} from "@/app/admin/order-actions";
import { Problems } from "@/components/admin/form-parts";
import { CheckIcon, SpinnerIcon, TrashIcon } from "@/components/icons";
import { OrderStatusIcon } from "@/components/admin/OrderStatusIcon";
import { allowsOrderStatus, ORDER_STATUSES, type OrderStatus } from "@/lib/order-types";

/**
 * Работа с заказом: статус и заметка менеджера.
 *
 * Статус переключается сразу по нажатию, без кнопки «Сохранить»: это самое
 * частое действие в админке, и лишний шаг здесь стоил бы дороже всего.
 */

interface OrderControlsProps {
  id: number;
  status: OrderStatus;
  note: string;
  reviewSmsAt: number | null;
  readySmsAt: number | null;
  smsReady: boolean;
  staff: boolean;
}

export function OrderControls({
  id,
  status: initial,
  note: initialNote,
  reviewSmsAt: initialReviewSmsAt,
  readySmsAt: initialReadySmsAt,
  smsReady,
  staff,
}: OrderControlsProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [status, setStatus] = useState<OrderStatus>(initial);
  const [note, setNote] = useState(initialNote);
  const [noteSaved, setNoteSaved] = useState(true);
  const [problems, setProblems] = useState<string[]>([]);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [reviewSmsAt, setReviewSmsAt] = useState(initialReviewSmsAt);
  const [requestingReview, setRequestingReview] = useState(false);
  const [readySmsAt, setReadySmsAt] = useState(initialReadySmsAt);
  const [askReadySms, setAskReadySms] = useState(false);
  const [sendingReadySms, setSendingReadySms] = useState(false);

  const notifyReady = async () => {
    setProblems([]);
    setSendingReadySms(true);
    try {
      const result = await notifyOrderReadyAction(id);
      if (result.ok) {
        setReadySmsAt(Date.now());
        setAskReadySms(false);
      } else setProblems(result.problems);
    } finally {
      setSendingReadySms(false);
    }
  };

  const requestReview = async () => {
    setProblems([]);
    setRequestingReview(true);
    try {
      const result = await requestReviewAction(id);
      if (result.ok) setReviewSmsAt(Date.now());
      else setProblems(result.problems);
    } finally {
      setRequestingReview(false);
    }
  };

  const changeStatus = (next: OrderStatus) => {
    const previous = status;
    setStatus(next);
    setProblems([]);
    setAskReadySms(false);

    startTransition(async () => {
      const result = await setOrderStatusAction(id, next);
      if (!result.ok) {
        setStatus(previous);
        setProblems(result.problems);
        return;
      }
      if (next === "ready" && previous !== "ready" && !readySmsAt) setAskReadySms(true);
      // Счётчик новых заказов стоит в шапке — обновляем её тоже.
      router.refresh();
    });
  };

  const saveNote = () => {
    startTransition(async () => {
      const result = await setOrderNoteAction(id, note);
      if (result.ok) setNoteSaved(true);
      else setProblems(result.problems);
    });
  };

  return (
    <section className="card p-4">
      <h2 className="mb-3 text-sm font-bold text-brand-900">Обработка</h2>

      <Problems items={problems} />

      <p className="mb-2 text-xs text-brand-400">
        Заказанное количество списывается со склада при оформлении заказа. «Отменён» и удаление
        заказа возвращают его на склад.
      </p>

      <div className="mb-4 flex flex-wrap gap-1.5">
        {ORDER_STATUSES.filter((entry) => allowsOrderStatus(staff, entry.id) || entry.id === status).map((entry) => (
          <button
            key={entry.id}
            type="button"
            onClick={() => changeStatus(entry.id)}
            disabled={pending}
            aria-pressed={status === entry.id}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-sm font-medium transition-colors ${
              status === entry.id
                ? "bg-brand-700 text-white"
                : "bg-brand-50 text-brand-600 hover:bg-brand-100"
            }`}
          >
            <OrderStatusIcon status={entry.id} />
            {entry.name}
          </button>
        ))}
      </div>

      {status === "ready" && readySmsAt && (
        <p className="mb-4 flex items-center gap-1.5 rounded-xl bg-accent-100/60 p-3 text-sm text-green-800">
          <CheckIcon className="h-4 w-4" />
          SMS о готовности ушло {new Date(readySmsAt).toLocaleString("ru-RU")}
        </p>
      )}

      {status === "ready" && !readySmsAt && askReadySms && (
        <div className="mb-4 rounded-xl bg-accent-100/60 p-3">
          <p className="mb-2 text-sm font-medium text-brand-900">
            Отправить SMS с уведомлением о готовности заказа?
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={notifyReady}
              disabled={sendingReadySms || !smsReady}
              className="btn-primary py-1.5 text-sm"
            >
              {sendingReadySms ? (
                <>
                  <SpinnerIcon className="h-4 w-4 animate-spin" />
                  Отправляем…
                </>
              ) : (
                "Да, отправить"
              )}
            </button>
            <button
              type="button"
              onClick={() => setAskReadySms(false)}
              disabled={sendingReadySms}
              className="btn-ghost py-1.5 text-sm"
            >
              Нет
            </button>
          </div>
          {!smsReady && (
            <p className="mt-1.5 text-xs text-brand-500">
              SMS не настроены — подключите sms.by в разделе Настройки → SMS.
            </p>
          )}
        </div>
      )}

      {status === "ready" && !readySmsAt && !askReadySms && (
        <button
          type="button"
          onClick={() => setAskReadySms(true)}
          className="btn-ghost mb-4 py-1.5 text-xs"
        >
          Уведомить клиента о готовности по SMS
        </button>
      )}

      {status === "done" && (
        <div className="mb-4 rounded-xl bg-accent-100/60 p-3">
          {reviewSmsAt ? (
            <p className="flex items-center gap-1.5 text-sm text-green-800">
              <CheckIcon className="h-4 w-4" />
              Просьба об отзыве ушла {new Date(reviewSmsAt).toLocaleString("ru-RU")}
            </p>
          ) : (
            <>
              <button
                type="button"
                onClick={requestReview}
                disabled={requestingReview || !smsReady}
                className="btn-primary w-full py-2 text-sm"
              >
                {requestingReview ? (
                  <>
                    <SpinnerIcon className="h-4 w-4 animate-spin" />
                    Отправляем…
                  </>
                ) : (
                  "Попросить отзыв по SMS"
                )}
              </button>
              <p className="mt-1.5 text-xs text-brand-500">
                {smsReady
                  ? "Клиенту придёт SMS со ссылкой на страницу отзывов в Яндексе и Google. Отправляется один раз."
                  : "SMS не настроены — подключите sms.by в разделе Настройки → SMS."}
              </p>
            </>
          )}
        </div>
      )}

      <label className="block">
        <span className="label">Заметка</span>
        <textarea
          value={note}
          onChange={(event) => {
            setNote(event.target.value);
            setNoteSaved(false);
          }}
          onBlur={() => !noteSaved && saveNote()}
          rows={4}
          placeholder="Перезвонить после 18:00, уточнить цоколь"
          className="field resize-y py-2 text-sm"
        />
      </label>

      <div className="mt-2 flex items-center gap-2">
        <button
          type="button"
          onClick={saveNote}
          disabled={pending || noteSaved}
          className="btn-secondary py-1.5 text-sm"
        >
          {pending ? (
            <>
              <SpinnerIcon className="h-4 w-4 animate-spin" />
              Сохраняем…
            </>
          ) : noteSaved ? (
            "Заметка сохранена"
          ) : (
            "Сохранить заметку"
          )}
        </button>
      </div>

      <div className="mt-4 border-t border-brand-100 pt-3">
        {confirmDelete ? (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() =>
                startTransition(async () => {
                  const result = await deleteOrderAction(id);
                  if (result && !result.ok) setProblems(result.problems);
                })
              }
              disabled={pending}
              className="btn-primary bg-red-700 py-1.5 text-sm hover:bg-red-800"
            >
              Да, удалить заказ
            </button>
            <button
              type="button"
              onClick={() => setConfirmDelete(false)}
              className="btn-ghost py-1.5 text-sm"
            >
              Отмена
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className="btn-ghost py-1.5 text-xs text-red-700 hover:bg-red-50"
          >
            <TrashIcon className="h-3.5 w-3.5" />
            Удалить заказ
          </button>
        )}
        <p className="mt-2 text-xs text-brand-300">
          Отменённый заказ лучше пометить статусом «Отменён» — так останется
          история. Удаление стирает его насовсем.
        </p>
      </div>
    </section>
  );
}
