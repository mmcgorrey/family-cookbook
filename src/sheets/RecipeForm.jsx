import { useState } from "react";
import { ingredientToLine, normalizeRecipe, parseIngredientsText } from "../amounts";
import { ConfirmButton, MEAL_TYPES, Sheet } from "../ui";
import { uid } from "../db";

/** Add a recipe by hand, or edit an existing one. */
export default function RecipeForm({ existing, allTags, onSave, onDelete, onClose }) {
  const isEdit = !!existing;
  const [form, setForm] = useState(() => ({
    title: existing?.title || "",
    description: existing?.description || "",
    mealType: existing?.mealType || "Main",
    tags: existing?.tags || [],
    servings: existing?.servings || 4,
    prepTime: existing?.prepTime || "",
    cookTime: existing?.cookTime || "",
    ingredientsText: (existing?.ingredients || []).map(ingredientToLine).join("\n"),
    stepsText: (existing?.steps || []).join("\n"),
    sidesText: (existing?.sides || []).join(", "),
    drinksText: (existing?.drinks || []).join(", "),
  }));
  const [customTag, setCustomTag] = useState("");
  const set = (k, v) => setForm((p) => ({ ...p, [k]: v }));
  const toggleTag = (t) => set("tags", form.tags.includes(t) ? form.tags.filter((x) => x !== t) : [...form.tags, t]);
  const tagChoices = [...new Set([...allTags, ...form.tags])];
  const commaList = (s) => s.split(",").map((x) => x.trim()).filter(Boolean);

  const save = () => {
    if (!form.title.trim()) return;
    onSave(normalizeRecipe({
      ...(existing || { cookCount: 0, lastCooked: null, notes: "", rating: 0, createdAt: Date.now(), source: "manual" }),
      id: existing?.id || uid(),
      title: form.title.trim(),
      description: form.description.trim(),
      mealType: form.mealType,
      tags: form.tags,
      servings: Number(form.servings) || 4,
      prepTime: form.prepTime.trim(),
      cookTime: form.cookTime.trim(),
      // Lines you did not touch keep their original ingredient exactly.
      ingredients: parseIngredientsText(form.ingredientsText, existing?.ingredients || []),
      steps: form.stepsText.split("\n").map((s) => s.trim()).filter(Boolean).map((s) => s.replace(/^\d+[.)]\s*/, "")),
      sides: commaList(form.sidesText),
      drinks: commaList(form.drinksText),
    }));
    onClose();
  };

  return (
    <Sheet title={isEdit ? "Edit recipe" : "Add a recipe"} onClose={onClose} footer={
      <button type="button" className="btn primary" disabled={!form.title.trim()} onClick={save}>
        {isEdit ? "Save changes" : "Save recipe"}
      </button>
    }>
      <label className="field"><span>Title</span>
        <input value={form.title} onChange={(e) => set("title", e.target.value)} placeholder="Cast iron ribeye" />
      </label>
      <label className="field"><span>Description</span>
        <textarea style={{ minHeight: 70 }} value={form.description} onChange={(e) => set("description", e.target.value)} placeholder="Short summary" />
      </label>
      <div className="field-grid">
        <label className="field"><span>Meal type</span>
          <select value={form.mealType} onChange={(e) => set("mealType", e.target.value)}>
            {MEAL_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </label>
        <label className="field"><span>Servings</span>
          <input type="number" inputMode="numeric" min="1" value={form.servings} onChange={(e) => set("servings", e.target.value)} />
        </label>
        <label className="field"><span>Prep time</span>
          <input value={form.prepTime} onChange={(e) => set("prepTime", e.target.value)} placeholder="15 min" />
        </label>
        <label className="field"><span>Cook time</span>
          <input value={form.cookTime} onChange={(e) => set("cookTime", e.target.value)} placeholder="45 min" />
        </label>
      </div>

      <div className="field"><span>Tags</span>
        <div className="chips">
          {tagChoices.map((t) => (
            <button key={t} type="button" aria-pressed={form.tags.includes(t)} className={"chip small" + (form.tags.includes(t) ? " on" : "")} onClick={() => toggleTag(t)}>{t}</button>
          ))}
        </div>
        <div className="row">
          <input className="input" aria-label="Custom tag" value={customTag} onChange={(e) => setCustomTag(e.target.value)} placeholder="Add your own tag" />
          <button type="button" className="btn small" onClick={() => { const t = customTag.trim(); if (t) { if (!form.tags.includes(t)) toggleTag(t); setCustomTag(""); } }}>Add</button>
        </div>
      </div>

      <label className="field"><span>Ingredients, one per line</span>
        <textarea style={{ minHeight: 150 }} value={form.ingredientsText} onChange={(e) => set("ingredientsText", e.target.value)}
          placeholder={"2 cups all-purpose flour\n1/2 tsp salt\n3 large eggs"} />
      </label>
      <label className="field"><span>Steps, one per line</span>
        <textarea style={{ minHeight: 150 }} value={form.stepsText} onChange={(e) => set("stepsText", e.target.value)}
          placeholder={"Preheat the oven to 350°F\nMix the dry ingredients"} />
      </label>
      <label className="field"><span>Side pairings, comma separated</span>
        <input value={form.sidesText} onChange={(e) => set("sidesText", e.target.value)} placeholder="Garlic bread, Caesar salad" />
      </label>
      <label className="field"><span>Drink pairings, comma separated</span>
        <input value={form.drinksText} onChange={(e) => set("drinksText", e.target.value)} placeholder="Cabernet, Old Fashioned" />
      </label>

      {isEdit && onDelete && (
        <div style={{ paddingTop: 6 }}>
          <ConfirmButton className="btn small danger wide" confirmLabel="Yes, delete this recipe" onConfirm={() => { onDelete(existing.id); onClose(); }}>
            Delete this recipe
          </ConfirmButton>
        </div>
      )}
    </Sheet>
  );
}
