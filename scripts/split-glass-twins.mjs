#!/usr/bin/env node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createJiti } from "jiti";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const apply = process.argv.includes("--apply");
const port = process.env.PORT ?? "3011";

const STUB_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "split-glass-"));
process.on("exit", () => fs.rmSync(STUB_DIR, { recursive: true, force: true }));
const stub = (name, body) => {
  const file = path.join(STUB_DIR, name);
  fs.writeFileSync(file, body);
  return file;
};

const jiti = createJiti(import.meta.url, {
  alias: {
    "@/lib/auth": stub("auth.ts", "export async function requireAdmin() { return {}; }\nexport async function getAdmin() { return {}; }\n"),
    "next/cache": stub("cache.ts", "export function revalidatePath() {}\nexport function revalidateTag() {}\n"),
    "@/": path.join(ROOT, "src") + "/",
  },
});
const src = (file) => jiti.import(path.join(ROOT, "src", file));

const WARRANTY_14 = "Гарантия на стекло — 14 дней.";
const SIDES =
  "Стекло продаётся на выбор: левое, правое или пара. Цена указана за одно стекло. Сторона считается по ходу движения: левое — со стороны водителя.";
const INSTALL =
  "Стекло вклеивается в корпус фары на специальный герметик для стёкол фар. Старый герметик прогревают и полностью удаляют, кромку корпуса очищают, новое стекло садят ровно, без перекосов — от этого зависит, будет ли фара запотевать. Если нет опыта вскрытия фар, установку лучше доверить мастеру.";
const DELIVERY = (name) => `Стекло фары ${name} — с доставкой по Минску и всей Беларуси.`;

const faqSide = (name) => ({
  q: `Как понять, левое или правое стекло фары ${name} мне нужно?`,
  a: "Сторона считается по ходу движения автомобиля: левое стекло — со стороны водителя, правое — со стороны пассажира. Если меняете оба стекла, удобнее заказать пару. Если сомневаетесь, пришлите фото фары — подскажем перед заказом.",
});
const faqInstall = (name) => ({
  q: `Как установить стекло фары ${name}?`,
  a: "Фару снимают, прогревают и удаляют старый герметик, очищают кромку корпуса и вклеивают новое стекло на специальный герметик для стёкол фар. Герметик в комплект не входит. Без опыта установку лучше доверить мастеру — от герметичности зависит, будет ли фара запотевать.",
});
const faqWhy = (name) => ({
  q: `Зачем менять стекло, а не всю фару ${name}?`,
  a: "Если корпус, отражатель и линзы целы, а помутнело, пожелтело или треснуло только наружное стекло, замена одного стекла обходится в разы дешевле новой фары и возвращает нормальный свет.",
});

const PLANS = [
  {
    id: "steklo-dlya-fary-bmw-x3-g01-2017-2021",
    supplier: "DDZ-G01-17",
    models: {
      "bmw/x3": {
        title: "Стекло для фары BMW X3 G01 (2017-2021)",
        seoTitle: "Стекло фары BMW X3 G01 (2017–2021) — купить в Минске",
        model: "G01 (2017-2021)",
        name: "BMW X3 G01",
        intro:
          "Стекло для фары BMW X3 G01 (2017–2021) — новое наружное стекло из оптического поликарбоната. Возвращает фаре прозрачность и заводской вид без покупки оптики в сборе.",
        fit: "Подходит для BMW X3 третьего поколения (G01) выпуска 06.2017–06.2021 — до рестайлинга. Такое же стекло ставится на BMW X4 G02 (2018–2021), для него есть отдельная страница.",
        oem: "Для сверки в характеристиках приведены OEM-номера фар в сборе: 63117466119, 63117466121, 63117466123, 63118739653. Они даны справочно: сравните форму своей фары и маркировку на корпусе с фото товара, а при сомнениях пришлите фото фары — проверим совместимость до заказа.",
        extraFaq: {
          q: "Подойдёт ли стекло на BMW X3 G01 2020 года?",
          a: "Да, стекло рассчитано на BMW X3 G01 до рестайлинга, выпуск 2017–2021 годов. На X3 после рестайлинга 2021 года ставится другое стекло — сверьте форму фары с фото товара.",
        },
        warranty: true,
      },
      "bmw/x4": {
        title: "Стекло для фары BMW X4 G02 (2018-2021)",
        slug: "steklo-dlya-fary-bmw-x4-g02-2018-2021",
        seoTitle: "Стекло фары BMW X4 G02 (2018–2021) — купить в Минске",
        model: "G02 (2018-2021)",
        name: "BMW X4 G02",
        intro:
          "Стекло для фары BMW X4 G02 (2018–2021) — новое наружное стекло из оптического поликарбоната для штатной фары. Меняется отдельно, без покупки фары в сборе.",
        fit: "Подходит для BMW X4 второго поколения (G02) выпуска 09.2018–10.2021, до рестайлинга. Фары X4 G02 и X3 G01 этих лет одинаковые, поэтому и стекло у них общее.",
        oem: "OEM-номера фар в сборе для сверки — в характеристиках: 63117466119, 63117466121, 63117466123, 63118739653. Это номера фар, а не стёкол, поэтому дополнительно сравните форму своей фары с фото товара или пришлите фото — проверим до заказа.",
        extraFaq: {
          q: "Подойдёт ли стекло на BMW X4 G02 2019 года?",
          a: "Да, стекло рассчитано на BMW X4 G02 выпуска 2018–2021 годов до рестайлинга. Для машин после рестайлинга 2021 года стекло другое.",
        },
        warranty: true,
      },
    },
  },
  {
    id: "steklo-dlya-fary-bmw-x5-x6-g05-g06-2018-2023",
    supplier: "DDZ-G05-18",
    models: {
      "bmw/x5": {
        title: "Стекло для фары BMW X5 G05 (2018-2023)",
        seoTitle: "Стекло фары BMW X5 G05 (2018–2023) — купить в Минске",
        model: "G05 (2018-2023)",
        name: "BMW X5 G05",
        intro:
          "Стекло для фары BMW X5 G05 (2018–2023) — новое наружное стекло (рассеиватель) для замены помутневшего, поцарапанного или треснувшего без покупки фары в сборе.",
        fit: "Подходит для BMW X5 четвёртого поколения (G05) выпуска 2018–2023, до рестайлинга. Такое же стекло ставится на BMW X6 G06 2019–2023 — для него отдельная страница. На X5 после рестайлинга 2023 года фары другие.",
        oem: "У X5 G05 встречаются разные исполнения оптики, поэтому перед заказом сравните форму своей фары с фото товара. Если сомневаетесь, пришлите фото фары и маркировки на корпусе — проверим до оформления.",
        extraFaq: {
          q: "Подойдёт ли стекло на BMW X5 G05 2021 года?",
          a: "Да, стекло рассчитано на BMW X5 G05 2018–2023 годов до рестайлинга. Для X5 после рестайлинга (с 2023 года) нужно другое стекло — оно есть в каталоге отдельно.",
        },
      },
      "bmw/x6": {
        title: "Стекло для фары BMW X6 G06 (2019-2023)",
        slug: "steklo-dlya-fary-bmw-x6-g06-2019-2023",
        seoTitle: "Стекло фары BMW X6 G06 (2019–2023) — купить в Минске",
        model: "G06 (2019-2023)",
        name: "BMW X6 G06",
        intro:
          "Стекло для фары BMW X6 G06 (2019–2023) — новое наружное стекло фары. Возвращает свету прозрачность, когда родное стекло помутнело, пожелтело или получило скол.",
        fit: "Подходит для BMW X6 третьего поколения (G06) выпуска 2019–2023, до рестайлинга. Фары у X6 G06 и X5 G05 этих лет одинаковые, поэтому стекло общее. Для X6 после рестайлинга 2023 года стекло другое.",
        oem: "Перед заказом сравните форму своей фары с фото товара: у G06 встречаются разные исполнения оптики. Пришлите фото фары, если сомневаетесь, — проверим совместимость до оформления.",
        extraFaq: {
          q: "Подойдёт ли стекло на BMW X6 G06 2022 года?",
          a: "Да, стекло рассчитано на BMW X6 G06 2019–2023 годов до рестайлинга. Для машин после рестайлинга нужно другое стекло.",
        },
      },
    },
  },
  {
    id: "steklo-dlya-fary-bmw-x5-g05-2023-2025",
    supplier: "DDZ-G18-23",
    models: {
      "bmw/x5": {
        title: "Стекло для фары BMW X5 G05 (2023-2025)",
        seoTitle: "Стекло фары BMW X5 G05 рестайлинг (2023–2025) — купить в Минске",
        model: "G05 рестайлинг (2023-2025)",
        name: "BMW X5 G05 рестайлинг",
        intro:
          "Стекло для фары BMW X5 G05 после рестайлинга (2023–2025) — новое наружное стекло, которое защищает оптику от песка, сколов и влаги и возвращает фаре заводской вид.",
        fit: "Подходит для BMW X5 G05 (в том числе удлинённого G18) после рестайлинга, выпуск с 2023 года. Такое же стекло ставится на BMW X6 G06 после рестайлинга — для него отдельная страница. На X5 до 2023 года фары другие.",
        oem: "В разных комплектациях встречаются отличающиеся фары, поэтому перед заказом сравните форму и маркировку своей фары с фото товара. Если сомневаетесь, пришлите фото — подскажем.",
        extraFaq: {
          q: "Подойдёт ли это стекло на BMW X5 G05 2020 года?",
          a: "Нет, это стекло для X5 после рестайлинга, выпуск с 2023 года. Для X5 G05 2018–2023 годов стекло другое — оно есть в каталоге отдельно.",
        },
      },
      "bmw/x6": {
        title: "Стекло для фары BMW X6 G06 (2023-2025)",
        slug: "steklo-dlya-fary-bmw-x6-g06-2023-2025",
        seoTitle: "Стекло фары BMW X6 G06 рестайлинг (2023–2025) — купить в Минске",
        model: "G06 рестайлинг (2023-2025)",
        name: "BMW X6 G06 рестайлинг",
        intro:
          "Стекло для фары BMW X6 G06 после рестайлинга (2023–2025) — новое наружное стекло для замены мутного, поцарапанного или треснувшего без покупки фары в сборе.",
        fit: "Подходит для BMW X6 G06 после рестайлинга, выпуск с 2023 года. Фары у рестайлинговых X6 G06 и X5 G05 одинаковые, поэтому и стекло общее. Для X6 2019–2023 годов стекло другое.",
        oem: "Перед заказом сравните форму и маркировку своей фары с фото товара: в разных комплектациях оптика отличается. Пришлите фото фары, если сомневаетесь, — проверим.",
        extraFaq: {
          q: "Подойдёт ли это стекло на BMW X6 G06 2021 года?",
          a: "Нет, это стекло для X6 после рестайлинга, выпуск с 2023 года. Для X6 G06 2019–2023 годов в каталоге есть отдельное стекло.",
        },
      },
    },
  },
  {
    id: "steklo-dlya-fary-volvo-xc70-v70-s80-2007-2016",
    models: {
      "volvo/xc70": {
        title: "Стекло для фары Volvo XC70 (2007-2016)",
        seoTitle: "Стекло фары Volvo XC70 (2007–2016) — купить в Минске",
        model: "XC70 II (2007-2016)",
        name: "Volvo XC70",
        intro:
          "Стекло для фары Volvo XC70 (2007–2016) — новое наружное стекло из оптического поликарбоната для галогенной фары. Восстанавливает прозрачность головного света без замены всей фары.",
        fit: "Подходит для Volvo XC70 (BZ) второго поколения: выпуск с апреля 2007 по июль 2013 и рестайлинг с апреля 2013 по апрель 2016. Такое же стекло ставится на Volvo V70 2007–2016 и S80 2006–2013 — для них отдельные страницы.",
        oem: "Покрытие — защитный лак с наружной и внутренней стороны: он противостоит помутнению и пожелтению, которые на родных стёклах появляются от песка, реагентов и ультрафиолета.",
        extraFaq: {
          q: "Подойдёт ли стекло на Volvo XC70 2011 года?",
          a: "Да, стекло подходит для Volvo XC70 2007–2016 годов, до и после рестайлинга, с галогенными фарами.",
        },
        warranty: true,
      },
      "volvo/v70": {
        title: "Стекло для фары Volvo V70 (2007-2016)",
        slug: "steklo-dlya-fary-volvo-v70-2007-2016",
        seoTitle: "Стекло фары Volvo V70 (2007–2016) — купить в Минске",
        model: "V70 III (2007-2016)",
        name: "Volvo V70",
        intro:
          "Стекло для фары Volvo V70 (2007–2016) — новое стекло из оптического поликарбоната для галогенной оптики универсала V70. Меняется отдельно от фары.",
        fit: "Подходит для Volvo V70 (BW) третьего поколения: выпуск с февраля 2007 по ноябрь 2012 и рестайлинг с мая 2012 по апрель 2016. Фары V70 этих лет такие же, как у XC70 и S80, поэтому стекло общее.",
        oem: "Стекло покрыто защитным лаком с двух сторон — так пластик дольше остаётся прозрачным и не желтеет.",
        extraFaq: {
          q: "Подойдёт ли стекло на Volvo V70 2014 года после рестайлинга?",
          a: "Да, стекло подходит для V70 третьего поколения 2007–2016 годов — и до, и после рестайлинга, с галогенными фарами.",
        },
        warranty: true,
      },
      "volvo/s80": {
        title: "Стекло для фары Volvo S80 (2006-2013)",
        slug: "steklo-dlya-fary-volvo-s80-2006-2013",
        seoTitle: "Стекло фары Volvo S80 (2006–2013) — купить в Минске",
        model: "S80 II (2006-2013)",
        name: "Volvo S80",
        intro:
          "Стекло для фары Volvo S80 (2006–2013) — новое наружное стекло из оптического поликарбоната для галогенной фары седана S80.",
        fit: "Подходит для Volvo S80 (AS) второго поколения: выпуск с июня 2006 по апрель 2010 и рестайлинг с апреля 2010 по июль 2013. Это же стекло ставится на Volvo XC70 и V70 2007–2016.",
        oem: "Защитный лак с наружной и внутренней стороны сохраняет прозрачность и защищает пластик от помутнения.",
        extraFaq: {
          q: "Подойдёт ли стекло на Volvo S80 2008 года?",
          a: "Да, стекло подходит для S80 второго поколения 2006–2013 годов, до и после рестайлинга, с галогенными фарами.",
        },
        warranty: true,
      },
    },
  },
  {
    id: "steklo-dlya-fary-peugeot-3008-2020-2024",
    models: {
      "peugeot/3008": {
        title: "Стекло для фары Peugeot 3008 (2020-2024)",
        seoTitle: "Стекло фары Peugeot 3008 (2020–2024) — купить в Минске",
        model: "3008 II рестайлинг (2020-2024)",
        name: "Peugeot 3008",
        intro:
          "Стекло для фары Peugeot 3008 (2020–2024) — новое прозрачное стекло из поликарбоната для замены помутневшего или повреждённого без покупки фары в сборе.",
        fit: "Подходит для Peugeot 3008 второго поколения после рестайлинга, выпуск 2020–2024. Такое же стекло ставится на Peugeot 5008 после рестайлинга — для него отдельная страница.",
        oem: "Поликарбонат лёгкий и устойчив к ударам камней и перепадам температур. Перед заказом сверьте форму своей фары с фото товара.",
        extraFaq: {
          q: "Подойдёт ли стекло на Peugeot 3008 2019 года?",
          a: "Нет, стекло рассчитано на 3008 после рестайлинга, выпуск 2020–2024 годов. У дорестайлинговых машин фары другие.",
        },
      },
      "peugeot/5008": {
        title: "Стекло для фары Peugeot 5008 (2020-2024)",
        slug: "steklo-dlya-fary-peugeot-5008-2020-2024",
        seoTitle: "Стекло фары Peugeot 5008 (2020–2024) — купить в Минске",
        model: "5008 II рестайлинг (2020-2024)",
        name: "Peugeot 5008",
        intro:
          "Стекло для фары Peugeot 5008 (2020–2024) — новое стекло из поликарбоната для фары семиместного Peugeot 5008. Меняется без покупки фары в сборе.",
        fit: "Подходит для Peugeot 5008 второго поколения после рестайлинга (2020–2024). Фары у рестайлингового 5008 такие же, как у Peugeot 3008 тех же лет, поэтому стекло общее.",
        oem: "Поликарбонат выдерживает удары камней и перепады температур. Перед заказом сверьте форму своей фары с фото товара или пришлите фото — подскажем.",
        extraFaq: {
          q: "Подойдёт ли стекло на Peugeot 5008 2018 года?",
          a: "Нет, стекло рассчитано на 5008 после рестайлинга, выпуск с 2020 года. У машин до рестайлинга фары другие.",
        },
      },
    },
  },
];

function description(text) {
  return [
    text.intro,
    text.fit,
    text.oem,
    SIDES,
    INSTALL,
    [text.warranty ? WARRANTY_14 : "", DELIVERY(text.name)].filter(Boolean).join(" "),
  ].join("\n\n");
}

function specsFor(product, text) {
  const specs = product.specs.filter((spec) => !/^(Модель|Марка автомобиля|Марка)$/i.test(spec.name));
  const mark = text.name.split(" ")[0];
  return [{ name: "Марка", value: mark }, { name: "Модель", value: text.model }, ...specs];
}

function withSupplierCodes(product, supplier) {
  if (!supplier) return product.optionGroups;
  return product.optionGroups.map((group) => ({
    ...group,
    values: group.values.map((value) =>
      value.id === "levoe" ? { ...value, supplierCode: `${supplier}L` } : value.id === "pravoe" ? { ...value, supplierCode: `${supplier}R` } : value,
    ),
  }));
}

const XC70_ONLY_PHOTO = "volvo-xc70-novye-stekla-far";

const { getProductRaw, saveProduct } = await src("lib/product-store.ts");
const { getProductCars } = await src("lib/cars.ts");
const { splitModels } = await src("lib/product-split.ts");
const { twinIdsOf } = await src("lib/product-twins.ts");
const { splitProductAction } = await src("app/admin/twin-actions.ts");

for (const plan of PLANS) {
  const product = getProductRaw(plan.id);
  if (!product) {
    console.log(`нет товара ${plan.id}`);
    continue;
  }
  if (twinIdsOf(plan.id).length) {
    console.log(`${plan.id}: уже разделён, пропускаю`);
    continue;
  }
  const models = splitModels(product, getProductCars(plan.id));
  const keys = Object.keys(plan.models);
  const missing = models.filter((model) => !keys.includes(model.key)).map((model) => model.key);
  if (missing.length || models.length !== keys.length) {
    console.log(`${plan.id}: модели не совпадают (${models.map((model) => model.key).join(", ")})`);
    continue;
  }
  console.log(`\n${product.title}`);
  for (const key of keys) console.log(`  ${key} → ${plan.models[key].title}  /product/${plan.models[key].slug ?? product.slug}/`);
  if (!apply) continue;

  const prepared = { ...product, optionGroups: withSupplierCodes(product, plan.supplier) };
  const saved = saveProduct(prepared, plan.id);
  if (!saved.ok) throw new Error(saved.problems.join("; "));

  const result = await splitProductAction(
    plan.id,
    keys.map((key) => ({ key, title: plan.models[key].title, slug: plan.models[key].slug ?? product.slug })),
  );
  if (!result.ok) throw new Error(`${plan.id}: ${result.problems.join("; ")}`);

  for (const key of keys) {
    const text = plan.models[key];
    const id = text.slug ?? plan.id;
    const current = getProductRaw(id);
    const images =
      key === "volvo/xc70" ? current.images : current.images.filter((image) => !image.includes(XC70_ONLY_PHOTO));
    const next = {
      ...current,
      images,
      description: description(text),
      seoTitle: text.seoTitle,
      seoDescription: undefined,
      faq: [text.extraFaq, faqSide(text.name), faqInstall(text.name), faqWhy(text.name)],
      specs: specsFor(current, text),
    };
    const done = saveProduct(next, id);
    if (!done.ok) throw new Error(`${id}: ${done.problems.join("; ")}`);
    console.log(`  ✓ ${id} — фото: ${images.length}`);
  }
}

if (apply) {
  const keyFile = path.join(ROOT, "var", "cron-key");
  if (fs.existsSync(keyFile)) {
    try {
      const response = await fetch(`http://localhost:${port}/api/cron/revalidate/`, {
        method: "POST",
        headers: { "x-cron-key": fs.readFileSync(keyFile, "utf8").trim() },
      });
      console.log(`\nСброс кеша страниц: ${response.status}`);
    } catch (error) {
      console.log(`\nСброс кеша страниц не удался: ${error.message}`);
    }
  }
} else {
  console.log("\nПробный прогон. Записать: --apply");
}
