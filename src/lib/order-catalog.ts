import { getProductById, getProducts } from "./catalog";
import type { OrderItem } from "./order-types";
import { getProductRaw } from "./product-store";
import type { Product } from "./schema";
import { normalize } from "./search";
import {
  allSelections,
  resolveVariant,
  variantStockQty,
  type Selection,
} from "./variant";
import { wholesaleFor } from "./wholesale";
import type { WholesaleTier } from "./wholesale-tiers";

export interface OrderBuyer {
  staff: boolean;
  wholesale: boolean;
  wholesaleTier: WholesaleTier;
}

export interface OrderVariantOption {
  key: string;
  title: string;
  options: string;
  sku: string | null;
  retailPrice: number;
  wholesalePrice: number | null;
  wholesaleDefault: boolean;
  inStock: boolean;
  stock: number | null;
}

function parseKey(key: string): { productId: string; selection: Selection } {
  const [productId, ...parts] = key.split("|");
  return {
    productId,
    selection: Object.fromEntries(parts.map((part) => part.split(":") as [string, string])),
  };
}

export function orderItemImage(key: string | undefined): string | undefined {
  if (!key) return undefined;
  const { productId, selection } = parseKey(key);
  const product = getProductById(productId);
  return product ? resolveVariant(product, selection).images[0] : undefined;
}

export function buysWholesale(buyer: OrderBuyer): boolean {
  return buyer.staff || buyer.wholesale;
}

function buyerWholesalePrice(product: Product, selection: Selection, buyer: OrderBuyer): number | null {
  return wholesaleFor(product, selection, buyer.staff ? "base" : buyer.wholesaleTier);
}

function toOption(product: Product, selection: Selection, buyer: OrderBuyer): OrderVariantOption {
  const variant = resolveVariant(product, selection);
  return {
    key: variant.key,
    title: product.title,
    options: variant.label,
    sku: variant.sku,
    retailPrice: variant.price,
    wholesalePrice: buyerWholesalePrice(getProductRaw(product.id) ?? product, selection, buyer),
    wholesaleDefault: buysWholesale(buyer),
    inStock: variant.inStock,
    stock: variantStockQty(product, variant) ?? null,
  };
}

function optionPrice(option: OrderVariantOption, wholesale: boolean): number {
  return wholesale && option.wholesalePrice !== null ? option.wholesalePrice : option.retailPrice;
}

export function orderLineFromCatalog(
  key: string,
  qty: number,
  buyer: OrderBuyer,
  wholesale = buysWholesale(buyer),
): OrderItem | null {
  const { productId, selection } = parseKey(key);
  const product = getProductById(productId);
  if (!product) return null;
  const option = toOption(product, selection, buyer);
  const price = optionPrice(option, wholesale);
  return {
    key,
    title: option.title,
    options: option.options,
    sku: option.sku,
    qty,
    price,
    sum: Math.round(price * qty * 100) / 100,
    url: `/product/${product.slug}/`,
  };
}

export function findOrderVariants(
  query: string,
  buyer: OrderBuyer,
  limit = 20,
): OrderVariantOption[] {
  const tokens = normalize(query).split(" ").filter(Boolean);
  if (!tokens.length) return [];

  const found: OrderVariantOption[] = [];
  for (const product of getProducts()) {
    const haystack = normalize(
      [product.title, product.sku ?? "", ...product.optionGroups.flatMap((group) =>
        group.values.map((value) => `${value.label} ${value.sku ?? ""}`),
      )].join(" "),
    );
    if (!tokens.every((token) => haystack.includes(token))) continue;

    const selections = product.optionGroups.length ? allSelections(product) : [{}];
    for (const selection of selections) {
      const option = toOption(product, selection, buyer);
      const text = normalize(`${option.title} ${option.options} ${option.sku ?? ""}`);
      if (tokens.every((token) => text.includes(token))) found.push(option);
      if (found.length >= limit) return found;
    }
  }
  return found;
}
