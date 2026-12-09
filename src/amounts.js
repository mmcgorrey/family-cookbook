// Ingredient amount handling.
//
// Imported recipes arrive with amounts in every shape: 2, "2", "1/2", "1 1/4",
// "½", "2-3", "to taste", "". Doing math on those directly is what produced
// "NaN cup" in the recipe view and the shopping list. Everything that reads or
// writes an amount goes through this file instead.
//
// A normalized amount is one of:
//   number  - a plain quantity that scales with servings
//   string  - a range like "2-3" (both ends scale) or free text like "to taste"
//   null    - no amount given

const UNICODE_FRACTIONS = {
  "½": 1 / 2, "⅓": 1 / 3, "⅔": 2 / 3, "¼": 1 / 4, "¾": 3 / 4,
  "⅕": 1 / 5, "⅖": 2 / 5, "⅗": 3 / 5, "⅘": 4 / 5, "⅙": 1 / 6, "⅚": 5 / 6,
  "⅛": 1 / 8, "⅜": 3 / 8, "⅝": 5 / 8, "⅞": 7 / 8,
};
const UF = Object.keys(UNICODE_FRACTIONS).join("");

// One quantity: "2", "0.5", ".5", "1/2", "1 1/4", "½", "1½"
const QTY = `(?:\\d+\\s+\\d+\\s*/\\s*\\d+|\\d+\\s*/\\s*\\d+|\\d+\\s*[${UF}]|[${UF}]|\\d*\\.\\d+|\\d+)`;
const QTY_RE = new RegExp(`^${QTY}$`);
const RANGE_RE = new RegExp(`^(${QTY})\\s*(?:-|–|—|to)\\s*(${QTY})$`, "i");
const LINE_RE = new RegExp(`^(${QTY}(?:\\s*(?:-|–|—)\\s*${QTY})?)(?:\\s+(.*))?$`);

const round2 = (n) => Math.round(n * 100) / 100;

/** Parse a single quantity string into a number, or null if it isn't one. */
export function parseQty(input) {
  if (typeof input === "number") return Number.isFinite(input) ? input : null;
  if (typeof input !== "string") return null;
  const s = input.trim();
  if (!s || !QTY_RE.test(s)) return null;

  let m;
  if ((m = s.match(/^(\d+)\s+(\d+)\s*\/\s*(\d+)$/))) {
    return +m[3] ? +m[1] + +m[2] / +m[3] : null;
  }
  if ((m = s.match(/^(\d+)\s*\/\s*(\d+)$/))) {
    return +m[2] ? +m[1] / +m[2] : null;
  }
  const last = s[s.length - 1];
  if (last in UNICODE_FRACTIONS) {
    const whole = s.slice(0, -1).trim();
    return (whole ? +whole : 0) + UNICODE_FRACTIONS[last];
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Turn whatever was stored or imported into number | string | null. */
export function normalizeAmount(raw) {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === "number") return Number.isFinite(raw) && raw > 0 ? raw : null;
  if (typeof raw !== "string") return null;
  const s = raw.trim();
  if (!s) return null;

  const single = parseQty(s);
  if (single !== null) return single > 0 ? single : null;

  const range = s.match(RANGE_RE);
  if (range) {
    const lo = parseQty(range[1]);
    const hi = parseQty(range[2]);
    if (lo !== null && hi !== null) return `${fmt(lo)}-${fmt(hi)}`;
  }
  return s; // free text: "to taste", "a pinch", "1-2 breasts or 3-4"
}

function fmt(n) {
  return String(round2(n));
}

/** Display an amount scaled by `factor` (target servings / recipe servings). */
export function formatAmount(amount, factor = 1) {
  const a = normalizeAmount(amount);
  if (a === null) return "";
  const f = Number.isFinite(factor) && factor > 0 ? factor : 1;
  if (typeof a === "number") return fmt(a * f);
  const range = a.match(RANGE_RE);
  if (range) {
    const lo = parseQty(range[1]);
    const hi = parseQty(range[2]);
    if (lo !== null && hi !== null) return `${fmt(lo * f)}–${fmt(hi * f)}`;
  }
  return a;
}

export function normalizeIngredient(ing) {
  const src = ing && typeof ing === "object" ? ing : { name: ing };
  return {
    name: String(src.name ?? "").trim(),
    amount: normalizeAmount(src.amount),
    unit: String(src.unit ?? "").trim(),
  };
}

const asArray = (v) => (Array.isArray(v) ? v : []);

/** Make a recipe safe to render no matter how it was imported. */
export function normalizeRecipe(r) {
  const servings = Number(r.servings);
  return {
    ...r,
    title: String(r.title ?? "Untitled"),
    description: String(r.description ?? ""),
    tags: asArray(r.tags),
    ingredients: asArray(r.ingredients).map(normalizeIngredient),
    steps: asArray(r.steps).map(String),
    sides: asArray(r.sides).map(String),
    drinks: asArray(r.drinks).map(String),
    servings: Number.isFinite(servings) && servings > 0 ? servings : 4,
    cookCount: Number(r.cookCount) || 0,
    notes: r.notes ?? "",
  };
}

/** Add two normalized amounts for the same ingredient and unit. */
export function addAmounts(a, b) {
  const x = normalizeAmount(a);
  const y = normalizeAmount(b);
  if (x === null) return y;
  if (y === null) return x;
  if (typeof x === "number" && typeof y === "number") return round2(x + y);
  return x === y ? x : `${formatAmount(x)} + ${formatAmount(y)}`;
}

/**
 * Running total for one shopping list line. Numbers are summed; ranges and
 * free text ("to taste") are kept alongside instead of poisoning the sum.
 */
export function createTotal() {
  return { sum: 0, extras: [] };
}
export function addToTotal(total, amount, factor = 1) {
  const a = normalizeAmount(amount);
  if (a === null) return total;
  if (typeof a === "number") total.sum += a * factor;
  else {
    const text = formatAmount(a, factor);
    if (!total.extras.includes(text)) total.extras.push(text);
  }
  return total;
}
export function formatTotal(total) {
  const parts = [];
  if (total.sum > 0) parts.push(fmt(total.sum));
  parts.push(...total.extras);
  return parts.join(" + ");
}

const KNOWN_UNITS = new Set([
  "cup", "cups", "c", "tablespoon", "tablespoons", "tbsp", "tbsps", "tbs", "teaspoon", "teaspoons", "tsp", "tsps",
  "ounce", "ounces", "oz", "pound", "pounds", "lb", "lbs", "gram", "grams", "g", "kilogram", "kilograms", "kg",
  "milliliter", "milliliters", "ml", "liter", "liters", "l", "quart", "quarts", "qt", "pint", "pints", "pt",
  "gallon", "gallons", "gal", "clove", "cloves", "can", "cans", "jar", "jars", "bottle", "bottles",
  "package", "packages", "pkg", "packet", "packets", "bag", "bags", "box", "boxes", "stick", "sticks",
  "slice", "slices", "piece", "pieces", "pinch", "pinches", "dash", "dashes", "bunch", "bunches",
  "head", "heads", "sprig", "sprigs", "stalk", "stalks", "ear", "ears", "fillet", "fillets", "inch", "inches",
]);

/** "1 1/2 cups flour" -> { amount: 1.5, unit: "cups", name: "flour" } */
export function parseIngredientLine(line) {
  const text = String(line ?? "").trim();
  if (!text) return null;
  const m = text.match(LINE_RE);
  if (!m || !m[2]) return { name: text, amount: null, unit: "" };
  const amount = normalizeAmount(m[1]);
  const rest = m[2].trim();
  const space = rest.search(/\s/);
  const firstWord = space === -1 ? rest : rest.slice(0, space);
  const remainder = space === -1 ? "" : rest.slice(space).trim();
  if (remainder && KNOWN_UNITS.has(firstWord.toLowerCase().replace(/\.$/, ""))) {
    return { name: remainder, amount, unit: firstWord };
  }
  return { name: rest, amount, unit: "" };
}

/** The reverse of parseIngredientLine, used to fill the edit form. */
export function ingredientToLine(ing) {
  const i = normalizeIngredient(ing);
  return [formatAmount(i.amount), i.unit, i.name].filter(Boolean).join(" ");
}

/**
 * Turn the edit form's textarea back into ingredients. Lines the user did not
 * touch keep their original ingredient, so editing a title never reshuffles
 * amounts and units.
 */
export function parseIngredientsText(text, existing = []) {
  const originals = new Map();
  asArray(existing).forEach((ing) => {
    const key = ingredientToLine(ing);
    if (!originals.has(key)) originals.set(key, normalizeIngredient(ing));
  });
  return String(text ?? "")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => originals.get(l) || parseIngredientLine(l))
    .filter(Boolean);
}

// ─── Kitchen display ───
// Cooks read "1 ¼ cup", not "1.25 cup". These are display-only; stored
// amounts stay plain numbers.

const KITCHEN_FRACTIONS = [
  [1 / 8, "⅛"], [1 / 4, "¼"], [1 / 3, "⅓"], [3 / 8, "⅜"], [1 / 2, "½"],
  [5 / 8, "⅝"], [2 / 3, "⅔"], [3 / 4, "¾"], [7 / 8, "⅞"],
];

export function kitchenNumber(n) {
  if (!Number.isFinite(n) || n <= 0) return "";
  const whole = Math.floor(n + 1e-9);
  const frac = n - whole;
  if (frac < 0.02) return String(whole);
  if (frac > 0.98) return String(whole + 1);
  for (const [value, glyph] of KITCHEN_FRACTIONS) {
    if (Math.abs(frac - value) < 0.02) return whole ? `${whole} ${glyph}` : glyph;
  }
  return fmt(n);
}

/** Like formatAmount, but with kitchen fractions. */
export function kitchenAmount(amount, factor = 1) {
  const a = normalizeAmount(amount);
  if (a === null) return "";
  const f = Number.isFinite(factor) && factor > 0 ? factor : 1;
  if (typeof a === "number") return kitchenNumber(a * f);
  const range = a.match(RANGE_RE);
  if (range) {
    const lo = parseQty(range[1]);
    const hi = parseQty(range[2]);
    if (lo !== null && hi !== null) return `${kitchenNumber(lo * f)}–${kitchenNumber(hi * f)}`;
  }
  return a;
}

export function kitchenTotal(total) {
  const parts = [];
  if (total.sum > 0) parts.push(kitchenNumber(total.sum));
  parts.push(...total.extras);
  return parts.join(" + ");
}

const UNIT_ABBREVIATIONS = {
  tablespoon: "tbsp", tablespoons: "tbsp", teaspoon: "tsp", teaspoons: "tsp",
  pound: "lb", pounds: "lb", ounce: "oz", ounces: "oz",
};
export function shortUnit(unit) {
  const u = String(unit ?? "").trim();
  return UNIT_ABBREVIATIONS[u.toLowerCase()] || u;
}

/** "20 minutes" + "1 hr 15 min" -> minutes, or null when it can't be read. */
export function parseMinutes(text) {
  const s = String(text ?? "").toLowerCase();
  if (!s.trim()) return null;
  let total = 0;
  let found = false;
  const h = s.match(/(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hour|hours)\b/);
  const m = s.match(/(\d+(?:\.\d+)?)\s*(?:m|min|mins|minute|minutes)\b/);
  if (h) { total += parseFloat(h[1]) * 60; found = true; }
  if (m) { total += parseFloat(m[1]); found = true; }
  return found ? Math.round(total) : null;
}
export function formatMinutes(mins) {
  if (!Number.isFinite(mins) || mins <= 0) return "";
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m ? `${h} hr ${m} min` : `${h} hr`;
}
export function totalTime(recipe) {
  const prep = parseMinutes(recipe.prepTime);
  const cook = parseMinutes(recipe.cookTime);
  if (prep === null && cook === null) return "";
  return formatMinutes((prep || 0) + (cook || 0));
}
