import { useState } from "react";
import { addAmounts, normalizeIngredient, normalizeRecipe } from "../amounts";
import { Sheet } from "../ui";
import { uid } from "../db";

/** Paste recipe text or a link; Claude splits it into dishes you can save or merge. */
export default function Import({ onSave, onClose }) {
  const [input, setInput] = useState("");
  const [status, setStatus] = useState("idle"); // idle | loading | preview | error
  const [parsed, setParsed] = useState([]);
  const [selected, setSelected] = useState({});
  const [error, setError] = useState("");
  const count = Object.values(selected).filter(Boolean).length;

  const parse = async () => {
    if (!input.trim()) return;
    setStatus("loading");
    setError("");
    try {
      const response = await fetch("/api/parse-recipe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: input }),
      });
      const data = await response.json();
      if (!response.ok) { setError(data.error || "The import did not work. Try again."); setStatus("error"); return; }
      const list = Array.isArray(data) ? data : [data];
      setParsed(list);
      setSelected(Object.fromEntries(list.map((_, i) => [i, true])));
      setStatus("preview");
    } catch {
      setError("The import did not work. Try again, or add the recipe by hand.");
      setStatus("error");
    }
  };

  const merge = () => {
    const picked = parsed.filter((_, i) => selected[i]);
    if (picked.length < 2) return;
    const byKey = new Map();
    picked.forEach((r) => (r.ingredients || []).forEach((raw) => {
      const ing = normalizeIngredient(raw);
      const key = `${ing.name.toLowerCase()}|${ing.unit.toLowerCase()}`;
      if (byKey.has(key)) byKey.get(key).amount = addAmounts(byKey.get(key).amount, ing.amount);
      else byKey.set(key, ing);
    }));
    setParsed([{
      title: picked.map((r) => r.title).join(" + "),
      description: picked.map((r) => r.description).filter(Boolean).join(" "),
      mealType: picked[0].mealType || "Main",
      servings: picked[0].servings || 4,
      prepTime: picked[0].prepTime || "",
      cookTime: picked[0].cookTime || "",
      tags: [...new Set(picked.flatMap((r) => r.tags || []))],
      ingredients: [...byKey.values()],
      steps: picked.flatMap((r) => [`--- ${r.title} ---`, ...(r.steps || [])]),
      sides: [...new Set(picked.flatMap((r) => r.sides || []))],
      drinks: [...new Set(picked.flatMap((r) => r.drinks || []))],
    }]);
    setSelected({ 0: true });
  };

  const save = () => {
    const recipes = parsed.filter((_, i) => selected[i]).map((p) => normalizeRecipe({
      ...p, id: uid(), cookCount: 0, lastCooked: null, notes: "", rating: 0, createdAt: Date.now(), source: "import",
      mealType: p.mealType || "Main", prepTime: p.prepTime || "", cookTime: p.cookTime || "",
    }));
    onSave(recipes);
    onClose();
  };

  const footer = status === "preview" ? (
    <>
      {count >= 2 && <button type="button" className="btn" onClick={merge}>Merge {count} into 1</button>}
      <button type="button" className="btn primary" disabled={count === 0} onClick={save}>Save {count} dish{count === 1 ? "" : "es"}</button>
    </>
  ) : (
    <button type="button" className="btn primary" disabled={status === "loading" || !input.trim()} onClick={parse}>
      {status === "loading" ? "Reading the recipe..." : "Read recipe"}
    </button>
  );

  return (
    <Sheet title="Import a recipe" subtitle="Paste the recipe text or a link. Several dishes are split into separate cards." onClose={onClose} footer={footer}>
      <label className="field">
        <textarea aria-label="Recipe text or link" style={{ minHeight: 140 }} value={input} onChange={(e) => setInput(e.target.value)}
          placeholder="Paste recipe text or a web address here" />
      </label>
      {status === "error" && <p className="error" role="alert">{error}</p>}
      {status === "preview" && (
        <div className="section">
          <h3 className="label">Found {parsed.length} dish{parsed.length === 1 ? "" : "es"}</h3>
          {parsed.map((p, i) => (
            <label key={i} className="pick-row" style={{ alignItems: "flex-start", padding: "10px 4px" }}>
              <input type="checkbox" style={{ marginTop: 2 }} checked={!!selected[i]} onChange={() => setSelected((s) => ({ ...s, [i]: !s[i] }))} />
              <span className="stack">
                <span style={{ fontWeight: 600 }}>{p.title}</span>
                <span className="muted" style={{ fontSize: 13 }}>
                  {p.mealType || "Main"} · {(p.ingredients || []).length} ingredients · {(p.steps || []).length} steps
                </span>
              </span>
            </label>
          ))}
        </div>
      )}
    </Sheet>
  );
}
