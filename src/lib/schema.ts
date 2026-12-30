import { z } from "zod";

/**
 * Схемы для файлов в ./data. Они же — единственный источник правды о формате.
 *
 * Схемы строгие: неизвестное поле = ошибка сборки. Это специально. Опечатка
 * вида "prise" вместо "price" иначе молча превратилась бы в товар без цены.
 * Поле "_comment" разрешено везде — можно оставлять себе пометки в JSON.
 */

export const slug = z
  .string()
  .min(1)
  .regex(
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    "slug: только латиница в нижнем регистре, цифры и дефис (например «osram-night-breaker-200»)",
  );

const id = z
  .string()
  .min(1)
  .regex(/^[a-z0-9-]+$/, "id: только латиница в нижнем регистре, цифры и дефис");

export const imagePath = z
  .string()
  .min(1)
  .regex(
    /^[a-zA-Z0-9._/-]+\.(jpg|jpeg|png|webp|avif)$/i,
    "путь к фото: относительно папки ./media, например «lamps/osram/h7-1.jpg»",
  );

export const videoSchema = z.strictObject({
  src: z
    .string()
    .regex(
      /^[a-z0-9._/-]+\.(mp4|webm)$/,
      "путь к видео: относительно папки public/video, например «lenses/hella/obzor.mp4»",
    ),
  poster: z
    .string()
    .regex(/^[a-z0-9._/-]+\.jpg$/, "обложка видео: jpg рядом с роликом")
    .optional(),
  w: z.number().int().positive().optional(),
  h: z.number().int().positive().optional(),
});

const money = z
  .number()
  .nonnegative("цена не может быть отрицательной")
  .finite();

export const moneySourceSchema = z.strictObject({
  amount: z.number().positive("сумма в валюте должна быть больше нуля").finite(),
  currency: z.enum(["RUB", "USD"]),
});

/** Пара «характеристика — значение» в таблице на странице товара. */
export const specSchema = z.strictObject({
  name: z.string().min(1),
  value: z.string().min(1),
});

export const faqItemSchema = z.strictObject({
  q: z.string().min(1),
  a: z.string().min(1),
});

/**
 * Значение опции: конкретный цоколь, сторона, цветовая температура.
 *
 * images — своя галерея для этого значения. Если её нет, показываются
 * общие фото товара (product.images).
 * price — абсолютная цена, перебивает цену товара.
 * priceDelta — надбавка, складывается со всеми остальными надбавками.
 */
export const optionValueSchema = z.strictObject({
  _comment: z.string().optional(),
  id,
  label: z.string().min(1),
  price: money.optional(),
  oldPrice: money.optional(),
  priceDelta: z.number().finite().optional(),
  sku: z.string().optional(),
  supplierCode: z.string().min(1).optional(),
  inStock: z.boolean().optional(),
  stockQty: z.number().int().nonnegative().optional(),
  weight: z.number().positive().optional(),
  images: z.array(imagePath).optional(),
  priceSource: moneySourceSchema.optional(),
  wholesalePrice: money.optional(),
  wholesaleSource: moneySourceSchema.optional(),
});

/** Набор опций: «Цоколь», «Сторона», «Цветовая температура». */
export const optionGroupSchema = z.strictObject({
  _comment: z.string().optional(),
  id,
  name: z.string().min(1),
  hint: z.string().optional(),
  values: z
    .array(optionValueSchema)
    .min(1, "в наборе опций должно быть хотя бы одно значение"),
});

export const productSchema = z.strictObject({
  _comment: z.string().optional(),
  id,
  slug,
  categoryId: id,
  title: z.string().min(1),
  brand: z.string().optional(),
  price: money,
  oldPrice: money.nullable().optional(),
  inStock: z.boolean().default(true),
  stockQty: z.number().int().nonnegative().nullable().optional(),
  weight: z.number().positive().nullable().optional(),
  costPrice: money.nullable().optional(),
  wholesalePrice: money.nullable().optional(),
  priceSource: moneySourceSchema.optional(),
  wholesaleSource: moneySourceSchema.optional(),
  costSource: moneySourceSchema.optional(),
  storageCode: z.string().min(1).optional(),
  badge: z.string().optional(),
  featured: z.boolean().optional(),
  unit: z.string().optional(),
  sku: z.string().optional(),
  images: z.array(imagePath).default([]),
  videos: z.array(videoSchema).optional(),
  description: z.string().optional(),
  specs: z.array(specSchema).default([]),
  optionGroups: z.array(optionGroupSchema).default([]),
  faq: z.array(faqItemSchema).optional(),
  seoTitle: z.string().optional(),
  seoDescription: z.string().optional(),
});

export const categoryCollectionSchema = z.strictObject({
  slug,
  name: z.string().min(1),
  label: z.string().optional(),
  match: z.array(z.string().min(1)).min(1, "нужно хотя бы одно слово для отбора товаров"),
  excerpt: z.string().optional(),
  description: z.string().optional(),
  seoTitle: z.string().optional(),
  seoDescription: z.string().optional(),
});

export const categoryDefaultsSchema = z.strictObject({
  brand: z.string().optional(),
  unit: z.string().optional(),
  currency: z.enum(["BYN", "RUB", "USD"]).optional(),
  weight: z.number().positive().optional(),
  specs: z.array(z.strictObject({ name: z.string().min(1), value: z.string() })).optional(),
});

export const categorySchema = z.strictObject({
  _comment: z.string().optional(),
  id,
  slug,
  /**
   * Родительский раздел. Пусто — раздел верхнего уровня.
   *
   * Уровня ровно два: у подраздела своих подразделов быть не может. Это не
   * упрощение ради кода, а решение про витрину — «Главная › Каталог ›
   * Аксессуары › Маски › ...» в крошки уже не помещается, а меню на третьем
   * уровне перестаёт открываться пальцем. Проверяет это store.ts.
   */
  parentId: id.optional(),
  name: z.string().min(1),
  menuName: z.string().optional(),
  heading: z.string().optional(),
  order: z.number().int().optional(),
  carFitment: z.boolean().optional(),
  frameTypes: z.boolean().optional(),
  excerpt: z.string().optional(),
  description: z.string().optional(),
  faq: z.array(faqItemSchema).optional(),
  seoTitle: z.string().optional(),
  seoDescription: z.string().optional(),
  image: imagePath.optional(),
  collections: z.array(categoryCollectionSchema).optional(),
  defaults: categoryDefaultsSchema.optional(),
});

const tariffBandSchema = z.strictObject({
  upTo: z.number().positive(),
  price: money,
});

const weightTariffSchema = z.strictObject({
  homeCity: z.string().min(1),
  inCity: z.array(tariffBandSchema).min(1),
  intercity: z.array(tariffBandSchema).min(1),
  glassCategoryIds: z.array(z.string()),
  glassPercent: z.number().nonnegative(),
  defaultItemWeight: z.number().positive(),
});

const deliveryMethodSchema = z.strictObject({
  id: z.string().min(1),
  name: z.string().min(1),
  price: money,
  freeFrom: money.nullable().optional(),
  requiresAddress: z.boolean(),
  area: z.enum(["city", "country"]).optional(),
  note: z.string().optional(),
  /**
   * Срок доставки в рабочих днях — от и до.
   *
   * Нужен разметке OfferShippingDetails: по ней Google считает дату «получите
   * к …» и показывает её в выдаче рядом с ценой. Без сроков разметка доставки
   * остаётся, но такой строки в сниппете не будет.
   */
  daysMin: z.number().int().nonnegative().optional(),
  daysMax: z.number().int().nonnegative().optional(),
  weightTariff: weightTariffSchema.optional(),
  priceOnRequest: z.boolean().optional(),
  priceEstimate: money.optional(),
});

export const siteSchema = z.strictObject({
  name: z.string().min(1),
  legalName: z.string().min(1),
  unp: z.string().regex(/^\d{9}$/, "УНП — 9 цифр").optional(),
  tagline: z.string().min(1),
  description: z.string().min(1),
  url: z.string().url("url сайта должен быть полным, вида https://vdf.by"),
  locale: z.string().min(1),
  currency: z.string().min(1),
  currencySymbol: z.string().min(1),
  phone: z.string().min(1),
  phoneHref: z.string().min(1),
  email: z.string().email(),
  telegram: z.string().default(""),
  whatsapp: z.string().default(""),
  instagram: z.string().default(""),
  address: z.strictObject({
    street: z.string(),
    city: z.string(),
    region: z.string(),
    postalCode: z.string(),
    country: z.string(),
  }),
  geo: z.strictObject({ lat: z.number(), lng: z.number() }),
  workHours: z.string(),
  workHoursSchema: z.array(z.string()).default([]),
  orderEndpoint: z.string().min(1),
  delivery: z.strictObject({
    methods: z.array(deliveryMethodSchema).min(1),
  }),
  payment: z.array(z.string()).default([]),
  warranty: z.string().default(""),
  /**
   * Сколько дней на возврат товара. 0 — не заявляем, и тогда разметки
   * возврата на страницах товаров не будет.
   *
   * Число попадает в MerchantReturnPolicy, поэтому оно обязано совпадать с
   * тем, что написано на странице доставки: расхождение разметки и текста —
   * это ручные санкции, а не просто неточность.
   */
  returnDays: z.number().int().nonnegative().default(0),
  holiday: z
    .strictObject({
      mode: z.enum(["off", "on", "auto"]),
      from: z.string().regex(/^\d{2}-\d{2}$/, "Начало — месяц и день в формате ММ-ДД"),
      to: z.string().regex(/^\d{2}-\d{2}$/, "Окончание — месяц и день в формате ММ-ДД"),
    })
    .default({ mode: "auto", from: "12-01", to: "01-14" }),
  features: z
    .array(
      z.strictObject({ title: z.string().min(1), text: z.string().min(1) }),
    )
    .default([]),
});

export type Spec = z.infer<typeof specSchema>;
export type FaqItem = z.infer<typeof faqItemSchema>;
export type OptionValue = z.infer<typeof optionValueSchema>;
export type OptionGroup = z.infer<typeof optionGroupSchema>;
export type Product = z.infer<typeof productSchema>;
export type ProductVideo = z.infer<typeof videoSchema>;
export type Category = z.infer<typeof categorySchema>;
export type CategoryDefaults = z.infer<typeof categoryDefaultsSchema>;
export type CategoryCollection = z.infer<typeof categoryCollectionSchema>;
export type Site = z.infer<typeof siteSchema>;
export type DeliveryMethod = z.infer<typeof deliveryMethodSchema>;
export type WeightTariff = z.infer<typeof weightTariffSchema>;

/**
 * Разбирает данные и при ошибке падает с сообщением, по которому понятно,
 * какой файл и какое поле править. Без этого zod выдаёт стену текста.
 */
export function parseOrThrow<T extends z.ZodType>(
  schema: T,
  data: unknown,
  file: string,
): z.output<T> {
  const result = schema.safeParse(data);
  if (result.success) return result.data;

  const lines = result.error.issues.map((issue) => {
    const path = issue.path.length ? issue.path.join(" → ") : "(корень файла)";
    return `  • ${path}: ${issue.message}`;
  });

  throw new Error(
    `\n\nОшибка в файле данных: ${file}\n${lines.join("\n")}\n\n` +
      `Формат описан в data/SCHEMA.md\n`,
  );
}
