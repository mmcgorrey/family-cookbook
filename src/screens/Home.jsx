import { memo, useDeferredValue, useEffect, useMemo, useState } from "react";
import { Icon } from "../icons";
import { linkProps } from "../router";
import { totalTime } from "../amounts";
import { DAYS, MEAL_TYPES, Segmented, Empty, todayName, typeClass } from "../ui";
import { logEvent } from "../db";

const TYPE_LABELS = { Main: "Mains", Side: "Sides", Appetizer: "Apps", Dessert: "Desserts", Drink: "Drinks" };
const SORTS = [
  ["alpha", "A to Z"], ["type", "By type"], ["newest", "Newest"], ["oldest", "Oldest"],
  ["mostCooked", "Most cooked"], ["lastCooked", "Last cooked"],
];

const RecipeRow = memo(function RecipeRow({ recipe }) {
  const sub = [recipe.mealType, totalTime(recipe), ...recipe.tags.slice(0, 2)].filter(Boolean).join(" · ");
  return (
    <a className="recipe-row" {...linkProps(`/recipe/${encodeURIComponent(recipe.id)}`)}>
      <span className={typeClass(recipe.mealType)} />
      <span className="stack">
        <span className="name clip">{recipe.title}</span>
        {sub && <span className="sub clip">{sub}</span>}
      </span>
    </a>
  );
});

export default function Home({ recipes, mealPlan, filters, setFilters, allTags, household, onSwitchHousehold }) {
  const { search, mealType, tags, sortBy } = filters;
  const [showTags, setShowTags] = useState(tags.length > 0);
  const set = (patch) => setFilters((f) => ({ ...f, ...patch }));
  const toggleTag = (t) => set({ tags: tags.includes(t) ? tags.filter((x) => x !== t) : [...tags, t] });

  const deferredSearch = useDeferredValue(search);
  const q = deferredSearch.trim().toLowerCase();

  const counts = useMemo(() => {
    const c = {};
    recipes.forEach((r) => { c[r.mealType] = (c[r.mealType] || 0) + 1; });
    return c;
  }, [recipes]);

  const filtered = useMemo(() => {
    const list = recipes.filter((r) => {
      const matchSearch = !q || r.title.toLowerCase().includes(q) || r.description.toLowerCase().includes(q)
        || r.ingredients.some((i) => i.name.toLowerCase().includes(q));
      const matchTags = tags.length === 0 || tags.every((t) => r.tags.includes(t));
      const matchType = !mealType || r.mealType === mealType;
      return matchSearch && matchTags && matchType;
    });
    const by = {
      alpha: (a, b) => a.title.localeCompare(b.title),
      type: (a, b) => a.title.localeCompare(b.title),
      newest: (a, b) => (b.createdAt || 0) - (a.createdAt || 0),
      oldest: (a, b) => (a.createdAt || 0) - (b.createdAt || 0),
      mostCooked: (a, b) => (b.cookCount || 0) - (a.cookCount || 0) || a.title.localeCompare(b.title),
      lastCooked: (a, b) => (b.lastCooked || 0) - (a.lastCooked || 0) || a.title.localeCompare(b.title),
    };
    return list.sort(by[sortBy] || by.alpha);
  }, [recipes, q, tags, mealType, sortBy]);

  // Log what people search for, once they pause typing.
  useEffect(() => {
    if (q.length < 2) return undefined;
    const t = setTimeout(() => logEvent("search", { term: q, results: filtered.length }), 1500);
    return () => clearTimeout(t);
  }, [q, filtered.length]);

  const today = todayName();
  const planned = DAYS.filter((d) => (mealPlan[d] || []).length > 0);
  const byId = useMemo(() => new Map(recipes.map((r) => [r.id, r])), [recipes]);
  const browsing = !q && tags.length === 0 && !mealType;

  const typeOptions = [
    { value: "", label: `All ${recipes.length}` },
    ...MEAL_TYPES.filter((t) => counts[t]).map((t) => ({ value: t, label: `${TYPE_LABELS[t]} ${counts[t]}` })),
  ];

  const groups = sortBy === "type"
    ? [...MEAL_TYPES, ""].map((t) => [t, filtered.filter((r) => (t ? r.mealType === t : !MEAL_TYPES.includes(r.mealType)))]).filter(([, g]) => g.length)
    : [["", filtered]];

  return (
    <div className="screen">
      <div className="top">
        <h1 className="h1">Recipes</h1>
        <label className="kitchen">
          <select aria-label="Kitchen" value={household} onChange={(e) => onSwitchHousehold(e.target.value)}>
            <option value="colorado">Colorado</option>
            <option value="georgia">Georgia</option>
          </select>
          <Icon name="down" size={14} stroke={2.2} />
        </label>
      </div>

      <label className="search">
        <Icon name="search" size={18} />
        <input type="search" inputMode="search" enterKeyHint="search" autoCapitalize="none" autoCorrect="off"
          aria-label="Search recipes or ingredients" placeholder="Search recipes or ingredients"
          value={search} onChange={(e) => set({ search: e.target.value })} />
        {search && <button type="button" className="icon-btn bare" aria-label="Clear search" onClick={() => set({ search: "" })}><Icon name="x" size={18} /></button>}
      </label>

      <Segmented label="Meal type" scroll options={typeOptions} value={mealType} onChange={(v) => set({ mealType: v })} />

      {browsing && planned.length > 0 && (
        <section className="card">
          <div className="card-head">
            <h2 className="label">This week</h2>
            <a className="link-btn" {...linkProps("/plan")} style={{ display: "inline-flex", alignItems: "center" }}>Plan</a>
          </div>
          {planned.flatMap((d) => (mealPlan[d] || []).map((id) => {
            const r = byId.get(id);
            if (!r) return null;
            return (
              <a key={d + id} className="day-row" {...linkProps(`/recipe/${encodeURIComponent(id)}`)}>
                <span className={"day" + (d === today ? " on" : "")}>{d.slice(0, 3).toUpperCase()}</span>
                <span className="clip">{r.title}</span>
              </a>
            );
          }))}
        </section>
      )}

      <div>
        <div className="between">
          <h2 className="label">{filtered.length} recipe{filtered.length === 1 ? "" : "s"}</h2>
          <div className="row">
            <button type="button" className={"pill" + (showTags || tags.length ? " on" : "")} aria-expanded={showTags} onClick={() => setShowTags((s) => !s)}>
              <Icon name="tag" size={14} />Tags{tags.length ? ` ${tags.length}` : ""}
            </button>
            <select className="sort" aria-label="Sort recipes" value={sortBy} onChange={(e) => set({ sortBy: e.target.value })}>
              {SORTS.map(([v, l]) => <option key={v} value={v}>Sort: {l}</option>)}
            </select>
          </div>
        </div>

        {showTags && (
          <div className="chips" style={{ padding: "8px 0 12px" }}>
            {allTags.map((t) => (
              <button key={t} type="button" aria-pressed={tags.includes(t)} className={"chip" + (tags.includes(t) ? " on" : "")} onClick={() => toggleTag(t)}>{t}</button>
            ))}
            {tags.length > 0 && <button type="button" className="chip" onClick={() => set({ tags: [] })}>Clear tags</button>}
          </div>
        )}

        {filtered.length === 0 ? (
          <Empty title="No recipes match">Try a different word, or clear the filters.</Empty>
        ) : groups.map(([type, group]) => (
          <div key={type || "all"}>
            {sortBy === "type" && <h3 className="group-head">{type ? TYPE_LABELS[type] : "Other"} · {group.length}</h3>}
            {group.map((r) => <RecipeRow key={r.id} recipe={r} />)}
          </div>
        ))}
      </div>
    </div>
  );
}
