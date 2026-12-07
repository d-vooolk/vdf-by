import crypto from "node:crypto";

const LETTERS = "АБВГДЕКЛМНПРСТУФХЭЮЯ";
const LATIN_TWINS = { A: "А", B: "В", E: "Е", K: "К", M: "М", H: "Н", P: "Р", C: "С", T: "Т", X: "Х", Y: "У" };

export function randomOrderNumber() {
  const digits = String(crypto.randomInt(0, 10000)).padStart(4, "0");
  const letters = Array.from({ length: 2 }, () => LETTERS[crypto.randomInt(0, LETTERS.length)]).join("");
  return `${digits}${letters}`;
}

export function uniqueOrderNumber(db) {
  const taken = db.prepare("SELECT 1 FROM orders WHERE number = ?");
  for (;;) {
    const number = randomOrderNumber();
    if (!taken.get(number)) return number;
  }
}

export function normalizeOrderNumber(value) {
  return String(value)
    .toUpperCase()
    .replace(/[ABEKMHPCTXY]/g, (letter) => LATIN_TWINS[letter])
    .replace(/[^0-9А-ЯЁ]/g, "");
}
