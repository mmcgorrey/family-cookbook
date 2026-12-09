import { useMemo, useState } from "react";
import { Icon } from "../icons";
import { linkProps } from "../router";
import { ConfirmButton, Empty, Segmented, typeClass } from "../ui";
import { CollectionForm } from "../sheets/Pickers";

const GO_TO_LIMIT = 14;

export default function Collections({ recipes, collections, goToIds, ratings, onSave, onDelete, onToggleGoTo, onAddToList, onPlan }) {
  const goToCount = collections.filter((c) => goToIds.includes(c.id)).length;
  const [tab, setTab] = useState(goToCount > 0 ? "goto" : "all");
  const [openId, setOpenId] = useState(null);
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState(null); // collection, or "new"
  const byId = useMemo(() => new Map(recipes.map((r) => [r.id, r])), [recipes]);

  const q = search.trim().toLowerCase();
  const shown = collections
    .filter((c) => (tab === "goto" ? goToIds.includes(c.id) : true))
    .filter((c) => {
      if (!q) return true;
      const inside = (c.recipeIds || []).map((id) => byId.get(id)).filter(Boolean);
      return c.name.toLowerCase().includes(q) || (c.description || "").toLowerCase().includes(q)
        || inside.some((r) => r.title.toLowerCase().includes(q));
    })
    .sort((a, b) => ((ratings[b.id] || 0) - (ratings[a.id] || 0)) || a.name.localeCompare(b.name));

  return (
    <div className="screen">
      <div className="top">
        <h1 className="h1">Go-To</h1>
        <button type="button" className="pill" onClick={() => setEditing("new")}>+ New collection</button>
      </div>

      <Segmented label="Collections shown" value={tab} onChange={setTab} options={[
        { value: "goto", label: `Go-To meals ${goToCount}` },
        { value: "all", label: `All collections ${collections.length}` },
      ]} />

      {tab === "all" && collections.length > 5 && (
        <label className="search">
          <Icon name="search" size={18} />
          <input type="search" aria-label="Search collections" placeholder="Search collections" value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
      )}

      {shown.length === 0 && (
        tab === "goto"
          ? <Empty title="No Go-To meals yet">Open a collection under All collections and mark it as a Go-To.</Empty>
          : <Empty title={q ? "No collections match" : "No collections yet"}>{q ? "Try a different word." : "Group dishes you cook together, like a main and its sides."}</Empty>
      )}

      <div className="section">
        {shown.map((col) => {
          const inside = (col.recipeIds || []).map((id) => byId.get(id)).filter(Boolean);
          const open = openId === col.id;
          const isGoTo = goToIds.includes(col.id);
          return (
            <div key={col.id} className={"col-card" + (open ? " open" : "")}>
              <button type="button" className="col-head" aria-expanded={open} onClick={() => setOpenId(open ? null : col.id)}>
                <span className="stack">
                  {isGoTo && tab === "all" && <span className="tagline">GO-TO</span>}
                  <span className="name">{col.name}</span>
                  <span className="muted" style={{ fontSize: 13 }}>
                    {inside.length} recipe{inside.length === 1 ? "" : "s"}{col.description ? ` · ${col.description}` : ""}
                  </span>
                </span>
                <Icon name={open ? "up" : "down"} style={{ color: "var(--muted)", flexShrink: 0 }} />
              </button>

              {open && (
                <>
                  <div>
                    {inside.map((r) => (
                      <a key={r.id} className="recipe-row" style={{ minHeight: 44 }} {...linkProps(`/recipe/${encodeURIComponent(r.id)}`)}>
                        <span className={typeClass(r.mealType)} />
                        <span className="clip" style={{ fontSize: 15 }}>{r.title}</span>
                      </a>
                    ))}
                  </div>
                  <div className="btn-grid">
                    <button type="button" className="btn small primary" onClick={() => onPlan(col)}>Plan this meal</button>
                    <button type="button" className="btn small" style={{ background: "var(--line-2)" }} onClick={() => onAddToList(col.recipeIds || [])}>Add to list</button>
                  </div>
                  <div className="chips">
                    <button type="button" className={"pill" + (isGoTo ? " on" : "")} aria-pressed={isGoTo}
                      disabled={!isGoTo && goToIds.length >= GO_TO_LIMIT} onClick={() => onToggleGoTo(col.id)}>
                      <Icon name="star" size={14} />{isGoTo ? "Go-To meal" : "Mark as Go-To"}
                    </button>
                    <button type="button" className="pill" onClick={() => setEditing(col)}><Icon name="edit" size={14} />Edit</button>
                    <ConfirmButton confirmLabel="Yes, delete" onConfirm={() => { setOpenId(null); onDelete(col.id); }}>
                      <Icon name="trash" size={14} />Delete
                    </ConfirmButton>
                  </div>
                </>
              )}
            </div>
          );
        })}
      </div>

      {editing && (
        <CollectionForm recipes={recipes} existing={editing === "new" ? null : editing}
          onClose={() => setEditing(null)} onSave={(col) => { onSave(col); setEditing(null); }} />
      )}
    </div>
  );
}
