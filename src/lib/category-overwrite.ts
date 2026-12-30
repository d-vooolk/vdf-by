import {
  categoriesUsingDefault,
  cleanDefaults,
  withOverwrittenSpecs,
  type CategoryDefaultField,
} from "./category-defaults";
import { getCategoryRaw, listCategoriesBrief, saveCategory } from "./category-store";
import { isForeignCurrency, LINKED_FIELDS, relinkValues, type CurrencyRates, type MoneySource } from "./currency";
import { getDb } from "./db";
import { frameLockedIds } from "./frame-membership";
import { currentRates } from "./linked-prices";
import { getProductRaw, saveProduct } from "./product-store";
import { categoryDefaultsSchema, type CategoryDefaults, type OptionValue, type Product } from "./schema";
import { withSideWeight } from "./side-options";
import { describe } from "./store";
import { deepTrim } from "./text";

export type OverwriteResult =
  | { ok: true; updated: number; managedByFrameType: number; problems: string[] }
  | { ok: false; problems: string[] };

type DefaultCurrency = NonNullable<CategoryDefaults["currency"]>;

const FRAME_TYPE_FIELDS: CategoryDefaultField[] = ["weight", "currency"];

function sourceFor(
  value: number | null | undefined,
  source: MoneySource | undefined,
  currency: DefaultCurrency,
  rates: CurrencyRates | null,
): MoneySource | undefined {
  if (!value || !isForeignCurrency(currency)) return undefined;
  if (source?.currency === currency) return source;
  const rate = rates?.[currency]?.rate;
  if (!rate) return source;
  const amount = Math.floor((value / rate) * 100 + 1e-6) / 100;
  return amount > 0 ? { amount, currency } : undefined;
}

function withCurrency(product: Product, currency: DefaultCurrency, rates: CurrencyRates | null): Product {
  const next: Product = { ...product };
  for (const field of LINKED_FIELDS) {
    next[field.source] = sourceFor(product[field.value], product[field.source], currency, rates);
  }
  next.optionGroups = product.optionGroups.map((group) => ({
    ...group,
    values: group.values.map(
      (value): OptionValue => ({
        ...value,
        priceSource: sourceFor(value.price, value.priceSource, currency, rates),
        wholesaleSource: sourceFor(value.wholesalePrice, value.wholesaleSource, currency, rates),
      }),
    ),
  }));
  return rates ? relinkValues(next, rates) : next;
}

function withDefault(
  product: Product,
  field: CategoryDefaultField,
  defaults: CategoryDefaults,
  rates: CurrencyRates | null,
): Product {
  if (field === "currency") return defaults.currency ? withCurrency(product, defaults.currency, rates) : product;
  if (field === "specs") return { ...product, specs: withOverwrittenSpecs(product.specs, defaults.specs ?? []) };
  if (field === "weight") {
    return {
      ...product,
      weight: defaults.weight,
      optionGroups: product.optionGroups.map((group) => withSideWeight(group, defaults.weight, defaults.weight)),
    };
  }
  return { ...product, [field]: defaults[field] };
}

function productsIn(categoryIds: string[]): Product[] {
  const rows = getDb()
    .prepare(`SELECT id FROM products WHERE category_id IN (${categoryIds.map(() => "?").join(",")})`)
    .all(...categoryIds) as Array<{ id: string }>;
  return rows.flatMap((row) => getProductRaw(row.id) ?? []);
}

export async function overwriteCategoryDefault(
  categoryId: string,
  field: CategoryDefaultField,
  value: unknown,
): Promise<OverwriteResult> {
  const category = getCategoryRaw(categoryId);
  if (!category) return { ok: false, problems: ["Раздел не найден"] };

  const parsed = categoryDefaultsSchema.safeParse(deepTrim({ [field]: value }));
  if (!parsed.success) return { ok: false, problems: describe(parsed.error.issues) };
  const defaults = cleanDefaults(parsed.data);
  if (!defaults) return { ok: false, problems: ["Сначала заполните значение"] };

  const foreign = field === "currency" && isForeignCurrency(defaults.currency) ? defaults.currency : null;
  const rates = foreign ? await currentRates() : null;
  if (foreign && !rates?.[foreign]) {
    return { ok: false, problems: ["Не удалось получить курс НБРБ — попробуйте позже"] };
  }

  const saved = saveCategory({ ...category, defaults: { ...category.defaults, ...defaults } }, categoryId);
  if (!saved.ok) return saved;

  const products = productsIn(categoriesUsingDefault(listCategoriesBrief(), categoryId, field));
  const locked = new Set(FRAME_TYPE_FIELDS.includes(field) ? frameLockedIds(products) : []);
  const problems: string[] = [];
  let updated = 0;

  getDb().transaction(() => {
    for (const product of products) {
      if (locked.has(product.id)) continue;
      const next = withDefault(product, field, defaults, rates);
      if (JSON.stringify(next) === JSON.stringify(product)) continue;
      const result = saveProduct(next, product.id);
      if (result.ok) updated += 1;
      else problems.push(`«${product.title}»: ${result.problems.join("; ")}`);
    }
  })();

  return { ok: true, updated, managedByFrameType: locked.size, problems };
}
