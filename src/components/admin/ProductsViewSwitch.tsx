"use client";

import { useState, useTransition } from "react";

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
  const [requested, setRequested] = useState<ProductsView | null>(null);

  const choose = (next: ProductsView) => {
    if (next === view) return;
    setRequested(next);
    startTransition(() => setProductsViewAction(next, scope));
  };

  return (
    <div role="group" aria-label="Режим списка" className="flex min-w-0 flex-1 rounded-control border border-brand-200 p-0.5 sm:flex-none">
      {PRODUCTS_VIEWS.map((entry) => {
        const active = entry.id === view;
        const loading = pending && requested === entry.id;
        return (
          <button
            key={entry.id}
            type="button"
            aria-pressed={active}
            disabled={pending}
            onClick={() => choose(entry.id)}
            className={`relative grid flex-1 place-items-center rounded-control px-2 py-1.5 text-sm whitespace-nowrap sm:flex-none sm:px-3 ${
              active ? "bg-brand-900 text-white" : "text-brand-600 hover:bg-brand-50"
            }`}
          >
            <span aria-hidden className="invisible col-start-1 row-start-1 font-semibold">
              {entry.label}
            </span>
            <span className={`col-start-1 row-start-1 ${active ? "font-semibold" : ""} ${loading ? "opacity-0" : ""}`}>
              {entry.label}
            </span>
            {loading && <SpinnerIcon className="col-start-1 row-start-1 h-4 w-4 animate-spin" />}
          </button>
        );
      })}
    </div>
  );
}
