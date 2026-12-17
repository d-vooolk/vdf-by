import { getProductRaw, saveProduct } from "./product-store";
import { twinIdsOf, withSharedFields } from "./product-twins";

export function applyToTwins(sourceId: string): { changed: string[]; problems: string[] } {
  const source = getProductRaw(sourceId);
  if (!source) return { changed: [], problems: [] };
  const changed: string[] = [];
  const problems: string[] = [];
  for (const id of twinIdsOf(sourceId)) {
    const target = getProductRaw(id);
    if (!target) continue;
    const result = saveProduct(withSharedFields(source, target), id);
    if (result.ok) changed.push(id);
    else problems.push(`«${target.title}»: ${result.problems.join("; ")}`);
  }
  return { changed, problems };
}
