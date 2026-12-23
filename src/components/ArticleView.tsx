import Link from "next/link";
import { Fragment } from "react";

import { ArticleFitCheck } from "@/components/ArticleFitCheck";
import { CarPicker } from "@/components/CarPicker";
import { Faq } from "@/components/Faq";
import { Picture } from "@/components/Picture";
import { ProductCard } from "@/components/ProductCard";
import {
  articleHeadings,
  articleProductSlugs,
  parseArticleBody,
  parseInline,
  PRODUCT_LINK,
  readingMinutes,
  type ArticleBlock,
} from "@/lib/article-body";
import { coverOf } from "@/lib/article-photos";
import type { Article } from "@/lib/articles";
import { pickerMarks } from "@/lib/car-picker";
import { carsRoot } from "@/lib/car-types";
import {
  categoryUrl,
  getCategoryById,
  getCategoryBySlug,
  getProductBySlug,
  getProductsInCategory,
  getSite,
  resolveSubcategory,
} from "@/lib/catalog";
import { articleFitMessage, getMessengers } from "@/lib/contacts";
import { formatPrice, pluralize } from "@/lib/format";
import { getImage } from "@/lib/images";
import type { Category, Product } from "@/lib/schema";
import { SERVICE_SITE } from "@/lib/service-contacts";
import { hasAnyInStock, hasPrice, priceRange } from "@/lib/variant";

const LEAD_PRODUCTS = 3;
const FRAMES_SLUG = "perehodnye-ramki";
const LENSES_SLUG = "bi-led-moduli";
const INLINE_LINK =
  "font-medium text-brand-700 underline decoration-brand-200 underline-offset-2 hover:decoration-brand-700";

interface ArticleViewProps {
  article: Article;
  preview?: boolean;
}

export function formatArticleDate(timestamp: number): string {
  return new Date(timestamp).toLocaleDateString("ru-RU", {
    timeZone: "Europe/Minsk",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

function Inline({ text }: { text: string }) {
  return (
    <>
      {parseInline(text).map((part, index) => {
        if (part.type === "text") return part.text;
        if (part.type === "bold") {
          return (
            <strong key={index} className="font-semibold text-brand-900">
              {part.text}
            </strong>
          );
        }
        const product = part.href.match(PRODUCT_LINK);
        if (product && !getProductBySlug(product[1])) return part.text;
        if (part.href.startsWith(SERVICE_SITE)) {
          return (
            <a key={index} href={part.href} target="_blank" rel="noopener" className={INLINE_LINK}>
              {part.text}
            </a>
          );
        }
        if (!part.href.startsWith("/")) return part.text;
        return (
          <Link key={index} href={part.href} className={INLINE_LINK}>
            {part.text}
          </Link>
        );
      })}
    </>
  );
}

function mainSection(body: string): Category | undefined {
  const counts = new Map<string, { category: Category; count: number }>();
  const count = (category: Category | undefined) => {
    if (!category) return;
    const entry = counts.get(category.id) ?? { category, count: 0 };
    entry.count += 1;
    counts.set(category.id, entry);
  };
  for (const match of body.matchAll(/\]\(\/catalog\/([a-z0-9-]+\/(?:[a-z0-9-]+\/)?)\)/g)) {
    const [root, child] = match[1].split("/");
    count(child ? resolveSubcategory(root, child) : getCategoryBySlug(root));
  }
  for (const match of body.matchAll(/\]\(\/product\/([a-z0-9-]+)\/?\)/g)) {
    const categoryId = getProductBySlug(match[1])?.categoryId;
    count(categoryId ? getCategoryById(categoryId) : undefined);
  }
  return [...counts.values()].sort((a, b) => b.count - a.count)[0]?.category;
}

function blockProductSlugs(block: ArticleBlock): string[] {
  const texts =
    block.type === "p" || block.type === "tip"
      ? [block.text]
      : block.type === "ul" || block.type === "ol"
        ? block.items
        : [];
  return texts.flatMap((text) =>
    parseInline(text).flatMap((part) => {
      const match = part.type === "link" ? part.href.match(PRODUCT_LINK) : null;
      return match ? [match[1]] : [];
    }),
  );
}

function InlineProducts({ products, currencySymbol }: { products: Product[]; currencySymbol: string }) {
  return (
    <div className="mt-3 space-y-2">
      {products.map((product) => {
        const range = priceRange(product);
        const inStock = hasAnyInStock(product);
        const entry = getImage(product.images[0]);
        return (
          <Link
            key={product.id}
            href={`/product/${product.slug}/`}
            prefetch={false}
            className="card card-link flex items-center gap-3 p-2.5 pr-4"
          >
            {entry && (
              <Picture
                entry={entry}
                alt={product.title}
                sizes="56px"
                className="h-14 w-14 shrink-0 rounded-lg bg-white object-contain"
              />
            )}
            <span className="min-w-0 flex-1">
              <span className="line-clamp-2 text-sm leading-snug font-semibold text-brand-900">{product.title}</span>
              <span className="mt-0.5 block text-sm text-brand-500">
                {hasPrice(range.min) && (
                  <b className="tnum font-semibold text-brand-800">
                    {range.varies ? "от " : ""}
                    {formatPrice(range.min, currencySymbol)}
                  </b>
                )}
                {hasPrice(range.min) && " · "}
                <span className={inStock ? "text-emerald-700" : "text-brand-400"}>
                  {inStock ? "в наличии" : "нет в наличии"}
                </span>
              </span>
            </span>
            <span className="shrink-0 text-sm font-medium text-brand-700">
              <span className="hidden sm:inline">Смотреть </span>
              <span aria-hidden>→</span>
            </span>
          </Link>
        );
      })}
    </div>
  );
}

function pickLeadProducts(article: Article, carded: Set<string>): Product[] {
  const chosen = article.leadProducts.length > 0;
  const candidates = (chosen ? article.leadProducts : articleProductSlugs(article.body).filter((slug) => !carded.has(slug)))
    .map((slug) => getProductBySlug(slug))
    .filter((product): product is Product => Boolean(product))
    .filter((product) => hasPrice(priceRange(product).min));
  const ordered = chosen
    ? candidates
    : [...candidates.filter(hasAnyInStock), ...candidates.filter((product) => !hasAnyInStock(product))];
  return ordered.slice(0, LEAD_PRODUCTS);
}

function SectionLink({ category }: { category: Category }) {
  const count = getProductsInCategory(category.id).length;
  return (
    <Link
      href={categoryUrl(category)}
      className="card mt-6 flex items-center justify-between gap-4 px-5 py-4 hover:border-brand-300"
    >
      <span>
        <span className="block font-semibold text-brand-900">{category.heading ?? category.name} в каталоге</span>
        <span className="mt-0.5 block text-sm text-brand-500">
          {pluralize(count, "позиция", "позиции", "позиций")}
          {category.carFitment ? " · подбор по марке и модели" : ""}
        </span>
      </span>
      <span aria-hidden className="text-xl text-brand-700">→</span>
    </Link>
  );
}

function pickerCategory(section: Category | undefined): Category | undefined {
  if (!section) return undefined;
  const root = section.parentId ? getCategoryById(section.parentId) : section;
  if (root?.slug === LENSES_SLUG) return getCategoryBySlug(FRAMES_SLUG);
  return root?.carFitment ? root : undefined;
}

function FitByCar({ article, section }: { article: Article; section: Category | undefined }) {
  const category = pickerCategory(section);
  const marks = pickerMarks(category?.id);
  const channels = getMessengers(getSite(), articleFitMessage(getSite(), article));
  if (!marks.length && !channels.length) return null;

  return (
    <section aria-label="Подбор по автомобилю" className="card mt-6 p-4 sm:p-5">
      <p className="font-semibold text-brand-900">
        {category ? `${category.name} на вашу машину` : "Детали для фар на вашу машину"}
      </p>
      <p className="mt-0.5 mb-3 text-sm text-brand-500">
        Выберите марку — покажем, что есть, с ценами и наличием.
      </p>
      {marks.length > 0 && (
        <CarPicker
          marks={marks}
          treeUrl={category ? `/car-tree/${category.slug}/` : undefined}
          base={category ? carsRoot(category.slug) : undefined}
        />
      )}
      <ArticleFitCheck channels={channels} article={article.slug} />
    </section>
  );
}

function Block({
  block,
  title,
  preview,
  currencySymbol,
}: {
  block: ArticleBlock;
  title: string;
  preview: boolean;
  currencySymbol: string;
}) {
  switch (block.type) {
    case "h2":
      return (
        <h2 id={block.id} className="mt-10 mb-3 scroll-mt-24 text-2xl font-semibold text-brand-900">
          <Inline text={block.text} />
        </h2>
      );
    case "h3":
      return (
        <h3 id={block.id} className="mt-7 mb-2 scroll-mt-24 text-lg font-semibold text-brand-900">
          <Inline text={block.text} />
        </h3>
      );
    case "p":
      return (
        <p className="mt-4">
          <Inline text={block.text} />
        </p>
      );
    case "tip":
      return (
        <aside className="mt-5 rounded-xl border-l-4 border-amber-400 bg-amber-50 px-4 py-3 text-brand-800">
          <Inline text={block.text} />
        </aside>
      );
    case "ul":
    case "ol": {
      const List = block.type;
      return (
        <List className={`mt-4 space-y-1.5 pl-5 ${block.type === "ul" ? "list-disc" : "list-decimal"} marker:text-brand-400`}>
          {block.items.map((item, index) => (
            <li key={index}>
              <Inline text={item} />
            </li>
          ))}
        </List>
      );
    }
    case "table":
      return (
        <div className="mt-5 overflow-x-auto rounded-xl border border-brand-100">
          <table className="w-full min-w-[480px] text-left text-sm">
            <thead className="bg-brand-50 text-brand-900">
              <tr>
                {block.head.map((cell, index) => (
                  <th key={index} scope="col" className="px-3 py-2 font-semibold">
                    <Inline text={cell} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-brand-100">
              {block.rows.map((row, rowIndex) => (
                <tr key={rowIndex}>
                  {row.map((cell, index) => (
                    <td key={index} className="px-3 py-2 align-top">
                      <Inline text={cell} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    case "image": {
      const entry = getImage(block.path);
      if (!entry) return null;
      const alt = block.alt || (block.heading ? `${block.heading} — ${title}` : title);
      return (
        <figure className="mt-6">
          <Picture
            entry={entry}
            alt={alt}
            sizes="(min-width: 800px) 760px, 100vw"
            className="h-auto w-full rounded-xl"
          />
          {block.alt && <figcaption className="mt-2 text-sm text-brand-400">{block.alt}</figcaption>}
        </figure>
      );
    }
    case "placeholder":
      if (!preview) return null;
      return (
        <p className="mt-5 rounded-xl border-2 border-dashed border-amber-300 bg-amber-50 px-4 py-6 text-center text-sm text-amber-900">
          Здесь будет фото: {block.text}
        </p>
      );
    case "products": {
      const products = block.slugs
        .map((slug) => getProductBySlug(slug))
        .filter((product): product is Product => Boolean(product));
      if (!products.length) return null;
      return (
        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {products.map((product) => (
            <ProductCard key={product.id} product={product} currencySymbol={currencySymbol} />
          ))}
        </div>
      );
    }
  }
}

export function ArticleView({ article, preview = false }: ArticleViewProps) {
  const site = getSite();
  const blocks = parseArticleBody(article.body);
  const headings = articleHeadings(article.body);
  const cover = getImage(coverOf(article));
  const minutes = readingMinutes(article.body);
  const section = mainSection(article.body);
  const date = article.publishedAt ?? article.updatedAt;
  const updated = article.updatedAt - date > 24 * 60 * 60 * 1000;

  const carded = new Set(
    blocks.flatMap((block) => (block.type === "products" ? block.slugs : [])),
  );
  const leadProducts = pickLeadProducts(article, carded);
  const shownInline = new Set([...carded, ...leadProducts.map((product) => product.slug)]);
  const inlineProducts = blocks.map((block) => {
    const products: Product[] = [];
    for (const slug of blockProductSlugs(block)) {
      if (shownInline.has(slug) || products.length >= 3) continue;
      const product = getProductBySlug(slug);
      if (!product) continue;
      shownInline.add(slug);
      products.push(product);
    }
    return products;
  });
  const mentioned = articleProductSlugs(article.body)
    .filter((slug) => !carded.has(slug))
    .map((slug) => getProductBySlug(slug))
    .filter((product): product is Product => Boolean(product))
    .slice(0, 10);

  return (
    <article className="container-page max-w-[820px]">
      <header>
        <h1 className="text-3xl font-semibold text-brand-900 lg:text-[2.25rem] lg:leading-[1.15]">
          {article.title}
        </h1>
        <p className="mt-3 text-sm text-brand-400">
          <time dateTime={new Date(date).toISOString()}>{formatArticleDate(date)}</time>
          {updated && (
            <>
              {" · обновлено "}
              <time dateTime={new Date(article.updatedAt).toISOString()}>
                {formatArticleDate(article.updatedAt)}
              </time>
            </>
          )}
          {` · ${minutes} мин чтения · ${site.name}`}
        </p>
      </header>

      {article.excerpt && (
        <p className="mt-5 text-lg leading-relaxed text-brand-800">{article.excerpt}</p>
      )}

      {leadProducts.length > 0 && (
        <section aria-label="Товары из статьи" className="mt-5">
          <p className="text-xs font-semibold tracking-[0.14em] text-brand-400 uppercase">Товары из статьи</p>
          <InlineProducts products={leadProducts} currencySymbol={site.currencySymbol} />
        </section>
      )}

      <FitByCar article={article} section={section} />

      {cover && (
        <div className="mt-6">
          <Picture
            entry={cover}
            alt={article.title}
            sizes="(min-width: 860px) 820px, 100vw"
            className="h-auto w-full rounded-card"
            priority
          />
        </div>
      )}

      {section && <SectionLink category={section} />}

      {headings.length >= 3 && (
        <nav aria-label="Содержание" className="mt-8 rounded-card border border-brand-100 bg-brand-50/50 p-5">
          <p className="mb-2 text-xs font-semibold tracking-[0.14em] text-brand-400 uppercase">Содержание</p>
          <ol className="list-decimal space-y-1 pl-5 text-sm marker:text-brand-300">
            {headings.map((heading) => (
              <li key={heading.id}>
                <a href={`#${heading.id}`} className="text-brand-700 hover:underline">
                  {heading.text}
                </a>
              </li>
            ))}
          </ol>
        </nav>
      )}

      <div className="mt-4 text-base leading-relaxed text-brand-600">
        {blocks.map((block, index) => (
          <Fragment key={index}>
            <Block block={block} title={article.title} preview={preview} currencySymbol={site.currencySymbol} />
            {inlineProducts[index].length > 0 && (
              <InlineProducts products={inlineProducts[index]} currencySymbol={site.currencySymbol} />
            )}
          </Fragment>
        ))}
      </div>

      {mentioned.length > 0 && (
        <section className="mt-14 border-t border-brand-100 pt-10">
          <h2 className="mb-6 text-xl font-semibold text-brand-900">Товары из статьи</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {mentioned.map((product) => (
              <ProductCard key={product.id} product={product} currencySymbol={site.currencySymbol} />
            ))}
          </div>
        </section>
      )}

      <Faq items={article.faq} schema={!preview} />
    </article>
  );
}
