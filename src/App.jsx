import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from "react";
import { db, collection, doc, onSnapshot } from "./firebase";
import { normalizeRecipe } from "./amounts";
import * as store from "./db";
import { navigate, parseRoute, restoreScroll, usePath } from "./router";
import { ALL_TAGS, Empty, Sheet, TabBar, Toast } from "./ui";
import { Icon } from "./icons";
import Home from "./screens/Home";
import Recipe from "./screens/Recipe";
import Plan from "./screens/Plan";
import List from "./screens/List";
import Collections from "./screens/Collections";
import RunOfShow from "./screens/RunOfShow";
import RecipeForm from "./sheets/RecipeForm";
import Import from "./sheets/Import";
import Cooked from "./sheets/Cooked";
import { PickDay } from "./sheets/Pickers";

const EMPTY_META = { goToIds: [], ratings: {} };
const DEFAULT_FILTERS = { search: "", mealType: "", tags: [], sortBy: "alpha" };

export default function App() {
  const path = usePath();
  const route = parseRoute(path);

  const [recipes, setRecipes] = useState([]);
  const [collections, setCollections] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [household, setHousehold] = useState(store.getHousehold);
  const [shopping, setShopping] = useState([]);
  const [mealPlan, setMealPlan] = useState({});
  const [meta, setMeta] = useState(EMPTY_META);
  const [cookPlans, setCookPlans] = useState([]);

  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [toast, setToast] = useState(null);
  const [sheet, setSheet] = useState(null); // { kind, ...data }
  const closeSheet = useCallback(() => setSheet(null), []);
  const clearToast = useCallback(() => setToast(null), []);

  // ─── Live data ───
  useEffect(() => onSnapshot(collection(db, "recipes"), (snap) => {
    // The copy saved on this device answers first, then the server. An empty
    // saved copy only means nothing is stored here yet, so keep waiting.
    if (snap.empty && snap.metadata.fromCache) return;
    setRecipes(snap.docs.map((d) => normalizeRecipe(d.data())));
    setLoaded(true);
  }, (err) => { console.error("Recipe sync failed:", err); setLoaded(true); }), []);

  useEffect(() => onSnapshot(collection(db, "collections"), (snap) => {
    setCollections(snap.docs.map((d) => ({ recipeIds: [], ...d.data() })));
  }), []);

  useEffect(() => onSnapshot(collection(db, "cookplans"), (snap) => {
    setCookPlans(snap.docs.map((d) => ({ steps: [], done: {}, recipeIds: [], ...d.data() })).filter((p) => p.id));
  }), []);

  useEffect(() => {
    setShopping([]);
    return onSnapshot(doc(db, "households", `${household}-shopping`), (snap) => setShopping(snap.exists() ? snap.data().items || [] : []));
  }, [household]);
  useEffect(() => {
    setMealPlan({});
    return onSnapshot(doc(db, "households", `${household}-mealplan`), (snap) => setMealPlan(snap.exists() ? snap.data().days || {} : {}));
  }, [household]);
  useEffect(() => {
    setMeta(EMPTY_META);
    return onSnapshot(doc(db, "households", `${household}-meta`), (snap) => {
      const d = snap.exists() ? snap.data() : {};
      setMeta({ ...d, goToIds: d.goToIds || [], ratings: d.ratings || {} });
    });
  }, [household]);

  useEffect(() => { store.logEvent("open", { path: window.location.pathname, standalone: window.matchMedia?.("(display-mode: standalone)").matches || false }); }, []);
  useLayoutEffect(() => { restoreScroll(path); }, [path, loaded]);

  const byId = useMemo(() => new Map(recipes.map((r) => [r.id, r])), [recipes]);
  const allTags = useMemo(() => [...new Set([...ALL_TAGS, ...recipes.flatMap((r) => r.tags)])], [recipes]);
  const current = route.name === "recipe" ? byId.get(route.id) : null;

  useEffect(() => { if (current) store.logEvent("view", { recipe: current.id, title: current.title }); }, [current?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // ─── Recipes ───
  const updateRecipe = (recipe) => {
    setRecipes((list) => list.map((r) => (r.id === recipe.id ? recipe : r)));
    store.saveRecipe(recipe);
  };
  const addRecipes = (list) => {
    setRecipes((old) => [...list, ...old]);
    list.forEach(store.saveRecipe);
    if (list.length === 1) { navigate(`/recipe/${encodeURIComponent(list[0].id)}`); }
    else setToast({ text: `Saved ${list.length} recipes` });
  };
  const saveRecipeForm = (recipe) => (byId.has(recipe.id) ? updateRecipe(recipe) : addRecipes([recipe]));
  const removeRecipe = (id) => {
    setRecipes((list) => list.filter((r) => r.id !== id));
    store.deleteRecipe(id);
    navigate("/", { replace: true });
    setToast({ text: "Recipe deleted" });
  };
  const logCook = (recipe, { verdict, note }) => {
    const at = Date.now();
    const entry = { at, verdict, note };
    updateRecipe({
      ...recipe,
      cookCount: (recipe.cookCount || 0) + 1,
      lastCooked: at,
      cookLog: [...(Array.isArray(recipe.cookLog) ? recipe.cookLog : []), entry],
    });
    store.logEvent("cooked", { recipe: recipe.id, title: recipe.title, verdict, hasNote: !!note });
    setToast({ text: note || verdict ? "Saved to this recipe's notes" : "Logged as cooked" });
  };

  // ─── Shopping list ───
  const setShoppingAndSave = (items) => { setShopping(items); store.saveShopping(household, items); };
  const addToList = (ids) => {
    const fresh = ids.filter((id) => byId.has(id) && !shopping.some((s) => s.id === id));
    if (fresh.length) setShoppingAndSave([...shopping, ...fresh.map((id) => ({ id, servings: byId.get(id).servings }))]);
    store.logEvent("add_to_list", { count: fresh.length });
    setToast({
      text: fresh.length === 0 ? "Already in your list" : fresh.length === 1 ? "Added to your list" : `Added ${fresh.length} recipes to your list`,
      action: route.name === "list" ? null : { label: "View list", path: "/list" },
    });
  };

  // ─── Meal plan ───
  const changePlan = (updater) => setMealPlan((prev) => {
    const next = updater(prev);
    store.saveMealPlan(household, next);
    return next;
  });
  const planOnDay = (day, ids, label) => {
    changePlan((p) => ({ ...p, [day]: [...new Set([...(p[day] || []), ...ids])] }));
    store.logEvent("plan_add", { day, count: ids.length });
    setToast({ text: `${label} is on ${day}`, action: route.name === "plan" ? null : { label: "View plan", path: "/plan" } });
  };

  // ─── Collections and Go-To ───
  const saveCollection = (col) => {
    setCollections((list) => (list.some((c) => c.id === col.id) ? list.map((c) => (c.id === col.id ? col : c)) : [...list, col]));
    store.saveCollection(col);
  };
  const removeCollection = (id) => { setCollections((list) => list.filter((c) => c.id !== id)); store.deleteCollection(id); };
  const toggleGoTo = (id) => setMeta((prev) => {
    const goToIds = prev.goToIds.includes(id) ? prev.goToIds.filter((x) => x !== id) : [...prev.goToIds, id];
    const next = { ...prev, goToIds };
    store.saveHouseholdMeta(household, next);
    return next;
  });

  const switchHousehold = (h) => { setHousehold(h); store.setHouseholdPref(h); };
  const filterByTag = (tag) => { setFilters({ ...DEFAULT_FILTERS, tags: [tag] }); navigate("/"); };

  if (!loaded) return <div className="app"><p className="boot-msg">Loading your cookbook...</p></div>;

  let screen;
  if (route.name === "recipe") {
    screen = current ? (
      <Recipe key={current.id} recipe={current} inList={shopping.some((s) => s.id === current.id)}
        onUpdate={updateRecipe} onAddToList={(r) => addToList([r.id])}
        onPlan={(r) => setSheet({ kind: "day", ids: [r.id], label: r.title })}
        onCooked={(r) => setSheet({ kind: "cooked", id: r.id })}
        onEdit={(r) => setSheet({ kind: "form", recipe: r })} onTag={filterByTag} />
    ) : (
      <div className="screen">
        <Empty title="This recipe is not here anymore">It may have been deleted.</Empty>
        <button type="button" className="btn primary wide" onClick={() => navigate("/", { replace: true })}>Back to recipes</button>
      </div>
    );
  } else if (route.name === "plan") {
    screen = <Plan recipes={recipes} mealPlan={mealPlan} cookPlans={cookPlans} onChange={changePlan} onAddWeekToList={addToList} />;
  } else if (route.name === "cook") {
    const plan = cookPlans.find((p) => p.id === route.id);
    screen = plan ? (
      <RunOfShow key={plan.id} plan={plan} recipes={recipes}
        onToggle={(stepId, done) => {
          setCookPlans((list) => list.map((p) => (p.id === plan.id ? { ...p, done: { ...p.done, [stepId]: done } } : p)));
          store.setCookStepDone(plan.id, stepId, done);
        }}
        onDelete={() => { store.deleteCookPlan(plan.id); navigate("/plan", { replace: true }); setToast({ text: "Cook plan deleted" }); }} />
    ) : (
      <div className="screen">
        <Empty title="This cook plan is not here anymore">It may have been deleted.</Empty>
        <button type="button" className="btn primary wide" onClick={() => navigate("/plan", { replace: true })}>Back to the plan</button>
      </div>
    );
  } else if (route.name === "list") {
    screen = <List recipes={recipes} items={shopping} household={household}
      onRemove={(id) => setShoppingAndSave(shopping.filter((s) => s.id !== id))} onClear={() => setShoppingAndSave([])} />;
  } else if (route.name === "goto") {
    screen = <Collections recipes={recipes} collections={collections} goToIds={meta.goToIds} ratings={meta.ratings}
      onSave={saveCollection} onDelete={removeCollection} onToggleGoTo={toggleGoTo} onAddToList={addToList}
      onPlan={(col) => setSheet({ kind: "day", ids: (col.recipeIds || []).filter((id) => byId.has(id)), label: col.name })} />;
  } else {
    screen = <Home recipes={recipes} mealPlan={mealPlan} filters={filters} setFilters={setFilters} allTags={allTags}
      household={household} onSwitchHousehold={switchHousehold} />;
  }

  const cookedRecipe = sheet?.kind === "cooked" ? byId.get(sheet.id) : null;

  return (
    <div className="app">
      {screen}

      {route.name !== "recipe" && <TabBar active={route.name === "cook" ? "plan" : route.name} listCount={shopping.length} onAdd={() => setSheet({ kind: "add" })} />}
      <Toast toast={sheet ? null : toast} onDone={clearToast} />

      {sheet?.kind === "add" && (
        <Sheet title="Add a recipe" onClose={closeSheet}>
          <button type="button" className="menu-row" onClick={() => setSheet({ kind: "import" })}>
            <span className="ico"><Icon name="sparkle" /></span>
            <span><b>Import with AI</b><span>Paste recipe text or a web link</span></span>
          </button>
          <button type="button" className="menu-row" onClick={() => setSheet({ kind: "form", recipe: null })}>
            <span className="ico"><Icon name="pencil" /></span>
            <span><b>Add by hand</b><span>Type it in yourself</span></span>
          </button>
        </Sheet>
      )}
      {sheet?.kind === "import" && <Import onClose={closeSheet} onSave={addRecipes} />}
      {sheet?.kind === "form" && (
        <RecipeForm existing={sheet.recipe} allTags={allTags} onClose={closeSheet} onSave={saveRecipeForm} onDelete={removeRecipe} />
      )}
      {sheet?.kind === "day" && (
        <PickDay title="Which day?" subtitle={sheet.label} onClose={closeSheet}
          onPick={(day) => { planOnDay(day, sheet.ids, sheet.label); closeSheet(); }} />
      )}
      {cookedRecipe && (
        <Cooked recipe={cookedRecipe} onClose={closeSheet}
          onSave={(result) => { logCook(cookedRecipe, result); closeSheet(); }} />
      )}
    </div>
  );
}
