import type { Product } from "./schema";

export interface HeadlightKind {
  id: "reflector" | "afs" | "halogen" | "xenon" | "led" | "unmarked";
  label: string;
  short: string;
  hint: string;
}

const HEADLIGHT_KINDS: Array<HeadlightKind & { pattern: RegExp }> = [
  {
    id: "reflector",
    label: "Рефлектор, без штатной линзы",
    short: "рефлектор",
    hint: "линзы в фаре нет, рамка ставит модуль на место отражателя",
    pattern: /рефлектор/i,
  },
  {
    id: "afs",
    label: "С адаптивным светом (AFS)",
    short: "AFS",
    hint: "штатная линза поворачивает вслед за рулём",
    pattern: /(?<!без )AFS/i,
  },
  {
    id: "halogen",
    label: "Галогенные фары",
    short: "галоген",
    hint: "в ближнем свете стоит галогенная лампа",
    pattern: /галоген/i,
  },
  {
    id: "xenon",
    label: "Ксеноновые фары",
    short: "ксенон",
    hint: "в фаре есть лампа D-серии и блок розжига",
    pattern: /ксенон/i,
  },
  {
    id: "led",
    label: "Светодиодные фары (LED)",
    short: "LED",
    hint: "штатный свет на светодиодах, лампы не меняются",
    pattern: /(?<![a-z])LED(?![a-z])/i,
  },
  {
    id: "unmarked",
    label: "Без отметки о типе фары",
    short: "без отметки",
    hint: "сверяйте по годам выпуска в названии и по фото штатной линзы",
    pattern: /^/,
  },
];

export interface HeadlightGroup {
  kind: HeadlightKind;
  products: Product[];
}

export function headlightKind(title: string): HeadlightKind {
  return HEADLIGHT_KINDS.find((kind) => kind.pattern.test(title)) ?? HEADLIGHT_KINDS[HEADLIGHT_KINDS.length - 1];
}

export function groupByHeadlight(products: Product[]): HeadlightGroup[] {
  return HEADLIGHT_KINDS.map((kind) => ({
    kind,
    products: products.filter((product) => headlightKind(product.title).id === kind.id),
  })).filter((group) => group.products.length > 0);
}
