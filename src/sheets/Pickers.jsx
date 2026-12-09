import { useState } from "react";
import { Icon } from "../icons";
import { DAYS, Sheet, todayName, typeClass } from "../ui";
import { uid } from "../db";

function RecipeChecklist({ recipes, selected, onToggle, exclude = [] }) {
  const [search, setSearch] = useState("");
  const q = search.trim().toLowerCase();
  const shown = recipes
    .filter((r) => !exclude.includes(r.id))
    .filter((r) => !q || r.title.toLowerCase().includes(q))
    .sort((a, b) => a.title.localeCompare(b.title));
  return (
    <>
      <label className="search" style={{ background: "var(--bg)" }}>
        <Icon name="search" size={18} />
        <input type="search" aria-label="Search recipes" placeholder="Search recipes" value={search} onChange={(e) => setSearch(e.target.value)} />
      </label>
      <div>
        {shown.length === 0 && <p className="muted" style={{ padding: "12px 0" }}>No recipes match.</p>}
        {shown.map((r) => (
          <label key={r.id} className="pick-row">
            <input type="checkbox" checked={selected.includes(r.id)} onChange={() => onToggle(r.id)} />
            <span className={typeClass(r.mealType)} />
            <span className="clip">{r.title}</span>
          </label>
        ))}
      </div>
    </>
  );
}

/** Pick one or more recipes, e.g. to add to a day of the plan. */
export function PickRecipes({ title, recipes, exclude, onPick, onClose }) {
  const [selected, setSelected] = useState([]);
  const toggle = (id) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  return (
    <Sheet title={title} onClose={onClose} footer={
      <button type="button" className="btn primary" disabled={selected.length === 0} onClick={() => onPick(selected)}>
        {selected.length ? `Add ${selected.length} recipe${selected.length === 1 ? "" : "s"}` : "Pick a recipe"}
      </button>
    }>
      <RecipeChecklist recipes={recipes} selected={selected} onToggle={toggle} exclude={exclude} />
    </Sheet>
  );
}

/** Pick a day of the week. */
export function PickDay({ title, subtitle, onPick, onClose }) {
  const today = todayName();
  return (
    <Sheet title={title} subtitle={subtitle} onClose={onClose}>
      <div className="day-grid">
        {DAYS.map((d) => (
          <button key={d} type="button" className={"btn small" + (d === today ? " primary" : "")} onClick={() => onPick(d)}>
            {d}{d === today ? " (today)" : ""}
          </button>
        ))}
      </div>
    </Sheet>
  );
}

export function CollectionForm({ recipes, existing, onSave, onClose }) {
  const [name, setName] = useState(existing?.name || "");
  const [description, setDescription] = useState(existing?.description || "");
  const [selected, setSelected] = useState(existing?.recipeIds ? [...existing.recipeIds] : []);
  const toggle = (id) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const ready = name.trim() && selected.length > 0;
  const save = () => ready && onSave({
    ...(existing || {}),
    id: existing?.id || uid("col"),
    name: name.trim(),
    description: description.trim(),
    recipeIds: selected,
    createdAt: existing?.createdAt || Date.now(),
  });
  return (
    <Sheet title={existing ? "Edit collection" : "New collection"} onClose={onClose} footer={
      <button type="button" className="btn primary" disabled={!ready} onClick={save}>
        {existing ? "Save changes" : "Create collection"}
      </button>
    }>
      <label className="field"><span>Name</span>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Sunday smoke" />
      </label>
      <label className="field"><span>Description (optional)</span>
        <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Our go-to holiday spread" />
      </label>
      <div className="field"><span>Recipes · {selected.length} selected</span></div>
      <RecipeChecklist recipes={recipes} selected={selected} onToggle={toggle} />
    </Sheet>
  );
}
