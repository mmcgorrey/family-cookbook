import test from "node:test";
import assert from "node:assert/strict";
import {
  parseQty, normalizeAmount, formatAmount, normalizeIngredient, normalizeRecipe,
  addAmounts, createTotal, addToTotal, formatTotal,
  parseIngredientLine, ingredientToLine, parseIngredientsText,
} from "./amounts.js";

test("parseQty handles every shape found in the live data", () => {
  assert.equal(parseQty("12"), 12);
  assert.equal(parseQty("0.25"), 0.25);
  assert.equal(parseQty(".5"), 0.5);
  assert.equal(parseQty("1/2"), 0.5);
  assert.equal(parseQty("3/4"), 0.75);
  assert.equal(parseQty("1 1/4"), 1.25);
  assert.equal(parseQty("½"), 0.5);
  assert.equal(parseQty("1½"), 1.5);
  assert.equal(parseQty(3), 3);
  assert.equal(parseQty("to taste"), null);
  assert.equal(parseQty("2-3"), null);
  assert.equal(parseQty("0.50.5"), null);
  assert.equal(parseQty("1/0"), null);
  assert.equal(parseQty(""), null);
});

test("normalizeAmount returns number, range/text string, or null", () => {
  assert.equal(normalizeAmount("2"), 2);
  assert.equal(normalizeAmount("1/3"), 1 / 3);
  assert.equal(normalizeAmount(""), null);
  assert.equal(normalizeAmount("  "), null);
  assert.equal(normalizeAmount(0), null);
  assert.equal(normalizeAmount("0"), null);
  assert.equal(normalizeAmount(null), null);
  assert.equal(normalizeAmount(undefined), null);
  assert.equal(normalizeAmount(NaN), null);
  assert.equal(normalizeAmount("2-3"), "2-3");
  assert.equal(normalizeAmount("7–9"), "7-9");
  assert.equal(normalizeAmount("2.5-3"), "2.5-3");
  assert.equal(normalizeAmount("1 to 2"), "1-2");
  assert.equal(normalizeAmount("to taste"), "to taste");
  assert.equal(normalizeAmount("1-2 breasts or 3-4"), "1-2 breasts or 3-4");
});

test("formatAmount never produces NaN and scales correctly", () => {
  assert.equal(formatAmount("1/2", 1), "0.5");
  assert.equal(formatAmount("1/2", 2), "1");
  assert.equal(formatAmount(1.25, 2), "2.5");
  assert.equal(formatAmount("1/3", 1), "0.33");
  assert.equal(formatAmount("2-3", 2), "4–6");
  assert.equal(formatAmount("to taste", 3), "to taste");
  assert.equal(formatAmount("", 2), "");
  assert.equal(formatAmount(null, 2), "");
  assert.equal(formatAmount("1/2", NaN), "0.5");
  for (const raw of ["12", "", "1/4", "0.50.5", "7–9", "to taste", "1 1/4", 0, 3, null, undefined, "2-3"]) {
    for (const f of [0.5, 1, 2, 8 / 3]) {
      assert.ok(!/NaN|undefined|null/.test(formatAmount(raw, f)), `${raw} x ${f}`);
    }
  }
});

test("normalizeIngredient and normalizeRecipe tolerate messy imports", () => {
  assert.deepEqual(normalizeIngredient({ name: " salt ", amount: "", unit: "to taste" }), { name: "salt", amount: null, unit: "to taste" });
  assert.deepEqual(normalizeIngredient({ name: "flour", amount: "2", unit: "cups" }), { name: "flour", amount: 2, unit: "cups" });
  const r = normalizeRecipe({ id: "x", title: "T", servings: "0", ingredients: [{ name: "a", amount: "1/2" }] });
  assert.equal(r.servings, 4);
  assert.deepEqual(r.tags, []);
  assert.deepEqual(r.steps, []);
  assert.equal(r.ingredients[0].amount, 0.5);
  assert.equal(r.ingredients[0].unit, "");
  assert.equal(r.cookCount, 0);
});

test("addAmounts fixes the merge bug that produced 0.50.5", () => {
  assert.equal(addAmounts("0.5", "0.5"), 1);
  assert.equal(addAmounts("1/4", 0.25), 0.5);
  assert.equal(addAmounts("", "2"), 2);
  assert.equal(addAmounts("2", null), 2);
  assert.equal(addAmounts("to taste", "to taste"), "to taste");
  assert.equal(addAmounts("2-3", 1), "2–3 + 1");
});

test("shopping totals sum numbers and keep text alongside", () => {
  const t = createTotal();
  addToTotal(t, "1/2", 2);
  addToTotal(t, 1.5, 1);
  assert.equal(formatTotal(t), "2.5");
  addToTotal(t, "to taste", 2);
  addToTotal(t, "to taste", 1);
  assert.equal(formatTotal(t), "2.5 + to taste");
  const r = createTotal();
  addToTotal(r, "2-3", 2);
  assert.equal(formatTotal(r), "4–6");
  const e = createTotal();
  addToTotal(e, "", 2);
  assert.equal(formatTotal(e), "");
});

test("parseIngredientLine reads the manual form", () => {
  assert.deepEqual(parseIngredientLine("2 cups all-purpose flour"), { name: "all-purpose flour", amount: 2, unit: "cups" });
  assert.deepEqual(parseIngredientLine("1/2 tsp salt"), { name: "salt", amount: 0.5, unit: "tsp" });
  assert.deepEqual(parseIngredientLine("1 1/2 lb chicken thighs"), { name: "chicken thighs", amount: 1.5, unit: "lb" });
  assert.deepEqual(parseIngredientLine("3 large eggs"), { name: "large eggs", amount: 3, unit: "" });
  assert.deepEqual(parseIngredientLine("2-3 cloves garlic"), { name: "garlic", amount: "2-3", unit: "cloves" });
  assert.deepEqual(parseIngredientLine("salt and pepper to taste"), { name: "salt and pepper to taste", amount: null, unit: "" });
  assert.deepEqual(parseIngredientLine("2 eggs"), { name: "eggs", amount: 2, unit: "" });
  assert.deepEqual(parseIngredientLine("1 can"), { name: "can", amount: 1, unit: "" });
  assert.equal(parseIngredientLine("   "), null);
});

test("editing a recipe keeps untouched ingredients exactly as they were", () => {
  const existing = [
    { name: "boneless skinless chicken breasts", amount: "1.25", unit: "pounds" },
    { name: "English cucumber, seeded and diced", amount: "1/2", unit: "" },
    { name: "kosher salt", amount: "", unit: "to taste" },
    { name: "garlic", amount: "2-3", unit: "large cloves" },
  ];
  const text = existing.map(ingredientToLine).join("\n");
  assert.equal(text, "1.25 pounds boneless skinless chicken breasts\n0.5 English cucumber, seeded and diced\nto taste kosher salt\n2–3 large cloves garlic");
  const back = parseIngredientsText(text, existing);
  assert.deepEqual(back, existing.map(normalizeIngredient));
  const edited = parseIngredientsText(text + "\n1 cup feta", existing);
  assert.equal(edited.length, 5);
  assert.deepEqual(edited[4], { name: "feta", amount: 1, unit: "cup" });
});
