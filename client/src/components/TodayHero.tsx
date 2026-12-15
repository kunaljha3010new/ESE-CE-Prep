// Today, at a glance: one line per chapter in today's set, drawn as a
// draughtsman's dimension line ("Structural Analysis: 12 of 40"), with
// the one action that matters — start the set. Counts come from the
// same three-round plan the rest of the app uses (lib/dayplan.ts):
// total = cards already worked today + cards still to do today.

import { useQuery } from "@tanstack/react-query";
import type { ProgressData } from "../api";
import { localApi, type PlanChapter } from "../lib/localApi";
import type { Card } from "../lib/deck";
import type { PlanModel } from "../lib/dayplan";

interface Row {
  key: string;
  name: string;
  done: number;
  total: number;
}

function rowsFor(plan: PlanModel, prog: ProgressData, cards: readonly Card[]): Row[] {
  const today = plan.todayPlan;
  if (!today) return [];
  const byId = new Map(cards.map((c) => [c.id, c]));
  const rows = today.subjects.map((s) => ({ key: s.key, name: s.name, done: 0, total: s.theory + s.questions }));
  const idx = new Map(rows.map((r, i) => [r.key, i]));
  const worked = new Set([...prog.today.theoryIds, ...prog.today.questionIds]);
  for (const id of worked) {
    const c = byId.get(id);
    if (!c || (c.kind !== "theory" && c.kind !== "pyq")) continue;
    const i = idx.get(c.subj);
    if (i == null) continue;
    const r = rows[i]!;
    r.done += 1;
    r.total += 1;
  }
  return rows.filter((r) => r.total > 0);
}

function DimLine({ done, total }: { done: number; total: number }) {
  const f = total ? Math.min(1, done / total) : 0;
  return (
    <div className="th-dim" aria-hidden="true">
      <span className="th-dim-track" />
      <span className="th-dim-fill" style={{ width: `${(f * 100).toFixed(1)}%` }} />
      <span className="th-dim-tick l" />
      <span className="th-dim-tick r" />
    </div>
  );
}

export function TodayHero(props: {
  plan: PlanModel;
  prog: ProgressData;
  cards: readonly Card[];
  daysLeft: number;
  shaky: number;
  onStart: () => void;
  onShaky: () => void;
}) {
  const rows = rowsFor(props.plan, props.prog, props.cards);
  // Anki side of today's chapters (from the planner's last Anki sync).
  const planQ = useQuery({ queryKey: ["plan"], queryFn: localApi.plan, staleTime: 60000 });
  const ankiFor = (subj: string): PlanChapter | undefined =>
    planQ.data?.ok ? planQ.data.chapters.find((c) => c.appSubjs.includes(subj) && c.anki && c.anki.total > 0) : undefined;
  // Today's chapters from the planner (or your own pick). Another
  // subject can join the set to keep the three-round pace; say so.
  const picked = props.plan.todayCustomSubjects;
  const done = rows.reduce((s, r) => s + r.done, 0);
  const total = rows.reduce((s, r) => s + r.total, 0);
  const left = total - done;
  const allDone = total > 0 && left === 0;
  const date = props.plan.today.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" });

  return (
    <section className="th" aria-label="Today's study">
      <header className="th-head">
        <div>
          <h2 className="th-title">{allDone ? "Today's set is done" : left === total ? "Today's set" : `${left} cards to go`}</h2>
          <p className="th-date">
            {date} · {props.daysLeft} days to the exam
          </p>
        </div>
        <div className="th-count" aria-label={`${done} of ${total} cards done`}>
          <span className="th-count-n">{done}</span>
          <span className="th-count-d">of {total}</span>
        </div>
      </header>

      {rows.length === 0 ? (
        <p className="th-empty">Nothing is planned for today. Pick a chapter in the planner to get a set.</p>
      ) : (
        <ul className="th-rows">
          {rows.map((r) => {
            const ok = r.done >= r.total;
            return (
              <li key={r.key} className={"th-row" + (ok ? " ok" : "")}>
                <div className="th-row-top">
                  <span className="th-name">
                    {r.name}
                    {picked && picked.length > 0 && !picked.includes(r.key) && (
                      <span className="th-extra"> · added to keep pace</span>
                    )}
                  </span>
                  <span className="th-num">
                    {ok ? "✓ " : ""}
                    {r.done} of {r.total}
                  </span>
                </div>
                <DimLine done={r.done} total={r.total} />
                {(() => {
                  const a = ankiFor(r.key)?.anki;
                  if (!a) return null;
                  return (
                    <div className="th-anki">
                      Anki: {a.today > 0 ? `${a.today} card${a.today === 1 ? "" : "s"} reviewed today` : "nothing reviewed today"} ·{" "}
                      {Math.round(a.cov * 100)}% of {a.total} revised
                    </div>
                  );
                })()}
              </li>
            );
          })}
        </ul>
      )}

      <div className="th-actions">
        {!allDone && rows.length > 0 && (
          <button type="button" className="th-go" onClick={props.onStart}>
            {done > 0 ? "Continue today's set" : "Start today's set"}
          </button>
        )}
        {props.shaky > 0 && (
          <button type="button" className="th-ghost" onClick={props.onShaky}>
            Revise shaky cards ({props.shaky})
          </button>
        )}
      </div>
      <p className="th-note">
        Clearing the set keeps you on pace to cover every card three times before the exam. Anything left over
        rolls into the next few days.
      </p>
    </section>
  );
}
