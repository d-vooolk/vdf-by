import type { OptionGroup, OptionValue, Product } from "./schema";

export const SIDES_GROUP_ID = "storona";
export const SIDE_WEIGHT_KG = 0.5;

type MoneySource = NonNullable<Product["priceSource"]>;

export interface SideBase {
  price: number;
  oldPrice?: number | null;
  wholesalePrice?: number | null;
  priceSource?: MoneySource | null;
  wholesaleSource?: MoneySource | null;
  weight?: number | null;
  sku?: string | null;
}

const PAIR_ID = "para";
const SINGLE_SIDES = [
  { id: "pravoe", label: "Правое", suffix: "R" },
  { id: "levoe", label: "Левое", suffix: "L" },
];
const PAIR_SUFFIX = "P";

function sideSku(base: SideBase, suffix: string): string | undefined {
  const sku = base.sku?.trim();
  return sku ? `${sku}-${suffix}` : undefined;
}

function suffixOf(value: OptionValue): string | null {
  if (value.id === PAIR_ID || /пара|комплект/i.test(value.label)) return PAIR_SUFFIX;
  if (/прав/i.test(value.label)) return "R";
  if (/лев/i.test(value.label)) return "L";
  return null;
}

export function isPairValue(value: Pick<OptionValue, "id" | "label">): boolean {
  return suffixOf(value as OptionValue) === PAIR_SUFFIX;
}

const round = (value: number) => Math.round(value * 100) / 100;

function doubled(source: MoneySource | null | undefined): MoneySource | undefined {
  return source ? { ...source, amount: round(source.amount * 2) } : undefined;
}

function sideFields(base: SideBase, factor: 1 | 2): Partial<OptionValue> {
  const weight = round((base.weight || SIDE_WEIGHT_KG) * factor);
  return {
    price: base.price > 0 ? round(base.price * factor) : undefined,
    oldPrice: base.oldPrice ? round(base.oldPrice * factor) : undefined,
    wholesalePrice: base.wholesalePrice ? round(base.wholesalePrice * factor) : undefined,
    priceSource: factor === 2 ? doubled(base.priceSource) : (base.priceSource ?? undefined),
    wholesaleSource: factor === 2 ? doubled(base.wholesaleSource) : (base.wholesaleSource ?? undefined),
    weight,
  };
}

function withoutEmpty(value: OptionValue): OptionValue {
  return Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined)) as OptionValue;
}

export function sidesGroup(base: SideBase): OptionGroup {
  return {
    id: SIDES_GROUP_ID,
    name: "Сторона",
    values: [
      ...SINGLE_SIDES.map(({ suffix, ...side }) =>
        withoutEmpty({ ...side, ...sideFields(base, 1), sku: sideSku(base, suffix) } as OptionValue),
      ),
      withoutEmpty({ id: PAIR_ID, label: "Пара", ...sideFields(base, 2), sku: sideSku(base, PAIR_SUFFIX) } as OptionValue),
    ],
  };
}

export function isSidesGroup(group: Pick<OptionGroup, "id" | "name">): boolean {
  return group.id === SIDES_GROUP_ID || /^сторона$/i.test(group.name.trim());
}

export interface SideValues {
  right: OptionValue;
  left: OptionValue;
  pair: OptionValue;
}

export function sideValues(group: OptionGroup): SideValues | null {
  if (!isSidesGroup(group)) return null;
  const find = (suffix: string) => group.values.find((value) => suffixOf(value) === suffix);
  const right = find("R");
  const left = find("L");
  const pair = find(PAIR_SUFFIX);
  return right && left && pair ? { right, left, pair } : null;
}

export function refreshSides(group: OptionGroup, base: SideBase): OptionGroup {
  return {
    ...group,
    values: group.values.map((value) => {
      const suffix = suffixOf(value);
      const sku = suffix ? sideSku(base, suffix) : undefined;
      return withoutEmpty({
        ...value,
        ...sideFields(base, suffix === PAIR_SUFFIX ? 2 : 1),
        ...(sku ? { sku } : {}),
      });
    }),
  };
}

export function withSideWeight(
  group: OptionGroup,
  unitWeight: number | null | undefined,
  baseWeight: number | null | undefined,
): OptionGroup {
  const sides = sideValues(group);
  if (!sides) return group;
  const unit = unitWeight && unitWeight > 0 ? round(unitWeight) : undefined;
  const pairUnit = unit ?? (baseWeight && baseWeight > 0 ? baseWeight : undefined);
  const pairWeight = pairUnit ? round(pairUnit * 2) : undefined;
  return {
    ...group,
    values: group.values.map((value) => {
      if (value !== sides.right && value !== sides.left && value !== sides.pair) return value;
      const next = { ...value };
      const weight = value === sides.pair ? pairWeight : unit;
      if (weight === undefined) delete next.weight;
      else next.weight = weight;
      return next;
    }),
  };
}

export interface SidePriceBase {
  price: number;
  wholesalePrice?: number | null;
}

function summed(right: number | undefined, left: number | undefined): number | undefined {
  return right !== undefined && left !== undefined ? round(right + left) : undefined;
}

function summedSource(
  right: MoneySource | null | undefined,
  left: MoneySource | null | undefined,
): MoneySource | undefined {
  return right && left && right.currency === left.currency
    ? { ...right, amount: round(right.amount + left.amount) }
    : undefined;
}

export function withSidePrices(group: OptionGroup, base: SidePriceBase): OptionGroup {
  const sides = sideValues(group);
  if (!sides) return group;
  const priceOf = (value: OptionValue) => value.price ?? (base.price > 0 ? base.price : undefined);
  const wholesaleOf = (value: OptionValue) => {
    if (value.wholesalePrice !== undefined) return value.wholesalePrice;
    if (!base.wholesalePrice || base.wholesalePrice <= 0) return undefined;
    const price = priceOf(value);
    const difference = base.price > 0 && price !== undefined ? price - base.price : 0;
    return Math.max(0, round(base.wholesalePrice + difference));
  };
  const { right, left } = sides;
  const pair = withoutEmpty({
    ...sides.pair,
    price: summed(priceOf(right), priceOf(left)),
    oldPrice: summed(right.oldPrice, left.oldPrice),
    wholesalePrice: summed(wholesaleOf(right), wholesaleOf(left)),
    priceSource: summedSource(right.priceSource, left.priceSource),
    wholesaleSource: summedSource(right.wholesaleSource, left.wholesaleSource),
  });
  return { ...group, values: group.values.map((value) => (value === sides.pair ? pair : value)) };
}

export interface SideFollowBase {
  price: number;
  priceSource?: MoneySource | null;
  wholesalePrice?: number | null;
  wholesaleSource?: MoneySource | null;
}

function followsBase(value: number | undefined, base: number | null | undefined): boolean {
  return value === undefined || (base !== null && base !== undefined && base > 0 && Math.abs(value - base) < 0.005);
}

export function withSidesFollowingBase(
  group: OptionGroup,
  before: SideFollowBase,
  after: SideFollowBase,
): OptionGroup {
  const sides = sideValues(group);
  if (!sides) return group;
  const singles = [sides.right, sides.left];
  return withSidePrices(
    {
      ...group,
      values: group.values.map((value) => {
        if (!singles.includes(value)) return value;
        const next = { ...value };
        if (followsBase(value.price, before.price) && after.price !== before.price) {
          next.price = after.price > 0 ? after.price : undefined;
          next.priceSource = after.priceSource ?? undefined;
        }
        if (followsBase(value.wholesalePrice, before.wholesalePrice) && after.wholesalePrice !== before.wholesalePrice) {
          next.wholesalePrice = after.wholesalePrice && after.wholesalePrice > 0 ? after.wholesalePrice : undefined;
          next.wholesaleSource = after.wholesaleSource ?? undefined;
        }
        return withoutEmpty(next);
      }),
    },
    after,
  );
}

export function normalizeSideWeight(group: OptionGroup, baseWeight: number | null | undefined): OptionGroup {
  const sides = sideValues(group);
  if (!sides) return group;
  return withSideWeight(group, sides.right.weight ?? sides.left.weight, baseWeight);
}
