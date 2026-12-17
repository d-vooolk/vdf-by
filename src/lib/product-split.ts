import path from "node:path";

import type { ProductCar } from "./car-types";
import type { OptionGroup, OptionValue, Product } from "./schema";
import { toSlug } from "./slug.mjs";

export interface SplitModel {
  key: string;
  label: string;
  generationIds: string[];
  title: string;
  slug: string;
}

export const modelKey = (car: Pick<ProductCar, "markSlug" | "modelSlug">) => `${car.markSlug}/${car.modelSlug}`;

function shortModel(car: ProductCar): string {
  const model = car.modelName.trim();
  return model.toLowerCase().startsWith(car.markName.toLowerCase()) ? model.slice(car.markName.length).trim() : model;
}

function bodyCodes(cars: ProductCar[]): string {
  const codes = cars.flatMap((car) => (car.generationName.match(/\(([^)]+)\)/)?.[1] ?? "").split(/[/,]/));
  return [...new Set(codes.map((code) => code.trim()).filter(Boolean))].join(" ");
}

function yearSpan(cars: ProductCar[]): string {
  const from = cars.map((car) => car.yearFrom).filter((year): year is number => year !== null);
  if (!from.length) return "";
  const to = cars.map((car) => car.yearTo);
  const end = to.some((year) => year === null) ? null : Math.max(...(to as number[]));
  return end ? `(${Math.min(...from)}-${end})` : `(с ${Math.min(...from)})`;
}

function titlePrefix(title: string, markName: string): string {
  const at = title.toLowerCase().indexOf(markName.toLowerCase());
  return at > 0 ? title.slice(0, at) : "";
}

export function splitModels(product: Pick<Product, "title">, cars: ProductCar[]): SplitModel[] {
  const groups = new Map<string, ProductCar[]>();
  for (const car of cars) groups.set(modelKey(car), [...(groups.get(modelKey(car)) ?? []), car]);
  return [...groups.entries()].map(([key, group]) => {
    const first = group[0];
    const title = [titlePrefix(product.title, first.markName) + first.markName, shortModel(first), bodyCodes(group), yearSpan(group)]
      .filter(Boolean)
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
    return {
      key,
      label: `${first.markName} ${first.modelName}`,
      generationIds: group.map((car) => car.generationId),
      title,
      slug: toSlug(title),
    };
  });
}

export function carImagePrefix(car: ProductCar): string {
  return toSlug(`${car.markName} ${shortModel(car)} ${car.generationName}`);
}

function showsOtherCar(image: string, foreign: string[]): boolean {
  const name = path.posix.basename(image);
  return foreign.some((prefix) => prefix && name.startsWith(prefix));
}

export function imagesForModel(images: string[], cars: ProductCar[], key: string): string[] {
  const foreign = cars.filter((car) => modelKey(car) !== key).map(carImagePrefix);
  const own = cars.filter((car) => modelKey(car) === key).map(carImagePrefix);
  const foreignOnly = foreign.filter((prefix) => !own.some((mine) => mine.startsWith(prefix)));
  return images.filter((image) => !showsOtherCar(image, foreignOnly));
}

export function optionImagesForModel(groups: OptionGroup[], cars: ProductCar[], key: string): OptionGroup[] {
  return groups.map((group) => ({
    ...group,
    values: group.values.map((value) => {
      if (!value.images) return value;
      const images = imagesForModel(value.images, cars, key);
      const next: OptionValue = { ...value };
      if (images.length) next.images = images;
      else delete next.images;
      return next;
    }),
  }));
}

export function homeModelKey(images: string[], cars: ProductCar[]): string | null {
  for (const image of images) {
    const name = path.posix.basename(image);
    const match = [...cars]
      .sort((a, b) => carImagePrefix(b).length - carImagePrefix(a).length)
      .find((car) => name.startsWith(carImagePrefix(car)));
    if (match) return modelKey(match);
  }
  return null;
}
