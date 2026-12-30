"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";

import { overwriteCategoryDefaultAction } from "@/app/admin/category-actions";
import { Field, NumberInput, Suggest } from "@/components/admin/form-parts";
import { SegmentedChoice, SpecsEditor, UnitPicker } from "@/components/admin/product-form-parts";
import { SpinnerIcon } from "@/components/icons";
import {
  categoriesUsingDefault,
  cleanDefaults,
  type CategoryDefaultField,
  type CategoryWithDefaults,
} from "@/lib/category-defaults";
import { FOREIGN_CURRENCIES } from "@/lib/currency";
import { pluralize } from "@/lib/format";
import type { CategoryDefaults } from "@/lib/schema";

interface CategoryDefaultsEditorProps {
  value: CategoryDefaults;
  onPatch: (changes: CategoryDefaults) => void;
  categoryId?: string;
  parent?: { name: string; defaults: CategoryDefaults | null };
  categories: Array<CategoryWithDefaults & { count: number }>;
  brands: string[];
  currencySymbol: string;
}

const OVERWRITE_NOTES: Record<CategoryDefaultField, string> = {
  brand: "Прежний бренд у этих товаров пропадёт.",
  unit: "Прежняя единица у этих товаров пропадёт.",
  currency:
    "Себестоимость, розница и опт привяжутся к этой валюте по сегодняшнему курсу НБРБ. В долларах цены округляются вверх до рубля. Если выбраны рубли, привязка к курсу снимется, цены останутся текущими.",
  weight: "Прежний вес у этих товаров пропадёт, у правой, левой стороны и пары — тоже.",
  specs:
    "Характеристики с такими же названиями получат эти значения, недостающие добавятся. Остальные характеристики товаров и строки без значения не затронет.",
};

export function CategoryDefaultsEditor({
  value,
  onPatch: patch,
  categoryId,
  parent,
  categories,
  brands,
  currencySymbol,
}: CategoryDefaultsEditorProps) {
  const currencyLabels = { BYN: currencySymbol, ...FOREIGN_CURRENCIES };
  const own = cleanDefaults(value) ?? {};
  const inherited = cleanDefaults(parent?.defaults) ?? {};

  const inheritedText: Record<CategoryDefaultField, string | undefined> = {
    brand: inherited.brand,
    unit: inherited.unit,
    currency: inherited.currency && currencyLabels[inherited.currency],
    weight: inherited.weight ? `${inherited.weight} кг` : undefined,
    specs: inherited.specs?.map((spec) => `${spec.name}: ${spec.value || "…"}`).join(", "),
  };

  const row = (field: CategoryDefaultField, control: ReactNode) => {
    const productCount = categoryId
      ? categoriesUsingDefault(categories, categoryId, field).reduce(
          (sum, id) => sum + (categories.find((entry) => entry.id === id)?.count ?? 0),
          0,
        )
      : 0;
    const filled =
      field === "specs" ? own.specs?.some((spec) => spec.value) : own[field] !== undefined;

    return (
      <div className="space-y-2 border-b border-brand-100 pb-4 last:border-b-0 last:pb-0">
        {control}
        {own[field] === undefined && inheritedText[field] && (
          <p className="text-xs text-brand-400">
            Берётся из раздела «{parent?.name}»: {inheritedText[field]}
          </p>
        )}
        {categoryId && productCount > 0 && (
          <OverwriteButton
            key={JSON.stringify(own[field] ?? null)}
            categoryId={categoryId}
            field={field}
            value={own[field]}
            disabled={!filled}
            productCount={productCount}
          />
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {row(
        "brand",
        <div className="sm:w-80">
          <Field label="Бренд">
            <Suggest
              value={value.brand ?? ""}
              onChange={(brand) => patch({ brand })}
              options={brands}
              placeholder="не задан"
            />
          </Field>
        </div>,
      )}
      {row(
        "unit",
        <div className="sm:w-80">
          <UnitPicker value={value.unit ?? ""} onChange={(unit) => patch({ unit })} emptyLabel="не задана" />
        </div>,
      )}
      {row(
        "currency",
        <div className="sm:w-80">
          <SegmentedChoice
            label="Валюта по умолчанию"
            value={value.currency ?? ""}
            options={[
              { value: "", label: "не задана" },
              { value: "BYN", label: currencyLabels.BYN },
              { value: "RUB", label: currencyLabels.RUB },
              { value: "USD", label: currencyLabels.USD },
            ]}
            onChange={(currency) => patch({ currency: currency || undefined })}
          />
          <span className="mt-1 block text-xs text-brand-400">
            Будет выбрана в себестоимости, рознице и опте нового товара
          </span>
        </div>,
      )}
      {row(
        "weight",
        <div className="sm:w-80">
          <Field label="Вес, кг">
            <NumberInput
              value={value.weight ?? null}
              onChange={(weight) => patch({ weight: weight && weight > 0 ? weight : undefined })}
              placeholder="не задан"
            />
          </Field>
        </div>,
      )}
      {row(
        "specs",
        <div>
          <span className="label">Характеристики</span>
          <SpecsEditor value={value.specs ?? []} onChange={(specs) => patch({ specs })} />
          <span className="mt-1 block text-xs text-brand-400">
            Значение можно не заполнять — тогда в новом товаре появится строка с готовым названием
          </span>
        </div>,
      )}
    </div>
  );
}

function OverwriteButton({
  categoryId,
  field,
  value,
  disabled,
  productCount,
}: {
  categoryId: string;
  field: CategoryDefaultField;
  value: CategoryDefaults[CategoryDefaultField];
  disabled: boolean;
  productCount: number;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [confirming, setConfirming] = useState(false);
  const [message, setMessage] = useState("");
  const [problems, setProblems] = useState<string[]>([]);

  const overwrite = () =>
    startTransition(async () => {
      setMessage("");
      const result = await overwriteCategoryDefaultAction(categoryId, field, value);
      setProblems(result.problems);
      setConfirming(false);
      if (result.updated === undefined) return;
      const managed = result.managedByFrameType
        ? ` Пропущено ${pluralize(result.managedByFrameType, "товар", "товара", "товаров")}: у них это задаётся в типе рамки.`
        : "";
      setMessage(
        `Настройка сохранена, ${
          result.updated ? `изменено: ${pluralize(result.updated, "товар", "товара", "товаров")}` : "менять было нечего"
        }.${managed}`,
      );
      router.refresh();
    });

  return (
    <div className="space-y-2">
      {confirming ? (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <p>
            Переписать у всех товаров раздела ({productCount})? {OVERWRITE_NOTES[field]} Отменить будет нельзя.
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" onClick={overwrite} disabled={pending} className="btn-primary py-1.5 text-xs">
              {pending && <SpinnerIcon className="h-4 w-4 animate-spin" />}
              {pending ? "Переписываем…" : "Да, переписать"}
            </button>
            <button
              type="button"
              onClick={() => setConfirming(false)}
              disabled={pending}
              className="btn-ghost py-1.5 text-xs"
            >
              Отмена
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setConfirming(true)}
          disabled={disabled}
          className="btn-secondary py-1.5 text-xs disabled:opacity-50"
        >
          Переписать у всех ({productCount})
        </button>
      )}
      {message && (
        <p className="text-xs text-green-700" role="status">
          {message}
        </p>
      )}
      {problems.length > 0 && (
        <ul className="space-y-1 text-xs text-red-700" role="alert">
          {problems.map((problem) => (
            <li key={problem}>{problem}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
