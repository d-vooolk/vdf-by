"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { saveFrameTypePricesAction, type FrameTypePriceField } from "@/app/admin/frame-type-actions";
import { CheckIcon } from "@/components/icons";
import { FOREIGN_CURRENCIES, linkedByn, type CurrencyRates, type MoneySource } from "@/lib/currency";
import type { FrameTypeValues } from "@/lib/frame-types";

const FIELDS: Array<{ field: FrameTypePriceField; source: keyof FrameTypeValues; label: string; title: string }> = [
  { field: "costPrice", source: "costSource", label: "С", title: "Себестоимость — только для вас" },
  { field: "price", source: "priceSource", label: "Р", title: "Цена розницы. Пусто — «Цену уточняйте»" },
  { field: "wholesalePrice", source: "wholesaleSource", label: "О", title: "Оптовая цена — видят подтверждённые оптовики" },
];

function formatByn(value: number): string {
  return value.toLocaleString("ru-RU", { maximumFractionDigits: 2 });
}

function storedText(values: FrameTypeValues | null, field: FrameTypePriceField, source: MoneySource | null): string {
  const amount = source ? source.amount : values?.[field];
  return amount === null || amount === undefined ? "" : String(amount);
}

function parseAmount(text: string): number | null | undefined {
  const trimmed = text.trim();
  if (trimmed === "") return null;
  const value = Number(trimmed.replace(",", "."));
  return Number.isFinite(value) && value >= 0 ? value : undefined;
}

export function FrameTypePriceFields({
  categoryId,
  type,
  values,
  currencySymbol,
  rates,
}: {
  categoryId: string;
  type: string;
  values: FrameTypeValues | null;
  currencySymbol: string;
  rates: CurrencyRates;
}) {
  const router = useRouter();
  const [texts, setTexts] = useState<Partial<Record<FrameTypePriceField, string>>>({});
  const [problem, setProblem] = useState("");
  const [done, setDone] = useState(false);
  const [pending, startTransition] = useTransition();

  const [known, setKnown] = useState(values);
  if (values !== known) {
    setKnown(values);
    setTexts({});
  }

  const entries = FIELDS.map((entry) => {
    const source = (values?.[entry.source] ?? null) as MoneySource | null;
    const stored = storedText(values, entry.field, source);
    const text = texts[entry.field] ?? stored;
    const amount = parseAmount(text);
    const byn = source && typeof amount === "number" ? linkedByn(entry.field, source.currency, amount, rates) : null;
    return { ...entry, source, stored, text, amount, byn };
  });
  const invalid = entries.filter((entry) => entry.amount === undefined);
  const changes: Partial<Record<FrameTypePriceField, number | null>> = {};
  for (const entry of entries) {
    if (entry.amount === undefined || entry.amount === parseAmount(entry.stored)) continue;
    changes[entry.field] = entry.amount;
  }
  const changed = Object.keys(changes).length > 0;

  const save = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (invalid.length) {
      setProblem(`Проверьте: ${invalid.map((entry) => entry.label).join(", ")}`);
      return;
    }
    if (pending || !changed) return;
    startTransition(async () => {
      setProblem("");
      const result = await saveFrameTypePricesAction(categoryId, type, changes);
      if (!result.ok) {
        setProblem(result.problems.join(" "));
        return;
      }
      setDone(true);
      router.refresh();
    });
  };

  return (
    <form onSubmit={save} className={`flex flex-wrap items-center gap-x-2 gap-y-1 ${pending ? "opacity-60" : ""}`}>
      {entries.map((entry) => (
        <label
          key={entry.field}
          className="flex items-center gap-1 text-xs font-semibold text-brand-500"
          title={
            entry.source
              ? `${entry.title}. Сумма в ${FOREIGN_CURRENCIES[entry.source.currency]}, пересчитывается по курсу каждый день`
              : entry.title
          }
        >
          {entry.label}
          <span className="relative block">
            <input
              type="text"
              inputMode="decimal"
              value={entry.text}
              placeholder="—"
              onChange={(event) => {
                setTexts((current) => ({ ...current, [entry.field]: event.target.value }));
                setDone(false);
              }}
              aria-invalid={entry.amount === undefined || undefined}
              className="field tnum h-[2.125rem] w-[4.75rem] py-0 pr-6 text-right text-sm font-normal aria-invalid:border-red-400 sm:w-24 sm:pr-8"
            />
            <span className="pointer-events-none absolute inset-y-0 right-2 flex items-center text-xs font-normal text-brand-300">
              {entry.source ? FOREIGN_CURRENCIES[entry.source.currency] : currencySymbol}
            </span>
            {entry.byn !== null && (
              <span className="tnum pointer-events-none absolute top-full right-0 mt-0.5 text-[10px] leading-tight font-normal whitespace-nowrap text-brand-500">
                = {formatByn(entry.byn)} {currencySymbol}
              </span>
            )}
          </span>
        </label>
      ))}
      <button
        type="submit"
        disabled={(!changed && !invalid.length) || pending}
        title="Сохранить цены для всех товаров типа"
        aria-label={`Сохранить цены типа ${type}`}
        className="btn-primary h-[2.125rem] px-2 py-0 disabled:opacity-30"
      >
        <CheckIcon className="h-4 w-4" />
      </button>
      {done && !changed && <CheckIcon className="h-4 w-4 text-green-700" />}
      {problem && <span className="basis-full text-xs text-red-700">{problem}</span>}
    </form>
  );
}
