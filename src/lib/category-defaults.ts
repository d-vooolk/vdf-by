import type { CategoryDefaults, Product, Spec } from "./schema";

export type CategoryDefaultField = keyof CategoryDefaults;

export interface CategoryWithDefaults {
  id: string;
  parentId: string | null;
  defaults: CategoryDefaults | null;
}

const specKey = (spec: Spec) => spec.name.trim().toLowerCase();

export function cleanDefaults(defaults: CategoryDefaults | null | undefined): CategoryDefaults | undefined {
  if (!defaults) return undefined;
  const specs = (defaults.specs ?? [])
    .map((spec) => ({ name: spec.name.trim(), value: spec.value.trim() }))
    .filter((spec) => spec.name);
  const cleaned: CategoryDefaults = {
    ...(defaults.brand?.trim() ? { brand: defaults.brand.trim() } : {}),
    ...(defaults.unit?.trim() ? { unit: defaults.unit.trim() } : {}),
    ...(defaults.currency ? { currency: defaults.currency } : {}),
    ...(defaults.weight ? { weight: defaults.weight } : {}),
    ...(specs.length ? { specs } : {}),
  };
  return Object.keys(cleaned).length ? cleaned : undefined;
}

export function effectiveDefaults(categories: CategoryWithDefaults[], categoryId: string): CategoryDefaults {
  const category = categories.find((entry) => entry.id === categoryId);
  const parent = categories.find((entry) => entry.id === category?.parentId);
  return { ...cleanDefaults(parent?.defaults), ...cleanDefaults(category?.defaults) };
}

export function categoriesUsingDefault(
  categories: CategoryWithDefaults[],
  categoryId: string,
  field: CategoryDefaultField,
): string[] {
  const inheriting = categories.filter(
    (entry) => entry.parentId === categoryId && cleanDefaults(entry.defaults)?.[field] === undefined,
  );
  return [categoryId, ...inheriting.map((entry) => entry.id)];
}

export function withMissingSpecs(specs: Spec[], defaults: Spec[] = []): Spec[] {
  const preset = new Map(defaults.map((spec) => [specKey(spec), spec]));
  const present = new Set(specs.map(specKey));
  return [
    ...specs.map((spec) =>
      spec.value.trim() ? spec : { ...spec, value: preset.get(specKey(spec))?.value ?? spec.value },
    ),
    ...defaults.filter((spec) => !present.has(specKey(spec))),
  ];
}

export function withOverwrittenSpecs(specs: Spec[], defaults: Spec[]): Spec[] {
  const filled = defaults.filter((spec) => spec.value.trim());
  const preset = new Map(filled.map((spec) => [specKey(spec), spec.value]));
  return withMissingSpecs(
    specs.map((spec) => ({ ...spec, value: preset.get(specKey(spec)) ?? spec.value })),
    filled,
  );
}

function followed<T>(current: T | null | undefined, before: T | undefined, after: T | undefined): T | undefined {
  return !current || current === before ? after : current;
}

export function withSwitchedDefaults(product: Product, before: CategoryDefaults, after: CategoryDefaults): Product {
  const untouched = new Set((before.specs ?? []).map((spec) => JSON.stringify([spec.name, spec.value])));
  const ownSpecs = product.specs.filter((spec) => !untouched.has(JSON.stringify([spec.name, spec.value])));
  return {
    ...product,
    brand: followed(product.brand, before.brand, after.brand),
    unit: followed(product.unit, before.unit, after.unit),
    weight: followed(product.weight, before.weight, after.weight),
    specs: withMissingSpecs(ownSpecs, after.specs),
  };
}
