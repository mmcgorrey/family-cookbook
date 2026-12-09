import { useMemo } from "react";
import { Icon } from "../icons";
import { goBack, linkProps } from "../router";
import { ConfirmButton, useWakeLock } from "../ui";

/**
 * A run of show: the timed, check-off schedule Claude saves for a bigger cook.
 * Ticks are shared live, so two people can work the same list from two phones.
 */
export default function RunOfShow({ plan, recipes, onToggle, onDelete }) {
  const wake = useWakeLock();
  const byId = useMemo(() => new Map(recipes.map((r) => [r.id, r])), [recipes]);
  const steps = plan.steps;
  const doneCount = steps.filter((s) => plan.done[s.id]).length;
  const nowId = steps.find((s) => !plan.done[s.id])?.id;
  const linked = (plan.recipeIds || []).map((id) => byId.get(id)).filter(Boolean);
  const when = [plan.serveAt ? `On the table at ${plan.serveAt}` : "", plan.date ? new Date(`${plan.date}T12:00:00`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }) : ""].filter(Boolean).join(" · ");

  return (
    <div className="screen">
      <div className="top">
        <button type="button" className="back" style={{ color: "var(--accent)" }} onClick={() => goBack("/plan")}>
          <Icon name="left" size={22} stroke={2.2} />Plan
        </button>
        {wake.supported && (
          <button type="button" className={"pill" + (wake.on ? " on" : "")} aria-pressed={wake.on} onClick={wake.toggle}>
            <Icon name="sun" size={16} />{wake.on ? "Screen stays on" : "Keep screen on"}
          </button>
        )}
      </div>

      <div className="section" style={{ gap: 6 }}>
        <span className="tagline">RUN OF SHOW · BUILT WITH CLAUDE</span>
        <h1 className="title">{plan.title}</h1>
        <div className="between muted" style={{ fontSize: 14 }}>
          <span>{when}</span>
          <span>{doneCount} of {steps.length} done</span>
        </div>
        <div className="progress" role="progressbar" aria-label="Steps done" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={doneCount}>
          <div style={{ width: `${steps.length ? (doneCount / steps.length) * 100 : 0}%` }} />
        </div>
      </div>

      <div className="section" style={{ gap: 6 }}>
        {steps.map((s) => {
          const done = !!plan.done[s.id];
          const now = s.id === nowId;
          const sub = [s.who, s.detail].filter(Boolean).join(" · ");
          return (
            <label key={s.id} className={"show-step" + (done ? " done" : "") + (now ? " now" : "")}>
              <span className="when">{s.time}{now && <span>NOW</span>}</span>
              <span className="stack" style={{ gap: 4 }}>
                <span className="task">{s.task}</span>
                {sub && <span className="sub">{sub}</span>}
              </span>
              <input type="checkbox" checked={done} onChange={() => onToggle(s.id, !done)} />
            </label>
          );
        })}
      </div>

      {linked.length > 0 && (
        <div className="section">
          <h2 className="label">Recipes in this plan</h2>
          <div className="chips">
            {linked.map((r) => <a key={r.id} className="chip" {...linkProps(`/recipe/${encodeURIComponent(r.id)}`)}>{r.title}</a>)}
          </div>
        </div>
      )}

      {plan.notes && (
        <div className="section">
          <h2 className="label">Notes</h2>
          <p className="prose">{plan.notes}</p>
        </div>
      )}

      <p className="muted" style={{ fontSize: 14, lineHeight: 1.5 }}>
        Running late? Ask Claude to re-time this plan and the new times show up here.
      </p>
      <div>
        <ConfirmButton confirmLabel="Yes, delete this plan" onConfirm={onDelete}><Icon name="trash" size={14} />Delete plan</ConfirmButton>
      </div>
    </div>
  );
}
