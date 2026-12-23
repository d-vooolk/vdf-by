import type { Metadata } from "next";
import Link from "next/link";

import { Breadcrumbs } from "@/components/Breadcrumbs";
import { CarProducts } from "@/components/CarProducts";
import { Faq } from "@/components/Faq";
import { JsonLd } from "@/components/JsonLd";
import { ListingFacts } from "@/components/ListingFacts";
import { carFaq, categoryPhrase } from "@/lib/car-content";
import {
  carName,
  carsRoot,
  generationUrl,
  markUrl,
  modelUrl,
  years,
} from "@/lib/car-types";
import {
  findGeneration,
  findMark,
  findModel,
  getCarTree,
  getProductsForGeneration,
  groupByCategory,
  singleBranchOf,
} from "@/lib/cars";
import { getSite } from "@/lib/catalog";
import { redirectToNearestCar } from "@/lib/car-fallback";
import { formatPrice, pluralize } from "@/lib/format";
import { buildMetadata, itemListJsonLd, sentences } from "@/lib/seo";
import { cheapestPrice } from "@/lib/variant";

/**
 * Автосвет для конкретного поколения — то, ради чего весь подбор и сделан.
 *
 * Именно этот адрес отвечает на запрос «стекло фары гольф 7» и ему подобные,
 * поэтому здесь есть всё, что такому запросу нужно: название машины с
 * годами в заголовке, товары и ссылки на соседние поколения.
 *
 * Страницы создаются только под существующие привязки (generateStaticParams
 * идёт по дереву живых связей), поэтому пустой эта страница быть не может.
 */

export function generateStaticParams() {
  return getCarTree().flatMap((mark) =>
    mark.models.flatMap((model) =>
      model.generations.map((generation) => ({
        mark: mark.slug,
        model: model.slug,
        generation: generation.slug,
      })),
    ),
  );
}

interface PageProps {
  params: Promise<{ mark: string; model: string; generation: string }>;
}

function resolve(markSlug: string, modelSlug: string, generationSlug: string) {
  const mark = findMark(markSlug);
  const model = mark ? findModel(mark, modelSlug) : undefined;
  const generation = model ? findGeneration(model, generationSlug) : undefined;
  return mark && model && generation ? { mark, model, generation } : null;
}

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { mark: markSlug, model: modelSlug, generation: generationSlug } =
    await params;
  const found = resolve(markSlug, modelSlug, generationSlug);
  if (!found) return {};

  const { mark, model, generation } = found;
  const site = getSite();
  const products = getProductsForGeneration(generation.id);
  const groups = groupByCategory(products);
  const cheapest = cheapestPrice(products);
  const period = years(generation, new Date().getFullYear());
  const title = carName(mark, model, generation);
  const path = generationUrl(mark.slug, model.slug, generation.slug);

  const what = groups.length
    ? `Что подходит к ${title}${period ? ` ${period}` : ""}: ${groups
        .map((group) => group.category.name)
        .join(", ")}`
    : `Линзы, стёкла фар и лампы для ${title}${period ? ` ${period}` : ""}`;

  return buildMetadata({
    title: `${categoryPhrase(groups)} для ${title}${period ? ` (${period})` : ""}`,
    description: sentences(
      what,
      products.length > 0 &&
        `${pluralize(products.length, "позиция", "позиции", "позиций")}${cheapest ? `, цены от ${formatPrice(cheapest, site.currencySymbol)}` : ""}`,
      "Проверяем каждый комплект на стенде. Доставка по Минску и Беларуси",
    ),
    path,
    canonical: singleBranchOf(path) ?? undefined,
    image: generation.photo || products.find((product) => product.images[0])?.images[0],
  });
}

export default async function GenerationPage({ params }: PageProps) {
  const { mark: markSlug, model: modelSlug, generation: generationSlug } =
    await params;
  const found = resolve(markSlug, modelSlug, generationSlug);
  if (!found) {
    redirectToNearestCar(`/podbor/${markSlug}/${modelSlug}/${generationSlug}/`, {
      mark: markSlug,
      model: modelSlug,
      generation: generationSlug,
    });
  }

  const { mark, model, generation } = found;
  const site = getSite();
  const products = getProductsForGeneration(generation.id);
  const groups = groupByCategory(products);
  const currentYear = new Date().getFullYear();
  const period = years(generation, currentYear);
  const title = carName(mark, model, generation);
  const phrase = categoryPhrase(groups);

  const siblings = model.generations.filter(
    (item) => item.id !== generation.id,
  );

  return (
    <div className="container-page pb-16">
      <Breadcrumbs
        items={[
          { label: "Подбор по автомобилю", href: "/podbor/" },
          { label: mark.name, href: markUrl(mark.slug) },
          { label: model.name, href: modelUrl(mark.slug, model.slug) },
          { label: generation.name },
        ]}
        rememberListing={{
          href: generationUrl(mark.slug, model.slug, generation.slug),
          slugs: products.map((product) => product.slug),
        }}
      />
      <JsonLd
        data={itemListJsonLd(
          products,
          generationUrl(mark.slug, model.slug, generation.slug),
        )}
      />

      <header className="mb-8">
        <h1 className="text-3xl font-semibold text-brand-900 sm:text-4xl">
          {phrase} для {title}
        </h1>
        {period && (
          <p className="mt-1.5 text-sm text-brand-400">Годы выпуска: {period}</p>
        )}
      </header>

      <CarProducts
        groups={groups}
        currencySymbol={site.currencySymbol}
        trailFor={(group) => {
          const base = carsRoot(group.category.slug);
          return [
            { label: group.category.name, href: base },
            { label: mark.name, href: markUrl(mark.slug, base) },
            { label: model.name, href: modelUrl(mark.slug, model.slug, base) },
            {
              label: generation.name,
              href: generationUrl(mark.slug, model.slug, generation.slug, base),
            },
          ];
        }}
      />

      <ListingFacts
        title={`${phrase} для ${title}: коротко`}
        products={products}
        currencySymbol={site.currencySymbol}
      />

      <Faq
        items={carFaq({
          what: phrase,
          car: title,
          period,
          products,
          currencySymbol: site.currencySymbol,
          phone: site.phone,
        })}
        title={`${phrase} для ${title}: вопросы и ответы`}
      />

      {siblings.length > 0 && (
        <nav className="mt-14" aria-label={`Другие поколения ${model.name}`}>
          <h2 className="mb-4 text-lg font-semibold text-brand-900">
            Другие поколения {carName(mark, model)}
          </h2>
          <ul className="flex flex-wrap gap-2">
            {siblings.map((item) => {
              const itemPeriod = years(item, currentYear);
              return (
                <li key={item.id}>
                  <Link
                    href={generationUrl(mark.slug, model.slug, item.slug)}
                    className="card card-link block px-4 py-2.5 text-sm"
                  >
                    <span className="font-semibold text-brand-900">
                      {item.name}
                    </span>
                    {itemPeriod && (
                      <span className="ml-2 text-xs text-brand-400">
                        {itemPeriod}
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      )}
    </div>
  );
}
