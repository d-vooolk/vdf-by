import Link from "next/link";

import { carName, carsRoot, modelUrl, years } from "@/lib/car-types";
import type { MarkScope } from "@/lib/car-branch";
import { getProductsForModel } from "@/lib/cars";
import { formatPrice } from "@/lib/format";
import { groupByHeadlight } from "@/lib/frame-headlights";
import type { Product } from "@/lib/schema";
import { cheapestPrice, hasAnyInStock } from "@/lib/variant";

const THIS_YEAR = new Date().getFullYear();
const MAX_LINKS = 4;

function stockLabel(products: Product[]): string {
  const available = products.filter(hasAnyInStock).length;
  return available ? `${available} из ${products.length}` : "под заказ";
}

function priceLabel(products: Product[], currencySymbol: string): string {
  const cheapest = cheapestPrice(products);
  return cheapest ? `от ${formatPrice(cheapest, currencySymbol)}` : "—";
}

function productionYears(generations: Array<{ yearFrom: number | null; yearTo: number | null }>): string {
  const from = generations.flatMap((generation) => generation.yearFrom ?? []);
  const to = generations.map((generation) => generation.yearTo ?? THIS_YEAR);
  if (!from.length) return "—";
  return years({ yearFrom: Math.min(...from), yearTo: Math.max(...to) }, THIS_YEAR);
}

function markedHeadlights(products: Product[]): string {
  const marked = groupByHeadlight(products).filter((group) => group.kind.id !== "unmarked");
  return marked.map((group) => group.kind.short).join(", ") || "—";
}

function HeadCell({ children, right = false }: { children: string; right?: boolean }) {
  return (
    <th scope="col" className={`px-4 py-2 font-medium ${right ? "text-right" : ""}`}>
      {children}
    </th>
  );
}

export function FrameModelsTable({
  category,
  mark,
  currencySymbol,
}: MarkScope & { currencySymbol: string }) {
  const base = carsRoot(category.slug);
  const rows = mark.models
    .map((model) => ({ model, products: getProductsForModel(model.id, category.id) }))
    .filter((row) => row.products.length > 0);
  if (!rows.length) return null;

  return (
    <section className="mt-12">
      <h2 className="mb-2 text-lg font-semibold text-brand-900">
        {category.name} для {mark.name} по моделям
      </h2>
      <p className="mb-4 max-w-2xl text-sm text-brand-500">
        Годы — выпуск поколений, на которые есть рамки. Тип фары указан, если под него есть отдельная рамка; прочерк —
        в названиях рамок он не отмечен.
      </p>
      <div className="overflow-x-auto rounded-card border border-brand-100">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-brand-100 bg-brand-50 text-left text-xs text-brand-500">
              <HeadCell>Модель</HeadCell>
              <HeadCell>Годы</HeadCell>
              <HeadCell>Тип фары</HeadCell>
              <HeadCell>В наличии</HeadCell>
              <HeadCell right>Цена</HeadCell>
            </tr>
          </thead>
          <tbody className="divide-y divide-brand-50">
            {rows.map(({ model, products }) => (
              <tr key={model.id} className="align-top">
                <td className="px-4 py-2.5">
                  <Link
                    href={modelUrl(mark.slug, model.slug, base)}
                    className="font-medium text-brand-900 hover:underline"
                  >
                    {carName(mark, model)}
                  </Link>
                </td>
                <td className="tnum px-4 py-2.5 whitespace-nowrap text-brand-600">
                  {productionYears(model.generations)}
                </td>
                <td className="px-4 py-2.5 text-brand-600">
                  {markedHeadlights(products)}
                </td>
                <td className="tnum px-4 py-2.5 whitespace-nowrap text-brand-600">{stockLabel(products)}</td>
                <td className="tnum px-4 py-2.5 text-right whitespace-nowrap text-brand-900">
                  {priceLabel(products, currencySymbol)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function FrameHeadlightTable({
  products,
  title,
  currencySymbol,
}: {
  products: Product[];
  title: string;
  currencySymbol: string;
}) {
  const groups = groupByHeadlight(products);
  if (groups.length < 2) return null;

  return (
    <section className="mt-12">
      <h2 className="mb-2 text-lg font-semibold text-brand-900">Какая рамка нужна: {title} по типу фары</h2>
      <p className="mb-4 max-w-2xl text-sm text-brand-500">
        На одной машине рамки под разные фары не взаимозаменяемы. Сначала определите, какая фара стоит у вас, потом
        сверьте годы в названии рамки.
      </p>
      <div className="overflow-x-auto rounded-card border border-brand-100">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-brand-100 bg-brand-50 text-left text-xs text-brand-500">
              <HeadCell>Фара</HeadCell>
              <HeadCell>Рамки</HeadCell>
              <HeadCell>В наличии</HeadCell>
              <HeadCell right>Цена</HeadCell>
            </tr>
          </thead>
          <tbody className="divide-y divide-brand-50">
            {groups.map(({ kind, products: matching }) => (
              <tr key={kind.id} className="align-top">
                <td className="px-4 py-2.5">
                  <span className="font-medium text-brand-900">{kind.label}</span>
                  <span className="block text-xs text-brand-400">{kind.hint}</span>
                </td>
                <td className="px-4 py-2.5">
                  <ul className="space-y-1">
                    {matching.slice(0, MAX_LINKS).map((product) => (
                      <li key={product.id}>
                        <Link href={`/product/${product.slug}/`} className="text-brand-700 hover:underline">
                          {product.title}
                        </Link>
                      </li>
                    ))}
                    {matching.length > MAX_LINKS && (
                      <li className="text-xs text-brand-400">и ещё {matching.length - MAX_LINKS}</li>
                    )}
                  </ul>
                </td>
                <td className="tnum px-4 py-2.5 whitespace-nowrap text-brand-600">{stockLabel(matching)}</td>
                <td className="tnum px-4 py-2.5 text-right whitespace-nowrap text-brand-900">
                  {priceLabel(matching, currencySymbol)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
