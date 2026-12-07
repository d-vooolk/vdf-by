import type { Metadata } from "next";
import Link from "next/link";

import { CustomerList } from "@/components/admin/CustomerList";
import { ClockIcon, CloseIcon, UserIcon, WalletIcon } from "@/components/icons";
import { getSite } from "@/lib/catalog";
import { crmWiki } from "@/lib/crm-wiki";
import { listCustomers } from "@/lib/customers";
import { formatPrice, pluralize } from "@/lib/format";
import { smsConfigured } from "@/lib/sms";

export const metadata: Metadata = { title: "Покупатели" };

const TABS = [
  { id: "pending", label: "Заявки на опт", tone: "neon-amber", icon: ClockIcon },
  { id: "approved", label: "Оптовики", tone: "neon-lime", icon: WalletIcon },
  { id: "rejected", label: "Отклонённые", tone: "neon-pink", icon: CloseIcon },
  { id: "staff", label: "Сотрудники и продавцы", tone: "neon-violet", icon: UserIcon },
] as const;

type Tab = (typeof TABS)[number]["id"];

interface PageProps {
  searchParams: Promise<{ tab?: string }>;
}

export default async function CustomersPage({ searchParams }: PageProps) {
  const { tab: raw } = await searchParams;
  const tab: Tab = TABS.some((entry) => entry.id === raw) ? (raw as Tab) : "pending";
  const customers = listCustomers(tab);
  const site = getSite();
  const counts = Object.fromEntries(
    TABS.map((entry) => [entry.id, listCustomers(entry.id).length]),
  ) as Record<Tab, number>;
  // Заполненные карточки вики (принятая информация) — из CRM; не ответила — счётчиков просто нет
  const wikiCards = await crmWiki<Record<string, number>>("/contributors", null).catch(() => ({}) as Record<string, number>);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-brand-900">Покупатели</h1>
        {!smsConfigured() && (
          <p className="mt-2 text-sm text-red-700">
            SMS не настроены или выключены — коды входа не отправляются.{" "}
            <Link href="/admin/settings/sms/" className="underline">
              Настроить SMS
            </Link>
          </p>
        )}
      </div>

      <nav className="status-tiles grid grid-cols-2 gap-2 sm:flex sm:flex-wrap" aria-label="Покупатели">
        {TABS.map((entry) => {
          const Icon = entry.icon;
          return (
            <Link
              key={entry.id}
              href={`/admin/customers/?tab=${entry.id}`}
              aria-current={tab === entry.id ? "page" : undefined}
              className={`neon-tab ${entry.tone} ${tab === entry.id ? "is-active" : ""}`}
            >
              <span className="flex items-center justify-between gap-2">
                <span className="neon-icon">
                  <Icon />
                </span>
                <span className="tnum text-lg leading-none font-extrabold text-brand-900 sm:hidden">{counts[entry.id]}</span>
              </span>
              <span className="status-tile-label">{entry.label}</span>
              {counts[entry.id] > 0 && <span className="tnum text-xs opacity-70 max-sm:hidden">{counts[entry.id]}</span>}
            </Link>
          );
        })}
      </nav>

      {tab === "approved" && customers.length > 0 && (
        <p className="text-sm text-brand-600">
          У оптовиков оформлено{" "}
          <span className="tnum font-semibold text-brand-900">
            {pluralize(
              customers.reduce((sum, customer) => sum + customer.orders, 0),
              "заказ",
              "заказа",
              "заказов",
            )}
          </span>{" "}
          на{" "}
          <span className="tnum font-semibold text-brand-900">
            {formatPrice(
              customers.reduce((sum, customer) => sum + customer.ordersTotal, 0),
              site.currencySymbol,
            )}
          </span>
          , отменённые не считаются. Заказы, которые продавец оформил на компанию, входят в её счёт.
        </p>
      )}

      {customers.length === 0 ? (
        <p className="card p-10 text-center text-sm text-brand-400">Здесь пока никого нет.</p>
      ) : (
        <CustomerList
          currencySymbol={site.currencySymbol}
          customers={customers.map((customer) => ({
            id: customer.id,
            name: customer.name,
            phone: customer.phone,
            address: customer.address,
            kind: customer.kind,
            wholesaleStatus: customer.wholesaleStatus,
            wholesaleTier: customer.wholesaleTier,
            staff: customer.staff,
            seller: customer.seller,
            orders: customer.orders,
            ordersTotal: customer.ordersTotal,
            wikiCards: wikiCards[String(customer.id)] ?? 0,
            lastOrderAt: customer.lastOrderAt,
            createdAt: customer.createdAt,
            lastLoginAt: customer.lastLoginAt,
            consentAt: customer.consentAt,
            reviewedAt: customer.reviewedAt,
            adminNote: customer.adminNote,
          }))}
        />
      )}
    </div>
  );
}
