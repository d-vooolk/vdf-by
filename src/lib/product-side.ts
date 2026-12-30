interface Spec {
  name: string;
  value: string;
}

const START = "(?<![\\p{L}\\d])";
const END = "(?![\\p{L}\\d])";
const ENDING = "(?:ый|ая|ое|ые|ого|ой|ому|ую|ым|ых|ыми|ом)";
const SIDE = `(?:(?:лев|прав)${ENDING}|лев\\.|прав\\.|left|right|lh|rh)`;
const JOIN = "(?:\\s*[/+,&]\\s*|\\s+(?:и|или|and|or)\\s+|\\s*[-–—]\\s*)";
const SIDES = `(?:лев\\.?\\s*/\\s*прав\\.?|прав\\.?\\s*/\\s*лев\\.?|л\\s*/\\s*п|п\\s*/\\s*л|[lл]\\s*[/+]\\s*[rр]|r\\s*[/+]\\s*l|${SIDE}(?:${JOIN}${SIDE})*)`;
const NOUN = "(?:сторон(?:а|ы|у|е|ой|ам|ами|ах)?|side)";

const BRACKETED_LETTER = /[([]\s*[lr]\s*[)\]]/giu;
const NOUN_FIRST = new RegExp(`${START}${NOUN}\\s*[:–—-]?\\s*${SIDES}(?![\\p{L}\\d])`, "giu");
const SIDE_FIRST = new RegExp(
  `${START}(?:(с|на|для|по|от)\\s+)?${SIDES}${END}(\\s+${NOUN}${END})?(\\s+(?:рул|движени)\\p{L}*)?`,
  "giu",
);
const SIDE_VALUE = /лев|прав|пара|обе|left|right|^[lr]$|^[lr]h$|^л$|^п$/iu;

function tidy(line: string): string {
  return line
    .replace(/[([]\s*[,;/+–—-]*\s*[)\]]/g, " ")
    .replace(/([([])\s*[,;/+–—-]+\s*/g, "$1")
    .replace(/\s*[,;/+–—-]+\s*([)\]])/g, "$1")
    .replace(/\s+([,.;:!?)\]])/g, "$1")
    .replace(/([,;])(?:\s*[,;])+/g, "$1")
    .replace(/\s[–—-](?:\s+[–—-])+\s/g, " — ")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/^[\s,;:/+–—-]+/, "")
    .replace(/[\s,;:/+–—-]+$/, "");
}

function stripLine(line: string): string {
  const stripped = line
    .replace(BRACKETED_LETTER, " ")
    .replace(NOUN_FIRST, " ")
    .replace(
      SIDE_FIRST,
      (found: string, preposition?: string, noun?: string, steering?: string) => {
        if (steering) return found;
        return preposition && !noun ? `${preposition} ` : " ";
      },
    );
  if (stripped === line) return line;
  const clean = tidy(stripped);
  return /^\p{Lu}/u.test(line.trim()) ? clean.charAt(0).toUpperCase() + clean.slice(1) : clean;
}

export function withoutSide(text: string): string {
  return text.split("\n").map(stripLine).join("\n");
}

export function titleWithoutSide(title: string): string {
  return withoutSide(title).replace(/\s+(?:с|на|для|по|от)$/iu, "") || title;
}

export function specsWithoutSide(specs: Spec[]): Spec[] {
  return specs.flatMap((spec) => {
    if (/^сторон/iu.test(spec.name.trim()) && SIDE_VALUE.test(spec.value.trim())) return [];
    const value = withoutSide(spec.value).trim();
    const name = withoutSide(spec.name).trim();
    return name && value ? [{ name, value }] : [];
  });
}

export function optionsWithoutSide(options: string[]): string[] {
  return options.filter((option) => !/^\s*сторона\s*:/iu.test(option));
}
