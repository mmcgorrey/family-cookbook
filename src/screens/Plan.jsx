import { useMemo, useState } from "react";
import { Icon } from "../icons";
import { linkProps } from "../router";
import { DAYS, ConfirmButton, todayName } from "../ui";
import { PickRecipes } from "../sheets/Pickers";

export default function Plan({ recipes, mealPlan, onChange, onAddWeekToList }) {
  const [addingDay, setAddingDay] = useState(null);
  const byId = useMemo(() => new Map(recipes.map((r) => [r.id, r])), [recipes]);
  const today = todayName();
  const plannedIds = [...new Set(DAYS.flatMap((d) => mealPlan[d] || []))].filter((id) => byId.has(id));

  const add = (day, ids) => onChange((p) => ({ ...p, [day]: [...new Set([...(p[day] || []), ...ids])] }));
  const remove = (day, id) => onChange((p) => ({ ...p, [day]: (p[day] || []).filter((x) => x !== id) }));

  return (
    <div className="screen">
      <div className="top">
        <h1 className="h1">Plan</h1>
        {plannedIds.length > 0 && <ConfirmButton confirmLabel="Yes, clear it" onConfirm={() => onChange(() => ({}))}>Clear week</ConfirmButton>}
      </div>

      <div className="card">
        {DAYS.map((day) => {
          const dayRecipes = (mealPlan[day] || []).map((id) => byId.get(id)).filter(Boolean);
          const isToday = day === today;
          return (
            <div key={day} className="day-row" style={{ alignItems: "flex-start" }}>
              <span className={"day" + (isToday ? " on" : "")} style={{ paddingTop: 13 }}>{day.slice(0, 3).toUpperCase()}</span>
              <div className="stack" style={{ gap: 0 }}>
                {dayRecipes.length === 0 && (
                  <span className={isToday ? "" : "muted"} style={{ minHeight: 44, display: "flex", alignItems: "center", fontSize: 14, fontWeight: isToday ? 600 : 400, color: isToday ? "var(--accent)" : undefined }}>
                    {isToday ? "Today" : "Nothing planned"}
                  </span>
                )}
                {dayRecipes.map((r) => (
                  <div key={r.id} className="row" style={{ minHeight: 44 }}>
                    <a style={{ flex: 1, minWidth: 0, padding: "6px 0", color: "var(--text)", fontSize: 15, fontWeight: 500, lineHeight: 1.3 }} {...linkProps(`/recipe/${encodeURIComponent(r.id)}`)}>{r.title}</a>
                    <button type="button" className="icon-btn bare" aria-label={`Remove ${r.title} from ${day}`} onClick={() => remove(day, r.id)}><Icon name="x" size={16} /></button>
                  </div>
                ))}
              </div>
              <button type="button" className="link-btn" aria-label={`Add a recipe to ${day}`} onClick={() => setAddingDay(day)}>+ Add</button>
            </div>
          );
        })}
      </div>

      <button type="button" className="btn primary wide" disabled={plannedIds.length === 0} onClick={() => onAddWeekToList(plannedIds)}>
        Add this week to the shopping list
      </button>

      {addingDay && (
        <PickRecipes title={`Add to ${addingDay}`} recipes={recipes} exclude={mealPlan[addingDay] || []}
          onClose={() => setAddingDay(null)} onPick={(ids) => { add(addingDay, ids); setAddingDay(null); }} />
      )}
    </div>
  );
}
