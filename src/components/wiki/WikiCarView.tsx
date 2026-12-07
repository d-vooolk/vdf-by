"use client";

import { useCallback, useEffect, useState } from "react";

import { AlertIcon, ClockIcon, PencilIcon, PlusIcon, SpinnerIcon } from "@/components/icons";

import { carQuery, carTitle, errorText, wikiRequest } from "./api";
import { ReviewNotes } from "./ReviewNotes";
import { WikiMediaGrid } from "./WikiMediaGrid";
import { WikiProposalEditor } from "./WikiProposalEditor";
import type { WikiCarKey, WikiEntry, WikiProposal, WikiSection } from "./types";

const GENERAL = "general";

const OWN_STATUS: Record<string, string> = {
  DRAFT: "черновик, видите только вы",
  PENDING: "на проверке",
  CHANGES_REQUESTED: "нужно доработать",
};

function ProductList({ products }: { products: WikiEntry["products"] }) {
  return (
    <div className="space-y-2">
      <p className="label">Товары</p>
      <ul className="space-y-2">
        {products.map((product) => (
          <li key={product.id}>
            <a
              href={product.url}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-3 rounded-control p-1 text-sm text-brand-800 hover:bg-brand-50"
            >
              {product.imageUrl ? (
                <img src={product.imageUrl} alt="" className="photo-bed h-11 w-11 rounded-control object-contain" />
              ) : (
                <span className="photo-bed h-11 w-11 rounded-control" />
              )}
              {product.title}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function WikiCarView({
  carKey,
  carName,
  sections,
  sectionId,
  onSection,
  onChanged,
}: {
  carKey: WikiCarKey;
  carName: string;
  sections: WikiSection[];
  sectionId: string | null;
  onSection: (sectionId: string | null) => void;
  onChanged: () => void;
}) {
  const [entry, setEntry] = useState<WikiEntry | null>(null);
  const [proposals, setProposals] = useState<WikiProposal[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  const [photo, setPhoto] = useState<"loading" | "ready" | "error">("loading");
  // Человек дописывает информацию: видны все разделы CRM, при просмотре — только заполненные
  const [composing, setComposing] = useState(false);

  const load = useCallback(
    () =>
      wikiRequest<{ entry: WikiEntry | null; proposals: WikiProposal[] }>(`/entry/?${carQuery(carKey)}`)
        .then((data) => {
          setEntry(data.entry);
          setProposals(data.proposals);
          setError("");
        })
        .catch((err) => setError(errorText(err)))
        .finally(() => setLoading(false)),
    [carKey],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const refresh = async () => {
    await load();
    onChanged();
  };

  const tabs = [{ id: null as string | null, name: "Общее" }, ...sections.map((s) => ({ id: s.id as string | null, name: s.name }))];
  const textOf = (id: string | null) =>
    id ? (entry?.sections.find((s) => s.sectionId === id)?.content ?? "") : (entry?.content ?? "");
  const mediaOf = (id: string | null) => entry?.media.filter((m) => (m.sectionId ?? null) === id) ?? [];
  const productsOf = (id: string | null) => entry?.products.filter((p) => (p.sectionId ?? null) === id) ?? [];
  const filled = (id: string | null) =>
    Boolean(textOf(id).trim()) || mediaOf(id).length > 0 || productsOf(id).length > 0;
  const proposalOf = (id: string | null) => proposals.find((p) => (p.sectionId ?? null) === id) ?? null;

  // Просмотр — только разделы с информацией (и со своим предложением). Дописывает — все,
  // как в CRM: заполненные зелёные и первыми, пустые красные в конце
  const viewTabs = tabs.filter((tab) => filled(tab.id) || proposalOf(tab.id));
  const allTabs = [...tabs.filter((tab) => filled(tab.id)), ...tabs.filter((tab) => !filled(tab.id))];
  const visibleTabs = composing ? allTabs : viewTabs;
  const current = visibleTabs.find((tab) => tab.id === sectionId) ?? visibleTabs[0] ?? tabs[0];
  const isEmptyCar = viewTabs.length === 0;
  const openSection = (id: string | null) => {
    setEditing(composing);
    onSection(id);
  };
  const startComposing = () => {
    setComposing(true);
    setEditing(false);
  };
  const stopComposing = () => {
    setComposing(false);
    setEditing(false);
  };
  const text = textOf(current.id);
  const media = mediaOf(current.id);
  const products = productsOf(current.id);
  const proposal = proposalOf(current.id);
  const editOwn = () => {
    setComposing(true);
    setEditing(true);
  };

  return (
    <section className="space-y-4">
      <div className="card p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:gap-5">
          {photo !== "error" && (
            <img
              src={`/api/account/wiki/photo/?${carQuery(carKey)}`}
              alt=""
              onLoad={() => setPhoto("ready")}
              onError={() => setPhoto("error")}
              className={`photo-bed aspect-[105/65] w-full shrink-0 rounded-control object-cover object-[center_45%] transition-opacity duration-500 motion-reduce:transition-none sm:w-1/3 ${
                photo === "ready" ? "opacity-100" : "opacity-0"
              }`}
            />
          )}
          <div className="min-w-0">
            <p className="eyebrow">Wiki</p>
            <h2 className="mt-1 text-xl font-semibold break-words text-brand-900">{entry ? carTitle(entry) : carName}</h2>
          </div>
        </div>

        {composing && !editing && (
          <p className="mt-4 text-sm font-medium text-brand-700">Выберите раздел, в который хотите дописать информацию</p>
        )}
        {visibleTabs.length > 0 && (
          <div className={`flex flex-wrap gap-1 border-b border-brand-100 pb-2 ${composing && !editing ? "mt-2" : "mt-4"}`}>
            {visibleTabs.map((tab) => {
              const active = (!composing || editing) && tab.id === current.id;
              const own = proposalOf(tab.id);
              const tone = !composing ? "" : filled(tab.id) ? "text-green-700" : "text-red-600";
              return (
                <button
                  key={tab.id ?? GENERAL}
                  type="button"
                  onClick={() => openSection(tab.id)}
                  className={`flex items-center gap-1.5 rounded-control px-3 py-1.5 text-sm font-medium transition-colors ${
                    active ? "bg-brand-100" : "hover:bg-brand-50"
                  } ${tone || (active ? "text-brand-900" : "text-brand-500 hover:text-brand-800")}`}
                >
                  {tab.name}
                  {own && (
                    <span
                      className={`h-2 w-2 rounded-full ${own.status === "CHANGES_REQUESTED" ? "bg-amber-500" : "bg-sky-500"}`}
                    />
                  )}
                </button>
              );
            })}
          </div>
        )}

        {loading ? (
          <div className="flex justify-center py-12">
            <SpinnerIcon className="h-6 w-6 animate-spin text-brand-300" />
          </div>
        ) : error ? (
          <p className="flex items-center gap-2 py-6 text-sm text-red-700">
            <AlertIcon className="h-4 w-4" />
            {error}
          </p>
        ) : isEmptyCar && !composing ? (
          <p className="pt-5 text-sm text-brand-400">По этому автомобилю пока нет информации.</p>
        ) : composing && !editing ? null : (
          <div className="space-y-5 pt-5">
            {text.trim() ? (
              <div className="whitespace-pre-wrap text-[15px] leading-relaxed text-brand-800">{text}</div>
            ) : (
              <p className="text-sm text-brand-400">В этом разделе пока ничего не описано.</p>
            )}

            {media.length > 0 && <WikiMediaGrid media={media} />}

            {products.length > 0 && <ProductList products={products} />}

            {/* Своё дополнение — видит только автор, пока его не приняли; утверждённое выше не меняется */}
            {proposal && !editing && (proposal.text.trim() || proposal.media.length > 0 || proposal.products.length > 0) && (
              <div className="space-y-4 rounded-control border border-dashed border-sky-300 bg-sky-50/50 p-4">
                <p className="text-sm font-semibold text-brand-900">
                  Ваше дополнение <span className="font-normal text-brand-500">· {OWN_STATUS[proposal.status]}</span>
                </p>
                {proposal.text.trim() && (
                  <div className="whitespace-pre-wrap text-[15px] leading-relaxed text-brand-800">{proposal.text}</div>
                )}
                {proposal.media.length > 0 && <WikiMediaGrid media={proposal.media} />}
                {proposal.products.length > 0 && <ProductList products={proposal.products} />}
              </div>
            )}
          </div>
        )}
      </div>

      {!loading && !error && proposal?.status === "PENDING" && (
        <div className="card flex items-start gap-3 border-sky-200 bg-sky-50 p-4 text-sm text-sky-900">
          <ClockIcon className="mt-0.5 h-5 w-5 shrink-0" />
          <div>
            <p className="font-semibold">Ваша информация на проверке</p>
            <p className="mt-0.5">
              Раздел «{current.name}» обновится, когда мы её проверим. До проверки её можно поправить. Если что-то
              нужно уточнить — напишем здесь.
            </p>
            {!editing && (
              <button type="button" onClick={editOwn} className="btn-secondary mt-3 py-2">
                <PencilIcon className="h-4 w-4" />
                Изменить
              </button>
            )}
          </div>
        </div>
      )}

      {!loading && !error && !editing && proposal?.status === "CHANGES_REQUESTED" && (
        <div className="card space-y-3 border-amber-200 p-4">
          <p className="font-semibold text-brand-900">Нужно доработать</p>
          <ReviewNotes notes={proposal.reviewNotes} />
          <button type="button" onClick={editOwn} className="btn-primary">
            <PencilIcon className="h-4 w-4" />
            Исправить
          </button>
        </div>
      )}

      {!loading && !error && editing && (
        <WikiProposalEditor
          key={current.id ?? GENERAL}
          carKey={carKey}
          sectionId={current.id}
          sectionName={current.name}
          proposal={proposal}
          onChanged={refresh}
          onClose={stopComposing}
        />
      )}

      {!loading && !error && composing && !editing && (
        <button type="button" onClick={stopComposing} className="btn-ghost w-full sm:w-auto">
          Отмена
        </button>
      )}

      {!loading && !error && !composing && proposal?.status === "DRAFT" && (
        <button type="button" onClick={editOwn} className="btn-secondary w-full sm:w-auto">
          <PencilIcon className="h-4 w-4" />
          Продолжить черновик «{current.name}»
        </button>
      )}

      {!loading && !error && !composing && (
        <button type="button" onClick={startComposing} className="btn-primary w-full sm:w-auto">
          <PlusIcon className="h-4 w-4" />
          Добавить информацию по автомобилю
        </button>
      )}
    </section>
  );
}
