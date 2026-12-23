import type { Metadata } from "next";
import Link from "next/link";

import { Breadcrumbs } from "@/components/Breadcrumbs";
import { GenerationList, ModelList } from "@/components/CarTiles";
import { CatalogControls, type CatalogItem } from "@/components/CatalogControls";
import { Faq } from "@/components/Faq";
import { GenerationFit } from "@/components/GenerationFit";
import { FrameHeadlightTable, FrameModelsTable } from "@/components/FrameGuide";
import { FrameLenses } from "@/components/FrameLenses";
import { JsonLd } from "@/components/JsonLd";
import { ListingFacts } from "@/components/ListingFacts";
import { ProductCard } from "@/components/ProductCard";
import {
  categoriesForGeneration,
  categoriesForMark,
  categoriesForModel,
  type GenerationScope,
  type MarkScope,
  type ModelScope,
  type RelatedCategory,
} from "@/lib/car-branch";
import {
  carName,
  carSearchName,
  carsRoot,
  generationFamily,
  generationUrl,
  markUrl,
  modelUrl,
  years,
} from "@/lib/car-types";
import {
  getProductsForGeneration,
  getProductsForMark,
  getProductsForModel,
} from "@/lib/cars";
import { carFaq, oemNumbers } from "@/lib/car-content";
import { generationCopy, markWithSpelling } from "@/lib/car-page-copy";
import { carTextParagraphs, getCarText } from "@/lib/car-texts";
import { deliverySentence, listingAnswer } from "@/lib/direct-answer";
import { lensesForFrames } from "@/lib/frame-lenses";
import { categoryUrl, getSite } from "@/lib/catalog";
import { formatPrice, pluralize } from "@/lib/format";
import type { Category, Product } from "@/lib/schema";
import { buildMetadata, itemListJsonLd, sentences } from "@/lib/seo";
import { TITLE_SEPARATOR } from "@/lib/snippet";
import { cheapestPrice, hasAnyInStock, priceRange } from "@/lib/variant";

const THIS_YEAR = new Date().getFullYear();

function countLine(products: Product[], currencySymbol: string): string | false {
  const cheapest = cheapestPrice(products);
  return (
    products.length > 0 &&
    `${pluralize(products.length, "позиция", "позиции", "позиций")}${
      cheapest ? `, цены от ${formatPrice(cheapest, currencySymbol)}` : ""
    }`
  );
}

function carListingAnswer(products: Product[], currencySymbol: string): string {
  const answer = listingAnswer(products, currencySymbol);
  if (!answer) return "";
  return `${[answer, deliverySentence(getSite().delivery.methods, currencySymbol)].filter(Boolean).join(" ")} `;
}

function catalogItems(products: Product[]): CatalogItem[] {
  return products.map((product, position) => ({
    id: product.id,
    brand: product.brand ?? "",
    price: priceRange(product).min,
    inStock: hasAnyInStock(product),
    order: position,
  }));
}

function ProductGrid({
  products,
  currencySymbol,
}: {
  products: Product[];
  currencySymbol: string;
}) {
  return (
    <div className="grid grid-cols-3 gap-2 sm:gap-4 md:grid-cols-4 lg:grid-cols-5">
      {products.map((product, position) => (
        <ProductCard
          key={product.id}
          product={product}
          currencySymbol={currencySymbol}
          priority={position < 2}
        />
      ))}
    </div>
  );
}

function Filtered({
  products,
  currencySymbol,
}: {
  products: Product[];
  currencySymbol: string;
}) {
  return (
    <CatalogControls
      items={catalogItems(products)}
      titles={products.map((product) => product.title)}
    >
      {products.map((product) => (
        <ProductCard
          key={product.id}
          product={product}
          currencySymbol={currencySymbol}
        />
      ))}
    </CatalogControls>
  );
}

function RelatedNav({
  title,
  related,
  allUrl,
  allLabel,
}: {
  title: string;
  related: RelatedCategory[];
  allUrl: string;
  allLabel: string;
}) {
  const heading = related.length ? title : "Смотрите также";

  return (
    <nav className="mt-14 border-t border-brand-100 pt-8" aria-label={heading}>
      <h2 className="mb-4 text-lg font-semibold text-brand-900">{heading}</h2>
      <ul className="flex flex-wrap gap-2">
        {related.map((entry) => (
          <li key={entry.category.id}>
            <Link href={entry.url} className="card card-link block px-4 py-2.5">
              <span className="text-sm font-semibold text-brand-900">
                {entry.category.name}
              </span>
              <span className="ml-2 text-xs text-brand-400">
                {entry.count}
              </span>
            </Link>
          </li>
        ))}
        <li>
          <Link
            href={allUrl}
            className="card card-link block px-4 py-2.5 text-sm font-semibold text-brand-700"
          >
            {allLabel}
          </Link>
        </li>
      </ul>
    </nav>
  );
}

function GenerationTable({
  category,
  mark,
  model,
  title,
  currencySymbol,
}: ModelScope & { title: string; currencySymbol: string }) {
  const base = carsRoot(category.slug);
  const rows = model.generations
    .map((generation) => ({ generation, products: getProductsForGeneration(generation.id, category.id) }))
    .filter((row) => row.products.length > 0);
  if (!rows.length) return null;

  return (
    <section className="mt-12">
      <h2 className="mb-2 text-lg font-semibold text-brand-900">
        {category.name} для {title} по поколениям
      </h2>
      <p className="mb-4 max-w-2xl text-sm text-brand-500">
        Деталь подбирается под поколение и годы выпуска: у рестайлинга посадочные места часто другие. Если не уверены,
        какое у вас поколение, — пришлите менеджеру VIN или фото фары.
      </p>
      <div className="overflow-x-auto rounded-card border border-brand-100">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-brand-100 bg-brand-50 text-left text-xs text-brand-500">
              <th scope="col" className="px-4 py-2 font-medium">Поколение</th>
              <th scope="col" className="px-4 py-2 font-medium">Годы</th>
              <th scope="col" className="px-4 py-2 font-medium">Что подходит</th>
              <th scope="col" className="px-4 py-2 text-right font-medium">Цена</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-brand-50">
            {rows.map(({ generation, products }) => {
              const cheapest = cheapestPrice(products);
              return (
                <tr key={generation.id} className="align-top">
                  <td className="px-4 py-2.5">
                    <Link
                      href={generationUrl(mark.slug, model.slug, generation.slug, base)}
                      className="font-medium text-brand-900 hover:underline"
                    >
                      {generation.name}
                    </Link>
                  </td>
                  <td className="tnum px-4 py-2.5 whitespace-nowrap text-brand-600">{years(generation, THIS_YEAR) || "—"}</td>
                  <td className="px-4 py-2.5">
                    <ul className="space-y-1">
                      {products.slice(0, 6).map((product) => {
                        const oem = oemNumbers(product);
                        return (
                          <li key={product.id}>
                            <Link href={`/product/${product.slug}/`} className="text-brand-700 hover:underline">
                              {product.title}
                            </Link>
                            {!hasAnyInStock(product) && <span className="ml-1 text-xs text-brand-400">под заказ</span>}
                            {oem.length > 0 && (
                              <span className="block text-xs text-brand-400">
                                OEM: <span className="font-mono">{oem.join(", ")}</span>
                              </span>
                            )}
                          </li>
                        );
                      })}
                      {products.length > 6 && (
                        <li className="text-xs text-brand-400">и ещё {products.length - 6}</li>
                      )}
                    </ul>
                  </td>
                  <td className="tnum px-4 py-2.5 text-right whitespace-nowrap text-brand-900">
                    {cheapest ? `от ${formatPrice(cheapest, currencySymbol)}` : "—"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function crumbs(category: Category) {
  return [
    { label: "Каталог", href: "/catalog/" },
    { label: category.name, href: categoryUrl(category) },
  ];
}

export function categoryMarkMetadata({ category, mark }: MarkScope): Metadata {
  const site = getSite();
  const products = getProductsForMark(mark.id, category.id);

  return buildMetadata({
    title: `${category.name} для ${mark.name} купить в Минске`,
    description: sentences(
      `${category.name} для ${markWithSpelling(mark)} с подбором по модели и поколению`,
      mark.models.length > 0 &&
        `В подборе: ${mark.models
          .slice(0, 6)
          .map((model) => model.name)
          .join(", ")}`,
      countLine(products, site.currencySymbol),
      "Доставка по Минску и Беларуси, оплата при получении",
    ),
    path: markUrl(mark.slug, carsRoot(category.slug)),
    image: products.find((product) => product.images[0])?.images[0],
  });
}

export function CategoryMarkView({ category, mark }: MarkScope) {
  const site = getSite();
  const base = carsRoot(category.slug);
  const products = getProductsForMark(mark.id, category.id);
  const related = categoriesForMark(category, mark);

  return (
    <div className="container-page pb-16">
      <Breadcrumbs
        items={[...crumbs(category), { label: mark.name }]}
        rememberListing={{ href: markUrl(mark.slug, base), slugs: products.map((product) => product.slug) }}
      />
      <JsonLd
        data={itemListJsonLd(products, markUrl(mark.slug, base))}
      />

      <header className="mb-8">
        <h1 className="text-3xl font-semibold text-brand-900 sm:text-4xl">
          {category.name} для {mark.name}
        </h1>
        <p className="mt-2.5 max-w-2xl text-base text-brand-500">
          {carListingAnswer(products, site.currencySymbol)}Выберите модель, а затем поколение.
        </p>
      </header>

      <nav className="mb-12" aria-label={`Модели ${mark.name}`}>
        <h2 className="mb-4 text-lg font-semibold text-brand-900">Модели</h2>
        <ModelList mark={mark} base={base} />
      </nav>

      {products.length > 0 && (
        <section>
          <h2 className="mb-4 text-lg font-semibold text-brand-900">
            {category.name} для {mark.name} — всё, что подходит
          </h2>
          <Filtered products={products} currencySymbol={site.currencySymbol} />
        </section>
      )}

      {category.frameTypes && (
        <FrameModelsTable category={category} mark={mark} currencySymbol={site.currencySymbol} />
      )}

      {category.frameTypes && (
        <FrameLenses
          lenses={lensesForFrames(products)}
          title={`Би-LED линзы для ${mark.name}`}
          currencySymbol={site.currencySymbol}
          several
        />
      )}

      <RelatedNav
        title={`Что ещё подходит к ${mark.name}`}
        related={related}
        allUrl={markUrl(mark.slug)}
        allLabel={`Весь автосвет для ${mark.name}`}
      />

      <ListingFacts
        title={`${category.name} для ${mark.name}: коротко`}
        products={products}
        currencySymbol={site.currencySymbol}
      />

      <Faq
        items={carFaq({
          what: category.name,
          car: mark.name,
          products,
          currencySymbol: site.currencySymbol,
          phone: site.phone,
        })}
        title={`${category.name} для ${mark.name}: вопросы и ответы`}
      />
    </div>
  );
}

export function categoryModelMetadata({
  category,
  mark,
  model,
}: ModelScope): Metadata {
  const site = getSite();
  const products = getProductsForModel(model.id, category.id);
  const title = carName(mark, model);

  return buildMetadata({
    title: `${category.name} для ${title} купить в Минске`,
    description: sentences(
      `${category.name} для ${carName({ name: markWithSpelling(mark) }, model)}`,
      model.generations.length > 0 &&
        `${pluralize(model.generations.length, "поколение", "поколения", "поколений")} в подборе`,
      countLine(products, site.currencySymbol),
      "Доставка по Минску и Беларуси",
    ),
    path: modelUrl(mark.slug, model.slug, carsRoot(category.slug)),
    image:
      model.generations.find((generation) => generation.photo)?.photo ??
      products.find((product) => product.images[0])?.images[0],
  });
}

export function CategoryModelView({ category, mark, model }: ModelScope) {
  const site = getSite();
  const base = carsRoot(category.slug);
  const products = getProductsForModel(model.id, category.id);
  const related = categoriesForModel(category, mark, model);
  const title = carName(mark, model);
  const carText = getCarText(category.id, model.id);

  return (
    <div className="container-page pb-16">
      <Breadcrumbs
        items={[
          ...crumbs(category),
          { label: mark.name, href: markUrl(mark.slug, base) },
          { label: model.name },
        ]}
        rememberListing={{
          href: modelUrl(mark.slug, model.slug, base),
          slugs: products.map((product) => product.slug),
        }}
      />
      <JsonLd
        data={itemListJsonLd(products, modelUrl(mark.slug, model.slug, base))}
      />

      <header className="mb-8">
        <h1 className="text-3xl font-semibold text-brand-900 sm:text-4xl">
          {category.name} для {title}
        </h1>
        <p className="mt-2.5 max-w-2xl text-base text-brand-500">
          {carListingAnswer(products, site.currencySymbol)}Выберите поколение — свою машину проще узнать по
          фотографии, чем по римским цифрам в названии.
        </p>
      </header>

      <nav className="mb-12" aria-label={`Поколения ${title}`}>
        <h2 className="mb-4 text-lg font-semibold text-brand-900">Поколения</h2>
        <GenerationList
          mark={mark}
          model={model}
          currentYear={THIS_YEAR}
          base={base}
        />
      </nav>

      {products.length > 0 && (
        <section>
          <h2 className="mb-4 text-lg font-semibold text-brand-900">
            {category.name} для {title} — всё, что подходит
          </h2>
          <Filtered products={products} currencySymbol={site.currencySymbol} />
        </section>
      )}

      <GenerationTable
        category={category}
        mark={mark}
        model={model}
        title={title}
        currencySymbol={site.currencySymbol}
      />

      {category.frameTypes && (
        <FrameHeadlightTable products={products} title={title} currencySymbol={site.currencySymbol} />
      )}

      {carText && (
        <section className="prose-shop mt-14 max-w-3xl border-t border-brand-100 pt-10">
          <h2 className="mb-3 text-xl font-semibold text-brand-900">
            {category.name} для {title}
          </h2>
          {carTextParagraphs(carText.text).map((paragraph, index) => (
            <p key={index}>{paragraph}</p>
          ))}
        </section>
      )}

      {category.frameTypes && (
        <FrameLenses
          lenses={lensesForFrames(products)}
          title={`Би-LED линзы для ${title}`}
          currencySymbol={site.currencySymbol}
          several
        />
      )}

      <RelatedNav
        title={`Что ещё подходит к ${title}`}
        related={related}
        allUrl={modelUrl(mark.slug, model.slug)}
        allLabel={`Весь автосвет для ${title}`}
      />

      <ListingFacts
        title={`${category.name} для ${title}: коротко`}
        products={products}
        currencySymbol={site.currencySymbol}
      />

      <Faq
        items={carFaq({
          what: category.name,
          car: title,
          products,
          currencySymbol: site.currencySymbol,
          phone: site.phone,
        })}
        title={`${category.name} для ${title}: вопросы и ответы`}
      />
    </div>
  );
}

export function categoryGenerationMetadata({
  category,
  mark,
  model,
  generation,
}: GenerationScope): Metadata {
  const site = getSite();
  const products = getProductsForGeneration(generation.id, category.id);
  const period = years(generation, THIS_YEAR);
  const title = carName(mark, model, generation);
  const searchName = carSearchName(mark, model, generation);
  const copy = generationCopy(category.slug);
  const periodPart = period ? ` (${period})` : "";
  const cheapest = cheapestPrice(products);
  const noun = products.length === 1 && copy.single ? copy.single : category.name;

  return buildMetadata({
    title: copy.buyInTitle
      ? `${noun} ${searchName}${periodPart}${TITLE_SEPARATOR}купить в Минске${cheapest ? `, от ${formatPrice(cheapest, site.currencySymbol)}` : ""}`
      : `${category.name} для ${searchName}${periodPart}`,
    description: sentences(
      `${category.name} для ${title}${period ? ` ${period}` : ""} — ${copy.lead}`,
      countLine(products, site.currencySymbol),
      copy.promise,
    ),
    path: generationUrl(
      mark.slug,
      model.slug,
      generation.slug,
      carsRoot(category.slug),
    ),
    image: generation.photo || products.find((product) => product.images[0])?.images[0],
  });
}

export function CategoryGenerationView({
  category,
  mark,
  model,
  generation,
}: GenerationScope) {
  const site = getSite();
  const base = carsRoot(category.slug);
  const products = getProductsForGeneration(generation.id, category.id);
  const related = categoriesForGeneration(category, mark, model, generation);
  const period = years(generation, THIS_YEAR);
  const title = carName(mark, model, generation);

  const siblings = model.generations.filter(
    (item) => item.id !== generation.id,
  );
  const fitWords = generationCopy(category.slug).fit;
  const shownIds = new Set(products.map((product) => product.id));
  const family = generationFamily(generation.name);
  const twins = siblings
    .filter((item) => fitWords && generationFamily(item.name) === family)
    .map((item) => ({
      generation: item,
      products: getProductsForGeneration(item.id, category.id).filter(
        (product) => !shownIds.has(product.id),
      ),
    }))
    .filter((twin) => twin.products.length > 0);

  return (
    <div className="container-page pb-16">
      <Breadcrumbs
        items={[
          ...crumbs(category),
          { label: mark.name, href: markUrl(mark.slug, base) },
          { label: model.name, href: modelUrl(mark.slug, model.slug, base) },
          { label: generation.name },
        ]}
        rememberListing={{
          href: generationUrl(mark.slug, model.slug, generation.slug, base),
          slugs: products.map((product) => product.slug),
        }}
      />
      <JsonLd
        data={itemListJsonLd(
          products,
          generationUrl(mark.slug, model.slug, generation.slug, base),
        )}
      />

      <header className="mb-8">
        <h1 className="text-3xl font-semibold text-brand-900 sm:text-4xl">
          {category.name} для {title}
        </h1>
        {period && (
          <p className="mt-1.5 text-sm text-brand-400">Годы выпуска: {period}</p>
        )}
        <p className="mt-2.5 max-w-2xl text-base text-brand-500">
          {carListingAnswer(products, site.currencySymbol)}Не уверены, что подойдёт — позвоните, проверим по VIN.
        </p>
      </header>

      <ProductGrid products={products} currencySymbol={site.currencySymbol} />

      {twins.map((twin) => {
        const twinPeriod = years(twin.generation, THIS_YEAR);
        return (
          <section key={twin.generation.id} className="mt-12">
            <h2 className="mb-1.5 text-lg font-semibold text-brand-900">
              <Link
                href={generationUrl(mark.slug, model.slug, twin.generation.slug, base)}
                className="hover:text-brand-700"
              >
                {category.name} для {carName(mark, model, twin.generation)}
              </Link>
            </h2>
            <p className="mb-4 max-w-2xl text-sm text-brand-500">
              {twinPeriod && <>Годы выпуска: {twinPeriod}. </>}
              Та же модель в другой версии — сверьте год выпуска и номер на
              корпусе фары или пришлите фото, подскажем.
            </p>
            <ProductGrid products={twin.products} currencySymbol={site.currencySymbol} />
          </section>
        );
      })}

      {fitWords && (
        <GenerationFit
          category={category}
          base={base}
          words={fitWords}
          mark={mark}
          model={model}
          generation={generation}
          products={products}
          hasModelText={Boolean(getCarText(category.id, model.id))}
        />
      )}

      {siblings.length > 0 && (
        <nav className="mt-14" aria-label={`Другие поколения ${model.name}`}>
          <h2 className="mb-4 text-lg font-semibold text-brand-900">
            {category.name} для других поколений {carName(mark, model)}
          </h2>
          <ul className="flex flex-wrap gap-2">
            {siblings.map((item) => {
              const itemPeriod = years(item, THIS_YEAR);
              return (
                <li key={item.id}>
                  <Link
                    href={generationUrl(mark.slug, model.slug, item.slug, base)}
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

      {category.frameTypes && (
        <FrameLenses
          lenses={lensesForFrames(products)}
          title={`Би-LED линзы для ${title}`}
          currencySymbol={site.currencySymbol}
          several={products.length > 1}
        />
      )}

      <RelatedNav
        title={`Что ещё подходит к ${title}`}
        related={related}
        allUrl={generationUrl(mark.slug, model.slug, generation.slug)}
        allLabel={`Весь автосвет для ${title}`}
      />

      <ListingFacts
        title={`${category.name} для ${title}: коротко`}
        products={products}
        currencySymbol={site.currencySymbol}
      />

      <Faq
        items={carFaq({
          what: category.name,
          car: title,
          period,
          products,
          currencySymbol: site.currencySymbol,
          phone: site.phone,
        })}
        title={`${category.name} для ${title}: вопросы и ответы`}
      />
    </div>
  );
}
