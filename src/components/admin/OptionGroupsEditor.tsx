"use client";

import { useState } from "react";

import { ImagePicker } from "@/components/admin/ImagePicker";
import { NumberInput } from "@/components/admin/form-parts";
import { ChevronDownIcon, ChevronRightIcon, TrashIcon } from "@/components/icons";
import { FOREIGN_CURRENCIES } from "@/lib/currency";
import type { OptionGroup, OptionValue } from "@/lib/schema";
import {
  isSidesGroup,
  refreshSides,
  sideValues,
  sidesGroup,
  withSidePrices,
  withSideWeight,
  type SideBase,
} from "@/lib/side-options";
import { toSlug } from "@/lib/slug.mjs";
import { withCountedStock } from "@/lib/variant";

const isCounted = (group: OptionGroup) => group.values.some((item) => item.stockQty !== undefined);

const withPairStock = (group: OptionGroup) =>
  isCounted(group) && sideValues(group) ? withCountedStock(group) : group;

const withoutStockQty = (group: OptionGroup): OptionGroup => ({
  ...group,
  values: group.values.map((item) => {
    const next = { ...item };
    delete next.stockQty;
    return next;
  }),
});

/**
 * Редактор опций товара — цоколь H7/H11/HB4 со своими ценами и галереями.
 *
 * Это самая нестандартная часть каталога, и именно из-за неё готовая CMS тут
 * не подошла бы: у значения опции есть собственная цена, артикул, наличие и
 * набор фотографий. Правила, по которым из всего этого получается цена на
 * странице, описаны в src/lib/variant.ts — здесь они продублированы
 * подсказками, чтобы не приходилось держать их в голове.
 *
 * Значения свёрнуты по умолчанию: у товара с десятью цоколями развёрнутый
 * список занял бы три экрана.
 */

interface OptionGroupsEditorProps {
  value: OptionGroup[];
  onChange: (value: OptionGroup[]) => void;
  folder: string;
  thumbs: Record<string, string>;
  currencySymbol: string;
  basePrice: number;
  baseWholesale: number | null;
  sideBase: SideBase;
}

export function OptionGroupsEditor({
  value,
  onChange,
  folder,
  thumbs,
  currencySymbol,
  basePrice,
  baseWholesale,
  sideBase,
}: OptionGroupsEditorProps) {
  const hasSides = value.some(isSidesGroup);
  const priceBase = { price: basePrice, wholesalePrice: baseWholesale };
  const withPrices = (group: OptionGroup, index: number) =>
    index === 0 ? withSidePrices(group, priceBase) : group;
  const updateGroup = (index: number, patch: Partial<OptionGroup>) =>
    onChange(
      value.map((group, i) =>
        i === index ? withPrices(withPairStock({ ...group, ...patch }), i) : group,
      ),
    );

  const setCounted = (index: number, counted: boolean) =>
    onChange(
      value.map((group, i) =>
        withPairStock({
          ...group,
          values: group.values.map((item) => {
            const next = { ...item };
            if (counted && i === index) next.stockQty = item.stockQty ?? 0;
            else delete next.stockQty;
            return next;
          }),
        }),
      ),
    );

  const moveGroup = (from: number, to: number) => {
    if (to < 0 || to >= value.length) return;
    const next = [...value];
    const [group] = next.splice(from, 1);
    next.splice(to, 0, group);
    onChange(next);
  };

  return (
    <div className="space-y-4">

      {value.map((storedGroup, groupIndex) => {
        const group = withPrices(storedGroup, groupIndex);
        const counted = isCounted(group);
        const sides = sideValues(group);
        return (
        <div key={groupIndex} className="rounded-card border border-brand-100">
          <div className="flex flex-wrap items-end gap-3 border-b border-brand-100 bg-brand-50 p-3">
            <label className="min-w-0 flex-1">
              <span className="label mb-1 text-xs">Название набора</span>
              <input
                value={group.name}
                onChange={(event) => {
                  const name = event.target.value;
                  updateGroup(groupIndex, {
                    name,
                    // Код набора нужен для ключа корзины. Пока значений нет,
                    // подставляем его сами; дальше трогать опасно.
                    ...(group.values.length === 0 ? { id: toSlug(name) } : {}),
                  });
                }}
                placeholder="Цоколь"
                className="field py-2 text-sm"
              />
            </label>

            <label className="min-w-0 flex-1">
              <span className="label mb-1 text-xs">Подсказка покупателю</span>
              <input
                value={group.hint ?? ""}
                onChange={(event) =>
                  updateGroup(groupIndex, { hint: event.target.value })
                }
                placeholder="Цоколь указан на старой лампе"
                className="field py-2 text-sm"
              />
            </label>

            <label
              className="flex cursor-pointer items-center gap-1.5 self-center"
              title="Количество задаётся у каждого значения, общий остаток товара — их сумма"
            >
              <input
                type="checkbox"
                checked={counted}
                onChange={(event) => setCounted(groupIndex, event.target.checked)}
                className="h-4 w-4 rounded border-brand-200 text-brand-700 focus:ring-brand-600"
              />
              <span className="text-xs text-brand-500">количество по опциям</span>
            </label>

            <div className="flex gap-1">
              <button
                type="button"
                onClick={() => moveGroup(groupIndex, groupIndex - 1)}
                disabled={groupIndex === 0}
                title="Выше"
                className="btn-ghost px-2 py-2 text-xs disabled:opacity-30"
              >
                ↑
              </button>
              <button
                type="button"
                onClick={() => moveGroup(groupIndex, groupIndex + 1)}
                disabled={groupIndex === value.length - 1}
                title="Ниже"
                className="btn-ghost px-2 py-2 text-xs disabled:opacity-30"
              >
                ↓
              </button>
              <button
                type="button"
                onClick={() =>
                  onChange(value.filter((_, i) => i !== groupIndex))
                }
                title="Удалить набор целиком"
                className="btn-ghost px-2 py-2 text-red-700"
              >
                <TrashIcon className="h-4 w-4" />
              </button>
            </div>
          </div>

          {isSidesGroup(group) && (
            <div className="flex flex-wrap items-center gap-2 border-b border-brand-100 px-3 py-2 text-xs text-brand-500">
              <span>Цены, опт, вес и артикулы (-R, -L, -P) — из полей товара: у одного стекла как есть, у пары — сумма правого и левого.</span>
              <button
                type="button"
                onClick={() => updateGroup(groupIndex, refreshSides(group, sideBase))}
                className="btn-ghost px-2 py-1 text-xs"
              >
                Пересчитать из полей товара
              </button>
            </div>
          )}

          {groupIndex === 0 ? (
            <p className="border-b border-brand-100 px-3 py-2 text-xs text-brand-400">
              Первый набор задаёт цену: у его значений указывайте цену целиком.
            </p>
          ) : (
            <p className="border-b border-brand-100 px-3 py-2 text-xs text-brand-400">
              Во втором и следующих наборах указывайте надбавку — она
              прибавляется к цене из первого набора.
            </p>
          )}

          <ValuesEditor
            values={group.values}
            onChange={(values) => updateGroup(groupIndex, { values })}
            onSideWeight={
              sides
                ? (weight) => updateGroup(groupIndex, withSideWeight(group, weight, sideBase.weight))
                : undefined
            }
            sideIds={sides ? { pair: sides.pair.id, single: [sides.right.id, sides.left.id] } : undefined}
            folder={`${folder}/${group.id || "option"}`}
            thumbs={thumbs}
            currencySymbol={currencySymbol}
            basePrice={basePrice}
            baseWholesale={baseWholesale}
            baseWeight={sideBase.weight ?? null}
            isFirstGroup={groupIndex === 0}
            counted={counted}
            derivedPairId={counted ? sides?.pair.id : undefined}
            pricedPairId={groupIndex === 0 ? sides?.pair.id : undefined}
          />
        </div>
        );
      })}

      <div className="flex gap-2">
        <button
          type="button"
          onClick={() =>
            onChange([
              ...value,
              {
                id: value.length === 0 ? "socket" : `option-${value.length + 1}`,
                name: "",
                values: [],
              },
            ])
          }
          className="btn-secondary min-w-0 flex-1 px-3 py-2 text-sm whitespace-nowrap sm:flex-none sm:px-5"
        >
          + Набор опций
        </button>
        {!hasSides && (
          <button
            type="button"
            onClick={() =>
              onChange([
                withPrices(withCountedStock(sidesGroup(sideBase)), 0),
                ...value.map(withoutStockQty),
              ])
            }
            className="btn-secondary min-w-0 flex-1 px-3 py-2 text-sm whitespace-nowrap sm:flex-none sm:px-5"
          >
            + Опции по сторонам
          </button>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Значения одного набора                                              */
/* ------------------------------------------------------------------ */

interface ValuesEditorProps {
  values: OptionValue[];
  onChange: (values: OptionValue[]) => void;
  folder: string;
  thumbs: Record<string, string>;
  currencySymbol: string;
  basePrice: number;
  baseWholesale: number | null;
  baseWeight: number | null;
  isFirstGroup: boolean;
  counted: boolean;
  derivedPairId?: string;
  pricedPairId?: string;
  onSideWeight?: (weight: number | undefined) => void;
  sideIds?: { pair: string; single: string[] };
}

function derivedWholesale(
  baseWholesale: number | null,
  basePrice: number,
  price: number | undefined,
): string {
  if (baseWholesale === null || baseWholesale <= 0) return "нет";
  const difference = basePrice > 0 && price !== undefined ? price - basePrice : 0;
  return String(Math.max(0, Math.round((baseWholesale + difference) * 100) / 100));
}

function ValuesEditor({
  values,
  onChange,
  folder,
  thumbs,
  currencySymbol,
  basePrice,
  baseWholesale,
  baseWeight,
  isFirstGroup,
  counted,
  derivedPairId,
  pricedPairId,
  onSideWeight,
  sideIds,
}: ValuesEditorProps) {
  const [expanded, setExpanded] = useState<number | null>(null);

  const update = (index: number, patch: Partial<OptionValue>) =>
    onChange(
      values.map((item, i) => (i === index ? { ...item, ...patch } : item)),
    );

  const move = (from: number, to: number) => {
    if (to < 0 || to >= values.length) return;
    const next = [...values];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    onChange(next);
    setExpanded(null);
  };

  return (
    <div className="divide-y divide-brand-100">
      {values.map((item, index) => {
        const open = expanded === index;
        const price =
          item.price ?? (isFirstGroup ? basePrice : undefined);
        const pricedPair = item.id === pricedPairId;

        return (
          <div key={index}>
            {/* --------------------- Свёрнутая строка -------------------- */}
            <div className="flex flex-wrap items-center gap-2 p-3">
              <button
                type="button"
                onClick={() => setExpanded(open ? null : index)}
                aria-expanded={open}
                className="btn-ghost px-1.5 py-1.5"
                title={open ? "Свернуть" : "Развернуть"}
              >
                {open ? (
                  <ChevronDownIcon className="h-4 w-4" />
                ) : (
                  <ChevronRightIcon className="h-4 w-4" />
                )}
              </button>

              <input
                value={item.label}
                onChange={(event) => {
                  const label = event.target.value;
                  update(index, {
                    label,
                    // Код значения входит в ключ корзины. Подставляем его,
                    // пока значение новое и код с ним совпадает.
                    ...(!item.id || item.id === toSlug(item.label)
                      ? { id: toSlug(label) }
                      : {}),
                  });
                }}
                placeholder="H7"
                className="field w-28 py-1.5 text-sm"
              />

              <label
                className="flex items-center gap-1.5"
                title={pricedPair ? "Цена пары — правое + левое, считается сама" : undefined}
              >
                <span className="text-xs text-brand-400">
                  {isFirstGroup ? "цена" : "надбавка"}
                </span>
                {isFirstGroup ? (
                  <NumberInput
                    disabled={pricedPair}
                    value={item.price ?? null}
                    onChange={(price) => update(index, { price: price ?? undefined })}
                    placeholder={pricedPair ? "—" : String(basePrice)}
                    className="field tnum w-24 py-1.5 text-sm disabled:bg-brand-50 disabled:text-brand-400"
                  />
                ) : (
                  <NumberInput
                    value={item.priceDelta ?? null}
                    onChange={(priceDelta) =>
                      update(index, { priceDelta: priceDelta ?? undefined })
                    }
                    placeholder="0"
                    className="field tnum w-24 py-1.5 text-sm"
                  />
                )}
                <span className="text-xs text-brand-300">{currencySymbol}</span>
              </label>

              {isFirstGroup && (
                <label
                  className="flex items-center gap-1.5"
                  title={
                    pricedPair
                      ? "Опт пары — опт правого + опт левого, считается сам"
                      : item.wholesaleSource
                      ? `Оптовая цена по курсу из ${item.wholesaleSource.amount} ${FOREIGN_CURRENCIES[item.wholesaleSource.currency]}`
                      : "Оптовая цена варианта. Пусто — опт товара с той же разницей, что в рознице"
                  }
                >
                  <span className="text-xs text-brand-400">опт</span>
                  <NumberInput
                    disabled={pricedPair}
                    value={item.wholesalePrice ?? null}
                    onChange={(wholesalePrice) =>
                      update(index, {
                        wholesalePrice: wholesalePrice ?? undefined,
                        wholesaleSource: undefined,
                      })
                    }
                    placeholder={pricedPair ? "нет" : derivedWholesale(baseWholesale, basePrice, item.price)}
                    className="field tnum w-24 py-1.5 text-sm disabled:bg-brand-50 disabled:text-brand-400"
                  />
                  <span className="text-xs text-brand-300">{currencySymbol}</span>
                </label>
              )}

              <label
                className="flex items-center gap-1.5"
                title={
                  sideIds?.pair === item.id
                    ? "Вес пары — вес одной стороны × 2, считается сам"
                    : sideIds?.single.includes(item.id)
                      ? "Вес одной стороны — одинаковый для правого и левого, у пары ×2"
                      : "Вес варианта для расчёта доставки. Пусто — вес из поля товара"
                }
              >
                <span className="text-xs text-brand-400">вес</span>
                <NumberInput
                  disabled={sideIds?.pair === item.id}
                  value={item.weight ?? null}
                  onChange={(weight) => {
                    const next = weight && weight > 0 ? weight : undefined;
                    if (onSideWeight && sideIds?.single.includes(item.id)) onSideWeight(next);
                    else update(index, { weight: next });
                  }}
                  placeholder={baseWeight ? String(baseWeight) : "—"}
                  className="field tnum w-20 py-1.5 text-sm disabled:bg-brand-50 disabled:text-brand-400"
                />
                <span className="text-xs text-brand-300">кг</span>
              </label>

              {counted ? (
                <label
                  className="flex items-center gap-1.5"
                  title={
                    item.id === derivedPairId
                      ? "Полных пар — меньшее из правых и левых, считается само"
                      : "Количество этого варианта на складе, 0 — нельзя заказать"
                  }
                >
                  <NumberInput
                    integer
                    disabled={item.id === derivedPairId}
                    value={item.stockQty ?? 0}
                    onChange={(stockQty) =>
                      update(index, {
                        stockQty: stockQty ?? 0,
                        inStock: (stockQty ?? 0) > 0 ? undefined : false,
                      })
                    }
                    placeholder="0"
                    className="field tnum w-16 py-1.5 text-sm disabled:bg-brand-50 disabled:text-brand-400"
                  />
                  <span className="text-xs text-brand-300">шт.</span>
                </label>
              ) : (
              <label
                className="flex cursor-pointer items-center gap-1.5"
                title="Выключено — этот вариант нельзя заказать"
              >
                <input
                  type="checkbox"
                  checked={item.inStock !== false}
                  onChange={(event) =>
                    update(index, {
                      inStock: event.target.checked ? undefined : false,
                    })
                  }
                  className="h-4 w-4 rounded border-brand-200 text-brand-700 focus:ring-brand-600"
                />
                <span className="text-xs text-brand-500">в наличии</span>
              </label>
              )}

              {sideIds?.single.includes(item.id) && (
                <label
                  className="flex items-center gap-1.5"
                  title="Код стекла у поставщика — по нему собирается таблица в «Заказ стёкол»"
                >
                  <span className="text-xs text-brand-400">код поставщика</span>
                  <input
                    value={item.supplierCode ?? ""}
                    onChange={(event) =>
                      update(index, { supplierCode: event.target.value.trim() ? event.target.value : undefined })
                    }
                    onBlur={(event) =>
                      update(index, { supplierCode: event.target.value.trim() || undefined })
                    }
                    placeholder={item.id === sideIds.single[1] ? "DDZ-MB-205-L" : "DDZ-MB-205-R"}
                    className="field w-40 py-1.5 font-mono text-sm"
                  />
                </label>
              )}

              {item.images?.length ? (
                <span className="badge bg-brand-50 text-brand-500">
                  {item.images.length} фото
                </span>
              ) : null}

              <div className="ml-auto flex gap-1">
                <button
                  type="button"
                  onClick={() => move(index, index - 1)}
                  disabled={index === 0}
                  title="Выше"
                  className="btn-ghost px-1.5 py-1.5 text-xs disabled:opacity-30"
                >
                  ↑
                </button>
                <button
                  type="button"
                  onClick={() => move(index, index + 1)}
                  disabled={index === values.length - 1}
                  title="Ниже"
                  className="btn-ghost px-1.5 py-1.5 text-xs disabled:opacity-30"
                >
                  ↓
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onChange(values.filter((_, i) => i !== index));
                    setExpanded(null);
                  }}
                  title="Удалить значение"
                  className="btn-ghost px-1.5 py-1.5 text-red-700"
                >
                  <TrashIcon className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* -------------------- Развёрнутые детали ------------------- */}
            {open && (
              <div className="space-y-4 border-t border-brand-100 bg-brand-50/60 p-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block">
                    <span className="label mb-1 text-xs">Код значения</span>
                    <input
                      value={item.id}
                      onChange={(event) =>
                        update(index, { id: toSlug(event.target.value) })
                      }
                      className="field py-2 text-sm"
                    />
                    <span className="mt-1 block text-xs text-brand-400">
                      Входит в ключ корзины — после запуска не меняйте
                    </span>
                  </label>

                  <label className="block">
                    <span className="label mb-1 text-xs">Артикул варианта</span>
                    <input
                      value={item.sku ?? ""}
                      onChange={(event) =>
                        update(index, { sku: event.target.value || undefined })
                      }
                      className="field py-2 text-sm"
                    />
                  </label>
                </div>

                <ImagePicker
                  value={item.images ?? []}
                  onChange={(images) =>
                    update(index, { images: images.length ? images : undefined })
                  }
                  folder={folder}
                  thumbs={thumbs}
                  label="Своя галерея"
                  removableBackground
                  hint="Если пусто — покажется общая галерея товара"
                />

                {isFirstGroup && price !== undefined && (
                  <p className="text-xs text-brand-400">
                    Итоговая цена варианта:{" "}
                    <b className="tnum text-brand-600">
                      {price} {currencySymbol}
                    </b>{" "}
                    плюс надбавки из остальных наборов.
                  </p>
                )}
              </div>
            )}
          </div>
        );
      })}

      <div className="p-3">
        <button
          type="button"
          onClick={() =>
            onChange([...values, counted ? { id: "", label: "", stockQty: 0 } : { id: "", label: "" }])
          }
          className="btn-secondary py-1.5 text-sm"
        >
          + Значение
        </button>
      </div>
    </div>
  );
}
