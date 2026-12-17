"use client";

import Link from "next/link";
import { useMemo, useState, useSyncExternalStore } from "react";

import { NumberInput } from "@/components/admin/form-parts";
import { DownloadIcon, MinusIcon, PlusIcon, SearchIcon, SpinnerIcon } from "@/components/icons";
import type { GlassOrderRow, GlassSelection, GlassSide } from "@/lib/glass-order";

const STORAGE_KEY = "admin-glass-order";

const SIDE_LABEL: Record<GlassSide, string> = { L: "Левое", R: "Правое", U: "Стекло" };

interface GlassOrderBoardProps {
  rows: Array<GlassOrderRow & { thumb: string | null }>;
}

const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

const savedRaw = () => window.localStorage.getItem(STORAGE_KEY) ?? "{}";
const serverRaw = () => "{}";

function parseSelection(raw: string): GlassSelection {
  try {
    const saved = JSON.parse(raw);
    return saved && typeof saved === "object" ? (saved as GlassSelection) : {};
  } catch {
    return {};
  }
}

function saveSelection(selection: GlassSelection): void {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(selection));
  for (const listener of listeners) listener();
}

function withQty(selection: GlassSelection, id: string, side: GlassSide, qty: number): GlassSelection {
  const sides = { ...selection[id], [side]: Math.max(0, Math.floor(qty)) };
  if (!sides[side]) delete sides[side];
  const next = { ...selection, [id]: sides };
  if (!Object.keys(sides).length) delete next[id];
  return next;
}

export function GlassOrderBoard({ rows }: GlassOrderBoardProps) {
  const raw = useSyncExternalStore(subscribe, savedRaw, serverRaw);
  const selection = useMemo(() => parseSelection(raw), [raw]);
  const [query, setQuery] = useState("");
  const [onlyChosen, setOnlyChosen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const setQty = (id: string, side: GlassSide, qty: number) =>
    saveSelection(withQty(parseSelection(savedRaw()), id, side, qty));

  const known = new Set(rows.map((row) => row.id));
  const chosen = Object.entries(selection).filter(([id]) => known.has(id));
  const pieces = chosen.reduce((sum, [, sides]) => sum + Object.values(sides).reduce((a, b) => a + (b ?? 0), 0), 0);
  const positions = chosen.reduce((sum, [, sides]) => sum + Object.values(sides).filter(Boolean).length, 0);

  const visible = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    return rows.filter((row) => {
      if (onlyChosen && !selection[row.id]) return false;
      if (!words.length) return true;
      const haystack = [row.title, ...row.also, row.mark, ...row.lines.map((line) => line.code ?? "")].join(" ").toLowerCase();
      return words.every((word) => haystack.includes(word));
    });
  }, [rows, query, onlyChosen, selection]);

  const createTable = async () => {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/admin/api/glass-order/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items: Object.fromEntries(chosen) }),
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(data?.error ?? `Ошибка ${response.status}`);
      }
      const blob = await response.blob();
      const date = new Date().toLocaleDateString("sv-SE");
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = `Запрос цен ${date}.xlsx`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
    } catch (problem) {
      setError((problem as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="sticky top-0 z-20 -mx-1 space-y-3 bg-brand-50/95 px-1 py-3 backdrop-blur">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-xl font-semibold text-brand-900">Заказ стёкол</h1>
          <span className="text-sm text-brand-500">
            {positions ? `${positions} поз. · ${pieces} шт.` : "ничего не выбрано"}
          </span>
          <div className="ml-auto flex gap-2">
            {positions > 0 && (
              <button type="button" className="btn-ghost py-2 text-sm" onClick={() => saveSelection({})}>
                Очистить
              </button>
            )}
            <button type="button" className="btn-primary py-2 text-sm" disabled={!positions || busy} onClick={createTable}>
              {busy ? <SpinnerIcon className="h-4 w-4 animate-spin" /> : <DownloadIcon className="h-4 w-4" />}
              Создать таблицу
            </button>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="relative min-w-0 flex-1">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-brand-400" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Поиск: модель, кузов, код поставщика"
              className="field py-2 pl-9 text-sm"
            />
          </label>
          <label className="flex cursor-pointer items-center gap-2 text-sm text-brand-700">
            <input
              type="checkbox"
              checked={onlyChosen}
              onChange={(event) => setOnlyChosen(event.target.checked)}
              className="h-4 w-4 rounded border-brand-300 text-brand-700"
            />
            только выбранные
          </label>
        </div>
        {error && <p className="text-sm text-red-700">{error}</p>}
      </div>

      <p className="text-xs text-brand-400">
        Сначала самые продаваемые за год (пара считается как два стекла), при равенстве — по просмотрам. Выбор
        запоминается в этом браузере, пока его не очистить. В таблице стёкла разбиты по маркам и отсортированы по
        коду; цену за штуку заполняет поставщик.
      </p>

      <div className="space-y-2">
        {visible.map((row) => {
          const picked = selection[row.id];
          return (
            <div
              key={row.id}
              className={`card flex flex-wrap gap-3 p-3 sm:flex-nowrap ${picked ? "ring-2 ring-brand-600" : ""}`}
            >
              <div className="flex min-w-0 flex-1 gap-3">
                <span className="h-14 w-14 shrink-0 overflow-hidden rounded-lg bg-brand-100">
                  {row.thumb && <img src={row.thumb} alt="" className="h-full w-full object-cover" />}
                </span>
                <div className="min-w-0">
                  <Link href={`/admin/products/${row.id}/`} className="text-sm font-medium text-brand-900 hover:underline">
                    {row.title}
                  </Link>
                  {row.also.length > 0 && (
                    <p className="truncate text-xs text-brand-400">Также: {row.also.join(", ")}</p>
                  )}
                  <p className="text-xs text-brand-400">
                    {row.mark} · продано {row.sold} шт. за год · {row.views} просмотров за 30 дней
                  </p>
                </div>
              </div>
              <div className="w-full space-y-1.5 sm:w-auto sm:min-w-[26rem]">
                {row.lines.map((line) => {
                  const qty = picked?.[line.side] ?? 0;
                  return (
                    <div key={line.side} className="flex items-center gap-2 text-sm">
                      <span className="w-14 shrink-0 text-brand-500">{SIDE_LABEL[line.side]}</span>
                      {line.code ? (
                        <span className="min-w-0 flex-1 truncate font-mono text-xs text-brand-900">{line.code}</span>
                      ) : (
                        <span
                          className="min-w-0 flex-1 truncate text-xs text-red-700"
                          title="В таблицу пойдёт артикул магазина и название. Код заполняется в опциях товара по сторонам"
                        >
                          нет кода поставщика
                        </span>
                      )}
                      <span className="w-16 shrink-0 text-right text-xs text-brand-400">
                        {line.stock === null ? "" : `склад ${line.stock}`}
                      </span>
                      {qty > 0 ? (
                        <span className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            className="btn-ghost px-1.5 py-1.5"
                            onClick={() => setQty(row.id, line.side, qty - 1)}
                            aria-label="Меньше"
                          >
                            <MinusIcon className="h-4 w-4" />
                          </button>
                          <NumberInput
                            integer
                            value={qty}
                            onChange={(next) => setQty(row.id, line.side, next ?? 0)}
                            className="field tnum w-14 py-1 text-center text-sm"
                          />
                          <button
                            type="button"
                            className="btn-ghost px-1.5 py-1.5"
                            onClick={() => setQty(row.id, line.side, qty + 1)}
                            aria-label="Больше"
                          >
                            <PlusIcon className="h-4 w-4" />
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          className="btn-secondary shrink-0 px-3 py-1.5 text-xs"
                          onClick={() => setQty(row.id, line.side, 1)}
                        >
                          <PlusIcon className="h-4 w-4" />
                          Добавить
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
        {!visible.length && <p className="py-8 text-center text-sm text-brand-400">Ничего не найдено</p>}
      </div>
    </div>
  );
}
