#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const API = "https://api.topvisor.com/v2/json";
const DAY_MS = 24 * 60 * 60 * 1000;
const GROUPS = [
  ["стёкла", /стекл/i],
  ["рамки", /рамк/i],
  ["би-LED", /би ?лед|bi ?led|билед/i],
  ["световоды", /световод/i],
];

function arg(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

const day = (time) => new Date(time).toISOString().slice(0, 10);
const MINSK_OFFSET_MS = 3 * 60 * 60 * 1000;
const to = arg("to", day(Date.now() + MINSK_OFFSET_MS));
const from = arg("from", day(Date.parse(to) - 35 * DAY_MS));
const base = arg("base", null);
const filter = arg("filter", null);
const competitorSite = arg("competitor", null);

const [userId, key] = fs
  .readFileSync(arg("credentials", path.join(ROOT, "var", "topvisor.txt")), "utf8")
  .trim()
  .split(/\s+/);

async function call(method, body) {
  const response = await fetch(`${API}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "User-Id": userId, Authorization: `bearer ${key}` },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(60000),
  });
  const json = await response.json();
  if (json.errors?.length) throw new Error(json.errors.map((error) => error.string).join("; "));
  return json.result;
}

const projects = await call("get/projects_2/projects", {
  show_searchers_and_regions: 1,
  fields: ["id", "name", "site"],
});
const project = projects.find((entry) => /(^|\.)vdf\.by\/?$/i.test(entry.site.replace(/^https?:\/\//, "")));
if (!project) throw new Error(`нет проекта vdf.by среди: ${projects.map((entry) => entry.site).join(", ")}`);

const regions = project.searchers.flatMap((searcher) =>
  searcher.regions.map((region) => ({
    index: Number(region.index),
    label: `${searcher.name === "Yandex" ? "Яндекс" : searcher.name} · ${region.name}`,
  })),
);

const competitors = competitorSite
  ? await call("get/projects_2/competitors", { project_id: project.id, fields: ["id", "site"] })
  : [];
const competitor = competitors.find((entry) => entry.site === competitorSite);
if (competitorSite && !competitor) throw new Error(`нет конкурента ${competitorSite} в проекте ${project.name}`);

const history = await call("get/positions_2/history", {
  project_id: project.id,
  regions_indexes: regions.map((region) => region.index),
  date1: from,
  date2: to,
  show_exists_dates: 1,
  positions_fields: ["position", "relevant_url"],
  ...(competitor ? { competitors_ids: [project.id, competitor.id] } : {}),
});

const keywords = history.keywords ?? [];
const cell = (keyword, date, region) => keyword.positionsData?.[`${date}:${project.id}:${region.index}`];
const position = (keyword, date, region, owner = project.id) => {
  const value = Number(keyword.positionsData?.[`${date}:${owner}:${region.index}`]?.position);
  return value > 0 ? value : null;
};

for (const region of regions) {
  const dates = (history.existsDates ?? []).filter((date) =>
    keywords.some((keyword) => cell(keyword, date, region)),
  );
  if (!dates.length) {
    console.log(`\n## ${region.label}: проверок за ${from} — ${to} нет`);
    continue;
  }
  console.log(`\n## ${region.label}, проект ${project.name} (${project.id}), фраз ${keywords.length}`);
  console.log("\n| Дата | Топ-10 | Топ-30 | " + GROUPS.map(([name]) => `${name}, топ-10`).join(" | ") + " |");
  console.log("|---|---|---|" + GROUPS.map(() => "---|").join(""));
  for (const date of dates) {
    const top = (limit, list = keywords) =>
      list.filter((keyword) => (position(keyword, date, region) ?? Infinity) <= limit).length;
    const groups = GROUPS.map(([, pattern]) => {
      const list = keywords.filter((keyword) => pattern.test(keyword.name));
      return `${top(10, list)} из ${list.length}`;
    });
    console.log(`| ${date} | ${top(10)} | ${top(30)} | ${groups.join(" | ")} |`);
  }

  const last = dates.at(-1);
  const first = (base && dates.find((date) => date >= base)) ?? dates[0];
  const pattern = filter ? new RegExp(filter, "i") : null;
  console.log(`\nФразы ${first} → ${last}${pattern ? `, фильтр /${filter}/` : ""}:\n`);
  const rival = competitor ? ` ${competitor.site} |` : "";
  console.log(`| Фраза | Было | Стало | Страница |${rival}`);
  console.log(`|---|---|---|---|${competitor ? "---|" : ""}`);
  for (const keyword of keywords) {
    if (pattern && !pattern.test(keyword.name)) continue;
    const before = position(keyword, first, region);
    const after = position(keyword, last, region);
    const url = (cell(keyword, last, region)?.relevant_url ?? "").replace(/^https?:\/\/[^/]+/, "");
    const rivalPosition = competitor ? ` ${position(keyword, last, region, competitor.id) ?? "—"} |` : "";
    console.log(`| ${keyword.name} | ${before ?? "—"} | ${after ?? "—"} | ${url} |${rivalPosition}`);
  }
}
