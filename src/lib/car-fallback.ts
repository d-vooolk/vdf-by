import { notFound, permanentRedirect } from "next/navigation";

import { carsRoot, markUrl, modelUrl } from "./car-types";
import { findMark, findModel } from "./cars";
import { getDb } from "./db";
import { findRedirect } from "./redirects";
import type { Category } from "./schema";

export interface CarPath {
  mark: string;
  model: string;
  generation?: string;
}

function isKnownCar({ mark, model, generation }: CarPath): boolean {
  const row = getDb()
    .prepare(
      `SELECT 1 FROM car_marks k
         JOIN car_models m ON m.mark_id = k.id
        WHERE k.slug = ? AND m.slug = ?
          AND (? IS NULL OR EXISTS (
            SELECT 1 FROM car_generations g WHERE g.model_id = m.id AND g.slug = ?
          ))`,
    )
    .get(mark, model, generation ?? null, generation ?? null);
  return Boolean(row);
}

export function nearestCarPage(car: CarPath, category?: Category): string | null {
  if (!isKnownCar(car)) return null;
  const mark = findMark(car.mark, category?.id);
  if (!mark) return null;
  const base = carsRoot(category?.slug);
  return car.generation && findModel(mark, car.model)
    ? modelUrl(mark.slug, car.model, base)
    : markUrl(mark.slug, base);
}

export function redirectToNearestCar(path: string, car: CarPath, category?: Category): never {
  const target = findRedirect(path) ?? nearestCarPage(car, category);
  if (target) permanentRedirect(target);
  notFound();
}
