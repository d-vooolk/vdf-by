import { AiPromptsEditor, type AiPromptInfo } from "@/components/admin/AiPromptsEditor";
import { DEFAULT_PROMPTS, getPrompts } from "@/lib/ai";

export const metadata = { title: "Промпты для нейронки" };

const ITEMS: AiPromptInfo[] = [
  {
    task: "rewrite",
    title: "Описание товара и раздела",
    description: "Как нейросеть переписывает описание: стиль, объём, структура текста.",
    places: [
      "кнопка «Переписать описание» в карточке товара",
      "то же в карточке раздела",
      "импорт товара по ссылке",
      "описания товаров, которые создаются из типа рамки",
    ],
  },
  {
    task: "faq",
    title: "Вопросы и ответы",
    description: "Как нейросеть составляет блок «вопрос — ответ» под описанием.",
    places: [
      "кнопка «Сгенерировать вопрос-ответ» в карточке товара и раздела",
      "кнопка массового заполнения на странице «Незаполненные»",
      "импорт товара по ссылке",
      "товары, которые создаются из типа рамки",
    ],
  },
  {
    task: "article",
    title: "Статьи",
    description: "Как нейросеть пишет статью для блога: структура, заголовки, SEO-поля, вопросы в конце.",
    places: ["Статьи → Новая статья → генерация черновика"],
  },
];

export default function PromptsPage() {
  return (
    <div className="space-y-5">
      <h1 className="text-xl font-semibold text-brand-900">Промпты для нейронки</h1>
      <AiPromptsEditor items={ITEMS} prompts={getPrompts()} defaults={DEFAULT_PROMPTS} />
    </div>
  );
}
