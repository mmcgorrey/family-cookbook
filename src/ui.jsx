import { useEffect, useRef, useState } from "react";
import { Icon } from "./icons";
import { linkProps } from "./router";

export const MEAL_TYPES = ["Main", "Side", "Appetizer", "Dessert", "Drink"];
export const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
export const ALL_TAGS = [
  "Brisket BBQ", "Beef", "Chicken", "Pork", "Seafood", "Vegetarian",
  "Proteins", "Greens", "Grains",
  "Italian", "Mexican", "Asian", "Grilling", "Smoking",
  "Quick Weeknight", "Weekend Project", "Date Night", "Comfort Food",
  "Healthy", "Soup/Stew", "Breakfast", "Dessert", "Appetizer",
];

export const todayName = () => DAYS[(new Date().getDay() + 6) % 7];
export const typeClass = (type) => `dot type-${String(type || "none").toLowerCase()}`;
export const fmtDate = (ts) => (ts ? new Date(ts).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "");

/** Bottom sheet on a phone, centered dialog on a laptop. */
export function Sheet({ title, subtitle, onClose, children, footer }) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e) => { if (e.key === "Escape") closeRef.current(); };
    window.addEventListener("keydown", onKey);
    return () => { document.body.style.overflow = previous; window.removeEventListener("keydown", onKey); };
  }, []);
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <section className="sheet" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <span className="grabber" />
        <header className="sheet-head">
          <div>
            <h2>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}><Icon name="x" /></button>
        </header>
        <div className="sheet-body">{children}</div>
        {footer && <footer className="sheet-foot">{footer}</footer>}
      </section>
    </div>
  );
}

export function Segmented({ label, options, value, onChange, scroll = false }) {
  return (
    <div role="group" aria-label={label} className={"segmented" + (scroll ? " scroll" : "")}
      style={scroll ? undefined : { gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={value === o.value}
          className={value === o.value ? "on" : ""} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** A button that asks "Sure?" in place before doing something destructive. */
export function ConfirmButton({ children, confirmLabel = "Yes, do it", onConfirm, className = "pill" }) {
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    if (!asking) return undefined;
    const t = setTimeout(() => setAsking(false), 4000);
    return () => clearTimeout(t);
  }, [asking]);
  if (!asking) return <button type="button" className={className} onClick={() => setAsking(true)}>{children}</button>;
  return (
    <span className="confirm">
      <button type="button" className="pill danger" onClick={() => { setAsking(false); onConfirm(); }}>{confirmLabel}</button>
      <button type="button" className="pill" onClick={() => setAsking(false)}>Cancel</button>
    </span>
  );
}

export function TabBar({ active, onAdd, listCount }) {
  const tab = (name, path, icon, label, badge) => (
    <a {...linkProps(path)} className={"tab" + (active === name ? " on" : "")} aria-current={active === name ? "page" : undefined}>
      <span className="tab-icon"><Icon name={icon} size={22} stroke={1.8} />{badge > 0 && <span className="badge">{badge}</span>}</span>
      {label}
    </a>
  );
  return (
    <nav className="tabbar" aria-label="Sections">
      <div className="tabbar-inner">
        {tab("home", "/", "book", "Recipes")}
        {tab("plan", "/plan", "calendar", "Plan")}
        <button type="button" className="fab" aria-label="Add a recipe" onClick={onAdd}><Icon name="plus" size={24} stroke={2.4} /></button>
        {tab("list", "/list", "list", "List", listCount)}
        {tab("goto", "/go-to", "layers", "Go-To")}
      </div>
    </nav>
  );
}

export function Toast({ toast, onDone }) {
  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(onDone, 3200);
    return () => clearTimeout(t);
  }, [toast, onDone]);
  if (!toast) return null;
  return (
    <div className="toast" role="status">
      <span>{toast.text}</span>
      {toast.action && <a {...linkProps(toast.action.path)} onClickCapture={onDone}>{toast.action.label}</a>}
    </div>
  );
}

export function Empty({ title, children }) {
  return (
    <div className="empty">
      <p className="empty-title">{title}</p>
      {children && <p>{children}</p>}
    </div>
  );
}

/** Keeps the phone awake while cooking, and re-arms after switching apps. */
export function useWakeLock() {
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
