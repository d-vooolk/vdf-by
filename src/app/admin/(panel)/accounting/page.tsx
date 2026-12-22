import Link from "next/link";

import { CrmPullNote } from "@/components/admin/CrmPullNote";
import { AddDebtButton, DebtActions } from "@/components/admin/DebtControls";
import { LedgerEntryActions, LedgerEntryButton, RefreshCrmPaymentsButton } from "@/components/admin/LedgerControls";
import { MonthPicker } from "@/components/admin/MonthPicker";
import { cashMonth, expenseCategories, ledgerBalance, rsMonth, type CashIncome } from "@/lib/accounting";
import { requireAdmin } from "@/lib/auth";
import { capitalOutboxState } from "@/lib/crm-capital";
import { getSite } from "@/lib/catalog";
import { debtPaidTotal, formatMoney, type Debt, type DebtPayment } from "@/lib/debt-types";
import { listDebts } from "@/lib/debts";
import { isLiteMode } from "@/lib/lite-mode";
import { formatPrice } from "@/lib/format";

export const metadata = { title: "Бухгалтерия" };

type Tab = "cashflow" | "rs" | "debts";

const FULL_TABS: Array<{ id: Tab; label: string }> = [
  { id: "cashflow", label: "Приходно-расходный" },
  { id: "rs", label: "Приход РС" },
  { id: "debts", label: "Долги" },
];

const LITE_TABS: Array<{ id: Tab; label: string }> = [
  { id: "rs", label: "Приход" },
  { id: "debts", label: "Долги" },
];
type CashView = "income" | "expenses";

interface PageProps {
  searchParams: Promise<{ tab?: string; month?: string; view?: string; archive?: string }>;
}

function parseMonth(value: string | undefined): { year: number; month: number } {
  const match = /^(\d{4})-(\d{2})$/.exec(value ?? "");
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]);
    if (month >= 1 && month <= 12 && year >= 2000 && year <= 2100) return { year, month };
  }
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() + 1 };
}

function accountingHref(params: Record<string, string | undefined>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value) query.set(key, value);
  const text = query.toString();
  return text ? `/admin/accounting/?${text}` : "/admin/accounting/";
}

function formatDay(timestamp: number): string {
  return new Date(timestamp).toLocaleDateString("ru-RU", { day: "2-digit", month: "2-digit", year: "2-digit" });
}

export default async function AccountingPage({ searchParams }: PageProps) {
  const admin = await requireAdmin();
  const params = await searchParams;
  const lite = isLiteMode();
  const tabs = lite ? LITE_TABS : FULL_TABS;
  const defaultTab = tabs[0].id;
  const tab = tabs.find((item) => item.id === params.tab)?.id ?? defaultTab;
  const { year, month } = parseMonth(params.month);
  const monthParam = params.month && /^\d{4}-\d{2}$/.test(params.month) ? params.month : undefined;
  const site = getSite();
  const price = (value: number) => formatPrice(value, site.currencySymbol);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h1 className="text-xl font-semibold text-brand-900">Бухгалтерия</h1>
        {tab === "cashflow" && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 sm:ml-auto">
            <CrmPullNote />
            <RefreshCrmPaymentsButton />
          </div>
        )}
      </div>

      <nav className="flex flex-wrap gap-2 border-b border-brand-100 pb-3" aria-label="Разделы бухгалтерии">
        {tabs.map((item) => (
          <Link
            key={item.id}
            href={accountingHref({ tab: item.id === defaultTab ? undefined : item.id, month: item.id === "debts" ? undefined : monthParam })}
            aria-current={tab === item.id ? "page" : undefined}
            className={`rounded-xl px-4 py-1.5 text-sm font-medium ${
              tab === item.id ? "bg-brand-700 text-white" : "bg-brand-100 text-brand-700"
            }`}
          >
            {item.label}
          </Link>
        ))}
      </nav>

      {tab === "cashflow" && (
        <CashflowTab
          year={year}
          month={month}
          view={params.view === "expenses" ? "expenses" : "income"}
          price={price}
          owner={admin.role === "owner"}
        />
      )}
      {tab === "rs" && <RsTab year={year} month={month} price={price} lite={lite} />}
      {tab === "debts" && <DebtsTab archive={params.archive === "1"} lite={lite} />}
    </div>
  );
}

function TableCard({ children, footer }: { children: React.ReactNode; footer: React.ReactNode }) {
  return (
    <section className="card overflow-hidden">
      <div className="overflow-x-auto">{children}</div>
      <p className="tnum border-t border-brand-100 px-4 py-3 text-right text-sm font-semibold text-brand-900">{footer}</p>
    </section>
  );
}

function EmptyRow({ colSpan, text }: { colSpan: number; text: string }) {
  return (
    <tr>
      <td colSpan={colSpan} className="px-4 py-8 text-center text-sm text-brand-400">
        {text}
      </td>
    </tr>
  );
}

const TH = "px-4 py-2 font-medium";
const TD = "px-4 py-2";

function CashflowTab({
  year,
  month,
  view,
  price,
  owner,
}: {
  year: number;
  month: number;
  view: CashView;
  price: (value: number) => string;
  owner: boolean;
}) {
  const balance = ledgerBalance();
  const cash = cashMonth(year, month);
  const categories = expenseCategories();
  const monthKey = `${year}-${String(month).padStart(2, "0")}`;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="card px-4 py-2.5">
          <p className="text-xs text-brand-400">Баланс (наличные)</p>
          <p className={`tnum text-xl font-semibold ${balance >= 0 ? "text-green-800" : "text-red-700"}`}>
            {price(balance)}
          </p>
        </div>
        <MonthPicker year={year} month={month} query={view === "expenses" ? { view } : {}} />
        <div className="flex flex-wrap gap-2 sm:ml-auto">
          <LedgerEntryButton kind="out" categories={categories} />
          <LedgerEntryButton kind="in" categories={categories} />
        </div>
      </div>

      <div className="flex w-full rounded-xl bg-brand-100 p-1 sm:inline-flex sm:w-auto" role="tablist" aria-label="Приход или расход">
        {(
          [
            { id: "income", label: `Приход (наличные) · ${cash.income.length}` },
            { id: "expenses", label: `Расход · ${cash.expenses.length}` },
          ] as const
        ).map((item) => (
          <Link
            key={item.id}
            href={accountingHref({ month: monthKey, view: item.id === "expenses" ? "expenses" : undefined })}
            role="tab"
            aria-selected={view === item.id}
            className={`flex-1 rounded-lg px-3 py-1.5 text-center text-sm font-medium whitespace-nowrap sm:flex-none ${
              view === item.id ? "bg-white text-brand-900 shadow-sm" : "text-brand-600"
            }`}
          >
            {item.label}
          </Link>
        ))}
      </div>

      {view === "income" ? (
        <TableCard footer={`Итого: ${price(cash.incomeTotal)}`}>
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-brand-400">
              <tr className="border-b border-brand-100">
                <th className={TH}>Дата</th>
                <th className={TH}>Источник</th>
                <th className={`${TH} text-right`}>Сумма</th>
                <th className={TH}>Кто</th>
                <th className="px-2 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-brand-100">
              {cash.income.length === 0 && <EmptyRow colSpan={5} text="За этот месяц прихода нет." />}
              {cash.income.map((row) => (
                <tr key={row.key}>
                  <td className={`tnum whitespace-nowrap ${TD} text-brand-500`}>{formatDay(row.date)}</td>
                  <td className={TD}>
                    <IncomeSource row={row} price={price} />
                  </td>
                  <td className={`tnum whitespace-nowrap ${TD} text-right font-semibold text-green-800`}>
                    {price(row.amount)}
                  </td>
                  <td className={`whitespace-nowrap ${TD} text-brand-500`}>
                    {(row.source === "crm" ? row.payment.person : row.source === "entry" ? row.entry.person : "") || "—"}
                  </td>
                  <td className="px-2 py-1 text-right">
                    {row.source === "entry" && <LedgerEntryActions entry={row.entry} categories={categories} />}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableCard>
      ) : (
        <TableCard footer={`Итого: ${price(cash.expenseTotal)}`}>
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-brand-400">
              <tr className="border-b border-brand-100">
                <th className={TH}>Дата</th>
                <th className={TH}>Цель</th>
                <th className={TH}>Категория</th>
                <th className={`${TH} text-right`}>Сумма</th>
                <th className={TH}>Изыматель</th>
                <th className="px-2 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-brand-100">
              {cash.expenses.length === 0 && <EmptyRow colSpan={6} text="За этот месяц расходов нет." />}
              {cash.expenses.map((entry) => (
                <tr key={entry.id}>
                  <td className={`tnum whitespace-nowrap ${TD} text-brand-500`}>{formatDay(entry.date)}</td>
                  <td className={`${TD} text-brand-900`}>{entry.description}</td>
                  <td className={TD}>
                    {entry.category ? <span className="badge bg-brand-100 text-brand-700">{entry.category}</span> : "—"}
                  </td>
                  <td className={`tnum whitespace-nowrap ${TD} text-right font-semibold text-red-700`}>
                    {price(entry.amount)}
                  </td>
                  <td className={`whitespace-nowrap ${TD} text-brand-500`}>{entry.person || "—"}</td>
                  <td className="px-2 py-1 text-right">
                    {owner && <LedgerEntryActions entry={entry} categories={categories} />}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableCard>
      )}

      <CapitalOutboxNote />
    </div>
  );
}

function CapitalOutboxNote() {
  const outbox = capitalOutboxState();
  if (!outbox.count) return null;
  return (
    <p className="rounded-card border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
      Ждут отправки в капитал CRM: {outbox.count} — повтор каждые 5 минут.
      {outbox.lastError && <span className="mt-1 block text-xs text-amber-800">Последняя ошибка: {outbox.lastError}</span>}
    </p>
  );
}

function IncomeSource({ row, price }: { row: CashIncome; price: (value: number) => string }) {
  if (row.source === "crm") {
    return (
      <>
        <Link href={`/admin/orders/${row.payment.orderId}/`} className="text-brand-700 underline">
          Заказ №{row.payment.orderNumber ?? row.payment.orderId}
        </Link>{" "}
        <span className="text-brand-900">— {row.payment.employeeName}</span>
        {row.payment.remaining > 0 && (
          <span className="block text-xs text-sky-900">частично, остаток {price(row.payment.remaining)}</span>
        )}
      </>
    );
  }
  if (row.source === "order") {
    return (
      <>
        <Link href={`/admin/orders/${row.order.orderId}/`} className="text-brand-700 underline">
          Заказ №{row.order.orderNumber}
        </Link>{" "}
        <span className="text-brand-900">— {row.order.name || row.order.phone}</span>
        <span className="block text-xs text-brand-400">
          выполнен{row.order.wholesale ? " · оптовый" : ""}
        </span>
      </>
    );
  }
  if (row.entry.debtId !== null) {
    return <span className="badge bg-amber-100 text-amber-900">{row.entry.description}</span>;
  }
  return <span className="badge bg-sky-100 text-sky-900">Ввод: {row.entry.description}</span>;
}

function RsTab({
  year,
  month,
  price,
  lite,
}: {
  year: number;
  month: number;
  price: (value: number) => string;
  lite: boolean;
}) {
  const rows = rsMonth(year, month);
  const total = rows.reduce((sum, row) => sum + row.amount, 0);

  return (
    <div className="space-y-4">
      <MonthPicker year={year} month={month} query={lite ? {} : { tab: "rs" }} />
      <TableCard footer={`Итого: ${price(total)}`}>
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-brand-400">
            <tr className="border-b border-brand-100">
              <th className={TH}>Дата</th>
              <th className={TH}>Заказ</th>
              <th className={TH}>Покупатель</th>
              <th className={TH}>Телефон</th>
              <th className={`${TH} text-right`}>Сумма</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-brand-100">
            {rows.length === 0 && (
              <EmptyRow colSpan={5} text="За этот месяц поступлений по РС нет. Отметьте «Оплата по РС» в карточке заказа." />
            )}
            {rows.map((row) => (
              <tr key={row.orderId}>
                <td className={`tnum whitespace-nowrap ${TD} text-brand-500`}>{formatDay(row.date)}</td>
                <td className={`tnum whitespace-nowrap ${TD}`}>
                  <Link href={`/admin/orders/${row.orderId}/`} className="text-brand-700 underline">
                    №{row.orderNumber}
                  </Link>
                </td>
                <td className={`whitespace-nowrap ${TD} text-brand-900`}>{row.name}</td>
                <td className={`tnum whitespace-nowrap ${TD} text-brand-500`}>{row.phone || "—"}</td>
                <td className={`tnum whitespace-nowrap ${TD} text-right font-semibold text-green-800`}>
                  {price(row.amount)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableCard>
    </div>
  );
}

function paymentText(payment: DebtPayment, debt: Debt): string {
  return payment.paidCurrency !== debt.currency && payment.rate !== null
    ? `${formatMoney(payment.paidAmount, payment.paidCurrency)} по ${payment.rate}`
    : formatMoney(payment.amount, debt.currency);
}

function DebtAmount({ debt }: { debt: Debt }) {
  const paid = debtPaidTotal(debt);
  if (debt.status === "settled" || paid === 0) {
    return (
      <div>
        <strong className="tnum">{formatMoney(debt.initialAmount, debt.currency)}</strong>
        {debt.payments.length > 0 && (
          <span className="block text-xs text-brand-400">
            {debt.payments.map((payment) => paymentText(payment, debt)).join(" + ")}
          </span>
        )}
      </div>
    );
  }
  return (
    <div>
      <span className="block text-xs text-brand-400">
        Погашено: {debt.payments.map((payment) => paymentText(payment, debt)).join(" + ")} ={" "}
        {formatMoney(paid, debt.currency)}
      </span>
      <strong className="tnum text-red-700">Остаток: {formatMoney(debt.remainingAmount, debt.currency)}</strong>
    </div>
  );
}

function DebtsTab({ archive, lite }: { archive: boolean; lite: boolean }) {
  const debts = listDebts(archive);
  const categories = expenseCategories();

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <AddDebtButton categories={categories} lite={lite} />
        <Link href={accountingHref({ tab: "debts", archive: archive ? undefined : "1" })} className="btn-secondary py-2 text-sm">
          {archive ? "Активные" : "Архив"}
        </Link>
      </div>

      <section className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-brand-400">
              <tr className="border-b border-brand-100">
                <th className={TH}>Тип</th>
                <th className={TH}>За что</th>
                <th className={TH}>Категория</th>
                <th className={TH}>Сумма</th>
                <th className={TH}>Создано</th>
                <th className={TH}>{archive ? "Закрыто" : "Действия"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-brand-100">
              {debts.length === 0 && <EmptyRow colSpan={6} text={archive ? "Архив пуст" : "Долгов нет"} />}
              {debts.map((debt) => (
                <tr key={debt.id} className="align-top">
                  <td className={`whitespace-nowrap ${TD}`}>
                    {debt.direction === "we_owe" ? (
                      <span className="badge bg-orange-100 text-orange-800">Мы должны</span>
                    ) : (
                      <span className="badge bg-green-100 text-green-800">Нам должны</span>
                    )}
                  </td>
                  <td className={`${TD} text-brand-900`}>{debt.description}</td>
                  <td className={TD}>
                    {debt.category ? <span className="badge bg-brand-100 text-brand-700">{debt.category}</span> : "—"}
                  </td>
                  <td className={`whitespace-nowrap ${TD}`}>
                    <DebtAmount debt={debt} />
                  </td>
                  <td className={`tnum whitespace-nowrap ${TD} text-brand-500`}>{formatDay(debt.createdAt)}</td>
                  <td className={`whitespace-nowrap ${TD}`}>
                    {archive ? (
                      <span className="tnum text-brand-500">{debt.settledAt ? formatDay(debt.settledAt) : "—"}</span>
                    ) : (
                      <DebtActions debt={debt} categories={categories} lite={lite} />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
