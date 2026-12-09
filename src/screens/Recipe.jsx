import { useEffect, useRef, useState } from "react";
import { Icon } from "../icons";
import { goBack } from "../router";
import { kitchenAmount, shortUnit } from "../amounts";
import { Segmented, Empty, fmtDate } from "../ui";

// "20 minutes" -> "20 min" so times fit their tile; nothing else about the text changes.
const shortTime = (t) => String(t || "").replace(/\bminutes?\b|\bmins\b/gi, "min").replace(/\bhours?\b|\bhrs\b/gi, "hr").trim() || "—";

const loadChecked = (id) => { try { return JSON.parse(sessionStorage.getItem(`ing:${id}`)) || {}; } catch { return {}; } };

/** Keeps the phone awake while cooking, and re-arms after switching apps. */
function useWakeLock() {
  const supported = typeof navigator !== "undefined" && "wakeLock" in navigator;
  const [on, setOn] = useState(false);
  const lock = useRef(null);
  useEffect(() => {
    if (!on || !supported) return undefined;
    let cancelled = false;
    const acquire = async () => {
      try {
        const l = await navigator.wakeLock.request("screen");
        if (cancelled) { l.release(); return; }
        lock.current = l;
      } catch { setOn(false); }
    };
    const onVisible = () => { if (document.visibilityState === "visible") acquire(); };
    acquire();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
      lock.current?.release().catch(() => {});
      lock.current = null;
    };
  }, [on, supported]);
  return { supported, on, toggle: () => setOn((v) => !v) };
}

export default function Recipe({ recipe, inList, onUpdate, onAddToList, onPlan, onCooked, onEdit, onTag }) {
  const [tab, setTab] = useState("ingredients");
  const [servings, setServings] = useState(recipe.servings);
  const [checked, setChecked] = useState(() => loadChecked(recipe.id));
  const [notes, setNotes] = useState(recipe.notes);
  const wake = useWakeLock();
  const factor = servings / recipe.servings;

  useEffect(() => { setNotes(recipe.notes); }, [recipe.notes]);
  useEffect(() => { setServings(recipe.servings); }, [recipe.servings]);

  const toggle = (i) => setChecked((c) => {
    const next = { ...c, [i]: !c[i] };
    try { sessionStorage.setItem(`ing:${recipe.id}`, JSON.stringify(next)); } catch { /* private mode */ }
    return next;
  });

  const steps = recipe.steps;
  let stepNo = 0;
  const log = Array.isArray(recipe.cookLog) ? [...recipe.cookLog].reverse() : [];

  return (
    <div className="screen">
      <div className="top">
        <button type="button" className="back" style={{ color: "var(--accent)" }} onClick={() => goBack("/")}>
          <Icon name="left" size={22} stroke={2.2} />Recipes
        </button>
        <div className="row">
          {wake.supported && (
            <button type="button" className={"icon-btn" + (wake.on ? " on" : "")} aria-pressed={wake.on}
              aria-label={wake.on ? "Screen is staying on. Tap to turn off." : "Keep screen on"} onClick={wake.toggle}>
              <Icon name="sun" />
            </button>
          )}
          <button type="button" className="icon-btn" aria-label="Edit recipe" onClick={() => onEdit(recipe)}><Icon name="edit" /></button>
        </div>
      </div>

      <h1 className="title">{recipe.title}</h1>

      {recipe.tags.length > 0 && (
        <div className="chips">
          {recipe.tags.map((t) => <button key={t} type="button" className="chip small" onClick={() => onTag(t)}>{t}</button>)}
        </div>
      )}

      <div className="stats">
        <div className="stat"><span>Prep</span><span>{shortTime(recipe.prepTime)}</span></div>
        <div className="stat"><span>Cook</span><span>{shortTime(recipe.cookTime)}</span></div>
        <div className="stat serves">
          <span className="stat" style={{ padding: 0, background: "none" }}><span>Serves</span><span>{servings}</span></span>
          <span className="stepper">
            <button type="button" aria-label="Fewer servings" onClick={() => setServings((s) => Math.max(1, s - 1))}>−</button>
            <button type="button" aria-label="More servings" onClick={() => setServings((s) => s + 1)}>+</button>
          </span>
        </div>
      </div>

      <Segmented label="Recipe section" value={tab} onChange={setTab} options={[
        { value: "ingredients", label: `Ingredients ${recipe.ingredients.length}` },
        { value: "steps", label: `Steps ${steps.filter((s) => !/^---.*---$/.test(s.trim())).length}` },
        { value: "notes", label: "Notes" },
      ]} />

      {tab === "ingredients" && (
        <div>
          {servings !== recipe.servings && (
            <p className="muted" style={{ fontSize: 13, paddingBottom: 4 }}>
              Scaled from {recipe.servings} servings. <button type="button" className="link-btn" style={{ minHeight: 0 }} onClick={() => setServings(recipe.servings)}>Reset</button>
            </p>
          )}
          {recipe.ingredients.length === 0 && <Empty title="No ingredients yet">Tap the pencil to add them.</Empty>}
          {recipe.ingredients.map((ing, i) => {
            const amount = [kitchenAmount(ing.amount, factor), shortUnit(ing.unit)].filter(Boolean).join(" ");
            return (
              <label key={i} className={"check-row" + (checked[i] ? " done" : "")}>
                <input type="checkbox" checked={!!checked[i]} onChange={() => toggle(i)} />
                <span className="what">{ing.name}</span>
                {amount && <span className="amt">{amount}</span>}
              </label>
            );
          })}
        </div>
      )}

      {tab === "steps" && (
        <div>
          {steps.length === 0 && <Empty title="No steps yet">Tap the pencil to add them.</Empty>}
          {steps.map((s, i) => {
            const head = s.trim().match(/^---\s*(.*?)\s*---$/);
            if (head) { stepNo = 0; return <h3 key={i} className="step-head">{head[1]}</h3>; }
            stepNo += 1;
            return <div key={i} className="step"><span className="n">{stepNo}</span><span>{s}</span></div>;
          })}
        </div>
      )}

      {tab === "notes" && (
        <div className="section" style={{ gap: 18 }}>
          <div className="section">
            <h2 className="label">Cook notes</h2>
            <label className="field">
              <textarea aria-label="Cook notes" value={notes} onChange={(e) => setNotes(e.target.value)}
                placeholder="What worked, what to change next time." />
            </label>
            {notes !== recipe.notes && (
              <div className="btn-grid">
                <button type="button" className="btn small ghost" onClick={() => setNotes(recipe.notes)}>Cancel</button>
                <button type="button" className="btn small primary" onClick={() => onUpdate({ ...recipe, notes })}>Save notes</button>
              </div>
            )}
          </div>

          <div className="section">
            <h2 className="label">
              {recipe.cookCount > 0 ? `Cooked ${recipe.cookCount} time${recipe.cookCount === 1 ? "" : "s"}` : "Not cooked yet"}
              {recipe.lastCooked ? ` · last on ${fmtDate(recipe.lastCooked)}` : ""}
            </h2>
            {log.map((entry, i) => (
              <div key={i} className="log">
                <b>{fmtDate(entry.at)}{entry.verdict ? ` · ${entry.verdict}` : ""}</b>
                {entry.note || <span className="muted">No note</span>}
              </div>
            ))}
          </div>

          {recipe.description && (
            <div className="section">
              <h2 className="label">About</h2>
              <p className="prose">{recipe.description}</p>
            </div>
          )}

          {(recipe.sides.length > 0 || recipe.drinks.length > 0) && (
            <div className="section">
              <h2 className="label">Pairings</h2>
              <div className="chips">
                {recipe.sides.map((s, i) => <span key={"s" + i} className="chip small">{s}</span>)}
                {recipe.drinks.map((d, i) => <span key={"d" + i} className="chip small">{d}</span>)}
              </div>
            </div>
          )}
        </div>
      )}

      <div className="actionbar">
        <div className="actionbar-inner">
          <button type="button" className="btn" onClick={() => onAddToList(recipe)}>{inList ? "In list" : "Add to list"}</button>
          <button type="button" className="btn" onClick={() => onPlan(recipe)}>Plan it</button>
          <button type="button" className="btn primary" onClick={() => onCooked(recipe)}>Cooked it</button>
        </div>
      </div>
    </div>
  );
}
