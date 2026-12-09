// Everything that writes to the database lives here.

import { db, collection, doc, setDoc, deleteDoc, addDoc } from "./firebase";

// Firestore rejects `undefined`; a JSON round trip drops those fields.
const clean = (value) => JSON.parse(JSON.stringify(value));
const attempt = (label, promise) => promise.catch((e) => console.error(`${label} failed:`, e));

export const saveRecipe = (recipe) => attempt("Save recipe", setDoc(doc(db, "recipes", recipe.id), clean(recipe)));
export const deleteRecipe = (id) => attempt("Delete recipe", deleteDoc(doc(db, "recipes", id)));
export const saveCollection = (col) => attempt("Save collection", setDoc(doc(db, "collections", col.id), clean(col)));
export const deleteCollection = (id) => attempt("Delete collection", deleteDoc(doc(db, "collections", id)));
export const saveShopping = (household, items) => attempt("Save shopping", setDoc(doc(db, "households", `${household}-shopping`), { items: clean(items) }));
export const saveMealPlan = (household, days) => attempt("Save meal plan", setDoc(doc(db, "households", `${household}-mealplan`), { days: clean(days) }));
export const saveHouseholdMeta = (household, meta) => attempt("Save household", setDoc(doc(db, "households", `${household}-meta`), clean(meta)));

// Cook plans (runs of show) are written by Claude through the connector. The app
// only ticks steps off, one key at a time so two phones never overwrite each other.
export const setCookStepDone = (planId, stepId, done) => attempt("Save step", setDoc(doc(db, "cookplans", planId), { done: { [stepId]: !!done } }, { merge: true }));
export const deleteCookPlan = (id) => attempt("Delete cook plan", deleteDoc(doc(db, "cookplans", id)));

export const uid = (prefix = "r") => prefix + Math.random().toString(36).slice(2, 9);

// ─── Small on-device preferences ───
const read = (key, fallback) => { try { const v = localStorage.getItem(key); return v === null ? fallback : JSON.parse(v); } catch { return fallback; } };
const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode */ } };

export function getHousehold() {
  try { return localStorage.getItem("cookbook-household") || "colorado"; } catch { return "colorado"; }
}
export function setHouseholdPref(h) {
  try { localStorage.setItem("cookbook-household", h); } catch { /* private mode */ }
}

// Shopping list checkmarks stay on the phone that made them, so a refresh or a
// tab switch no longer wipes them. They are not shared between phones.
export const loadChecks = (household) => read(`cookbook-checks-${household}`, {});
export const storeChecks = (household, checks) => write(`cookbook-checks-${household}`, checks);

// ─── Usage log ───
// Anonymous counts of what gets searched and opened, so future changes can be
// based on how the cookbook is really used. One small document per event.
function deviceId() {
  let id = read("cookbook-device", null);
  if (!id) { id = uid("d"); write("cookbook-device", id); }
  return id;
}
const LOCAL = /^(localhost|127\.0\.0\.1)$/.test(window.location.hostname);

export function logEvent(type, data = {}) {
  if (LOCAL) return;
  try {
    addDoc(collection(db, "usage"), clean({
      type, ...data,
      household: getHousehold(),
      device: deviceId(),
      host: window.location.hostname,
      at: Date.now(),
    })).catch(() => {});
  } catch { /* never let logging break the app */ }
}
