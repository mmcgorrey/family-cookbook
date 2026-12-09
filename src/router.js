// A tiny router on the browser's own history, so the back swipe, refresh and
// shared links all behave like a normal site.
//
//   /                 recipes
//   /recipe/<id>      one recipe
//   /plan             meal plan
//   /list             shopping list
//   /go-to            Go-To meals and collections
//   /cook/<id>        a run of show saved by Claude

import { useSyncExternalStore } from "react";

const listeners = new Set();
const scrollByPath = new Map();
let lastNavigation = "load"; // "load" | "push" | "pop"

const emit = () => listeners.forEach((l) => l());

window.addEventListener("popstate", () => {
  lastNavigation = "pop";
  emit();
});

export function navigate(path, { replace = false } = {}) {
  if (path === window.location.pathname) return;
  scrollByPath.set(window.location.pathname, window.scrollY);
  const depth = (window.history.state?.depth ?? 0) + (replace ? 0 : 1);
  window.history[replace ? "replaceState" : "pushState"]({ depth }, "", path);
  lastNavigation = "push";
  emit();
}

/** Go back if we got here from inside the app, otherwise to a sensible parent. */
export function goBack(fallback = "/") {
  if ((window.history.state?.depth ?? 0) > 0) window.history.back();
  else navigate(fallback, { replace: true });
}

export function usePath() {
  return useSyncExternalStore(
    (cb) => { listeners.add(cb); return () => listeners.delete(cb); },
    () => window.location.pathname,
  );
}

/** Call after a route has rendered: restores the old position on back, top otherwise. */
export function restoreScroll(path) {
  if (lastNavigation === "pop") window.scrollTo(0, scrollByPath.get(path) ?? 0);
  else if (lastNavigation === "push") window.scrollTo(0, 0);
}

export function parseRoute(path) {
  const clean = path.replace(/\/+$/, "") || "/";
  const recipe = clean.match(/^\/recipe\/([^/]+)$/);
  if (recipe) return { name: "recipe", id: decodeURIComponent(recipe[1]) };
  const cook = clean.match(/^\/cook\/([^/]+)$/);
  if (cook) return { name: "cook", id: decodeURIComponent(cook[1]) };
  if (clean === "/plan") return { name: "plan" };
  if (clean === "/list") return { name: "list" };
  if (clean === "/go-to") return { name: "goto" };
  return { name: "home" };
}

/** Props for an <a> that navigates in-app but still works as a real link. */
export function linkProps(path) {
  return {
    href: path,
    onClick: (e) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      navigate(path);
    },
  };
}
