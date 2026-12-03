"use client";

import { useTransition } from "react";

import { setProductsViewAction } from "@/app/admin/product-actions";
import { SpinnerIcon } from "@/components/icons";
import { PRODUCTS_VIEWS, type ProductsView } from "@/lib/admin-prefs";

export function ProductsViewSwitch({
  view,
  scope = "products",
}: {
  view: ProductsView;
  scope?: "products" | "frame-types";
}) {
  const [pending, startTransition] = useTransition();

  return (
    <div className="flex min-w-0 flex-1 items-center gap-2 sm:flex-none">
      {pending && <SpinnerIcon className="h-4 w-4 shrink-0 animate-spin text-brand-500" />}
      <div role="group" aria-label="Режим списка" className="flex min-w-0 flex-1 rounded-control border border-brand-200 p-0.5 sm:flex-none">
        {PRODUCTS_VIEWS.map((entry) => (
          <button
            key={entry.id}
            type="button"
            aria-pressed={entry.id === view}
            disabled={pending}
            onClick={() => startTransition(() => setProductsViewAction(entry.id, scope))}
            className={`flex-1 rounded-control px-2 py-1.5 text-sm whitespace-nowrap sm:flex-none sm:px-3 ${
              entry.id === view
                ? "bg-brand-900 font-semibold text-white"
                : "text-brand-600 hover:bg-brand-50"
            }`}
          >
            {entry.label}
          </button>
        ))}
      </div>
    </div>
  );
}
