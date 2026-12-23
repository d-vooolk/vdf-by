import type { Metadata } from "next";
import { notFound } from "next/navigation";

import {
  CategoryGenerationView,
  categoryGenerationMetadata,
} from "@/components/CategoryCarView";
import { fitmentCategoryBySlug, generationParams, resolveGeneration } from "@/lib/car-branch";
import { redirectToNearestCar } from "@/lib/car-fallback";

export function generateStaticParams() {
  return generationParams();
}

interface PageProps {
  params: Promise<{
    category: string;
    branch: string;
    model: string;
    generation: string;
  }>;
}

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { category, branch, model, generation } = await params;
  const scope = resolveGeneration(category, branch, model, generation);
  return scope ? categoryGenerationMetadata(scope) : {};
}

export default async function CategoryGenerationPage({ params }: PageProps) {
  const { category, branch, model, generation } = await params;
  const scope = resolveGeneration(category, branch, model, generation);
  if (!scope) {
    redirectToNearestCar(
      `/catalog/${category}/${branch}/${model}/${generation}/`,
      { mark: branch, model, generation },
      fitmentCategoryBySlug(category) ?? notFound(),
    );
  }

  return <CategoryGenerationView {...scope} />;
}
