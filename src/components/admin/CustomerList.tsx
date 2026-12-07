"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

import {
  deleteCustomerAction,
  editCustomerAction,
  setCustomerNoteAction,
  customerOrdersAction,
  setCustomerRoleAction,
  type CustomerRole,
} from "@/app/admin/customer-actions";
import { OrderStatusBadge } from "@/components/admin/OrderStatusBadge";
import type { CustomerOrder } from "@/lib/customers";
import { AdminModal, ModalActions } from "@/components/admin/AdminModal";
import { AlertIcon, ChevronRightIcon, PencilIcon, PhoneIcon, SpinnerIcon, TrashIcon, UserIcon } from "@/components/icons";
import { formatPrice, pluralize } from "@/lib/format";
import { formatPhone } from "@/lib/phone";
import type { WholesaleTier } from "@/lib/wholesale-tiers";

export interface CustomerCardData {
  id: number;
  name: string;
  phone: string;
  address: string;
  kind: "retail" | "wholesale";
  wholesaleStatus: "none" | "pending" | "approved" | "rejected";
  wholesaleTier: WholesaleTier;
  staff: boolean;
  seller: boolean;
  orders: number;
  ordersTotal: number;
  /** Карточек вики заполнил (принята его информация); 0 — счётчик не показываем */
  wikiCards: number;
  lastOrderAt: number | null;
  createdAt: number;
  lastLoginAt: number | null;
  consentAt: number;
  reviewedAt: number | null;
  adminNote: string;
}

interface RoleOption {
  id: CustomerRole;
  label: string;
  hint: string;
}

const REGULAR_ROLES: RoleOption[] = [
  { id: "retail", label: "Розничный покупатель", hint: "Обычные цены сайта" },
  { id: "wholesale", label: "Оптовик", hint: "Оптовые цены в каталоге, корзине и заказах" },
  { id: "plus20", label: "Оптовик +20%", hint: "Оптовая цена ×1,2, но не выше розничной" },
];

const REJECTED_ROLE: RoleOption = { id: "rejected", label: "Отклонить заявку на опт", hint: "Останется розничным, заявка уйдёт в «Отклонённые»" };

const STAFF_ROLES: RoleOption[] = [
  { id: "staff", label: "Сотрудник", hint: "Оптовые цены, покупки одной кнопкой приходят как внутренние" },
  { id: "seller", label: "Продавец", hint: "Сотрудник с переключателем «Сотрудник / Покупатель / Оптовик» в шапке сайта" },
];

function roleOf(customer: CustomerCardData): CustomerRole | "pending" {
  if (customer.seller) return "seller";
  if (customer.staff) return "staff";
  if (customer.wholesaleStatus === "approved") return customer.wholesaleTier === "plus20" ? "plus20" : "wholesale";
  if (customer.wholesaleStatus === "pending") return "pending";
  if (customer.wholesaleStatus === "rejected") return "rejected";
  return "retail";
}

const ROLE_BADGES: Record<CustomerRole | "pending", { label: string; tone: string }> = {
  retail: { label: "розничный", tone: "bg-brand-100 text-brand-600" },
  wholesale: { label: "оптовик", tone: "bg-green-100 text-green-800" },
  plus20: { label: "оптовик +20%", tone: "bg-green-100 text-green-800" },
  pending: { label: "ждёт проверки", tone: "bg-amber-100 text-amber-900" },
  rejected: { label: "опт отклонён", tone: "bg-red-50 text-red-700" },
  staff: { label: "сотрудник", tone: "bg-sky-100 text-sky-800" },
  seller: { label: "продавец", tone: "bg-violet-100 text-violet-900" },
};

function RoleBadge({ customer }: { customer: CustomerCardData }) {
  const badge = ROLE_BADGES[roleOf(customer)];
  return <span className={`badge shrink-0 ${badge.tone}`}>{badge.label}</span>;
}

function formatDate(timestamp: number | null): string {
  if (!timestamp) return "—";
  return new Date(timestamp).toLocaleString("ru-RU", {
    timeZone: "Europe/Minsk",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function CustomerList({ customers, currencySymbol }: { customers: CustomerCardData[]; currencySymbol: string }) {
  const [openId, setOpenId] = useState<number | null>(null);
  const open = customers.find((customer) => customer.id === openId) ?? null;

  return (
    <>
      <ul className="card divide-y divide-brand-100 overflow-hidden">
        {customers.map((customer) => (
          <li key={customer.id}>
            <div
              role="button"
              tabIndex={0}
              onClick={() => setOpenId(customer.id)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  setOpenId(customer.id);
                }
              }}
              className="flex cursor-pointer items-center gap-3 px-4 py-3 transition-colors hover:bg-brand-50"
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="min-w-0 truncate font-semibold text-brand-900">{customer.name}</span>
                  <RoleBadge customer={customer} />
                </div>
                <p className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm">
                  <a
                    href={`tel:+${customer.phone}`}
                    onClick={(event) => event.stopPropagation()}
                    className="tnum font-medium text-brand-700 underline"
                  >
                    {formatPhone(customer.phone)}
                  </a>
                  <span className="tnum text-brand-500">
                    {pluralize(customer.orders, "заказ", "заказа", "заказов")}
                    {customer.orders > 0 && ` · ${formatPrice(customer.ordersTotal, currencySymbol)}`}
                  </span>
                  {customer.wikiCards > 0 && (
                    <span className="tnum text-brand-500">
                      wiki: {pluralize(customer.wikiCards, "карточка", "карточки", "карточек")}
                    </span>
                  )}
                </p>
                {customer.address && <p className="truncate text-xs text-brand-500">{customer.address}</p>}
              </div>
              <ChevronRightIcon className="h-4 w-4 shrink-0 text-brand-300" />
            </div>
          </li>
        ))}
      </ul>

      {open && <CustomerCard customer={open} currencySymbol={currencySymbol} onClose={() => setOpenId(null)} />}
    </>
  );
}

type Dialog = "edit" | "role" | "delete" | "orders" | null;

function CustomerCard({
  customer,
  currencySymbol,
  onClose,
}: {
  customer: CustomerCardData;
  currencySymbol: string;
  onClose: () => void;
}) {
  const [dialog, setDialog] = useState<Dialog>(null);

  if (dialog === "edit") return <ProfileDialog customer={customer} onClose={() => setDialog(null)} />;
  if (dialog === "role") return <RoleDialog customer={customer} onClose={() => setDialog(null)} />;
  if (dialog === "delete") return <DeleteDialog customer={customer} onClose={() => setDialog(null)} onDeleted={onClose} />;
  if (dialog === "orders") {
    return <OrdersDialog customer={customer} currencySymbol={currencySymbol} onClose={() => setDialog(null)} />;
  }

  return (
    <AdminModal title={customer.name} onClose={onClose} width="max-w-lg">
      <div className="-mt-2 mb-4 flex items-center justify-between gap-3">
        <RoleBadge customer={customer} />
        <ActionsMenu onPick={setDialog} />
      </div>

      <div className="space-y-3">
        <CardSection title="Контакты">
          <CardRow label="Телефон">
            <a href={`tel:+${customer.phone}`} className="tnum inline-flex items-center gap-1.5 font-medium text-brand-700 underline">
              <PhoneIcon className="h-3.5 w-3.5" />
              {formatPhone(customer.phone)}
            </a>
          </CardRow>
          <CardRow label="Адрес">{customer.address || <span className="text-brand-400">не указан</span>}</CardRow>
        </CardSection>

        <CardSection title="Заказы">
          <div className="grid grid-cols-2 gap-2">
            <Stat label="Заказов" value={String(customer.orders)} />
            <Stat label="На сумму" value={formatPrice(customer.ordersTotal, currencySymbol)} />
          </div>
          <CardRow label="Последний">{formatDate(customer.lastOrderAt)}</CardRow>
          {customer.wikiCards > 0 && <CardRow label="Wiki">{pluralize(customer.wikiCards, "карточка заполнена", "карточки заполнены", "карточек заполнено")}</CardRow>}
          {customer.orders > 0 && (
            <button
              type="button"
              onClick={() => setDialog("orders")}
              className="btn-secondary mt-1 w-full justify-center py-2 text-sm"
            >
              Открыть заказы
            </button>
          )}
        </CardSection>

        <CardSection title="Статус">
          <CardRow label="Сейчас">
            <RoleBadge customer={customer} />
          </CardRow>
          <CardRow label="При регистрации">{customer.kind === "wholesale" ? "как оптовик" : "как розница"}</CardRow>
          {customer.reviewedAt && <CardRow label="Проверен">{formatDate(customer.reviewedAt)}</CardRow>}
        </CardSection>

        <CardSection title="Активность">
          <CardRow label="Зарегистрирован">{formatDate(customer.createdAt)}</CardRow>
          <CardRow label="Последний вход">{formatDate(customer.lastLoginAt)}</CardRow>
          <CardRow label="Согласие на данные">{formatDate(customer.consentAt)}</CardRow>
        </CardSection>

        <CardSection title="Заметка">
          <NoteField customer={customer} />
        </CardSection>
      </div>
    </AdminModal>
  );
}

function CardSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-brand-100 bg-brand-50/60 p-3">
      <h3 className="mb-2 text-[11px] font-bold tracking-[0.1em] text-brand-400 uppercase">{title}</h3>
      <div className="space-y-1.5">{children}</div>
    </section>
  );
}

function CardRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 text-sm">
      <span className="shrink-0 text-brand-500">{label}</span>
      <span className="min-w-0 text-right text-brand-900">{children}</span>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-white px-3 py-2">
      <p className="text-xs text-brand-400">{label}</p>
      <p className="tnum text-lg font-bold text-brand-900">{value}</p>
    </div>
  );
}

function ActionsMenu({ onPick }: { onPick: (dialog: Exclude<Dialog, null | "orders">) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);

  const items: Array<{ id: Exclude<Dialog, null | "orders">; label: string; icon: React.ReactNode; danger?: boolean }> = [
    { id: "edit", label: "Редактировать", icon: <PencilIcon className="h-4 w-4" /> },
    { id: "role", label: "Изменить статус", icon: <UserIcon className="h-4 w-4" /> },
    { id: "delete", label: "Удалить кабинет", icon: <TrashIcon className="h-4 w-4" />, danger: true },
  ];

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-label="Действия"
        className="btn-secondary h-9 w-9 p-0 text-lg leading-none"
      >
        ⋯
      </button>
      {open && (
        <div className="absolute top-full right-0 z-10 mt-1 w-52 overflow-hidden rounded-xl border border-brand-100 bg-white py-1 shadow-pop">
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setOpen(false);
                onPick(item.id);
              }}
              className={`flex w-full items-center gap-2.5 px-3 py-2.5 text-left text-sm hover:bg-brand-50 ${
                item.danger ? "text-red-700" : "text-brand-800"
              }`}
            >
              {item.icon}
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function NoteField({ customer }: { customer: CustomerCardData }) {
  const router = useRouter();
  const [note, setNote] = useState(customer.adminNote);
  const [saved, setSaved] = useState(customer.adminNote);
  const [pending, startTransition] = useTransition();

  return (
    <textarea
      value={note}
      onChange={(event) => setNote(event.target.value)}
      onBlur={() => {
        if (note === saved) return;
        startTransition(async () => {
          await setCustomerNoteAction(customer.id, note);
          setSaved(note);
          router.refresh();
        });
      }}
      rows={3}
      disabled={pending}
      placeholder="О чём договорились по телефону"
      className="field w-full py-2 text-sm"
    />
  );
}

function ProfileDialog({ customer, onClose }: { customer: CustomerCardData; onClose: () => void }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [values, setValues] = useState({
    name: customer.name,
    phone: formatPhone(customer.phone),
    address: customer.address,
  });
  const [problem, setProblem] = useState("");
  const patch = (changes: Partial<typeof values>) => setValues((current) => ({ ...current, ...changes }));

  return (
    <AdminModal title="Редактировать покупателя" onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          startTransition(async () => {
            const result = await editCustomerAction(customer.id, values);
            if (!result.ok) {
              setProblem(result.problems.join("; "));
              return;
            }
            router.refresh();
            onClose();
          });
        }}
        className="space-y-3"
      >
        <label className="block">
          <span className="label">Наименование</span>
          <input value={values.name} onChange={(event) => patch({ name: event.target.value })} className="field" />
        </label>
        <label className="block">
          <span className="label">Телефон</span>
          <input
            value={values.phone}
            onChange={(event) => patch({ phone: event.target.value })}
            inputMode="tel"
            className="field tnum"
          />
          <span className="mt-1 block text-xs text-brand-400">По этому номеру покупатель входит в кабинет</span>
        </label>
        <label className="block">
          <span className="label">Адрес</span>
          <textarea
            value={values.address}
            onChange={(event) => patch({ address: event.target.value })}
            rows={2}
            className="field"
          />
        </label>
        {problem && (
          <p role="alert" className="text-sm text-red-700">
            {problem}
          </p>
        )}
        <ModalActions pending={pending} submitLabel="Сохранить" onCancel={onClose} />
      </form>
    </AdminModal>
  );
}

function RoleDialog({ customer, onClose }: { customer: CustomerCardData; onClose: () => void }) {
  const router = useRouter();
  const current = roleOf(customer);
  const [choice, setChoice] = useState<CustomerRole | null>(current === "pending" ? null : current);
  const [confirmed, setConfirmed] = useState(false);
  const [problem, setProblem] = useState("");
  const [pending, startTransition] = useTransition();
  const regular = current === "pending" ? [...REGULAR_ROLES, REJECTED_ROLE] : REGULAR_ROLES;
  const needsConfirm = (choice === "staff" || choice === "seller") && choice !== current;
  const unchanged = choice === null || choice === current;

  const option = (role: RoleOption, staffTone: boolean) => {
    const selected = choice === role.id;
    return (
      <label
        key={role.id}
        className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition-colors ${
          selected
            ? staffTone
              ? "border-violet-400 bg-violet-100"
              : "border-brand-700 bg-brand-100"
            : "border-brand-100 hover:bg-brand-50"
        }`}
      >
        <input
          type="radio"
          name="role"
          checked={selected}
          onChange={() => {
            setChoice(role.id);
            setConfirmed(false);
          }}
          className="mt-0.5 h-4 w-4 shrink-0"
        />
        <span>
          <span className="block text-sm font-semibold text-brand-900">
            {role.label}
            {role.id === current && <span className="ml-2 text-xs font-normal text-brand-400">сейчас</span>}
          </span>
          <span className="block text-xs text-brand-500">{role.hint}</span>
        </span>
      </label>
    );
  };

  return (
    <AdminModal title="Изменить статус" onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!choice || unchanged || (needsConfirm && !confirmed)) return;
          startTransition(async () => {
            const result = await setCustomerRoleAction(customer.id, choice);
            if (!result.ok) {
              setProblem(result.problems.join("; "));
              return;
            }
            router.refresh();
            onClose();
          });
        }}
        className="space-y-4"
      >
        <p className="-mt-2 text-sm text-brand-500">{customer.name}</p>

        <div className="space-y-2">{regular.map((role) => option(role, false))}</div>

        <div>
          <p className="mb-2 text-[11px] font-bold tracking-[0.1em] text-violet-900 uppercase">Внутренние роли</p>
          <div className="space-y-2">{STAFF_ROLES.map((role) => option(role, true))}</div>
        </div>

        {needsConfirm && (
          <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
            <AlertIcon className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="flex-1">
              {choice === "seller" ? "Продавец" : "Сотрудник"} видит оптовые цены и оформляет внутренние покупки.
              {customer.wholesaleStatus !== "none" && " Опт у покупателя снимется."}
              <span className="mt-2 flex items-center gap-2 font-semibold">
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(event) => setConfirmed(event.target.checked)}
                  className="h-4 w-4"
                />
                Подтверждаю
              </span>
            </span>
          </label>
        )}

        {problem && (
          <p role="alert" className="text-sm text-red-700">
            {problem}
          </p>
        )}
        <ModalActions
          pending={pending}
          submitLabel="Сохранить"
          disabled={unchanged || (needsConfirm && !confirmed)}
          onCancel={onClose}
        />
      </form>
    </AdminModal>
  );
}

function DeleteDialog({
  customer,
  onClose,
  onDeleted,
}: {
  customer: CustomerCardData;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <AdminModal title="Удалить кабинет?" onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          startTransition(async () => {
            await deleteCustomerAction(customer.id);
            router.refresh();
            onDeleted();
          });
        }}
        className="space-y-3"
      >
        <p className="text-sm text-brand-600">
          Кабинет «{customer.name}» удалится, войти в него по номеру будет нельзя. Заказы останутся в списке заказов.
        </p>
        <ModalActions
          pending={pending}
          submitLabel="Удалить"
          submitClassName="btn-secondary py-2 text-sm text-red-700"
          onCancel={onClose}
        />
      </form>
    </AdminModal>
  );
}

function OrdersDialog({
  customer,
  currencySymbol,
  onClose,
}: {
  customer: CustomerCardData;
  currencySymbol: string;
  onClose: () => void;
}) {
  const [orders, setOrders] = useState<CustomerOrder[] | null>(null);

  useEffect(() => {
    let alive = true;
    customerOrdersAction(customer.id).then((loaded) => {
      if (alive) setOrders(loaded);
    });
    return () => {
      alive = false;
    };
  }, [customer.id]);

  return (
    <AdminModal title={`Заказы: ${customer.name}`} onClose={onClose} width="max-w-lg">
      {orders === null ? (
        <p className="flex items-center gap-2 py-6 text-sm text-brand-400">
          <SpinnerIcon className="h-4 w-4 animate-spin" />
          Загружаем заказы…
        </p>
      ) : orders.length === 0 ? (
        <p className="py-6 text-sm text-brand-400">Заказов нет.</p>
      ) : (
        <ul className="-mx-1 space-y-2">
          {orders.map((order) => (
            <li key={order.id}>
              <Link
                href={`/admin/orders/${order.id}/`}
                className="block rounded-xl border border-brand-100 px-3 py-2.5 transition-colors hover:bg-brand-50"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="tnum text-sm font-semibold text-brand-900">№{order.number}</span>
                    <OrderStatusBadge status={order.status} />
                  </span>
                  <span className="tnum shrink-0 text-sm font-semibold text-brand-900">
                    {formatPrice(order.total, currencySymbol)}
                  </span>
                </div>
                <p className="tnum mt-1 text-xs text-brand-400">
                  {formatDate(order.createdAt)} · {pluralize(order.items.reduce((sum, item) => sum + item.qty, 0), "товар", "товара", "товаров")}
                  {order.deliveryName && ` · ${order.deliveryName}`}
                </p>
                <p className="mt-0.5 line-clamp-2 text-xs text-brand-600">
                  {order.items.map((item) => item.title).join(", ")}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </AdminModal>
  );
}
