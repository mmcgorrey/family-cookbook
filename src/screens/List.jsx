import { useEffect, useMemo, useState } from "react";
import { Icon } from "../icons";
import { addToTotal, createTotal, kitchenTotal, shortUnit } from "../amounts";
import { ConfirmButton, Empty } from "../ui";
import { loadChecks, storeChecks } from "../db";

export default function List({ recipes, items, household, onRemove, onClear }) {
  const [checked, setChecked] = useState(() => loadChecks(household));
  useEffect(() => { setChecked(loadChecks(household)); }, [household]);

  const byId = useMemo(() => new Map(recipes.map((r) => [r.id, r])), [recipes]);
  const inList = items.map((s) => ({ ...s, recipe: byId.get(s.id) })).filter((s) => s.recipe);

  const lines = useMemo(() => {
    const map = new Map();
    inList.forEach(({ recipe, servings }) => {
      const scale = (servings || recipe.servings) / recipe.servings;
      recipe.ingredients.forEach((ing) => {
        const key = `${ing.name.toLowerCase()}|${ing.unit.toLowerCase()}`;
        if (!map.has(key)) map.set(key, { key, name: ing.name, unit: ing.unit, total: createTotal(), from: [] });
        const line = map.get(key);
        addToTotal(line.total, ing.amount, scale);
        if (!line.from.includes(recipe.title)) line.from.push(recipe.title);
      });
    });
    return [...map.values()].map((l) => ({ ...l, amount: [kitchenTotal(l.total), shortUnit(l.unit)].filter(Boolean).join(" ") }));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recipes, items]);

  const toggle = (key) => setChecked((c) => {
    const next = { ...c, [key]: !c[key] };
    if (!next[key]) delete next[key];
    storeChecks(household, next);
    return next;
  });
  const clearAll = () => { storeChecks(household, {}); setChecked({}); onClear(); };

  const done = lines.filter((l) => checked[l.key]).length;
  const showFrom = inList.length > 1;

  return (
    <div className="screen">
      <div className="top">
        <h1 className="h1">List</h1>
        {inList.length > 0 && <ConfirmButton confirmLabel="Yes, clear it" onConfirm={clearAll}>Clear all</ConfirmButton>}
      </div>

      {inList.length === 0 ? (
        <Empty title="Your list is empty">Open a recipe and tap Add to list, or add a whole week from the Plan tab.</Empty>
      ) : (
        <>
          <div className="section">
            <h2 className="label">Recipes in this list</h2>
            <div className="chips">
              {inList.map(({ id, servings, recipe }) => (
                <span key={id} className="chip" style={{ paddingRight: 2, background: "var(--surface)", borderColor: "transparent", color: "var(--text)", maxWidth: "100%" }}>
                  <span className="clip">{recipe.title} · {servings || recipe.servings} servings</span>
                  <button type="button" className="icon-btn bare" style={{ width: 36, height: 36 }} aria-label={`Remove ${recipe.title} from the list`} onClick={() => onRemove(id)}>
                    <Icon name="x" size={16} stroke={2.2} />
                  </button>
                </span>
              ))}
            </div>
          </div>

          <div className="between muted" style={{ fontSize: 13 }}>
            <span>{done} of {lines.length} checked</span>
            <span className="saved"><Icon name="check" size={14} stroke={2.6} />Checks are saved</span>
          </div>

          <div style={{ marginTop: -6 }}>
            {lines.map((l) => (
              <label key={l.key} className={"check-row" + (checked[l.key] ? " done" : "")}>
                <input type="checkbox" checked={!!checked[l.key]} onChange={() => toggle(l.key)} />
                <span className="what">
                  {l.name}
                  {showFrom && <span className="from">{l.from.join(", ")}</span>}
                </span>
                {l.amount && <span className="amt">{l.amount}</span>}
              </label>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
