"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import {
  linkTwinAction,
  splitProductAction,
  twinCandidatesAction,
  unlinkTwinAction,
} from "@/app/admin/twin-actions";
import { SpinnerIcon } from "@/components/icons";
import type { SplitModel } from "@/lib/product-split";
import type { TwinBrief } from "@/lib/product-twins";
import { toSlug } from "@/lib/slug.mjs";

interface ProductTwinsPanelProps {
  productId: string;
  productSlug: string;
  twins: TwinBrief[];
  models: SplitModel[];
}

export function ProductTwinsPanel({ productId, productSlug, twins, models }: ProductTwinsPanelProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [problems, setProblems] = useState<string[]>([]);
  const [splitOpen, setSplitOpen] = useState(false);
  const [plans, setPlans] = useState(models);
  const [candidates, setCandidates] = useState<Array<{ id: string; title: string }> | null>(null);
  const [chosen, setChosen] = useState("");

  const run = (action: () => Promise<{ ok: boolean; problems: string[] }>, after?: () => void) =>
    startTransition(async () => {
      setProblems([]);
      const result = await action();
      if (!result.ok) setProblems(result.problems);
      else after?.();
      router.refresh();
    });

  const editPlan = (index: number, patch: Partial<SplitModel>) =>
    setPlans((current) => current.map((plan, i) => (i === index ? { ...plan, ...patch } : plan)));

  const openLink = () =>
    startTransition(async () => {
      setCandidates(await twinCandidatesAction(productId));
    });

  return (
    <div className="space-y-3">
      {twins.length > 0 ? (
        <ul className="divide-y divide-brand-100 rounded-xl border border-brand-100">
          {twins.map((twin) => (
            <li key={twin.id} className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm">
              <Link href={`/admin/products/${twin.id}/`} className="font-medium text-brand-900 hover:underline">
                {twin.title}
              </Link>
              {twin.cars && <span className="text-xs text-brand-400">{twin.cars}</span>}
              <button
                type="button"
                disabled={pending}
                onClick={() => run(() => unlinkTwinAction(twin.id))}
                className="btn-ghost ml-auto px-2 py-1 text-xs text-red-700"
              >
                Отвязать
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-brand-500">
          Связанных товаров нет. Связанные товары — одно и то же стекло для разных машин: у каждого своя страница и
          картинка со своей машиной, а цены, склад, коды поставщика и характеристики общие.
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        {models.length > 1 && (
          <button type="button" className="btn-secondary py-2 text-sm" onClick={() => setSplitOpen((open) => !open)}>
            Разделить по моделям ({models.length})
          </button>
        )}
        {candidates === null ? (
          <button type="button" className="btn-secondary py-2 text-sm" disabled={pending} onClick={openLink}>
            Связать с другим товаром
          </button>
        ) : (
          <div className="flex min-w-0 flex-1 flex-wrap gap-2">
            <select value={chosen} onChange={(event) => setChosen(event.target.value)} className="field min-w-0 flex-1 py-2 text-sm">
              <option value="">Выберите товар этого раздела…</option>
              {candidates.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.title}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={!chosen || pending}
              className="btn-primary py-2 text-sm"
              onClick={() => run(() => linkTwinAction(productId, chosen), () => setCandidates(null))}
            >
              Связать
            </button>
            <button type="button" className="btn-ghost py-2 text-sm" onClick={() => setCandidates(null)}>
              Отмена
            </button>
          </div>
        )}
      </div>
      {candidates !== null && (
        <p className="text-xs text-brand-400">
          У выбранного товара цены, склад, коды поставщика и характеристики заменятся на значения этого товара.
        </p>
      )}

      {splitOpen && (
        <div className="space-y-3 rounded-xl border border-brand-200 bg-brand-50/60 p-4">
          <p className="text-sm text-brand-600">
            Для каждой модели будет свой товар со своей страницей и своими машинами. Первый остаётся этим товаром
            (адрес не меняется), остальные создаются копиями сохранённой версии — несохранённые правки сначала
            сохраните. Картинки с машиной другой модели в копию не попадут: сделайте их в «Сделать картинку с
            автомобилем» с галочкой «для связанных товаров».
          </p>
          {plans.map((plan, index) => (
            <div key={plan.key} className="grid gap-2 sm:grid-cols-[10rem_1fr_1fr] sm:items-center">
              <span className="text-sm font-medium text-brand-900">{plan.label}</span>
              <input
                value={plan.title}
                onChange={(event) =>
                  editPlan(index, index === 0 ? { title: event.target.value } : { title: event.target.value, slug: toSlug(event.target.value) })
                }
                className="field py-2 text-sm"
                placeholder="Название"
              />
              {index === 0 ? (
                <span className="truncate text-xs text-brand-400">/product/{productSlug}/</span>
              ) : (
                <input
                  value={plan.slug}
                  onChange={(event) => editPlan(index, { slug: toSlug(event.target.value) })}
                  className="field py-2 font-mono text-xs"
                  placeholder="adres-tovara"
                />
              )}
            </div>
          ))}
          <div className="flex gap-2">
            <button
              type="button"
              disabled={pending}
              className="btn-primary py-2 text-sm"
              onClick={() =>
                run(
                  () => splitProductAction(productId, plans.map(({ key, title, slug }) => ({ key, title, slug }))),
                  () => window.location.reload(),
                )
              }
            >
              {pending && <SpinnerIcon className="h-4 w-4 animate-spin" />}
              Разделить
            </button>
            <button type="button" className="btn-ghost py-2 text-sm" onClick={() => setSplitOpen(false)}>
              Отмена
            </button>
          </div>
        </div>
      )}

      {problems.length > 0 && (
        <ul className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {problems.map((problem) => (
            <li key={problem}>{problem}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
